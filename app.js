(() => {
  "use strict";

  const STATIONS = {
    "PICK-01":  { x: 125, y: 170, label: "Pick Station" },
    "BUF-02":   { x: 375, y: 170, label: "Buffer Rack" },
    "CONV-PLC": { x: 545, y: 170, label: "Conveyor PLC" },
    "DROP-04":  { x: 795, y: 170, label: "Drop Station" },
    "BAY-1":    { x: 100, y: 370, label: "Charge Bay 1" },
    "BAY-2":    { x: 185, y: 370, label: "Charge Bay 2" },
    "BAY-3":    { x: 270, y: 370, label: "Charge Bay 3" },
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
      waypoints: [],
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

    kpiCompleted: document.getElementById("kpi-completed"),
    kpiGhosts: document.getElementById("kpi-ghosts"),
    kpiReconciled: document.getElementById("kpi-reconciled"),
    kpiIntegrity: document.getElementById("kpi-integrity"),
    kpiHandoff: document.getElementById("kpi-handoff"),
    kpiUtil: document.getElementById("kpi-util"),

    fleetCards: document.getElementById("fleet-cards"),
    zoneAPill: document.getElementById("zone-a-pill"),
    zoneBPill: document.getElementById("zone-b-pill"),
    zoneABox: document.getElementById("zone-a-box"),
    zoneASub: document.getElementById("zone-a-sub"),
    zoneBBox: document.getElementById("zone-b-box"),
    zoneBSub: document.getElementById("zone-b-sub"),

    hudSelected: document.getElementById("hud-selected"),
    hudBattery: document.getElementById("hud-battery"),
    hudPos: document.getElementById("hud-pos"),
    hudMission: document.getElementById("hud-mission"),
    floorBannerSub: document.getElementById("floor-banner-sub"),
    selectedRoutePath: document.getElementById("selected-route-path"),
    amrLayer: document.getElementById("amr-layer"),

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
    btnReset: document.getElementById("btn-reset"),
    speedSlider: document.getElementById("speed-slider"),
    speedLabel: document.getElementById("speed-label"),
    faultTargetLabel: document.getElementById("fault-target-label"),
    btnFaultEstop: document.getElementById("btn-fault-estop"),
    btnFaultWifi: document.getElementById("btn-fault-wifi"),
    btnFaultAbort: document.getElementById("btn-fault-abort"),
    btnDrainBat: document.getElementById("btn-drain-bat"),
    btnRecover: document.getElementById("btn-recover"),

    dispatchForm: document.getElementById("dispatch-form"),
    dispOrigin: document.getElementById("disp-origin"),
    dispDest: document.getElementById("disp-dest"),
    dispLpn: document.getElementById("disp-lpn"),
    btnGenLpn: document.getElementById("btn-gen-lpn"),
    dispPriority: document.getElementById("disp-priority"),
    dispRobot: document.getElementById("disp-robot"),
    queueCountLabel: document.getElementById("queue-count-label"),
    missionQueueList: document.getElementById("mission-queue-list"),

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

  function addLog(level, category, msg) {
    sim.logs.unshift({ time: nowStamp(), level: level, category: category, msg: msg });
    if (sim.logs.length > 100) sim.logs.pop();
    renderLogs();
  }

  function renderLogs() {
    const filtered = sim.logs.filter((l) => sim.logFilter === "all" || l.category === sim.logFilter);
    el.eventLog.innerHTML = filtered
      .map((item) =>
        '<div class="log-entry ' + item.level + '">' +
          '<div class="log-meta"><span>' + item.time + '</span><span>' + item.category.toUpperCase() + '</span></div>' +
          '<div class="log-msg">' + item.msg + '</div>' +
        '</div>'
      )
      .join("");
  }

  function highlightJson(obj) {
    const raw = JSON.stringify(obj, null, 2);
    return raw.replace(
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
        return '<span class="' + cls + '">' + match + '</span>';
      }
    );
  }

  function buildVdaPacket(robot) {
    sim.seq += 1;
    const loads = robot.fleetLoadId
      ? [{
          loadId: robot.fleetLoadId,
          loadType: "EUR_PALLET_1200x800",
          weightKg: 340,
          ledgerBound: sim.mode === "persistent",
          sensorVerified: sim.sensor === "rfid_barcode",
        }]
      : [];

    const errors = [];
    if (robot.fault) {
      errors.push({ errorType: robot.fault, errorLevel: "FATAL", errorDescription: "Active fault: " + robot.fault });
    }
    if (robot.desync) {
      errors.push({
        errorType: "GHOST_LOAD_DESYNC",
        errorLevel: "FATAL",
        errorDescription: "Deck photo-eye OCCUPIED while Fleet loadId is null",
      });
    }

    const pkt = {
      headerId: sim.seq,
      timestamp: new Date().toISOString(),
      version: "2.0.0",
      serialNumber: robot.id,
      orderId: robot.mission ? robot.mission.id : "NONE",
      priority: robot.mission ? robot.mission.priority : "NORMAL",
      operatingMode: robot.fault ? "MANUAL" : "AUTOMATIC",
      agvPosition: {
        x: Number((robot.x / 12).toFixed(1)),
        y: Number(((460 - robot.y) / 12).toFixed(1)),
        theta: Number(((robot.angle * Math.PI) / 180).toFixed(2)),
      },
      batteryState: { batteryCharge: Math.round(robot.battery), charging: robot.charging },
      hardwareSensors: {
        stack: sim.sensor,
        deckPhotoEye: Boolean(robot.physicalLoad),
        rfidReadLpn: sim.sensor === "rfid_barcode" ? robot.physicalLoad : null,
      },
      reservedZones: Array.from(robot.heldZones),
      loads: loads,
      handoffAck: { pick: robot.acks.pick, transit: robot.acks.transit, drop: robot.acks.drop },
      errors: errors,
    };

    sim.packetHistory.push(pkt);
    if (sim.packetHistory.length > 25) sim.packetHistory.shift();
    return pkt;
  }

  function buildPath(fromX, fromY, destKey) {
    const dest = STATIONS[destKey];
    const pts = [];
    const onTopAisle = Math.abs(fromY - 170) < 12;
    const destTop = Math.abs(dest.y - 170) < 12;

    if (onTopAisle && destTop) {
      pts.push({ x: dest.x, y: 170 });
    } else if (!onTopAisle && destTop) {
      const exitX = fromX > 320 ? 460 : 125;
      pts.push({ x: exitX, y: 370 });
      pts.push({ x: exitX, y: 170 });
      pts.push({ x: dest.x, y: 170 });
    } else if (onTopAisle && !destTop) {
      const dropX = fromX > 620 ? 795 : fromX > 300 ? 460 : 125;
      pts.push({ x: dropX, y: 170 });
      pts.push({ x: dropX, y: 370 });
      pts.push({ x: dest.x, y: 370 });
    } else {
      pts.push({ x: dest.x, y: 370 });
    }
    return pts;
  }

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
    renderExceptions();
  }

  function resolveException(excId) {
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
        }
      }
    }
    sim.kpis.reconciled += 1;
    addLog("ok", "sync", "[HANDHELD SCAN] Reconciled " + exc.id + " on " + exc.robotId + ": re-bound " + exc.physicalLpn + " into Fleet & WMS ledger.");
    showToast("Reconciled " + exc.physicalLpn + " on " + exc.robotId);
    renderAll();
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
      btn.addEventListener("click", () => resolveException(btn.dataset.exc));
    });
  }

  function queueMission(opts) {
    if (opts.origin === opts.dest) {
      showToast("Origin and Destination must be different!");
      return;
    }
    const m = {
      id: "MSN-" + (sim.missionCounter++),
      origin: opts.origin,
      dest: opts.dest,
      lpn: (opts.lpn || "").trim().toUpperCase() || ("LPN-" + (sim.lpnCounter++)),
      priority: opts.priority || "NORMAL",
      targetRobot: opts.targetRobot || "AUTO",
      assignedRobot: null,
      status: "PENDING",
      chainedViaBuffer: opts.origin !== "BUF-02" && opts.dest !== "BUF-02",
      createdAt: Date.now(),
    };
    sim.missions.unshift(m);
    if (sim.missions.length > 25) sim.missions.pop();
    addLog("info", "sync", "Queued " + m.id + " [" + m.priority + "]: " + m.origin + " -> " + m.dest + " (" + m.lpn + ") target=" + m.targetRobot + ".");
    assignPendingMissions();
    renderAll();
  }

  function assignPendingMissions() {
    const pending = sim.missions
      .filter((m) => m.status === "PENDING")
      .sort((a, b) => (b.priority === "RUSH" ? 1 : 0) - (a.priority === "RUSH" ? 1 : 0) || a.createdAt - b.createdAt);

    for (const m of pending) {
      const candidates = sim.robots.filter((r) =>
        (r.state === "IDLE" || r.state === "CHARGING") &&
        !r.fault &&
        !r.desync &&
        r.battery > 26 &&
        (m.targetRobot === "AUTO" || r.id === m.targetRobot)
      );
      if (candidates.length === 0) continue;

      const origPos = STATIONS[m.origin];
      candidates.sort((a, b) =>
        Math.hypot(a.x - origPos.x, a.y - origPos.y) - Math.hypot(b.x - origPos.x, b.y - origPos.y)
      );
      const chosen = candidates[0];
      m.assignedRobot = chosen.id;
      m.status = "ACTIVE";
      chosen.mission = m;
      chosen.charging = false;
      chosen.state = "TO_ORIGIN";
      chosen.acks = { pick: false, transit: false, drop: false };
      chosen.waypoints = buildPath(chosen.x, chosen.y, m.origin);
      chosen.handoffStartTs = performance.now();
      addLog("info", "sync", "Assigned " + m.id + " (" + m.lpn + ") to " + chosen.id + " (" + m.origin + " -> " + m.dest + ").");
    }
  }

  function checkZoneAccess(robot, nextX, nextY) {
    for (const entry of Object.entries(ZONES)) {
      const zName = entry[0];
      const z = entry[1];
      const insideNow = Math.abs(robot.x - z.x) <= z.halfW && Math.abs(robot.y - z.y) <= z.halfH;
      const insideNext = Math.abs(nextX - z.x) <= z.halfW && Math.abs(nextY - z.y) <= z.halfH;

      if (!insideNow && !insideNext && robot.heldZones.has(zName)) {
        robot.heldZones.delete(zName);
        if (z.owner === robot.id) z.owner = null;
        if (z.contender === robot.id) z.contender = null;
      }

      if (insideNext) {
        if (!z.owner || z.owner === robot.id) {
          z.owner = robot.id;
          robot.heldZones.add(zName);
          if (robot.yieldingZone === zName) {
            robot.yieldingZone = null;
          }
        } else {
          if (sim.mode === "persistent") {
            z.contender = null;
            if (robot.yieldingZone !== zName) {
              robot.yieldingZone = zName;
              addLog("info", "zone", "[VDA 5050 ZONE] " + robot.id + " cleanly yielding at " + zName + " (reserved by " + z.owner + ").");
            }
            return false;
          } else {
            if (z.contender !== robot.id) {
              z.contender = robot.id;
              addLog("warn", "zone", "[MODE A CONTENTION] " + robot.id + " collided into " + zName + " while occupied by " + z.owner + "! Forced yield.");
            }
            return false;
          }
        }
      }
    }
    return true;
  }

  function releaseAllZones(robot) {
    for (const entry of Object.entries(ZONES)) {
      const zName = entry[0];
      const z = entry[1];
      if (z.owner === robot.id) z.owner = null;
      if (z.contender === robot.id) z.contender = null;
      robot.heldZones.delete(zName);
    }
    robot.yieldingZone = null;
  }

  function handleArrival(robot) {
    if (robot.state === "TO_ORIGIN" && robot.mission) {
      const m = robot.mission;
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
        robot.waypoints = buildPath(robot.x, robot.y, "BUF-02");
      } else {
        robot.state = "TO_DEST";
        robot.waypoints = buildPath(robot.x, robot.y, m.dest);
      }
    } else if (robot.state === "HANDOFF_MID" && robot.mission) {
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
      robot.waypoints = buildPath(robot.x, robot.y, m.dest);
    } else if (robot.state === "TO_DEST" && robot.mission) {
      const m = robot.mission;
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

      robot.mission = null;
      if (robot.battery <= 28) {
        robot.state = "TO_CHARGE";
        robot.waypoints = buildPath(robot.x, robot.y, robot.dock);
        addLog("warn", "sync", "[" + robot.id + " LOW BATTERY] Battery at " + Math.round(robot.battery) + "%. Auto-routing to " + robot.dock + ".");
      } else {
        robot.state = "IDLE";
        assignPendingMissions();
        if (robot.state === "IDLE") {
          robot.state = "TO_CHARGE";
          robot.waypoints = buildPath(robot.x, robot.y, robot.dock);
        }
      }
    } else if (robot.state === "TO_CHARGE") {
      robot.state = "CHARGING";
      robot.charging = true;
      releaseAllZones(robot);
      assignPendingMissions();
    }
    renderAll();
  }

  function injectFaultOnSelected(type) {
    const r = getSelectedRobot();
    if (!r) return;
    if (type === "LOW_BAT") {
      r.battery = 18;
      addLog("warn", "fault", "[" + r.id + "] Battery dropped to 18%. Auto-routing to " + r.dock + ".");
      if (r.state === "IDLE") {
        r.state = "TO_CHARGE";
        r.waypoints = buildPath(r.x, r.y, r.dock);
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

  function recoverSelectedAmr() {
    const r = getSelectedRobot();
    if (!r) return;
    const prevFault = r.fault;
    r.fault = null;

    if (r.physicalLoad) {
      if (sim.mode === "persistent" || sim.sensor === "rfid_barcode") {
        r.fleetLoadId = r.persistentLedgerId || r.physicalLoad;
        r.persistentLedgerId = r.fleetLoadId;
        r.desync = false;
        sim.kpis.reconciled += 1;
        sim.exceptions.forEach((e) => { if (e.robotId === r.id && !e.resolved) e.resolved = true; });
        addLog("ok", "sync", "[" + r.id + " RECONCILED] Recovery gate verified " + r.fleetLoadId + " via " + (sim.sensor === "rfid_barcode" ? "RFID/Barcode" : "VDA 5050 Persistent Ledger") + ".");
      } else {
        r.fleetLoadId = null;
        r.desync = true;
        createException(r, "Manual recovery after " + (prevFault || "fault") + " with Photo-Eye only");
        addLog("error", "fault", "[" + r.id + " RECOVERY WIPE] Mode A + Photo-Eye Only cannot verify LPN on recovery — use Handheld Scan in WMS Queue!");
      }
    } else {
      r.desync = false;
      addLog("ok", "sync", "[" + r.id + " RECOVERED] Deck verified clear. Resuming.");
    }

    if (r.mission && r.mission.status === "ACTIVE") {
      r.state = r.physicalLoad ? "TO_DEST" : "TO_ORIGIN";
    } else {
      r.mission = null;
      r.state = "TO_CHARGE";
      r.waypoints = buildPath(r.x, r.y, r.dock);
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

  function resetAll(silent) {
    sim.playing = false;
    sim.missions = [];
    sim.exceptions = [];
    sim.packetHistory = [];
    sim.kpis = { completed: 0, ghosts: 0, reconciled: 0, handoffSamplesMs: [], totalHandoffs: 0, failedHandoffs: 0 };
    Object.values(ZONES).forEach((z) => { z.owner = null; z.contender = null; });
    sim.robots = AMR_CONFIGS.map(createRobot);
    if (!silent) {
      addLog("info", "sync", "Fleet reset (3 AMRs at Charge Bays). Mode=" + sim.mode + ", Sensor=" + sim.sensor + ".");
    }
    renderAll();
  }

  function renderRobotsSvg() {
    const sel = getSelectedRobot();
    if (sel && sel.waypoints.length > 0) {
      const pts = [{ x: sel.x, y: sel.y }].concat(sel.waypoints);
      el.selectedRoutePath.setAttribute("d", pts.map((p, i) => (i === 0 ? "M " : "L ") + p.x.toFixed(1) + " " + p.y.toFixed(1)).join(" "));
      el.selectedRoutePath.setAttribute("stroke", sel.color);
    } else {
      el.selectedRoutePath.setAttribute("d", "");
    }

    el.amrLayer.innerHTML = sim.robots
      .map((r) => {
        const isSel = r.id === sim.selectedAmrId;
        const isGhost = Boolean(r.physicalLoad) && !r.fleetLoadId;
        const strokeCol = r.fault ? "#f43f5e" : r.color;
        const badgeText = isGhost
          ? r.id + " · GHOST!"
          : r.physicalLoad
          ? r.id + " · " + r.fleetLoadId
          : r.id + " · " + Math.round(r.battery) + "%";
        const badgeW = isGhost ? 116 : r.physicalLoad ? 124 : 96;
        const badgeStroke = isGhost ? "#f43f5e" : r.physicalLoad ? "#10b981" : strokeCol;
        const badgeFill = isGhost ? "#fda4af" : r.physicalLoad ? "#6ee7b7" : "#e6edf7";

        return '<g class="amr-svg-unit" data-amr="' + r.id + '" transform="translate(' + r.x.toFixed(1) + ', ' + r.y.toFixed(1) + ') rotate(' + r.angle.toFixed(1) + ')">' +
          (isSel ? '<circle cx="0" cy="0" r="30" fill="none" stroke="' + r.color + '" stroke-width="1.5" stroke-dasharray="4 3" opacity="0.75" />' : '') +
          '<path d="M 0 0 L 38 -18 A 42 42 0 0 1 38 18 Z" fill="' + strokeCol + '" fill-opacity="0.13" stroke="' + strokeCol + '" stroke-opacity="0.3" />' +
          '<rect x="-22" y="-16" width="44" height="32" rx="6" fill="#152236" stroke="' + strokeCol + '" stroke-width="' + (isSel ? 2.6 : 1.8) + '"' + (isSel ? ' filter="url(#glow-sel)"' : '') + ' />' +
          '<polygon points="14,-5 20,0 14,5" fill="' + strokeCol + '" />' +
          (r.physicalLoad ? '<rect x="-12" y="-10" width="20" height="20" rx="3" fill="' + (isGhost ? "#f43f5e" : "#10b981") + '" stroke="#f8fafc" stroke-width="1.2" />' : '') +
          '<g transform="rotate(' + (-r.angle).toFixed(1) + ') translate(0, -31)">' +
            '<rect x="' + (-badgeW / 2) + '" y="-11" width="' + badgeW + '" height="19" rx="4" fill="#0b111b" stroke="' + badgeStroke + '" stroke-width="1.2" />' +
            '<text x="0" y="2" text-anchor="middle" fill="' + badgeFill + '" class="amr-badge-txt">' + badgeText + '</text>' +
          '</g>' +
        '</g>';
      })
      .join("");

    el.amrLayer.querySelectorAll(".amr-svg-unit").forEach((node) => {
      node.addEventListener("click", () => {
        sim.selectedAmrId = node.dataset.amr;
        renderAll();
      });
    });
  }

  function renderZones() {
    const updateZoneUi = (name, pillEl, boxEl, subEl) => {
      const z = ZONES[name];
      if (z.contender) {
        pillEl.className = "zone-pill zone-contention";
        pillEl.textContent = name + ": CONTENTION (" + z.owner + "/" + z.contender + ")";
        boxEl.setAttribute("stroke", "#f43f5e");
        boxEl.setAttribute("fill", "#f43f5e");
        subEl.textContent = "CONTENTION!";
        subEl.setAttribute("fill", "#fda4af");
      } else if (z.owner) {
        pillEl.className = "zone-pill zone-reserved";
        pillEl.textContent = name + ": RESERVED (" + z.owner + ")";
        boxEl.setAttribute("stroke", "#f59e0b");
        boxEl.setAttribute("fill", "#f59e0b");
        subEl.textContent = z.owner;
        subEl.setAttribute("fill", "#fcd34d");
      } else {
        pillEl.className = "zone-pill zone-free";
        pillEl.textContent = name + ": FREE";
        boxEl.setAttribute("stroke", "#10b981");
        boxEl.setAttribute("fill", "#10b981");
        subEl.textContent = "FREE";
        subEl.setAttribute("fill", "#6ee7b7");
      }
    };
    updateZoneUi("ZONE-A", el.zoneAPill, el.zoneABox, el.zoneASub);
    updateZoneUi("ZONE-B", el.zoneBPill, el.zoneBBox, el.zoneBSub);
  }

  function renderKpis() {
    const activeCount = sim.robots.filter((r) => r.state !== "IDLE" && r.state !== "CHARGING").length;
    const util = Math.round((activeCount / sim.robots.length) * 100);
    const totalH = Math.max(1, sim.kpis.totalHandoffs);
    const integrity = sim.kpis.totalHandoffs === 0
      ? 100
      : Math.max(0, Math.round(((totalH - sim.kpis.failedHandoffs) / totalH) * 100));
    const avgMs = sim.kpis.handoffSamplesMs.length
      ? Math.round(sim.kpis.handoffSamplesMs.reduce((a, b) => a + b, 0) / sim.kpis.handoffSamplesMs.length)
      : 0;

    el.kpiCompleted.textContent = String(sim.kpis.completed);
    el.kpiGhosts.textContent = String(sim.kpis.ghosts);
    el.kpiReconciled.textContent = String(sim.kpis.reconciled);
    el.kpiIntegrity.textContent = integrity + "%";
    el.kpiHandoff.textContent = avgMs + " ms";
    el.kpiUtil.textContent = util + "%";
  }

  function renderFleetCards() {
    el.fleetCards.innerHTML = sim.robots
      .map((r) => {
        const isSel = r.id === sim.selectedAmrId;
        const isGhost = Boolean(r.physicalLoad) && !r.fleetLoadId;
        const loadCls = isGhost ? "ghost" : r.fleetLoadId ? "ok" : "";
        const loadTxt = isGhost ? "GHOST (" + r.physicalLoad + ")" : (r.fleetLoadId || "EMPTY DECK");
        return '<button class="fleet-card ' + (isSel ? "selected " : "") + (r.fault || isGhost ? "has-fault" : "") + '" data-amr="' + r.id + '" type="button">' +
          '<div class="fc-top">' +
            '<span class="fc-id"><span class="fc-dot" style="background:' + r.color + '"></span>' + r.id + '</span>' +
            '<span class="fc-bat ' + (r.battery <= 28 ? "low" : "") + '">' + Math.round(r.battery) + '%' + (r.charging ? " ⚡" : "") + '</span>' +
          '</div>' +
          '<div class="fc-meta">' +
            '<span>' + (r.fault ? "FAULT: " + r.fault : r.state) + '</span>' +
            '<span class="mono">' + (r.mission ? r.mission.id : "—") + '</span>' +
          '</div>' +
          '<span class="fc-load ' + loadCls + '">' + loadTxt + '</span>' +
        '</button>';
      })
      .join("");

    el.fleetCards.querySelectorAll(".fleet-card").forEach((btn) => {
      btn.addEventListener("click", () => {
        sim.selectedAmrId = btn.dataset.amr;
        renderAll();
      });
    });
  }

  function renderMissionQueue() {
    const activeOrPending = sim.missions.filter((m) => m.status === "PENDING" || m.status === "ACTIVE").length;
    el.queueCountLabel.textContent = activeOrPending + " active/pending";
    if (sim.missions.length === 0) {
      el.missionQueueList.innerHTML = '<div class="empty-state">No missions queued. Click "+ Demo Wave (3 Jobs)" or dispatch a custom mission above!</div>';
      return;
    }
    el.missionQueueList.innerHTML = sim.missions
      .slice(0, 12)
      .map((m) => {
        const cls = m.status === "ACTIVE" ? "q-active" : m.status === "COMPLETED" ? "q-completed" : m.status === "FAULTED" ? "q-faulted" : "q-pending";
        return '<div class="q-item">' +
          '<div class="q-left">' +
            '<span class="q-pill ' + cls + '">' + m.status + '</span>' +
            (m.priority === "RUSH" ? '<span class="q-pill q-rush">RUSH</span>' : '') +
            '<strong class="mono">' + m.id + '</strong>' +
            '<span>' + m.origin + ' &rarr; ' + m.dest + '</span>' +
            '<span class="mono small-muted">' + m.lpn + '</span>' +
          '</div>' +
          '<span class="mono small-muted">' + (m.assignedRobot || m.targetRobot) + '</span>' +
        '</div>';
      })
      .join("");
  }

  function renderSelectedInspector() {
    const r = getSelectedRobot();
    if (!r) return;
    const isGhost = Boolean(r.physicalLoad) && !r.fleetLoadId;

    el.hudSelected.textContent = r.id;
    el.hudBattery.textContent = Math.round(r.battery) + "%";
    el.hudPos.textContent = "(" + (r.x / 12).toFixed(1) + ", " + ((460 - r.y) / 12).toFixed(1) + ")";
    el.hudMission.textContent = r.mission ? r.mission.id : "IDLE";
    el.lblPhysAmr.textContent = r.id;
    el.faultTargetLabel.textContent = r.id;
    el.jsonAmrLabel.textContent = r.id;

    el.valPhysical.textContent = r.physicalLoad ? (r.physicalLoad + " on deck") : "No physical load";
    el.metaPhysical.textContent = "Photo-eye: " + (r.physicalLoad ? "OCCUPIED" : "CLEAR") + " · Stack: " + (sim.sensor === "rfid_barcode" ? "Photo-Eye + RFID" : "Photo-Eye Only");
    el.chipPhysical.textContent = r.physicalLoad ? "OCCUPIED" : "CLEAR";
    el.chipPhysical.className = "sync-chip " + (r.physicalLoad ? "chip-ok" : "chip-neutral");
    el.cardPhysical.className = "sync-card" + (r.physicalLoad ? " state-ok" : "");

    el.valFleet.textContent = r.fleetLoadId ? ('loadId: "' + r.fleetLoadId + '"') : "loadId: null";
    el.metaFleet.textContent = sim.mode === "persistent" ? ("Persistent Ledger (" + (r.persistentLedgerId || "empty") + ")") : "Scope: Mission-scoped (ephemeral)";
    if (isGhost) {
      el.chipFleet.textContent = "DROPPED!";
      el.chipFleet.className = "sync-chip chip-error";
      el.cardFleet.className = "sync-card state-error";
    } else if (r.fleetLoadId) {
      el.chipFleet.textContent = sim.mode === "persistent" ? "LOCKED" : "TRACKING";
      el.chipFleet.className = "sync-chip chip-ok";
      el.cardFleet.className = "sync-card state-ok";
    } else {
      el.chipFleet.textContent = "EMPTY";
      el.chipFleet.className = "sync-chip chip-neutral";
      el.cardFleet.className = "sync-card";
    }

    if (isGhost || r.desync) {
      el.chipWms.textContent = "DESYNC";
      el.chipWms.className = "sync-chip chip-error";
      el.cardWms.className = "sync-card state-error";
      el.valWms.textContent = "GHOST: " + (r.physicalLoad || "UNKNOWN");
      el.metaWms.textContent = "Use Handheld Scan in WMS Queue to reconcile";
    } else {
      el.chipWms.textContent = "SYNCED";
      el.chipWms.className = "sync-chip chip-ok";
      el.cardWms.className = "sync-card state-ok";
      el.valWms.textContent = r.fleetLoadId ? (r.fleetLoadId + " @ " + r.wmsLocation) : ("Last loc: " + r.wmsLocation);
      const acks = [r.acks.pick && "pick", r.acks.transit && "transit", r.acks.drop && "drop"].filter(Boolean);
      el.metaWms.textContent = acks.length ? ("ACKs: " + acks.join(" -> ")) : "ACKs: awaiting mission";
    }

    el.btnRecover.disabled = !r.fault && !r.desync;

    const pkt = buildVdaPacket(r);
    el.packetSeq.textContent = "seq #" + pkt.headerId;
    el.vdaJson.innerHTML = highlightJson(pkt);
  }

  function renderAll() {
    el.btnModeA.className = "mode-btn" + (sim.mode === "stateless" ? " active-danger" : "");
    el.btnModeB.className = "mode-btn" + (sim.mode === "persistent" ? " active-safe" : "");
    el.btnSensorEye.className = "mode-btn" + (sim.sensor === "photo_eye" ? " active-warn" : "");
    el.btnSensorRfid.className = "mode-btn" + (sim.sensor === "rfid_barcode" ? " active-safe" : "");

    const anyFault = sim.robots.some((r) => r.fault || r.desync);
    const anyMoving = sim.robots.some((r) => r.waypoints.length > 0 && !r.fault);
    if (anyFault) {
      el.statusPill.className = "status-pill status-fault";
      el.statusText.textContent = "ALERT · EXCEPTION";
    } else if (sim.playing && anyMoving) {
      el.statusPill.className = "status-pill status-running";
      el.statusText.textContent = "FLEET ACTIVE";
    } else {
      el.statusPill.className = "status-pill status-ok";
      el.statusText.textContent = "FLEET READY";
    }

    el.floorBannerSub.textContent = sim.mode === "persistent"
      ? "3 AMRS · VDA 5050 LEDGER & ZONE CTRL"
      : "3 AMRS · STATELESS MODE (DRIFT RISK)";

    el.btnPlay.innerHTML = sim.playing ? "&#10074;&#10074; Pause Fleet" : "&#9654; Play Fleet";

    renderKpis();
    renderFleetCards();
    renderZones();
    renderRobotsSvg();
    renderMissionQueue();
    renderExceptions();
    renderSelectedInspector();
  }

  function exportIncidentJson() {
    const report = {
      generatedAt: new Date().toISOString(),
      simulatorVersion: "2.0.0",
      configuration: { architectureMode: sim.mode, sensorStack: sim.sensor },
      shiftKpis: {
        missionsCompleted: sim.kpis.completed,
        ghostLoads: sim.kpis.ghosts,
        autoReconciled: sim.kpis.reconciled,
        dataIntegrityPct: el.kpiIntegrity.textContent,
        avgHandoff: el.kpiHandoff.textContent,
        fleetUtilization: el.kpiUtil.textContent,
      },
      fleetSnapshot: sim.robots.map((r) => ({
        id: r.id,
        state: r.state,
        battery: Math.round(r.battery),
        physicalLoad: r.physicalLoad,
        fleetLoadId: r.fleetLoadId,
        desync: r.desync,
        fault: r.fault,
      })),
      exceptions: sim.exceptions,
      recentVda5050Packets: sim.packetHistory.slice(-25),
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "amr-incident-report-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Downloaded VDA 5050 Incident Report JSON");
  }

  async function copyShiftSummary() {
    const openExc = sim.exceptions.filter((e) => !e.resolved).length;
    const summary = [
      "AMR Fleet Shift Summary (" + new Date().toLocaleTimeString() + ")",
      "Mode: " + (sim.mode === "persistent" ? "Mode B (VDA 5050 Persistent Ledger)" : "Mode A (Stateless / Mission-Scoped)") + " | Sensors: " + (sim.sensor === "rfid_barcode" ? "Photo-Eye + RFID/Barcode" : "Photo-Eye Only"),
      "KPIs: " + sim.kpis.completed + " Completed | " + sim.kpis.ghosts + " Ghost Loads | " + sim.kpis.reconciled + " Reconciled | Integrity " + el.kpiIntegrity.textContent + " | Avg Handoff " + el.kpiHandoff.textContent,
      "Open WMS Exceptions: " + openExc,
      "Fleet: " + sim.robots.map((r) => r.id + "(" + Math.round(r.battery) + "%, " + r.state + ", load=" + (r.fleetLoadId || "null") + ")").join(" | "),
    ].join("\n");
    try {
      await navigator.clipboard.writeText(summary);
      showToast("Shift Summary copied to clipboard!");
    } catch (err) {
      showToast("Clipboard blocked — use Export Incident JSON");
    }
  }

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
        if (r.fault || r.waypoints.length === 0) continue;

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
      if (needsRender) {
        renderRobotsSvg();
        renderZones();
        if (uiAccum > 0.25) {
          uiAccum = 0;
          renderKpis();
          renderFleetCards();
          renderSelectedInspector();
        }
      }
    }

    requestAnimationFrame(tick);
  }

  el.btnModeA.addEventListener("click", () => {
    sim.mode = "stateless";
    addLog("warn", "sync", "Switched to Mode A: Stateless / Mission-Scoped (drift & zone contention enabled).");
    renderAll();
  });
  el.btnModeB.addEventListener("click", () => {
    sim.mode = "persistent";
    addLog("ok", "sync", "Switched to Mode B: Persistent Ledger + VDA 5050 Zone Reservations.");
    renderAll();
  });
  el.btnSensorEye.addEventListener("click", () => {
    sim.sensor = "photo_eye";
    addLog("warn", "sync", "Sensor stack set to Photo-Eye Only (occupied boolean without LPN re-read).");
    renderAll();
  });
  el.btnSensorRfid.addEventListener("click", () => {
    sim.sensor = "rfid_barcode";
    addLog("ok", "sync", "Sensor stack set to Photo-Eye + RFID/Barcode (automatic LPN verification enabled).");
    renderAll();
  });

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
  el.btnReset.addEventListener("click", () => resetAll(false));

  el.speedSlider.addEventListener("input", (e) => {
    sim.speed = Number(e.target.value);
    el.speedLabel.textContent = sim.speed.toFixed(2).replace(/\.00$/, ".0") + "x";
  });

  el.btnFaultEstop.addEventListener("click", () => injectFaultOnSelected("ESTOP"));
  el.btnFaultWifi.addEventListener("click", () => injectFaultOnSelected("WIFI_DROP"));
  el.btnFaultAbort.addEventListener("click", () => injectFaultOnSelected("ABORT"));
  el.btnDrainBat.addEventListener("click", () => injectFaultOnSelected("LOW_BAT"));
  el.btnRecover.addEventListener("click", recoverSelectedAmr);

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
  addLog("info", "sync", "v2 Multi-AMR SCADA/HMI ready. Click 'Play Fleet' or '+ Demo Wave (3 Jobs)' to watch AMR-07, AMR-12 & AMR-19 navigate ZONE-A / ZONE-B!");
  renderAll();
  requestAnimationFrame(tick);
})();
