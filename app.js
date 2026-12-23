(() => {
  "use strict";

  const PF = window.AMRPathfinding;
  const CHARTS = window.AMRCharts;
  const COPILOT = window.AMRCopilot;

  const STATIONS = {
    "PICK-01":  { x: 125, y: 170, label: "Pick Station" },
    "BUF-02":   { x: 375, y: 170, label: "Buffer Rack" },
    "CONV-PLC": { x: 545, y: 170, label: "Conveyor PLC" },
    "DROP-04":  { x: 795, y: 170, label: "Drop Station" },
    "BAY-1":    { x: 125, y: 370, label: "Charge Bay 1" },
    "BAY-2":    { x: 215, y: 370, label: "Charge Bay 2" },
    "BAY-3":    { x: 305, y: 370, label: "Charge Bay 3" },
  };

  const ZONES = {
    "ZONE-A": { x: 262, y: 170, halfW: 44, halfH: 34, owner: null, contender: null },
    "ZONE-B": { x: 658, y: 170, halfW: 44, halfH: 34, owner: null, contender: null },
  };

  const AMR_CONFIGS = [
    { id: "AMR-07", color: "#22d3ee", dock: "BAY-1", battery: 92 },
    { id: "AMR-12", color: "#a78bfa", dock: "BAY-2", battery: 78 },
    { id: "AMR-19", color: "#fb923c", dock: "BAY-3", battery: 64 },
  ];

  const FORKLIFT_DROP_ORDER = ["N_ZA", "N_MIDN", "N_ZB", "N_MM", "N_BM", "N_CM", "N_WM", "N_EM"];

  const DEMO_STEPS = [
    {
      title: "Stage 1: Stateless Drift & Ghost Loads",
      desc: "Running Mode A (Stateless) + Photo-Eye Only with a 3-job wave. Watch BUF-02 mission boundaries wipe loadId -> NULL while physical pallets stay on deck.",
    },
    {
      title: "Stage 2: Dynamic A* Forklift Blockage & Detour",
      desc: "Dropping a forklift blockage on ZONE-A (N_ZA). Active AMRs immediately recompute A* routes through the mid-bypass aisle (y=270).",
    },
    {
      title: "Stage 3: Conveyor PLC Handshake Timeout",
      desc: "Injecting a CONV-PLC Handshake Timeout: TRANSFER_ACK and SAFETY_INTERLOCK_OK drop. Notice Mode A orphans the LPN while Mode B holds atomic 2PC PENDING_COMMIT.",
    },
    {
      title: "Stage 4: VDA 5050 + RFID Self-Healing Fleet",
      desc: "Switching to Mode B (Persistent Ledger) + RFID/Barcode, restoring PLC interlocks, clearing obstacles, and reconciling all WMS exceptions.",
    },
  ];

  const sim = {
    mode: "stateless",
    sensor: "photo_eye",
    playing: false,
    speed: 1.0,
    selectedAmrId: "AMR-07",
    seq: 1,
    lpnCounter: 4822,
    missionCounter: 101,
    excCounter: 1,
    logFilter: "all",
    logs: [],
    missions: [],
    exceptions: [],
    packetHistory: [],
    blockedNodes: new Set(),
    plc: {
      amrInPosition: false,
      loadPresentDeck: false,
      convReadyToRcv: true,
      transferReq: false,
      transferAck: false,
      safetyInterlockOk: true,
      timeoutActive: false,
      activeRobotId: null,
      pendingCommitLpn: null,
      phase: "IDLE",
      phaseTimer: 0,
      detail: "CONV-PLC idle · Ready for AMR roller transfer handshake.",
    },
    charts: {
      integrity: [100],
      completed: [0],
      ghosts: [0],
      modeSwitches: [],
      sampleAccum: 0,
    },
    demo: {
      active: false,
      stepIndex: 0,
      autoPlay: false,
      autoTimer: null,
    },
    copilotFixAction: null,
    kpis: {
      completed: 0,
      ghosts: 0,
      reconciled: 0,
      handoffSamplesMs: [],
      totalHandoffs: 0,
      failedHandoffs: 0,
    },
    robots: [],
  };

  function createRobot(cfg) {
    const dockPos = STATIONS[cfg.dock];
    return {
      id: cfg.id,
      color: cfg.color,
      dock: cfg.dock,
      x: dockPos.x,
      y: dockPos.y,
      angle: -90,
      battery: cfg.battery,
      charging: true,
      state: "IDLE",
      mission: null,
      destKey: null,
      waypoints: [],
      pathBlocked: false,
      plcWaitTimer: 0,
      plcWaitCallback: null,
      physicalLoad: null,
      fleetLoadId: null,
      persistentLedgerId: null,
      wmsLocation: "DOCK",
      desync: false,
      fault: null,
      acks: { pick: false, transit: false, drop: false },
      heldZones: new Set(),
      yieldingZone: null,
      handoffStartTs: null,
    };
  }

  const el = {
    btnModeA: document.getElementById("btn-mode-a"),
    btnModeB: document.getElementById("btn-mode-b"),
    btnSensorEye: document.getElementById("btn-sensor-eye"),
    btnSensorRfid: document.getElementById("btn-sensor-rfid"),
    statusPill: document.getElementById("global-status-pill"),
    statusText: document.getElementById("global-status-text"),

    btnStartDemo: document.getElementById("btn-start-demo"),
    demoBanner: document.getElementById("demo-banner"),
    demoStepBadge: document.getElementById("demo-step-badge"),
    demoStepTitle: document.getElementById("demo-step-title"),
    demoStepDesc: document.getElementById("demo-step-desc"),
    btnDemoNext: document.getElementById("btn-demo-next"),
    btnDemoAuto: document.getElementById("btn-demo-auto"),
    btnDemoExit: document.getElementById("btn-demo-exit"),

    kpiCompleted: document.getElementById("kpi-completed"),
    kpiGhosts: document.getElementById("kpi-ghosts"),
    kpiReconciled: document.getElementById("kpi-reconciled"),
    kpiIntegrity: document.getElementById("kpi-integrity"),
    kpiHandoff: document.getElementById("kpi-handoff"),
    kpiUtil: document.getElementById("kpi-util"),

    fleetCards: document.getElementById("fleet-cards"),
    zoneAPill: document.getElementById("zone-a-pill"),
    zoneBPill: document.getElementById("zone-b-pill"),
    obstacleCount: document.getElementById("obstacle-count"),
    zoneABox: document.getElementById("zone-a-box"),
    zoneASub: document.getElementById("zone-a-sub"),
    zoneBBox: document.getElementById("zone-b-box"),
    zoneBSub: document.getElementById("zone-b-sub"),

    hudSelected: document.getElementById("hud-selected"),
    hudBattery: document.getElementById("hud-battery"),
    hudPos: document.getElementById("hud-pos"),
    hudMission: document.getElementById("hud-mission"),
    floorBannerSub: document.getElementById("floor-banner-sub"),
    astarPathsLayer: document.getElementById("astar-paths-layer"),
    obstacleNodesLayer: document.getElementById("obstacle-nodes-layer"),
    selectedRoutePath: document.getElementById("selected-route-path"),
    amrLayer: document.getElementById("amr-layer"),
    stnConveyorSub: document.getElementById("stn-conveyor-sub"),

    lblPhysAmr: document.getElementById("lbl-phys-amr"),
    cardPhysical: document.getElementById("card-physical"),
    chipPhysical: document.getElementById("chip-physical"),
    valPhysical: document.getElementById("val-physical"),
    metaPhysical: document.getElementById("meta-physical"),

    cardFleet: document.getElementById("card-fleet"),
    chipFleet: document.getElementById("chip-fleet"),
    valFleet: document.getElementById("val-fleet"),
    metaFleet: document.getElementById("meta-fleet"),

    cardWms: document.getElementById("card-wms"),
    chipWms: document.getElementById("chip-wms"),
    valWms: document.getElementById("val-wms"),
    metaWms: document.getElementById("meta-wms"),

    btnPlay: document.getElementById("btn-play"),
    btnDemoWave: document.getElementById("btn-demo-wave"),
    btnStressTest: document.getElementById("btn-stress-test"),
    btnReset: document.getElementById("btn-reset"),
    speedLabel: document.getElementById("speed-label"),
    btnDropForklift: document.getElementById("btn-drop-forklift"),
    btnClearObstacles: document.getElementById("btn-clear-obstacles"),
    faultTargetLabel: document.getElementById("fault-target-label"),
    btnFaultEstop: document.getElementById("btn-fault-estop"),
    btnFaultWifi: document.getElementById("btn-fault-wifi"),
    btnFaultAbort: document.getElementById("btn-fault-abort"),
    btnFaultPlc: document.getElementById("btn-fault-plc"),
    btnDrainBat: document.getElementById("btn-drain-bat"),
    btnRecover: document.getElementById("btn-recover"),

    plcStatusBadge: document.getElementById("plc-status-badge"),
    btnPlcRestore: document.getElementById("btn-plc-restore"),
    plcDetailText: document.getElementById("plc-detail-text"),
    ledAmrInPos: document.getElementById("led-amr-in-pos"),
    ledLoadDeck: document.getElementById("led-load-deck"),
    ledConvReady: document.getElementById("led-conv-ready"),
    ledTransferReq: document.getElementById("led-transfer-req"),
    ledTransferAck: document.getElementById("led-transfer-ack"),
    ledSafetyOk: document.getElementById("led-safety-ok"),

    dispatchForm: document.getElementById("dispatch-form"),
    dispOrigin: document.getElementById("disp-origin"),
    dispDest: document.getElementById("disp-dest"),
    dispLpn: document.getElementById("disp-lpn"),
    btnGenLpn: document.getElementById("btn-gen-lpn"),
    dispPriority: document.getElementById("disp-priority"),
    dispRobot: document.getElementById("disp-robot"),
    queueCountLabel: document.getElementById("queue-count-label"),
    missionQueueList: document.getElementById("mission-queue-list"),

    copilotStatus: document.getElementById("copilot-status"),
    copilotFindings: document.getElementById("copilot-findings"),
    btnCopilotFix: document.getElementById("btn-copilot-fix"),
    copilotForm: document.getElementById("copilot-form"),
    copilotInput: document.getElementById("copilot-input"),
    copilotFeedback: document.getElementById("copilot-feedback"),

    chartIntegrity: document.getElementById("chart-integrity"),
    chartThroughput: document.getElementById("chart-throughput"),
    chartIntegrityVal: document.getElementById("chart-integrity-val"),

    reconCount: document.getElementById("recon-count"),
    reconList: document.getElementById("recon-list"),
    jsonAmrLabel: document.getElementById("json-amr-label"),
    packetSeq: document.getElementById("packet-seq"),
    vdaJson: document.getElementById("vda-json"),
    eventLog: document.getElementById("event-log"),

    btnExportJson: document.getElementById("btn-export-json"),
    btnCopySummary: document.getElementById("btn-copy-summary"),
    toast: document.getElementById("toast"),

    btnOpenNotes: document.getElementById("btn-open-notes"),
    btnCloseNotes: document.getElementById("btn-close-notes"),
    notesDrawer: document.getElementById("notes-drawer"),
    drawerBackdrop: document.getElementById("drawer-backdrop"),
  };

  function nowStamp() {
    return new Date().toTimeString().slice(0, 8);
  }

  let toastTimer = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.toast.hidden = true; }, 2800);
  }

  function getSelectedRobot() {
    return sim.robots.find((r) => r.id === sim.selectedAmrId) || sim.robots[0];
  }

  function getIntegrityPct() {
    const total = Math.max(1, sim.kpis.totalHandoffs);
    const openGhosts = sim.exceptions.filter((e) => !e.resolved).length;
    if (sim.kpis.totalHandoffs === 0 && openGhosts === 0) return 100;
    return Math.max(0, Math.min(100, Math.round(((total - openGhosts) / total) * 100)));
  }

  function addLog(level, category, msg) {
    sim.logs.unshift({ time: nowStamp(), level, category, msg });
    if (sim.logs.length > 90) sim.logs.pop();
    renderLogs();
  }

  function renderLogs() {
    const filtered = sim.logFilter === "all"
      ? sim.logs
      : sim.logs.filter((l) => l.category === sim.logFilter);

    el.eventLog.innerHTML = filtered
      .slice(0, 45)
      .map((l) =>
        '<div class="log-entry ' + l.level + '">' +
          '<div class="log-meta"><span>[' + l.time + '] · ' + l.category.toUpperCase() + '</span><span>' + l.level.toUpperCase() + '</span></div>' +
          '<div class="log-msg">' + l.msg + '</div>' +
        '</div>'
      )
      .join("");
  }

  function highlightJson(obj) {
    const str = JSON.stringify(obj, null, 2);
    return str.replace(
      /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
      (match) => {
        let cls = "json-num";
        if (/^"/.test(match)) {
          cls = /:$/.test(match) ? "json-key" : "json-str";
        } else if (/true|false/.test(match)) {
          cls = "json-bool";
        } else if (/null/.test(match)) {
          cls = "json-null";
        }
        return '<span class="' + cls + '">' + match + "</span>";
      }
    );
  }

  function buildVdaPacket(robot) {
    const xMeters = Number((robot.x / 18).toFixed(2));
    const yMeters = Number(((460 - robot.y) / 18).toFixed(2));
    const errors = [];
    if (robot.desync) {
      errors.push({
        errorType: "LOAD_STATE_DESYNC",
        errorLevel: "FATAL",
        errorDescription: "Deck photo-eye TRUE (" + robot.physicalLoad + ") while Fleet loadId is NULL.",
      });
    }
    if (robot.pathBlocked) {
      errors.push({
        errorType: "PATH_BLOCKED",
        errorLevel: "WARNING",
        errorDescription: "A* router found no unblocked aisle path to " + (robot.destKey || "destination") + ".",
      });
    }
    if (robot.fault) {
      errors.push({
        errorType: robot.fault,
        errorLevel: "WARNING",
        errorDescription: robot.fault === "PLC_TIMEOUT"
          ? "CONV-PLC TRANSFER_ACK / SAFETY_INTERLOCK_OK timeout."
          : "Controller halted in MANUAL recovery state.",
      });
    }

    const pkt = {
      headerId: sim.seq++,
      timestamp: new Date().toISOString(),
      version: "2.0.0",
      manufacturer: "ACpatstat-Robotics",
      serialNumber: robot.id,
      architectureMode: sim.mode === "persistent" ? "PERSISTENT_VDA5050_LEDGER" : "STATELESS_MISSION_SCOPED",
      sensorStack: sim.sensor === "rfid_barcode" ? "PHOTO_EYE+RFID_BARCODE" : "PHOTO_EYE_ONLY",
      orderId: robot.mission ? robot.mission.id : "",
      operatingMode: robot.fault ? "MANUAL" : "AUTOMATIC",
      batteryState: { batteryCharge: Math.round(robot.battery), charging: robot.charging },
      agvPosition: { x: xMeters, y: yMeters, theta: Number(((robot.angle * Math.PI) / 180).toFixed(2)), mapId: "FLOOR-01" },
      trafficZonesHeld: Array.from(robot.heldZones),
      astarWaypointsRemaining: robot.waypoints.length,
      loads: robot.fleetLoadId
        ? [{ loadId: robot.fleetLoadId, loadType: "EURO_PALLET", loadPosition: "DECK_01", verifiedBy: sim.sensor === "rfid_barcode" ? "RFID_SCAN" : "LEDGER" }]
        : [],
      plcHandshake: {
        phase: sim.plc.phase,
        safetyInterlockOk: sim.plc.safetyInterlockOk,
        pendingCommitLpn: sim.plc.pendingCommitLpn,
      },
      customSensorTelemetry: {
        photoEyeOccupied: Boolean(robot.physicalLoad),
        rfidTagRead: sim.sensor === "rfid_barcode" ? robot.physicalLoad : "NOT_EQUIPPED",
        persistentVehicleAssetId: sim.mode === "persistent" ? robot.persistentLedgerId : "DISABLED",
      },
      errors: errors,
    };
    sim.packetHistory.push(pkt);
    if (sim.packetHistory.length > 25) sim.packetHistory.shift();
    return pkt;
  }

  // === DYNAMIC A* PATHFINDING & OBSTACLES ===
  function buildPath(fromX, fromY, destKey) {
    if (!STATIONS[destKey]) return [];
    if (PF && typeof PF.findPathFromCoords === "function") {
      const nodes = PF.findPathFromCoords(fromX, fromY, destKey, sim.blockedNodes);
      if (!nodes) return null;
      const pts = nodes.map((n) => ({ x: n.x, y: n.y, id: n.id }));
      if (pts.length > 1 && Math.hypot(pts[0].x - fromX, pts[0].y - fromY) < 16) {
        pts.shift();
      }
      return pts;
    }
    const dest = STATIONS[destKey];
    return [{ x: dest.x, y: dest.y, id: destKey }];
  }

  function assignRoute(robot, destKey) {
    robot.destKey = destKey;
    const pts = buildPath(robot.x, robot.y, destKey);
    if (pts === null) {
      robot.waypoints = [];
      if (!robot.pathBlocked) {
        robot.pathBlocked = true;
        addLog("error", "zone", "[" + robot.id + " PATH_BLOCKED] All A* routes to " + destKey + " are blocked by floor obstacles! Clear an obstacle to resume.");
      }
      return false;
    }
    const wasBlocked = robot.pathBlocked;
    robot.pathBlocked = false;
    robot.waypoints = pts;
    if (wasBlocked) {
      addLog("ok", "zone", "[" + robot.id + " A* RESUMED] Unblocked A* path computed to " + destKey + " (" + pts.length + " nodes).");
    }
    return true;
  }

  function rerouteAllRobots(triggerLabel) {
    let reroutedCount = 0;
    let blockedCount = 0;
    for (const r of sim.robots) {
      if (!r.destKey || r.state === "IDLE" || r.state === "CHARGING" || r.fault) continue;
      const ok = assignRoute(r, r.destKey);
      if (ok) {
        reroutedCount += 1;
        const usesBypass = r.waypoints.some((w) => Math.abs(w.y - 270) < 5);
        if (usesBypass && triggerLabel) {
          addLog("info", "zone", "[" + r.id + " A* DETOUR] Rerouted around " + triggerLabel + " via mid-bypass aisle -> " + r.destKey + ".");
        }
      } else {
        blockedCount += 1;
      }
    }
    if (blockedCount > 0) {
      showToast(blockedCount + " AMR(s) reporting PATH_BLOCKED!");
    } else if (reroutedCount > 0 && triggerLabel) {
      showToast("A* rerouted " + reroutedCount + " AMR(s) around " + triggerLabel);
    }
  }

  function toggleObstacleNode(nodeId) {
    if (!PF || !PF.NODES[nodeId] || !PF.NODES[nodeId].blockable) return;
    if (sim.blockedNodes.has(nodeId)) {
      sim.blockedNodes.delete(nodeId);
      addLog("ok", "zone", "[OBSTACLE CLEARED] Removed blockage at " + PF.NODES[nodeId].label + " (" + nodeId + "). Recomputing A* routes.");
      rerouteAllRobots(null);
    } else {
      sim.blockedNodes.add(nodeId);
      addLog("warn", "zone", "[FORKLIFT BLOCKAGE] Obstacle dropped at " + PF.NODES[nodeId].label + " (" + nodeId + "). Running dynamic A* reroute.");
      rerouteAllRobots(PF.NODES[nodeId].label);
    }
    renderAll();
  }

  function dropNextForkliftBlockage() {
    const nextId = FORKLIFT_DROP_ORDER.find((id) => !sim.blockedNodes.has(id));
    if (!nextId) {
      showToast("All strategic aisle nodes are already blocked!");
      return;
    }
    toggleObstacleNode(nextId);
  }

  function clearAllObstacles() {
    if (sim.blockedNodes.size === 0) {
      showToast("Floor aisles are already clear.");
      return;
    }
    sim.blockedNodes.clear();
    addLog("ok", "zone", "[OBSTACLES CLEARED] All forklift blockages removed. Recomputing shortest A* paths.");
    rerouteAllRobots(null);
    showToast("Cleared all floor obstacles");
    renderAll();
  }

  // === CONVEYOR PLC I/O HANDSHAKE ===
  function resetPlcState(silent) {
    sim.plc.amrInPosition = false;
    sim.plc.loadPresentDeck = false;
    sim.plc.convReadyToRcv = true;
    sim.plc.transferReq = false;
    sim.plc.transferAck = false;
    sim.plc.safetyInterlockOk = true;
    sim.plc.timeoutActive = false;
    sim.plc.activeRobotId = null;
    sim.plc.pendingCommitLpn = null;
    sim.plc.phase = "IDLE";
    sim.plc.phaseTimer = 0;
    sim.plc.detail = "CONV-PLC idle · Ready for AMR roller transfer handshake.";
    if (!silent) {
      for (const r of sim.robots) {
        if (r.fault === "PLC_TIMEOUT") {
          r.fault = null;
          if (sim.mode === "persistent" && r.persistentLedgerId) {
            r.fleetLoadId = r.persistentLedgerId;
            r.desync = false;
            addLog("ok", "sync", "[" + r.id + " 2PC COMMITTED] PLC interlock restored. Atomic PENDING_COMMIT finalized for " + r.persistentLedgerId + ".");
          }
          if (r.mission && r.mission.status === "ACTIVE") {
            r.state = r.physicalLoad ? "TO_DEST" : "TO_ORIGIN";
            if (r.destKey) assignRoute(r, r.destKey);
          } else {
            r.state = "TO_CHARGE";
            assignRoute(r, r.dock);
          }
        }
      }
      addLog("ok", "sync", "[CONV-PLC RESTORED] SAFETY_INTERLOCK_OK & CONV_READY_TO_RCV high. Handshake bus nominal.");
      showToast("Conveyor PLC interlocks restored");
    }
  }

  function startPlcHandshake(robot, onComplete) {
    sim.plc.activeRobotId = robot.id;
    sim.plc.amrInPosition = true;
    sim.plc.loadPresentDeck = Boolean(robot.physicalLoad);
    sim.plc.convReadyToRcv = true;
    sim.plc.transferReq = true;
    sim.plc.transferAck = false;
    sim.plc.safetyInterlockOk = true;
    sim.plc.phase = "TRANSFER_REQ";
    sim.plc.detail = robot.id + " docked at CONV-PLC · TRANSFER_REQ asserted for " + (robot.physicalLoad || (robot.mission && robot.mission.lpn) || "LPN") + "...";
    robot.plcWaitTimer = 1.1;
    robot.plcWaitCallback = onComplete;
    addLog("info", "sync", "[CONV-PLC HANDSHAKE] " + robot.id + " asserted AMR_IN_POSITION + TRANSFER_REQ.");
    renderPlcPanel();
  }

  function setLedClass(node, modeClass) {
    node.className = "plc-led-item" + (modeClass ? " " + modeClass : "");
  }

  function renderPlcPanel() {
    const p = sim.plc;
    setLedClass(el.ledAmrInPos, p.amrInPosition ? "led-on-cyan" : "");
    setLedClass(el.ledLoadDeck, p.loadPresentDeck ? "led-on-warn" : "");
    setLedClass(el.ledConvReady, p.convReadyToRcv ? "led-on-ok" : (p.timeoutActive ? "led-on-err" : ""));
    setLedClass(el.ledTransferReq, p.transferReq ? (p.timeoutActive ? "led-on-warn" : "led-on-cyan") : "");
    setLedClass(el.ledTransferAck, p.transferAck ? "led-on-ok" : (p.timeoutActive ? "led-on-err" : ""));
    setLedClass(el.ledSafetyOk, p.safetyInterlockOk ? "led-on-ok" : "led-on-err");

    el.btnPlcRestore.disabled = !p.timeoutActive;
    el.plcDetailText.textContent = p.detail;

    if (p.timeoutActive) {
      el.plcStatusBadge.className = "sync-chip chip-error";
      el.plcStatusBadge.textContent = p.phase === "PENDING_COMMIT" ? "2PC PENDING_COMMIT" : "TIMEOUT FAULT";
      if (el.stnConveyorSub) el.stnConveyorSub.textContent = p.phase === "PENDING_COMMIT" ? "2PC HOLD" : "PLC TIMEOUT";
    } else if (p.phase === "TRANSFER_REQ" || p.phase === "TRANSFER_ACK") {
      el.plcStatusBadge.className = "sync-chip chip-warn";
      el.plcStatusBadge.textContent = p.phase;
      if (el.stnConveyorSub) el.stnConveyorSub.textContent = "HANDSHAKE...";
    } else {
      el.plcStatusBadge.className = "sync-chip chip-ok";
      el.plcStatusBadge.textContent = "INTERLOCK READY";
      if (el.stnConveyorSub) el.stnConveyorSub.textContent = "INTERLOCK OK";
    }
  }

  // === EXCEPTIONS & RECONCILIATION ===
  function createException(robot, reason) {
    const existing = sim.exceptions.find((e) => e.robotId === robot.id && !e.resolved);
    if (existing) return;
    const exc = {
      id: "EXC-" + String(sim.excCounter++).padStart(3, "0"),
      time: nowStamp(),
      robotId: robot.id,
      physicalLpn: robot.physicalLoad || "UNKNOWN",
      fleetLpn: robot.fleetLoadId,
      reason: reason,
      resolved: false,
    };
    sim.exceptions.unshift(exc);
    sim.kpis.ghosts += 1;
    recordChartSample(false);
    renderExceptions();
  }

  function resolveException(excId, silent) {
    const exc = sim.exceptions.find((e) => e.id === excId);
    if (!exc || exc.resolved) return;
    exc.resolved = true;
    const robot = sim.robots.find((r) => r.id === exc.robotId);
    if (robot) {
      if (robot.physicalLoad) {
        robot.fleetLoadId = robot.physicalLoad;
        robot.persistentLedgerId = robot.physicalLoad;
        robot.wmsLocation = "IN_TRANSIT (" + robot.id + ")";
      }
      robot.desync = false;
      if (robot.fault) {
        robot.fault = null;
        if (robot.state === "FAULTED") {
          robot.state = robot.mission ? "TO_DEST" : "IDLE";
          if (robot.destKey) assignRoute(robot, robot.destKey);
        }
      }
    }
    sim.kpis.reconciled += 1;
    recordChartSample(false);
    if (!silent) {
      addLog("ok", "sync", "[HANDHELD SCAN] Reconciled " + exc.id + " on " + exc.robotId + ": re-bound " + exc.physicalLpn + " into Fleet & WMS ledger.");
      showToast("Reconciled " + exc.physicalLpn + " on " + exc.robotId);
      renderAll();
    }
  }

  function reconcileAllExceptions() {
    const open = sim.exceptions.filter((e) => !e.resolved);
    if (open.length === 0) {
      showToast("No open WMS exceptions to reconcile.");
      return 0;
    }
    open.forEach((e) => resolveException(e.id, true));
    addLog("ok", "sync", "[BATCH RECONCILE] Handheld-scanned & reconciled " + open.length + " open WMS Ghost Load exception(s).");
    showToast("Reconciled " + open.length + " exception(s)");
    renderAll();
    return open.length;
  }

  function renderExceptions() {
    const openCount = sim.exceptions.filter((e) => !e.resolved).length;
    el.reconCount.textContent = openCount + " open";
    if (sim.exceptions.length === 0) {
      el.reconList.innerHTML = '<div class="empty-state">No open WMS exceptions. Switch to Mode A + Photo-Eye Only and run a wave or inject a fault to trigger a Ghost Load!</div>';
      return;
    }
    el.reconList.innerHTML = sim.exceptions
      .slice(0, 12)
      .map((e) =>
        '<div class="recon-card ' + (e.resolved ? "resolved" : "") + '">' +
          '<div class="recon-top">' +
            '<span>' + e.id + ' · ' + e.robotId + '</span>' +
            '<span class="sync-chip ' + (e.resolved ? "chip-ok" : "chip-error") + '">' + (e.resolved ? "RESOLVED" : "OPEN") + '</span>' +
          '</div>' +
          '<div class="recon-desc">' + e.reason + ' (Physical: <strong>' + e.physicalLpn + '</strong> vs Fleet: <strong>' + (e.fleetLpn || "NULL") + '</strong>)</div>' +
          (e.resolved ? "" : '<button class="btn btn-success btn-sm recon-btn" data-exc="' + e.id + '" type="button">Handheld Scan &amp; Reconcile</button>') +
        '</div>'
      )
      .join("");

    el.reconList.querySelectorAll(".recon-btn").forEach((btn) => {
      btn.addEventListener("click", () => resolveException(btn.dataset.exc, false));
    });
  }

  // === MISSIONS & FLEET ASSIGNMENT ===
  function queueMission(opts) {
    if (opts.origin === opts.dest) {
      showToast("Origin and Destination must be different!");
      return;
    }
    const m = {
      id: "MSN-" + (sim.missionCounter++),
      origin: opts.origin,
      dest: opts.dest,
      lpn: (opts.lpn || ("LPN-" + sim.lpnCounter++)).trim().toUpperCase(),
      priority: opts.priority || "NORMAL",
      targetRobot: opts.targetRobot || "AUTO",
      assignedRobot: null,
      status: "PENDING",
      chainedViaBuffer: (opts.origin === "PICK-01" && opts.dest === "DROP-04"),
    };
    if (m.priority === "RUSH") {
      sim.missions.unshift(m);
    } else {
      sim.missions.push(m);
    }
    addLog("info", "sync", "Queued " + m.id + " (" + m.priority + "): " + m.lpn + " " + m.origin + " -> " + m.dest + (m.chainedViaBuffer ? " (chained via BUF-02)" : "") + ".");
    assignPendingMissions();
    renderMissionQueue();
  }

  function assignPendingMissions() {
    const pending = sim.missions.filter((m) => m.status === "PENDING");
    for (const m of pending) {
      const candidates = sim.robots.filter((r) => (r.state === "IDLE" || r.state === "CHARGING") && !r.fault && r.battery > 26);
      if (candidates.length === 0) break;

      let chosen = null;
      if (m.targetRobot !== "AUTO") {
        chosen = candidates.find((r) => r.id === m.targetRobot) || null;
      } else {
        const originPos = STATIONS[m.origin];
        candidates.sort((a, b) => Math.hypot(a.x - originPos.x, a.y - originPos.y) - Math.hypot(b.x - originPos.x, b.y - originPos.y));
        chosen = candidates[0];
      }
      if (!chosen) continue;

      m.status = "ACTIVE";
      m.assignedRobot = chosen.id;
      chosen.mission = m;
      chosen.charging = false;
      chosen.state = "TO_ORIGIN";
      chosen.acks = { pick: false, transit: false, drop: false };
      chosen.handoffStartTs = performance.now();
      assignRoute(chosen, m.origin);
      addLog("info", "sync", chosen.id + " dispatched on " + m.id + " (" + m.lpn + " -> " + m.origin + ").");
    }
  }

  // === TRAFFIC ZONES ===
  function checkZoneAccess(robot, nextX, nextY) {
    for (const [zName, z] of Object.entries(ZONES)) {
      const inside = Math.abs(nextX - z.x) <= z.halfW && Math.abs(nextY - z.y) <= z.halfH;
      if (inside) {
        if (z.owner === robot.id) {
          robot.heldZones.add(zName);
          continue;
        }
        if (!z.owner) {
          z.owner = robot.id;
          z.contender = null;
          robot.heldZones.add(zName);
          robot.yieldingZone = null;
          addLog("info", "zone", "[" + zName + "] Reserved by " + robot.id + (robot.mission && robot.mission.priority === "RUSH" ? " (RUSH priority)" : "") + ".");
          continue;
        }
        if (sim.mode === "persistent") {
          const ownerRobot = sim.robots.find((r) => r.id === z.owner);
          const robotRush = robot.mission && robot.mission.priority === "RUSH";
          const ownerRush = ownerRobot && ownerRobot.mission && ownerRobot.mission.priority === "RUSH";
          if (robot.yieldingZone !== zName) {
            robot.yieldingZone = zName;
            addLog("warn", "zone", "[" + zName + " VDA YIELD] " + robot.id + " yielding cleanly to " + z.owner + (robotRush && !ownerRush ? " (queued RUSH next)" : "") + ".");
          }
          return false;
        } else {
          if (z.contender !== robot.id) {
            z.contender = robot.id;
            addLog("error", "zone", "[" + zName + " CONTENTION] Mode A lacks VDA 5050 zone locks! " + robot.id + " contending with " + z.owner + " — aisle stall.");
          }
          return false;
        }
      } else if (z.owner === robot.id) {
        z.owner = null;
        if (z.contender) z.contender = null;
        robot.heldZones.delete(zName);
      }
    }
    robot.yieldingZone = null;
    return true;
  }

  function releaseAllZones(robot) {
    for (const [zName, z] of Object.entries(ZONES)) {
      if (z.owner === robot.id) {
        z.owner = null;
        z.contender = null;
      }
      if (z.contender === robot.id) z.contender = null;
      robot.heldZones.delete(zName);
    }
    robot.yieldingZone = null;
  }

  // === ARRIVAL & HANDOFF LOGIC ===
  function completeDestinationDrop(robot) {
    const m = robot.mission;
    if (!m) return;
    const elapsedMs = Math.round(Math.max(120, Math.min(2400, (performance.now() - (robot.handoffStartTs || performance.now())) / 8)));
    sim.kpis.handoffSamplesMs.push(elapsedMs);
    if (sim.kpis.handoffSamplesMs.length > 30) sim.kpis.handoffSamplesMs.shift();

    if (robot.desync) {
      m.status = "FAULTED";
      sim.kpis.failedHandoffs += 1;
      robot.physicalLoad = null;
      addLog("error", "fault", "[" + robot.id + " DROP REJECTED] Physical pallet offloaded at " + m.dest + " with loadId=NULL! Open WMS Exception requires Handheld Scan.");
    } else {
      m.status = "COMPLETED";
      sim.kpis.completed += 1;
      robot.acks.drop = true;
      robot.physicalLoad = null;
      robot.fleetLoadId = null;
      robot.persistentLedgerId = null;
      robot.wmsLocation = m.dest;
      addLog("ok", "sync", "[" + robot.id + " DROP CONFIRMED] " + m.lpn + " delivered to " + m.dest + " (" + elapsedMs + " ms handoff). WMS synced.");
    }

    recordChartSample(false);
    robot.mission = null;
    if (robot.battery <= 28) {
      robot.state = "TO_CHARGE";
      assignRoute(robot, robot.dock);
      addLog("warn", "sync", "[" + robot.id + " LOW BATTERY] Battery at " + Math.round(robot.battery) + "%. Auto-routing to " + robot.dock + ".");
    } else {
      robot.state = "IDLE";
      robot.destKey = null;
      assignPendingMissions();
      if (robot.state === "IDLE") {
        robot.state = "TO_CHARGE";
        assignRoute(robot, robot.dock);
      }
    }
    renderAll();
  }

  function handleArrival(robot) {
    if (robot.state === "TO_ORIGIN" && robot.mission) {
      const m = robot.mission;
      const finishPick = () => {
        robot.physicalLoad = m.lpn;
        robot.acks.pick = true;
        robot.acks.transit = true;
        sim.kpis.totalHandoffs += 1;

        if (sim.mode === "persistent" || sim.sensor === "rfid_barcode") {
          robot.fleetLoadId = m.lpn;
          robot.persistentLedgerId = m.lpn;
          robot.wmsLocation = "IN_TRANSIT (" + robot.id + ")";
          addLog("ok", "sync", "[" + robot.id + " PICK] " + m.lpn + " picked at " + m.origin + ". " + (sim.sensor === "rfid_barcode" ? "RFID scan verified LPN" : "VDA 5050 ledger bound") + " + pick_confirmed ACK.");
        } else {
          robot.fleetLoadId = m.lpn;
          robot.wmsLocation = "IN_TRANSIT (" + robot.id + ")";
          addLog("info", "sync", "[" + robot.id + " PICK] " + m.lpn + " picked at " + m.origin + " (Mode A ephemeral mission context).");
        }

        if (m.chainedViaBuffer) {
          robot.state = "HANDOFF_MID";
          assignRoute(robot, "BUF-02");
        } else {
          robot.state = "TO_DEST";
          assignRoute(robot, m.dest);
        }
        renderAll();
      };

      if (m.origin === "CONV-PLC" && !sim.plc.timeoutActive) {
        startPlcHandshake(robot, finishPick);
      } else {
        finishPick();
      }
      return;
    }

    if (robot.state === "HANDOFF_MID" && robot.mission) {
      const m = robot.mission;
      sim.kpis.totalHandoffs += 1;
      if (sim.mode === "stateless") {
        if (sim.sensor === "rfid_barcode") {
          robot.fleetLoadId = robot.physicalLoad;
          sim.kpis.reconciled += 1;
          addLog("ok", "sync", "[" + robot.id + " RFID AUTO-VERIFY] Mode A dropped mission context at BUF-02, but RFID re-scanned " + robot.physicalLoad + " and auto-reconciled!");
        } else {
          robot.fleetLoadId = null;
          robot.desync = true;
          sim.kpis.failedHandoffs += 1;
          createException(robot, "Mission boundary at BUF-02 wiped ephemeral loadId");
          addLog("error", "fault", "[" + robot.id + " GHOST LOAD] Mission-scoped state wiped loadId -> NULL at BUF-02! Physical " + robot.physicalLoad + " still on deck (Photo-Eye only).");
        }
      } else {
        robot.fleetLoadId = robot.persistentLedgerId || robot.physicalLoad;
        addLog("ok", "sync", "[" + robot.id + " VDA 5050 HANDOFF] Persistent ledger carried " + robot.fleetLoadId + " cleanly through BUF-02.");
      }
      robot.state = "TO_DEST";
      assignRoute(robot, m.dest);
      renderAll();
      return;
    }

    if (robot.state === "TO_DEST" && robot.mission) {
      const m = robot.mission;
      if (m.dest === "CONV-PLC" && !sim.plc.timeoutActive) {
        startPlcHandshake(robot, () => completeDestinationDrop(robot));
      } else {
        completeDestinationDrop(robot);
      }
      return;
    }

    if (robot.state === "TO_CHARGE") {
      robot.state = "CHARGING";
      robot.charging = true;
      robot.destKey = null;
      releaseAllZones(robot);
      assignPendingMissions();
      renderAll();
    }
  }

  // === FAULTS & RECOVERY ===
  function injectFault(type, explicitRobotId) {
    const r = explicitRobotId
      ? sim.robots.find((bot) => bot.id === explicitRobotId) || getSelectedRobot()
      : getSelectedRobot();
    if (!r) return;

    if (type === "LOW_BAT") {
      r.battery = 18;
      addLog("warn", "fault", "[" + r.id + "] Battery dropped to 18%. Auto-routing to " + r.dock + ".");
      if (r.state === "IDLE") {
        r.state = "TO_CHARGE";
        assignRoute(r, r.dock);
      }
      renderAll();
      return;
    }

    if (type === "PLC_TIMEOUT") {
      r.fault = "PLC_TIMEOUT";
      r.state = "FAULTED";
      r.plcWaitTimer = 0;
      r.plcWaitCallback = null;

      sim.plc.timeoutActive = true;
      sim.plc.activeRobotId = r.id;
      sim.plc.amrInPosition = true;
      sim.plc.loadPresentDeck = Boolean(r.physicalLoad);
      sim.plc.convReadyToRcv = false;
      sim.plc.transferReq = true;
      sim.plc.transferAck = false;
      sim.plc.safetyInterlockOk = false;

      if (sim.mode === "persistent") {
        const lpn = r.persistentLedgerId || r.physicalLoad || (r.mission && r.mission.lpn) || "LPN-2PC";
        sim.plc.phase = "PENDING_COMMIT";
        sim.plc.pendingCommitLpn = lpn;
        sim.plc.detail = "PLC TIMEOUT on " + r.id + " · Mode B 2PC holding " + lpn + " safely in PENDING_COMMIT until interlock recovery.";
        addLog("warn", "fault", "[" + r.id + " PLC TIMEOUT · 2PC HOLD] TRANSFER_ACK & SAFETY_INTERLOCK_OK dropped. Mode B holding " + lpn + " in PENDING_COMMIT (zero data loss).");
      } else {
        sim.plc.phase = "TIMEOUT_ORPHANED";
        sim.plc.pendingCommitLpn = null;
        sim.plc.detail = "PLC TIMEOUT on " + r.id + " · Mode A stateless transfer dropped TRANSFER_ACK and orphaned loadId!";
        if (!r.physicalLoad) r.physicalLoad = (r.mission && r.mission.lpn) || ("LPN-" + (sim.lpnCounter++));
        r.fleetLoadId = null;
        r.desync = true;
        sim.kpis.totalHandoffs += 1;
        sim.kpis.failedHandoffs += 1;
        createException(r, "CONV-PLC Handshake Timeout orphaned loadId (no 2PC)");
        addLog("error", "fault", "[" + r.id + " PLC TIMEOUT · GHOST LOAD] TRANSFER_ACK dropped in Mode A! Physical " + r.physicalLoad + " orphaned with loadId=NULL.");
      }
      renderAll();
      return;
    }

    r.fault = type;
    r.state = "FAULTED";
    if (r.mission && type === "ABORT") r.mission.status = "FAULTED";

    if (sim.mode === "stateless" && r.physicalLoad) {
      if (sim.sensor === "rfid_barcode") {
        addLog("warn", "fault", "[" + r.id + " " + type + "] Fault triggered. RFID sensor still reads " + r.physicalLoad + " on deck for recovery.");
      } else {
        r.fleetLoadId = null;
        r.desync = true;
        sim.kpis.failedHandoffs += 1;
        createException(r, type + " purged stateless loadId while deck occupied");
        addLog("error", "fault", "[" + r.id + " " + type + "] Stateless controller wiped loadId -> NULL while " + r.physicalLoad + " is still on deck!");
      }
    } else {
      addLog("warn", "fault", "[" + r.id + " " + type + "] Robot halted. " + (sim.mode === "persistent" ? "Persistent ledger preserved " + (r.persistentLedgerId || "empty deck") + "." : "Press Recover AMR to resume."));
    }
    renderAll();
  }

  function recoverRobot(r, silent) {
    if (!r || !r.fault) return;
    const prevFault = r.fault;
    r.fault = null;

    if (prevFault === "PLC_TIMEOUT" && sim.plc.timeoutActive) {
      resetPlcState(true);
    }

    if (r.physicalLoad) {
      if (sim.mode === "persistent") {
        r.fleetLoadId = r.persistentLedgerId || r.physicalLoad;
        r.desync = false;
        if (!silent) addLog("ok", "sync", "[" + r.id + " RECOVERED] VDA 5050 persistent ledger restored " + r.fleetLoadId + " automatically after " + prevFault + ".");
      } else if (sim.sensor === "rfid_barcode") {
        r.fleetLoadId = r.physicalLoad;
        r.desync = false;
        sim.kpis.reconciled += 1;
        if (!silent) addLog("ok", "sync", "[" + r.id + " RFID RECOVERY] RFID re-read " + r.physicalLoad + " on deck and auto-reconciled after " + prevFault + ".");
      } else {
        r.fleetLoadId = null;
        r.desync = true;
        createException(r, "Manual recovery after " + prevFault + " with Photo-Eye only");
        if (!silent) addLog("error", "fault", "[" + r.id + " RECOVERY WIPE] Mode A + Photo-Eye Only cannot verify LPN on recovery — use Handheld Scan in WMS Queue!");
      }
    } else {
      r.desync = false;
      if (!silent) addLog("ok", "sync", "[" + r.id + " RECOVERED] Deck verified clear. Resuming.");
    }

    if (r.mission && r.mission.status === "ACTIVE") {
      r.state = r.physicalLoad ? "TO_DEST" : "TO_ORIGIN";
      if (r.destKey) assignRoute(r, r.destKey);
    } else {
      r.mission = null;
      r.state = "TO_CHARGE";
      assignRoute(r, r.dock);
    }
    if (!silent) renderAll();
  }

  function recoverSelectedAmr() {
    recoverRobot(getSelectedRobot(), false);
  }

  function recoverAllFaulted() {
    if (sim.plc.timeoutActive) resetPlcState(true);
    let count = 0;
    for (const r of sim.robots) {
      if (r.fault) {
        recoverRobot(r, true);
        count += 1;
      }
    }
    if (count > 0) {
      addLog("ok", "sync", "[FLEET RECOVERY] Recovered " + count + " faulted AMR(s).");
      showToast("Recovered " + count + " AMR(s)");
    }
    renderAll();
  }

  function launchDemoWave() {
    const jobs = [
      { origin: "PICK-01", dest: "DROP-04", lpn: "LPN-" + (sim.lpnCounter++), priority: "RUSH", targetRobot: "AMR-07" },
      { origin: "PICK-01", dest: "CONV-PLC", lpn: "LPN-" + (sim.lpnCounter++), priority: "NORMAL", targetRobot: "AMR-12" },
      { origin: "BUF-02", dest: "DROP-04", lpn: "LPN-" + (sim.lpnCounter++), priority: "NORMAL", targetRobot: "AMR-19" },
    ];
    jobs.forEach((j) => queueMission(j));
    sim.playing = true;
    renderAll();
  }

  function launchStressTest() {
    const jobs = [
      { origin: "PICK-01", dest: "DROP-04", lpn: "LPN-" + (sim.lpnCounter++), priority: "RUSH", targetRobot: "AUTO" },
      { origin: "PICK-01", dest: "CONV-PLC", lpn: "LPN-" + (sim.lpnCounter++), priority: "NORMAL", targetRobot: "AUTO" },
      { origin: "BUF-02", dest: "DROP-04", lpn: "LPN-" + (sim.lpnCounter++), priority: "RUSH", targetRobot: "AUTO" },
      { origin: "CONV-PLC", dest: "DROP-04", lpn: "LPN-" + (sim.lpnCounter++), priority: "NORMAL", targetRobot: "AUTO" },
      { origin: "PICK-01", dest: "DROP-04", lpn: "LPN-" + (sim.lpnCounter++), priority: "NORMAL", targetRobot: "AUTO" },
      { origin: "BUF-02", dest: "CONV-PLC", lpn: "LPN-" + (sim.lpnCounter++), priority: "RUSH", targetRobot: "AUTO" },
    ];
    jobs.forEach((j) => queueMission(j));
    sim.playing = true;
    addLog("warn", "sync", "[STRESS TEST] Queued 6 concurrent RUSH/NORMAL jobs across PICK-01, BUF-02, CONV-PLC & DROP-04.");
    showToast("Stress Test: +6 jobs queued");
    renderAll();
  }

  function setMode(newMode) {
    if (sim.mode === newMode) return;
    sim.mode = newMode;
    recordChartSample(true);
    if (newMode === "persistent") {
      addLog("ok", "sync", "Switched to Mode B: Persistent Ledger + VDA 5050 Zone Reservations & 2PC PLC.");
    } else {
      addLog("warn", "sync", "Switched to Mode A: Stateless / Mission-Scoped (drift & zone contention enabled).");
    }
    renderAll();
  }

  function setSensor(newSensor) {
    if (sim.sensor === newSensor) return;
    sim.sensor = newSensor;
    if (newSensor === "rfid_barcode") {
      addLog("ok", "sync", "Sensor stack set to Photo-Eye + RFID/Barcode (automatic LPN verification enabled).");
    } else {
      addLog("warn", "sync", "Sensor stack set to Photo-Eye Only (occupied boolean without LPN re-read).");
    }
    renderAll();
  }

  function setSpeed(val) {
    sim.speed = val;
    el.speedLabel.textContent = (Number.isInteger(val) ? val.toFixed(1) : String(val)) + "x";
    document.querySelectorAll(".speed-btn").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.speed) === val);
    });
  }

  function resetAll(silent) {
    stopDemoWalkthrough(true);
    sim.playing = false;
    sim.missions = [];
    sim.exceptions = [];
    sim.packetHistory = [];
    sim.blockedNodes.clear();
    sim.kpis = { completed: 0, ghosts: 0, reconciled: 0, handoffSamplesMs: [], totalHandoffs: 0, failedHandoffs: 0 };
    sim.charts = { integrity: [100], completed: [0], ghosts: [0], modeSwitches: [], sampleAccum: 0 };
    Object.values(ZONES).forEach((z) => { z.owner = null; z.contender = null; });
    sim.robots = AMR_CONFIGS.map(createRobot);
    resetPlcState(true);
    if (!silent) {
      addLog("info", "sync", "Fleet reset (3 AMRs at Charge Bays, aisles clear, PLC nominal).");
    }
    renderAll();
  }

  // === LIVE SVG TELEMETRY CHARTS ===
  function recordChartSample(isModeSwitch) {
    const c = sim.charts;
    c.integrity.push(getIntegrityPct());
    c.completed.push(sim.kpis.completed);
    c.ghosts.push(sim.kpis.ghosts);
    if (isModeSwitch) {
      c.modeSwitches.push({ index: c.integrity.length - 1, mode: sim.mode });
    }
    if (c.integrity.length > 40) {
      c.integrity.shift();
      c.completed.shift();
      c.ghosts.shift();
      c.modeSwitches = c.modeSwitches
        .map((m) => ({ index: m.index - 1, mode: m.mode }))
        .filter((m) => m.index >= 0);
    }
    renderCharts();
  }

  function renderCharts() {
    if (!CHARTS) return;
    const pct = getIntegrityPct();
    el.chartIntegrityVal.textContent = "Integrity: " + pct + "%";
    CHARTS.renderIntegrityChart(el.chartIntegrity, sim.charts.integrity, sim.charts.modeSwitches);
    CHARTS.renderThroughputChart(el.chartThroughput, sim.charts.completed, sim.charts.ghosts);
  }

  // === AI FLEET COPILOT ===
  function renderCopilot() {
    if (!COPILOT) return;
    const snapshot = {
      mode: sim.mode,
      sensor: sim.sensor,
      exceptions: sim.exceptions,
      robots: sim.robots,
      plcTimeoutActive: sim.plc.timeoutActive,
      integrityPct: getIntegrityPct(),
    };
    const analysis = COPILOT.analyzeFleet(snapshot);
    const hasError = analysis.findings.some((f) => f.severity === "error");
    const hasWarn = analysis.findings.some((f) => f.severity === "warn");

    el.copilotStatus.className = "sync-chip " + (hasError ? "chip-error" : hasWarn ? "chip-warn" : "chip-ok");
    el.copilotStatus.textContent = hasError ? "ACTION NEEDED" : hasWarn ? "ADVISORY" : "NOMINAL";

    el.copilotFindings.innerHTML = analysis.findings
      .map((f) => '<div class="copilot-finding sev-' + f.severity + '">' + f.text + '</div>')
      .join("");

    if (analysis.recommendedFix) {
      sim.copilotFixAction = analysis.recommendedFix.action;
      el.btnCopilotFix.textContent = "Apply Recommended Fix: " + analysis.recommendedFix.label;
      el.btnCopilotFix.hidden = false;
    } else {
      sim.copilotFixAction = null;
      el.btnCopilotFix.hidden = true;
    }
  }

  function applyCopilotFix() {
    const act = sim.copilotFixAction;
    if (!act) return;
    if (act === "FIX_PLC_AND_VDA") {
      setMode("persistent");
      resetPlcState(false);
      recoverAllFaulted();
    } else if (act === "FIX_HARDEN_AND_RECONCILE") {
      setMode("persistent");
      setSensor("rfid_barcode");
      reconcileAllExceptions();
      recoverAllFaulted();
    } else if (act === "CLEAR_OBSTACLES") {
      clearAllObstacles();
    } else if (act === "RECOVER_ALL") {
      recoverAllFaulted();
    } else if (act === "HARDEN_FLEET") {
      setMode("persistent");
      setSensor("rfid_barcode");
      showToast("Fleet hardened: Mode B (VDA 5050) + RFID enabled");
    }
    el.copilotFeedback.className = "copilot-feedback mono";
    el.copilotFeedback.textContent = "Applied fix: " + act;
    renderAll();
  }

  function runCopilotCommand(rawText) {
    if (!COPILOT) return;
    const cmd = COPILOT.parseCommand(rawText);
    el.copilotFeedback.className = "copilot-feedback mono";

    switch (cmd.type) {
      case "DISPATCH":
        queueMission({
          origin: cmd.origin,
          dest: cmd.dest,
          lpn: cmd.lpn || ("LPN-" + (sim.lpnCounter++)),
          priority: cmd.priority,
          targetRobot: cmd.targetRobot,
        });
        sim.playing = true;
        el.copilotFeedback.textContent = "Dispatched " + cmd.priority + " mission " + cmd.origin + " -> " + cmd.dest + (cmd.lpn ? " (" + cmd.lpn + ")" : "") + ".";
        renderAll();
        break;
      case "FAULT":
        injectFault(cmd.fault, cmd.robotId);
        el.copilotFeedback.textContent = "Injected " + cmd.fault + " on " + (cmd.robotId || sim.selectedAmrId) + ".";
        break;
      case "BLOCK_AISLE":
        dropNextForkliftBlockage();
        el.copilotFeedback.textContent = "Dropped forklift blockage & triggered A* rerouting.";
        break;
      case "CLEAR_OBSTACLES":
        clearAllObstacles();
        el.copilotFeedback.textContent = "Cleared all aisle obstacles.";
        break;
      case "RECONCILE_ALL": {
        const n = reconcileAllExceptions();
        el.copilotFeedback.textContent = n > 0 ? "Reconciled " + n + " open WMS exception(s)." : "No open exceptions to reconcile.";
        break;
      }
      case "SET_MODE":
        setMode(cmd.mode);
        el.copilotFeedback.textContent = "Switched architecture to " + (cmd.mode === "persistent" ? "Mode B (VDA 5050)" : "Mode A (Stateless)") + ".";
        break;
      case "SET_SENSOR":
        setSensor(cmd.sensor);
        el.copilotFeedback.textContent = "Switched sensor stack to " + (cmd.sensor === "rfid_barcode" ? "Photo-Eye + RFID" : "Photo-Eye Only") + ".";
        break;
      case "STRESS_TEST":
        launchStressTest();
        el.copilotFeedback.textContent = "Launched 6-job stress test.";
        break;
      case "START_DEMO":
        startDemoWalkthrough();
        el.copilotFeedback.textContent = "Started 4-Stage Guided Demo Walkthrough.";
        break;
      case "PAUSE":
        sim.playing = false;
        el.copilotFeedback.textContent = "Paused simulation.";
        renderAll();
        break;
      case "PLAY":
        sim.playing = true;
        assignPendingMissions();
        el.copilotFeedback.textContent = "Resumed simulation.";
        renderAll();
        break;
      case "RESET":
        resetAll(false);
        el.copilotFeedback.textContent = "Reset fleet & telemetry.";
        break;
      default:
        el.copilotFeedback.className = "copilot-feedback mono err";
        el.copilotFeedback.textContent = cmd.message || "Unrecognized command.";
        break;
    }
  }

  // === 4-STAGE GUIDED DEMO WALKTHROUGH ===
  function executeDemoStage(idx) {
    sim.demo.stepIndex = idx;
    const step = DEMO_STEPS[idx];
    el.demoStepBadge.textContent = "STEP " + (idx + 1) + " / " + DEMO_STEPS.length;
    el.demoStepTitle.textContent = step.title;
    el.demoStepDesc.textContent = step.desc;
    el.btnDemoNext.textContent = idx === DEMO_STEPS.length - 1 ? "Restart Stage 1" : "Next Step ->";

    if (idx === 0) {
      sim.blockedNodes.clear();
      resetPlcState(true);
      setMode("stateless");
      setSensor("photo_eye");
      setSpeed(2);
      launchDemoWave();
    } else if (idx === 1) {
      if (!sim.blockedNodes.has("N_ZA")) toggleObstacleNode("N_ZA");
      sim.playing = true;
    } else if (idx === 2) {
      injectFault("PLC_TIMEOUT", "AMR-12");
    } else if (idx === 3) {
      setMode("persistent");
      setSensor("rfid_barcode");
      resetPlcState(false);
      clearAllObstacles();
      reconcileAllExceptions();
      recoverAllFaulted();
      launchDemoWave();
    }
    renderAll();
  }

  function startDemoWalkthrough() {
    sim.demo.active = true;
    el.demoBanner.hidden = false;
    executeDemoStage(0);
  }

  function toggleDemoAutoPlay() {
    sim.demo.autoPlay = !sim.demo.autoPlay;
    el.btnDemoAuto.textContent = "Auto-Play: " + (sim.demo.autoPlay ? "ON" : "OFF");
    clearInterval(sim.demo.autoTimer);
    if (sim.demo.autoPlay) {
      sim.demo.autoTimer = setInterval(() => {
        if (!sim.demo.active) {
          clearInterval(sim.demo.autoTimer);
          return;
        }
        const nextIdx = (sim.demo.stepIndex + 1) % DEMO_STEPS.length;
        executeDemoStage(nextIdx);
      }, 6500);
    }
  }

  function stopDemoWalkthrough(silent) {
    sim.demo.active = false;
    sim.demo.autoPlay = false;
    clearInterval(sim.demo.autoTimer);
    el.btnDemoAuto.textContent = "Auto-Play: OFF";
    el.demoBanner.hidden = true;
    if (!silent) showToast("Exited Demo Walkthrough");
  }

  // === SVG RENDERING (A* PATHS, OBSTACLES, ROBOTS, ZONES) ===
  function renderObstacleNodesSvg() {
    if (!PF || !el.obstacleNodesLayer) return;
    el.obstacleCount.textContent = "OBSTACLES: " + sim.blockedNodes.size;
    el.obstacleCount.className = "zone-pill " + (sim.blockedNodes.size > 0 ? "zone-busy" : "zone-free");

    const parts = [];
    for (const n of Object.values(PF.NODES)) {
      if (!n.blockable) continue;
      const blocked = sim.blockedNodes.has(n.id);
      if (blocked) {
        parts.push(
          '<g class="obstacle-node" data-node="' + n.id + '" transform="translate(' + n.x + ',' + n.y + ')">' +
            '<title>Click to clear obstacle at ' + n.label + '</title>' +
            '<rect x="-22" y="-15" width="44" height="30" rx="5" fill="#7f1d1d" stroke="#f43f5e" stroke-width="2" />' +
            '<path d="M -14 -8 L 14 8 M 14 -8 L -14 8" stroke="#fca5a5" stroke-width="1.8" opacity="0.7" />' +
            '<rect x="-18" y="-7" width="36" height="14" rx="3" fill="#0f172a" fill-opacity="0.88" />' +
            '<text x="0" y="3" text-anchor="middle" fill="#fda4af" font-family="monospace" font-size="7.5" font-weight="700">BLOCKED</text>' +
          '</g>'
        );
      } else {
        parts.push(
          '<g class="obstacle-node" data-node="' + n.id + '" transform="translate(' + n.x + ',' + n.y + ')">' +
            '<title>Click to drop forklift blockage at ' + n.label + '</title>' +
            '<circle class="obs-ring" r="9" fill="#0f1726" fill-opacity="0.85" stroke="#334a6e" stroke-width="1.4" />' +
            '<circle r="3" fill="#475569" />' +
          '</g>'
        );
      }
    }
    el.obstacleNodesLayer.innerHTML = parts.join("");
    el.obstacleNodesLayer.querySelectorAll(".obstacle-node").forEach((g) => {
      g.addEventListener("click", (ev) => {
        ev.stopPropagation();
        toggleObstacleNode(g.getAttribute("data-node"));
      });
    });
  }

  function renderAstarPathsSvg() {
    if (!el.astarPathsLayer) return;
    const lines = [];
    for (const r of sim.robots) {
      if (r.waypoints.length === 0 || r.fault) continue;
      const isSelected = r.id === sim.selectedAmrId;
      const pts = [r.x.toFixed(1) + "," + r.y.toFixed(1)]
        .concat(r.waypoints.map((w) => w.x.toFixed(1) + "," + w.y.toFixed(1)))
        .join(" ");
      lines.push(
        '<polyline points="' + pts + '" fill="none" stroke="' + r.color + '" stroke-width="' + (isSelected ? "3.2" : "2") + '" stroke-dasharray="6 4" opacity="' + (isSelected ? "0.9" : "0.45") + '" stroke-linejoin="round" />'
      );
    }
    el.astarPathsLayer.innerHTML = lines.join("");
  }

  function renderRobotsSvg() {
    const html = sim.robots
      .map((r) => {
        const isSel = r.id === sim.selectedAmrId;
        const badgeText = r.pathBlocked
          ? "PATH_BLOCKED"
          : r.fault
            ? r.fault
            : r.desync
              ? "GHOST LOAD"
              : r.physicalLoad
                ? r.physicalLoad
                : r.charging
                  ? "CHARGING"
                  : r.state;
        const badgeFill = (r.desync || r.fault || r.pathBlocked)
          ? "#881337"
          : r.physicalLoad
            ? "#064e3b"
            : "#0f172a";
        const badgeStroke = (r.desync || r.fault || r.pathBlocked)
          ? "#f43f5e"
          : r.physicalLoad
            ? "#10b981"
            : r.color;

        return (
          '<g class="amr-svg" data-id="' + r.id + '" transform="translate(' + r.x.toFixed(1) + ',' + r.y.toFixed(1) + ')" style="cursor:pointer;">' +
            (isSel ? '<circle r="30" fill="none" stroke="' + r.color + '" stroke-width="2" stroke-dasharray="4 3" filter="url(#glow-sel)" />' : "") +
            '<g transform="rotate(' + r.angle.toFixed(1) + ')">' +
              '<rect x="-21" y="-15" width="42" height="30" rx="6" fill="#172338" stroke="' + r.color + '" stroke-width="' + (isSel ? "2.8" : "2") + '" />' +
              '<rect x="-15" y="-10" width="30" height="20" rx="3" fill="#0d1522" stroke="#2c3e5e" />' +
              '<polygon points="15,-4 20,0 15,4" fill="' + r.color + '" />' +
              (r.physicalLoad
                ? '<rect x="-11" y="-8" width="22" height="16" rx="2" fill="' + (r.desync ? "#f43f5e" : "#10b981") + '" fill-opacity="0.88" stroke="#ffffff" stroke-width="1" />'
                : "") +
            '</g>' +
            '<rect x="-38" y="-42" width="76" height="18" rx="4" fill="' + badgeFill + '" stroke="' + badgeStroke + '" stroke-width="1.2" />' +
            '<text x="0" y="-30" text-anchor="middle" fill="#f8fafc" font-family="monospace" font-size="8.5" font-weight="700">' + badgeText + '</text>' +
            '<text x="0" y="30" text-anchor="middle" fill="' + r.color + '" font-family="monospace" font-size="9.5" font-weight="700">' + r.id + '</text>' +
          '</g>'
        );
      })
      .join("");

    el.amrLayer.innerHTML = html;
    el.amrLayer.querySelectorAll(".amr-svg").forEach((g) => {
      g.addEventListener("click", () => {
        sim.selectedAmrId = g.getAttribute("data-id");
        renderAll();
      });
    });

    renderAstarPathsSvg();

    const sel = getSelectedRobot();
    if (sel && sel.waypoints.length > 0 && !sel.fault) {
      const d = ["M " + sel.x.toFixed(1) + " " + sel.y.toFixed(1)]
        .concat(sel.waypoints.map((p) => "L " + p.x.toFixed(1) + " " + p.y.toFixed(1)))
        .join(" ");
      el.selectedRoutePath.setAttribute("d", d);
      el.selectedRoutePath.setAttribute("stroke", sel.color);
    } else {
      el.selectedRoutePath.setAttribute("d", "");
    }
  }

  function renderZones() {
    const updateZone = (name, pillEl, boxEl, subEl) => {
      const z = ZONES[name];
      if (z.contender) {
        pillEl.className = "zone-pill zone-conflict";
        pillEl.textContent = name + ": CONTENTION (" + z.owner + " vs " + z.contender + ")";
        boxEl.setAttribute("fill", "#f43f5e");
        boxEl.setAttribute("stroke", "#f43f5e");
        subEl.textContent = "CONFLICT";
      } else if (z.owner) {
        pillEl.className = "zone-pill zone-busy";
        pillEl.textContent = name + ": " + z.owner;
        boxEl.setAttribute("fill", "#f59e0b");
        boxEl.setAttribute("stroke", "#f59e0b");
        subEl.textContent = z.owner;
      } else {
        pillEl.className = "zone-pill zone-free";
        pillEl.textContent = name + ": FREE";
        boxEl.setAttribute("fill", "#10b981");
        boxEl.setAttribute("stroke", "#10b981");
        subEl.textContent = "FREE";
      }
    };
    updateZone("ZONE-A", el.zoneAPill, el.zoneABox, el.zoneASub);
    updateZone("ZONE-B", el.zoneBPill, el.zoneBBox, el.zoneBSub);
  }

  function renderKpis() {
    el.kpiCompleted.textContent = String(sim.kpis.completed);
    el.kpiGhosts.textContent = String(sim.kpis.ghosts);
    el.kpiReconciled.textContent = String(sim.kpis.reconciled);

    el.kpiIntegrity.textContent = getIntegrityPct() + "%";

    const samples = sim.kpis.handoffSamplesMs;
    const avgMs = samples.length ? Math.round(samples.reduce((a, b) => a + b, 0) / samples.length) : 0;
    el.kpiHandoff.textContent = avgMs + " ms";

    const activeCount = sim.robots.filter((r) => r.mission !== null).length;
    el.kpiUtil.textContent = Math.round((activeCount / sim.robots.length) * 100) + "%";
  }

  function renderFleetCards() {
    el.fleetCards.innerHTML = sim.robots
      .map((r) => {
        const sel = r.id === sim.selectedAmrId;
        const batColor = r.battery <= 28 ? "#f43f5e" : r.battery <= 55 ? "#f59e0b" : "#10b981";
        const loadStr = r.desync
          ? "GHOST (" + r.physicalLoad + ")"
          : r.physicalLoad
            ? r.physicalLoad
            : "EMPTY";
        return (
          '<div class="fleet-card ' + (sel ? "selected" : "") + '" data-id="' + r.id + '">' +
            '<div class="fleet-card-top">' +
              '<span class="fleet-id" style="color:' + r.color + '">' + r.id + '</span>' +
              '<span class="fleet-state">' + (r.pathBlocked ? "PATH_BLOCKED" : (r.fault ? r.fault : r.state)) + '</span>' +
            '</div>' +
            '<div class="fleet-card-mid">' +
              '<span>Deck: <strong class="mono">' + loadStr + '</strong></span>' +
              '<span class="mono">' + Math.round(r.battery) + '%</span>' +
            '</div>' +
            '<div class="bat-bar"><div class="bat-fill" style="width:' + Math.round(r.battery) + '%;background:' + batColor + '"></div></div>' +
          '</div>'
        );
      })
      .join("");

    el.fleetCards.querySelectorAll(".fleet-card").forEach((card) => {
      card.addEventListener("click", () => {
        sim.selectedAmrId = card.dataset.id;
        renderAll();
      });
    });
  }

  function renderMissionQueue() {
    const activeOrPending = sim.missions.filter((m) => m.status === "PENDING" || m.status === "ACTIVE").length;
    el.queueCountLabel.textContent = activeOrPending + " active/queued";
    if (sim.missions.length === 0) {
      el.missionQueueList.innerHTML = '<div class="empty-state">No missions queued yet. Use "+ Demo Wave", "+6 Stress Test", AI Copilot, or the dispatcher above!</div>';
      return;
    }
    el.missionQueueList.innerHTML = sim.missions
      .slice(0, 10)
      .map((m) => {
        const cls = "q-" + m.status.toLowerCase();
        return (
          '<div class="queue-item">' +
            '<span><strong>' + m.id + '</strong> · ' + m.lpn + ' (' + m.origin + ' &rarr; ' + m.dest + ')</span>' +
            '<span>' +
              (m.priority === "RUSH" ? '<span class="q-badge q-rush">RUSH</span> ' : "") +
              (m.assignedRobot ? m.assignedRobot + " " : "") +
              '<span class="q-badge ' + cls + '">' + m.status + '</span>' +
            '</span>' +
          '</div>'
        );
      })
      .join("");
  }

  function renderSelectedInspector() {
    const r = getSelectedRobot();
    if (!r) return;

    el.hudSelected.textContent = r.id;
    el.hudBattery.textContent = Math.round(r.battery) + "%";
    el.hudPos.textContent = "(" + (r.x / 18).toFixed(1) + ", " + ((460 - r.y) / 18).toFixed(1) + ")";
    el.hudMission.textContent = r.mission ? r.mission.id : "IDLE";
    el.lblPhysAmr.textContent = r.id;
    el.faultTargetLabel.textContent = r.id;
    el.jsonAmrLabel.textContent = r.id;
    el.btnRecover.disabled = !r.fault;

    const sensorTxt = sim.sensor === "rfid_barcode" ? "Photo-Eye + RFID" : "Photo-Eye Only";
    el.cardPhysical.className = "sync-card" + (r.desync ? " state-error" : r.physicalLoad ? " state-ok" : "");
    el.chipPhysical.className = "sync-chip " + (r.desync ? "chip-error" : r.physicalLoad ? "chip-ok" : "chip-neutral");
    el.chipPhysical.textContent = r.desync ? "GHOST LOAD" : r.physicalLoad ? "OCCUPIED" : "CLEAR";
    el.valPhysical.textContent = r.physicalLoad ? r.physicalLoad + " on deck" : "No physical load";
    el.metaPhysical.textContent = "Photo-eye: " + (r.physicalLoad ? "TRUE" : "FALSE") + " · " + sensorTxt;

    el.cardFleet.className = "sync-card" + (r.desync ? " state-error" : r.fleetLoadId ? " state-ok" : "");
    el.chipFleet.className = "sync-chip " + (r.desync ? "chip-error" : r.fleetLoadId ? "chip-ok" : "chip-neutral");
    el.chipFleet.textContent = r.desync ? "DESYNC / NULL" : r.fleetLoadId ? "TRACKED" : "IDLE";
    el.valFleet.textContent = r.fleetLoadId ? "loadId: " + r.fleetLoadId : "loadId: null";
    el.metaFleet.textContent = sim.mode === "persistent"
      ? "Scope: Persistent Vehicle Asset Ledger"
      : "Scope: Mission-scoped (ephemeral)";

    el.cardWms.className = "sync-card" + (r.desync ? " state-error" : " state-ok");
    el.chipWms.className = "sync-chip " + (r.desync ? "chip-error" : "chip-ok");
    el.chipWms.textContent = r.desync ? "EXCEPTION" : "SYNCED";
    el.valWms.textContent = r.desync ? "Open WMS Ghost Exception" : "Loc: " + r.wmsLocation;
    el.metaWms.textContent = "ACKs: pick=" + (r.acks.pick ? "OK" : "—") + " · transit=" + (r.acks.transit ? "OK" : "—") + " · drop=" + (r.acks.drop ? "OK" : "—");

    const pkt = buildVdaPacket(r);
    el.packetSeq.textContent = "seq #" + pkt.headerId;
    el.vdaJson.innerHTML = highlightJson(pkt);
  }

  function renderAll() {
    el.btnModeA.className = "mode-btn" + (sim.mode === "stateless" ? " active-danger" : "");
    el.btnModeB.className = "mode-btn" + (sim.mode === "persistent" ? " active-safe" : "");
    el.btnSensorEye.className = "mode-btn" + (sim.sensor === "photo_eye" ? " active-warn" : "");
    el.btnSensorRfid.className = "mode-btn" + (sim.sensor === "rfid_barcode" ? " active-safe" : "");

    const openGhosts = sim.exceptions.filter((e) => !e.resolved).length;
    const anyFault = sim.robots.some((r) => r.fault || r.pathBlocked) || sim.plc.timeoutActive;
    if (openGhosts > 0 || anyFault) {
      el.statusPill.className = "status-pill status-error";
      el.statusText.textContent = sim.plc.timeoutActive
        ? "PLC TIMEOUT"
        : openGhosts > 0
          ? openGhosts + " GHOST LOAD(S)"
          : "FAULT / BLOCKED";
    } else if (sim.playing) {
      el.statusPill.className = "status-pill status-ok";
      el.statusText.textContent = "FLEET RUNNING";
    } else {
      el.statusPill.className = "status-pill status-idle";
      el.statusText.textContent = "FLEET IDLE";
    }

    el.btnPlay.innerHTML = sim.playing ? "&#10074;&#10074; Pause Fleet" : "&#9654; Play Fleet";
    el.floorBannerSub.textContent = "3 AMRS · " + sim.blockedNodes.size + " OBSTACLE(S) · " + (sim.mode === "persistent" ? "VDA 5050 + 2PC" : "STATELESS");

    renderObstacleNodesSvg();
    renderRobotsSvg();
    renderZones();
    renderKpis();
    renderFleetCards();
    renderMissionQueue();
    renderExceptions();
    renderPlcPanel();
    renderSelectedInspector();
    renderCopilot();
    renderCharts();
  }

  // === EXPORT & SUMMARY ===
  function exportIncidentJson() {
    const report = {
      exportedAt: new Date().toISOString(),
      simulatorVersion: "3.0.0",
      configuration: { architectureMode: sim.mode, sensorStack: sim.sensor, blockedNodes: Array.from(sim.blockedNodes) },
      kpis: {
        missionsCompleted: sim.kpis.completed,
        ghostLoads: sim.kpis.ghosts,
        autoReconciled: sim.kpis.reconciled,
        dataIntegrityPct: getIntegrityPct(),
      },
      plcState: sim.plc,
      fleetSnapshot: sim.robots.map((r) => ({
        id: r.id, state: r.state, battery: Math.round(r.battery),
        physicalLoad: r.physicalLoad, fleetLoadId: r.fleetLoadId, desync: r.desync, fault: r.fault, pathBlocked: r.pathBlocked,
      })),
      wmsExceptions: sim.exceptions,
      recentVda5050Packets: sim.packetHistory,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "amr-vda5050-incident-v3-" + Date.now() + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Downloaded VDA 5050 Incident Report JSON");
  }

  function copyShiftSummary() {
    const txt =
      "AMR Fleet Simulator v3 Shift Summary (" + new Date().toLocaleTimeString() + ")\n" +
      "- Architecture: " + (sim.mode === "persistent" ? "Mode B (VDA 5050 Persistent Ledger + 2PC)" : "Mode A (Stateless Mission-Scoped)") + "\n" +
      "- Sensor Stack: " + (sim.sensor === "rfid_barcode" ? "Photo-Eye + RFID/Barcode" : "Photo-Eye Only") + "\n" +
      "- Missions Completed: " + sim.kpis.completed + " | Ghost Loads: " + sim.kpis.ghosts + " | Reconciled: " + sim.kpis.reconciled + "\n" +
      "- Data Integrity: " + getIntegrityPct() + "% | Active Obstacles: " + sim.blockedNodes.size + "\n" +
      "- Open WMS Exceptions: " + sim.exceptions.filter((e) => !e.resolved).length;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(() => showToast("Shift Summary copied to clipboard!")).catch(() => showToast("Summary logged."));
    } else {
      showToast("Clipboard unavailable in this browser.");
    }
  }

  // === MAIN SIMULATION LOOP ===
  let lastTs = performance.now();
  let uiAccum = 0;

  function tick(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    if (sim.playing) {
      let needsRender = false;
      for (const r of sim.robots) {
        if (r.charging && r.battery < 96) {
          r.battery = Math.min(96, r.battery + dt * 5.5 * sim.speed);
          if (r.battery > 30 && r.state === "CHARGING") assignPendingMissions();
          needsRender = true;
        }
        if (r.fault) continue;

        if (r.plcWaitTimer > 0) {
          r.plcWaitTimer -= dt * sim.speed;
          if (r.plcWaitTimer <= 0.45 && sim.plc.phase === "TRANSFER_REQ" && !sim.plc.timeoutActive) {
            sim.plc.phase = "TRANSFER_ACK";
            sim.plc.transferAck = true;
            sim.plc.detail = r.id + " received TRANSFER_ACK from CONV-PLC · Roller handoff committed.";
            renderPlcPanel();
          }
          if (r.plcWaitTimer <= 0) {
            const cb = r.plcWaitCallback;
            r.plcWaitTimer = 0;
            r.plcWaitCallback = null;
            if (!sim.plc.timeoutActive) {
              resetPlcState(true);
              renderPlcPanel();
            }
            if (cb) cb();
          }
          needsRender = true;
          continue;
        }

        if (r.waypoints.length === 0) continue;

        const target = r.waypoints[0];
        const dx = target.x - r.x;
        const dy = target.y - r.y;
        const dist = Math.hypot(dx, dy);
        const step = 125 * sim.speed * dt;
        const nextX = dist <= step ? target.x : r.x + (dx / dist) * step;
        const nextY = dist <= step ? target.y : r.y + (dy / dist) * step;

        if (!checkZoneAccess(r, nextX, nextY)) {
          needsRender = true;
          continue;
        }

        if (dist > 0.5) r.angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        r.x = nextX;
        r.y = nextY;
        r.battery = Math.max(12, r.battery - dt * 1.15 * sim.speed);
        needsRender = true;

        if (dist <= step) {
          r.waypoints.shift();
          if (r.waypoints.length === 0) handleArrival(r);
        }
      }

      uiAccum += dt;
      sim.charts.sampleAccum += dt;
      if (sim.charts.sampleAccum >= 1.8) {
        sim.charts.sampleAccum = 0;
        recordChartSample(false);
      }

      if (needsRender) {
        renderRobotsSvg();
        renderZones();
        if (uiAccum > 0.25) {
          uiAccum = 0;
          renderKpis();
          renderFleetCards();
          renderSelectedInspector();
          renderCopilot();
        }
      }
    }

    requestAnimationFrame(tick);
  }

  // === EVENT LISTENERS ===
  el.btnModeA.addEventListener("click", () => setMode("stateless"));
  el.btnModeB.addEventListener("click", () => setMode("persistent"));
  el.btnSensorEye.addEventListener("click", () => setSensor("photo_eye"));
  el.btnSensorRfid.addEventListener("click", () => setSensor("rfid_barcode"));

  el.btnPlay.addEventListener("click", () => {
    sim.playing = !sim.playing;
    if (sim.playing && sim.missions.filter((m) => m.status === "ACTIVE" || m.status === "PENDING").length === 0) {
      launchDemoWave();
      return;
    }
    assignPendingMissions();
    renderAll();
  });

  el.btnDemoWave.addEventListener("click", launchDemoWave);
  el.btnStressTest.addEventListener("click", launchStressTest);
  el.btnReset.addEventListener("click", () => resetAll(false));

  document.querySelectorAll(".speed-btn").forEach((btn) => {
    btn.addEventListener("click", () => setSpeed(Number(btn.dataset.speed)));
  });

  el.btnDropForklift.addEventListener("click", dropNextForkliftBlockage);
  el.btnClearObstacles.addEventListener("click", clearAllObstacles);

  el.btnFaultEstop.addEventListener("click", () => injectFault("ESTOP", null));
  el.btnFaultWifi.addEventListener("click", () => injectFault("WIFI_DROP", null));
  el.btnFaultAbort.addEventListener("click", () => injectFault("ABORT", null));
  el.btnFaultPlc.addEventListener("click", () => injectFault("PLC_TIMEOUT", null));
  el.btnDrainBat.addEventListener("click", () => injectFault("LOW_BAT", null));
  el.btnRecover.addEventListener("click", recoverSelectedAmr);
  el.btnPlcRestore.addEventListener("click", () => { resetPlcState(false); renderAll(); });

  el.btnStartDemo.addEventListener("click", startDemoWalkthrough);
  el.btnDemoNext.addEventListener("click", () => {
    const nextIdx = (sim.demo.stepIndex + 1) % DEMO_STEPS.length;
    executeDemoStage(nextIdx);
  });
  el.btnDemoAuto.addEventListener("click", toggleDemoAutoPlay);
  el.btnDemoExit.addEventListener("click", () => stopDemoWalkthrough(false));

  el.btnCopilotFix.addEventListener("click", applyCopilotFix);
  el.copilotForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = el.copilotInput.value.trim();
    if (!val) return;
    runCopilotCommand(val);
    el.copilotInput.value = "";
  });
  document.querySelectorAll(".copilot-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const cmd = chip.dataset.cmd;
      el.copilotInput.value = cmd;
      runCopilotCommand(cmd);
    });
  });

  el.btnGenLpn.addEventListener("click", () => {
    el.dispLpn.value = "LPN-" + (sim.lpnCounter++);
  });

  el.dispatchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    queueMission({
      origin: el.dispOrigin.value,
      dest: el.dispDest.value,
      lpn: el.dispLpn.value,
      priority: el.dispPriority.value,
      targetRobot: el.dispRobot.value,
    });
    el.dispLpn.value = "LPN-" + (sim.lpnCounter++);
    sim.playing = true;
    renderAll();
  });

  document.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      sim.logFilter = btn.dataset.filter;
      renderLogs();
    });
  });

  el.btnExportJson.addEventListener("click", exportIncidentJson);
  el.btnCopySummary.addEventListener("click", copyShiftSummary);

  function openDrawer() {
    el.drawerBackdrop.hidden = false;
    el.notesDrawer.classList.add("open");
    el.notesDrawer.setAttribute("aria-hidden", "false");
  }
  function closeDrawer() {
    el.drawerBackdrop.hidden = true;
    el.notesDrawer.classList.remove("open");
    el.notesDrawer.setAttribute("aria-hidden", "true");
  }
  el.btnOpenNotes.addEventListener("click", openDrawer);
  el.btnCloseNotes.addEventListener("click", closeDrawer);
  el.drawerBackdrop.addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeDrawer();
  });

  resetAll(true);
  addLog("info", "sync", "v3 Multi-AMR SCADA/HMI ready. Click 'Demo Walkthrough', '+ Demo Wave', or tap any aisle node to test live A* obstacle rerouting!");
  renderAll();
  requestAnimationFrame(tick);
})();
