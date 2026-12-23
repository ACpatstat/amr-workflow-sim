(() => {
  "use strict";

  const STATIONS = {
    DOCK:     { x: 140, y: 365, id: "STN-CHG-05" },
    PICK:     { x: 140, y: 165, id: "STN-PICK-01" },
    BUFFER:   { x: 365, y: 165, id: "STN-BUF-02" },
    CONVEYOR: { x: 535, y: 165, id: "STN-CONV-03" },
    DROP:     { x: 760, y: 165, id: "STN-DROP-04" },
    RETURN_SE:{ x: 760, y: 365, id: "WP-RET-01" },
  };

  const STEPS = [
    "IDLE",
    "DISPATCH_M1",
    "PICK_CONFIRM",
    "TRANSIT_BUFFER",
    "HANDOFF_M2",
    "CONVEYOR_XFER",
    "DROP_CONFIRM",
    "RETURN_DOCK",
  ];

  const SCENARIO_HINTS = {
    chained: "Chains Mission 1 (Pick → Buffer) into Mission 2 (Buffer → Conveyor → Drop). Watch what happens to loadId at the Buffer handoff!",
    fault_recovery: "Automatically injects a Mid-Transit E-Stop while carrying PALLET-4821 so you can compare Manual Recovery in Mode A vs Mode B.",
    presence_only: "Simulates a conveyor photo-eye detecting OCCUPIED without RFID/barcode binding. Watch Fleet & WMS desync in Mode A vs Mode B.",
  };

  const state = {
    mode: "stateless", // "stateless" | "persistent"
    scenario: "chained",
    playing: false,
    speed: 1.0,
    stepIndex: 0,
    palletId: "PALLET-4821",
    palletCounter: 4821,
    battery: 88,
    seq: 1,
    orderId: "NONE",
    orderUpdateId: 0,
    operatingMode: "AUTOMATIC",

    // Robot kinematics
    x: STATIONS.DOCK.x,
    y: STATIONS.DOCK.y,
    angle: -90,
    pathQueue: [],
    moving: false,
    onArrival: null,

    // Three-way truth
    physicalLoad: null,       // actual pallet sitting on the AMR deck
    fleetLoadId: null,        // what Fleet Manager thinks is on the AMR
    persistentLedgerId: null, // durable vehicle-bound ledger (used in Mode B)
    wmsLocation: "STN-PICK-01",
    wmsSynced: true,
    photoEyeOccupied: false,
    acks: { pick: false, transit: false, drop: false },
    desyncDetected: false,

    // Faults
    activeFault: null, // null | "ESTOP" | "OBSTACLE" | "WIFI_DROP" | "ABORT"
    autoFaultTriggered: false,
    stepTimer: null,
    logFilter: "all",
    logs: [],
  };

  // DOM refs
  const el = {
    btnModeA: document.getElementById("btn-mode-a"),
    btnModeB: document.getElementById("btn-mode-b"),
    statusPill: document.getElementById("global-status-pill"),
    statusText: document.getElementById("global-status-text"),
    scenarioHint: document.getElementById("scenario-hint"),
    hudBattery: document.getElementById("hud-battery"),
    hudPos: document.getElementById("hud-pos"),
    hudMission: document.getElementById("hud-mission"),

    amrUnit: document.getElementById("amr-unit"),
    amrChassis: document.getElementById("amr-chassis"),
    amrLidar: document.getElementById("amr-lidar"),
    amrChevron: document.getElementById("amr-chevron"),
    amrPayload: document.getElementById("amr-payload"),
    amrPayloadBox: document.getElementById("amr-payload-box"),
    amrBadgeGroup: document.getElementById("amr-badge-group"),
    amrBadgeBg: document.getElementById("amr-badge-bg"),
    amrBadgeText: document.getElementById("amr-badge-text"),
    trackActive: document.getElementById("track-active"),
    obstacleMarker: document.getElementById("obstacle-marker"),

    stnDock: document.getElementById("stn-dock"),
    stnPick: document.getElementById("stn-pick"),
    stnBuffer: document.getElementById("stn-buffer"),
    stnConveyor: document.getElementById("stn-conveyor"),
    stnDrop: document.getElementById("stn-drop"),
    pickPalletBadge: document.getElementById("pick-pallet-badge"),
    pickPalletText: document.getElementById("pick-pallet-text"),
    stnBufferStatus: document.getElementById("stn-buffer-status"),
    stnConveyorStatus: document.getElementById("stn-conveyor-status"),
    stnDropStatus: document.getElementById("stn-drop-status"),
    floorBannerTitle: document.getElementById("floor-banner-title"),
    floorBannerSub: document.getElementById("floor-banner-sub"),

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
    btnStep: document.getElementById("btn-step"),
    btnReset: document.getElementById("btn-reset"),
    speedSlider: document.getElementById("speed-slider"),
    speedLabel: document.getElementById("speed-label"),
    btnFaultEstop: document.getElementById("btn-fault-estop"),
    btnFaultObstacle: document.getElementById("btn-fault-obstacle"),
    btnFaultWifi: document.getElementById("btn-fault-wifi"),
    btnFaultAbort: document.getElementById("btn-fault-abort"),
    btnRecover: document.getElementById("btn-recover"),

    pipelineSteps: document.getElementById("pipeline-steps"),
    ackSummary: document.getElementById("ack-summary"),
    vdaJson: document.getElementById("vda-json"),
    packetSeq: document.getElementById("packet-seq"),
    eventLog: document.getElementById("event-log"),

    btnOpenNotes: document.getElementById("btn-open-notes"),
    btnCloseNotes: document.getElementById("btn-close-notes"),
    notesDrawer: document.getElementById("notes-drawer"),
    drawerBackdrop: document.getElementById("drawer-backdrop"),
  };

  function nowStamp() {
    const d = new Date();
    return d.toTimeString().slice(0, 8);
  }

  function addLog(level, category, msg) {
    state.logs.unshift({ time: nowStamp(), level, category, msg });
    if (state.logs.length > 80) state.logs.pop();
    renderLogs();
  }

  function renderLogs() {
    const filtered = state.logs.filter((item) => {
      if (state.logFilter === "all") return true;
      return item.category === state.logFilter;
    });
    el.eventLog.innerHTML = filtered
      .map(
        (item) => `
        <div class="log-entry ${item.level}">
          <div class="log-meta">
            <span>${item.time}</span>
            <span>${item.category.toUpperCase()}</span>
          </div>
          <div class="log-msg">${item.msg}</div>
        </div>`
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
        return `<span class="${cls}">${match}</span>`;
      }
    );
  }

  function updateVdaPacket() {
    state.seq += 1;
    const loads = state.fleetLoadId
      ? [
          {
            loadId: state.fleetLoadId,
            loadType: "EUR_PALLET_1200x800",
            boundingBoxReference: { x: 0.0, y: 0.0, z: 0.35 },
            weightKg: 340,
            ledgerBound: state.mode === "persistent",
          },
        ]
      : [];

    const errors = [];
    if (state.activeFault) {
      errors.push({
        errorType: state.activeFault,
        errorLevel: state.activeFault === "OBSTACLE" ? "WARNING" : "FATAL",
        errorDescription:
          state.activeFault === "ESTOP"
            ? "Hardware E-Stop circuit opened"
            : state.activeFault === "OBSTACLE"
            ? "Lidar safety field obstructed"
            : state.activeFault === "WIFI_DROP"
            ? "MQTT broker heartbeat timeout"
            : "Mission aborted by operator",
      });
    }
    if (state.desyncDetected) {
      errors.push({
        errorType: "ASSET_STATE_DESYNC",
        errorLevel: "FATAL",
        errorDescription: "Physical deck occupied while Fleet loadId is null",
      });
    }

    const packet = {
      headerId: state.seq,
      timestamp: new Date().toISOString(),
      version: "2.0.0",
      serialNumber: "AMR-07",
      orderId: state.orderId,
      orderUpdateId: state.orderUpdateId,
      operatingMode: state.activeFault ? "MANUAL" : state.operatingMode,
      agvPosition: {
        x: Number((state.x / 12).toFixed(1)),
        y: Number(((460 - state.y) / 12).toFixed(1)),
        theta: Number(((state.angle * Math.PI) / 180).toFixed(2)),
      },
      batteryState: { batteryCharge: Math.round(state.battery), charging: state.stepIndex === 0 },
      sensors: { deckPhotoEye: Boolean(state.physicalLoad) },
      loads,
      handoffAck: {
        pick_confirmed: state.acks.pick,
        in_transit: state.acks.transit,
        drop_confirmed: state.acks.drop,
      },
      errors,
    };

    el.packetSeq.textContent = `seq #${state.seq}`;
    el.vdaJson.innerHTML = highlightJson(packet);
  }

  function updateUI() {
    // Mode buttons
    el.btnModeA.className = "mode-btn" + (state.mode === "stateless" ? " active-danger" : "");
    el.btnModeB.className = "mode-btn" + (state.mode === "persistent" ? " active-safe" : "");

    // Global status pill
    if (state.activeFault) {
      el.statusPill.className = "status-pill status-fault";
      el.statusText.textContent = `FAULT · ${state.activeFault}`;
    } else if (state.desyncDetected) {
      el.statusPill.className = "status-pill status-fault";
      el.statusText.textContent = "DESYNC · GHOST LOAD";
    } else if (state.playing || state.moving) {
      el.statusPill.className = "status-pill status-running";
      el.statusText.textContent = `ACTIVE · ${STEPS[state.stepIndex]}`;
    } else if (state.stepIndex === STEPS.length - 1) {
      el.statusPill.className = "status-pill status-ok";
      el.statusText.textContent = "CYCLE COMPLETE";
    } else {
      el.statusPill.className = "status-pill status-idle";
      el.statusText.textContent = "IDLE · READY";
    }

    // HUD
    el.hudBattery.textContent = `${Math.round(state.battery)}%`;
    el.hudPos.textContent = `(${(state.x / 12).toFixed(1)}, ${((460 - state.y) / 12).toFixed(1)})`;
    el.hudMission.textContent = state.orderId;

    // Robot SVG transform
    el.amrUnit.setAttribute("transform", `translate(${state.x.toFixed(1)}, ${state.y.toFixed(1)}) rotate(${state.angle.toFixed(1)})`);
    el.amrBadgeGroup.setAttribute("transform", `rotate(${(-state.angle).toFixed(1)}) translate(0, -34)`);

    // Robot colors & payload visual
    const hasPhysical = Boolean(state.physicalLoad);
    const isGhost = hasPhysical && !state.fleetLoadId;

    el.amrPayload.style.display = hasPhysical ? "block" : "none";
    if (isGhost) {
      el.amrPayloadBox.setAttribute("fill", "#f43f5e");
      el.amrPayloadBox.setAttribute("stroke", "#fecdd3");
      el.amrBadgeBg.setAttribute("stroke", "#f43f5e");
      el.amrBadgeBg.setAttribute("x", "-78");
      el.amrBadgeBg.setAttribute("width", "156");
      el.amrBadgeText.textContent = "GHOST LOAD (ID: NULL)";
      el.amrBadgeText.setAttribute("fill", "#fda4af");
    } else if (hasPhysical) {
      el.amrPayloadBox.setAttribute("fill", "#10b981");
      el.amrPayloadBox.setAttribute("stroke", "#d1fae5");
      el.amrBadgeBg.setAttribute("stroke", "#10b981");
      el.amrBadgeBg.setAttribute("x", "-68");
      el.amrBadgeBg.setAttribute("width", "136");
      el.amrBadgeText.textContent = `AMR-07 · ${state.fleetLoadId}`;
      el.amrBadgeText.setAttribute("fill", "#6ee7b7");
    } else {
      el.amrBadgeBg.setAttribute("stroke", "#22d3ee");
      el.amrBadgeBg.setAttribute("x", "-56");
      el.amrBadgeBg.setAttribute("width", "112");
      el.amrBadgeText.textContent = "AMR-07 · EMPTY";
      el.amrBadgeText.setAttribute("fill", "#e6edf7");
    }

    if (state.activeFault) {
      el.amrChassis.setAttribute("stroke", "#f43f5e");
      el.amrChassis.setAttribute("filter", "url(#glow-red)");
      el.amrLidar.setAttribute("fill", "#f43f5e");
      el.amrLidar.setAttribute("stroke", "#f43f5e");
      el.amrChevron.setAttribute("fill", "#f43f5e");
    } else {
      el.amrChassis.setAttribute("stroke", "#22d3ee");
      el.amrChassis.setAttribute("filter", "url(#glow-cyan)");
      el.amrLidar.setAttribute("fill", "#22d3ee");
      el.amrLidar.setAttribute("stroke", "#22d3ee");
      el.amrChevron.setAttribute("fill", "#22d3ee");
    }

    // Station highlights
    [el.stnDock, el.stnPick, el.stnBuffer, el.stnConveyor, el.stnDrop].forEach((s) => {
      s.classList.remove("active", "alert", "synced");
    });
    const curStep = STEPS[state.stepIndex];
    if (curStep === "IDLE" || curStep === "RETURN_DOCK") el.stnDock.classList.add("active");
    if (curStep === "DISPATCH_M1" || curStep === "PICK_CONFIRM") el.stnPick.classList.add("active");
    if (curStep === "TRANSIT_BUFFER" || curStep === "HANDOFF_M2") {
      el.stnBuffer.classList.add(state.desyncDetected ? "alert" : "active");
    }
    if (curStep === "CONVEYOR_XFER") {
      el.stnConveyor.classList.add(state.desyncDetected ? "alert" : "active");
    }
    if (curStep === "DROP_CONFIRM") {
      el.stnDrop.classList.add(state.desyncDetected ? "alert" : "synced");
    }

    // Pick station badge
    const palletAtPick = state.wmsLocation === "STN-PICK-01" && !state.physicalLoad;
    el.pickPalletBadge.style.opacity = palletAtPick ? "1" : "0.2";
    el.pickPalletText.textContent = palletAtPick ? state.palletId : "EMPTY";

    // Conveyor & Drop station text
    el.stnConveyorStatus.textContent =
      curStep === "CONVEYOR_XFER"
        ? state.desyncDetected
          ? "PHOTO-EYE: OCCUPIED (ID?)"
          : "PLC INTERLOCK: VERIFIED"
        : "PHOTO-EYE: CLEAR";

    el.stnDropStatus.textContent =
      state.wmsLocation === "STN-DROP-04"
        ? `RECEIVED ${state.palletId}`
        : state.desyncDetected && curStep === "DROP_CONFIRM"
        ? "REJECTED: UNKNOWN LOAD"
        : "WMS WAITING";

    // Wi-Fi banner
    if (state.activeFault === "WIFI_DROP") {
      el.floorBannerTitle.textContent = "VDA 5050 MQTT BROKER · OFFLINE";
      el.floorBannerSub.textContent = "PACKET LOSS 100% · RECONNECTING...";
      el.floorBannerSub.setAttribute("fill", "#fda4af");
    } else {
      el.floorBannerTitle.textContent = "VDA 5050 MQTT BROKER";
      el.floorBannerSub.textContent =
        state.mode === "persistent"
          ? "CONNECTED · PERSISTENT LEDGER ON"
          : "CONNECTED · MISSION-SCOPED ONLY";
      el.floorBannerSub.setAttribute("fill", state.mode === "persistent" ? "#6ee7b7" : "#94a3b8");
    }

    el.obstacleMarker.style.display = state.activeFault === "OBSTACLE" ? "block" : "none";

    // 3-Way Truth Cards
    // 1. Physical
    el.valPhysical.textContent = state.physicalLoad
      ? `${state.physicalLoad} on deck`
      : "No physical load";
    el.metaPhysical.textContent = state.physicalLoad
      ? "Photo-eye: OCCUPIED · Deck weight: 340 kg"
      : "Photo-eye: CLEAR · Deck weight: 0 kg";
    el.chipPhysical.textContent = state.physicalLoad ? "OCCUPIED" : "CLEAR";
    el.chipPhysical.className = "sync-chip " + (state.physicalLoad ? "chip-ok" : "chip-neutral");
    el.cardPhysical.className = "sync-card" + (state.physicalLoad ? " state-ok" : "");

    // 2. Fleet Manager
    el.valFleet.textContent = state.fleetLoadId ? `loadId: "${state.fleetLoadId}"` : "loadId: null";
    el.metaFleet.textContent =
      state.mode === "persistent"
        ? `Scope: Vehicle Ledger (${state.persistentLedgerId || "empty"})`
        : "Scope: Mission-scoped (ephemeral)";
    if (isGhost) {
      el.chipFleet.textContent = "DROPPED!";
      el.chipFleet.className = "sync-chip chip-error";
      el.cardFleet.className = "sync-card state-error";
    } else if (state.fleetLoadId) {
      el.chipFleet.textContent = state.mode === "persistent" ? "LOCKED" : "TRACKING";
      el.chipFleet.className = "sync-chip chip-ok";
      el.cardFleet.className = "sync-card state-ok";
    } else {
      el.chipFleet.textContent = "EMPTY";
      el.chipFleet.className = "sync-chip chip-neutral";
      el.cardFleet.className = "sync-card";
    }

    // 3. WMS
    if (state.desyncDetected) {
      el.chipWms.textContent = "DESYNC";
      el.chipWms.className = "sync-chip chip-error";
      el.cardWms.className = "sync-card state-error";
      el.valWms.textContent = `ORPHANED: ${state.palletId}`;
      el.metaWms.textContent = "Fleet reports null while physical deck is occupied!";
    } else {
      el.chipWms.textContent = "SYNCED";
      el.chipWms.className = "sync-chip chip-ok";
      el.cardWms.className = "sync-card state-ok";
      el.valWms.textContent = `${state.palletId} @ ${state.wmsLocation}`;
      const ackList = [];
      if (state.acks.pick) ackList.push("pick_confirmed");
      if (state.acks.transit) ackList.push("in_transit");
      if (state.acks.drop) ackList.push("drop_confirmed");
      el.metaWms.textContent = ackList.length ? `ACKs: ${ackList.join(" → ")}` : "Last ACK: awaiting pick";
    }

    // Pipeline steps
    const items = el.pipelineSteps.querySelectorAll("li");
    items.forEach((li, idx) => {
      li.classList.remove("active", "done", "failed");
      if (idx < state.stepIndex) {
        li.classList.add(state.desyncDetected && idx >= 4 ? "failed" : "done");
      } else if (idx === state.stepIndex) {
        li.classList.add(state.activeFault || state.desyncDetected ? "failed" : "active");
      }
    });

    const ackCount = [state.acks.pick, state.acks.transit, state.acks.drop].filter(Boolean).length;
    el.ackSummary.textContent = `ACKs: ${ackCount}/3`;

    // Buttons
    el.btnPlay.innerHTML = state.playing ? "&#10074;&#10074; Pause" : "&#9654; Play";
    el.btnRecover.disabled = !state.activeFault && !state.desyncDetected;

    updateVdaPacket();
  }

  function moveAlong(waypoints, onDone) {
    state.pathQueue = waypoints.map((wp) => ({ ...wp }));
    state.moving = true;
    state.onArrival = onDone;

    // Draw active path preview
    const pts = [{ x: state.x, y: state.y }, ...state.pathQueue];
    const d = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
    el.trackActive.setAttribute("d", d);
  }

  function executeStep(idx) {
    state.stepIndex = idx;
    const step = STEPS[idx];

    if (step === "DISPATCH_M1") {
      state.orderId = "ORD-M1-PICK";
      state.orderUpdateId = 1;
      addLog("info", "sync", `Dispatched Mission 1 (${state.orderId}): Dock → Pick Station (${state.palletId}).`);
      moveAlong([STATIONS.PICK], () => {
        if (state.playing) scheduleNextStep();
      });
    } else if (step === "PICK_CONFIRM") {
      state.physicalLoad = state.palletId;
      state.photoEyeOccupied = true;

      if (state.scenario === "presence_only" && state.mode === "stateless") {
        state.fleetLoadId = null;
        state.desyncDetected = true;
        state.wmsLocation = "UNKNOWN (PICK-01?)";
        addLog(
          "error",
          "fault",
          `[MODE A · PRESENCE-ONLY] Photo-eye triggered OCCUPIED, but no RFID/barcode Asset ID was bound! Fleet has loadId: null while ${state.palletId} is physically on deck.`
        );
      } else {
        state.fleetLoadId = state.palletId;
        state.acks.pick = true;
        state.wmsLocation = "IN_TRANSIT (AMR-07)";
        if (state.mode === "persistent") {
          state.persistentLedgerId = state.palletId;
          addLog(
            "ok",
            "sync",
            `[MODE B · ATOMIC PICK] Barcode verified ${state.palletId}. Bound to Vehicle Persistent Ledger + emitted pick_confirmed ACK to WMS.`
          );
        } else {
          addLog(
            "info",
            "sync",
            `[MODE A] Picked ${state.palletId}. Stored loadId inside Mission 1 ephemeral context only.`
          );
        }
      }
      updateUI();
      if (state.playing) scheduleNextStep();
    } else if (step === "TRANSIT_BUFFER") {
      state.acks.transit = !state.desyncDetected;
      addLog("info", "sync", "AMR-07 moving from Pick Station → Buffer Rack (STN-BUF-02).");
      moveAlong([STATIONS.BUFFER], () => {
        if (state.scenario === "fault_recovery" && !state.autoFaultTriggered) {
          state.autoFaultTriggered = true;
          injectFault("ESTOP");
          return;
        }
        if (state.playing) scheduleNextStep();
      });
    } else if (step === "HANDOFF_M2") {
      // THE KILLER DEMO MOMENT: Mission 1 completes -> Mission 2 begins
      state.orderId = "ORD-M2-DROP";
      state.orderUpdateId = 1;
      if (state.mode === "stateless") {
        if (state.physicalLoad) {
          state.fleetLoadId = null; // Mission 1 closed -> mission-scoped loadId wiped!
          state.desyncDetected = true;
          state.wmsSynced = false;
          addLog(
            "error",
            "fault",
            `[MODE A · ROOT CAUSE #1] Mission 1 completed at Buffer Rack and Mission 2 (${state.orderId}) started WITHOUT a handoff payload! Fleet Manager wiped loadId → null even though ${state.physicalLoad} is still on deck!`
          );
        }
      } else {
        state.fleetLoadId = state.persistentLedgerId;
        state.desyncDetected = false;
        addLog(
          "ok",
          "sync",
          `[MODE B · LEDGER CARRYOVER] Mission 1 → Mission 2 boundary crossed. Persistent Vehicle Ledger automatically carried ${state.persistentLedgerId} into ${state.orderId} with VDA 5050 loads[] intact!`
        );
      }
      updateUI();
      if (state.playing) scheduleNextStep();
    } else if (step === "CONVEYOR_XFER") {
      addLog("info", "sync", "AMR-07 advancing to Conveyor PLC Handoff (STN-CONV-03).");
      moveAlong([STATIONS.CONVEYOR], () => {
        if (state.desyncDetected) {
          addLog(
            "warn",
            "fault",
            `[PLC INTERLOCK WARNING] Conveyor photo-eye sees OCCUPIED, but Fleet Manager reports loads: []. Transfer proceeds blind — WMS cannot track ${state.palletId}!`
          );
        } else {
          addLog(
            "ok",
            "sync",
            `[PLC INTERLOCK OK] Conveyor photo-eye + VDA 5050 loads[0].loadId ("${state.fleetLoadId}") match. Interlock cleared.`
          );
        }
        updateUI();
        if (state.playing) scheduleNextStep();
      });
    } else if (step === "DROP_CONFIRM") {
      addLog("info", "sync", "AMR-07 advancing to Outbound Drop Station (STN-DROP-04).");
      moveAlong([STATIONS.DROP], () => {
        if (state.desyncDetected) {
          state.physicalLoad = null;
          state.photoEyeOccupied = false;
          addLog(
            "error",
            "fault",
            `[WMS RECEIPT FAILURE] Pallet physically offloaded at Drop Station, but AMR had loadId: null. WMS never received drop_confirmed — ${state.palletId} is now stuck as ghost inventory requiring manual cycle count!`
          );
        } else {
          state.physicalLoad = null;
          state.fleetLoadId = null;
          state.persistentLedgerId = null;
          state.photoEyeOccupied = false;
          state.acks.drop = true;
          state.wmsLocation = "STN-DROP-04";
          addLog(
            "ok",
            "sync",
            `[ATOMIC DROP CONFIRMED] ${state.palletId} offloaded at STN-DROP-04. Emitted drop_confirmed ACK, cleared Vehicle Ledger, and updated WMS inventory atomically.`
          );
        }
        updateUI();
        if (state.playing) scheduleNextStep();
      });
    } else if (step === "RETURN_DOCK") {
      state.orderId = "ORD-RETURN-CHG";
      addLog("info", "sync", "AMR-07 returning to Charging Dock (STN-CHG-05).");
      moveAlong([STATIONS.RETURN_SE, STATIONS.DOCK], () => {
        state.playing = false;
        state.orderId = "NONE";
        el.trackActive.setAttribute("d", "");
        addLog("info", "sync", "Cycle finished at Charging Dock. Click Reset or Play to run another cycle.");
        updateUI();
      });
    }

    updateUI();
  }

  function scheduleNextStep() {
    clearTimeout(state.stepTimer);
    if (!state.playing || state.activeFault) return;
    const delay = Math.max(350, Math.round(1150 / state.speed));
    state.stepTimer = setTimeout(() => {
      if (!state.playing || state.activeFault || state.moving) return;
      if (state.stepIndex < STEPS.length - 1) {
        executeStep(state.stepIndex + 1);
      }
    }, delay);
  }

  function injectFault(faultType) {
    if (state.stepIndex === 0 && !state.moving) {
      addLog("warn", "fault", "Start the mission first (Play or Step) before injecting a mid-workflow fault.");
      return;
    }
    clearTimeout(state.stepTimer);
    state.playing = false;
    state.activeFault = faultType;

    if (faultType === "ABORT" && state.mode === "stateless" && state.physicalLoad) {
      state.fleetLoadId = null;
      state.desyncDetected = true;
      addLog(
        "error",
        "fault",
        `[MODE A · MISSION ABORT] Aborting ${state.orderId} purged mission-scoped loadId → null while ${state.physicalLoad} is still sitting on the AMR!`
      );
    } else if (faultType === "WIFI_DROP") {
      addLog(
        "warn",
        "fault",
        state.mode === "persistent"
          ? "[WIFI DROP] MQTT link lost. AMR-07 caches persistent ledger locally with sequence numbers for idempotent reconciliation on reconnect."
          : "[WIFI DROP] MQTT link lost! Stateless broker timed out session and dropped ephemeral mission context."
      );
      if (state.mode === "stateless" && state.physicalLoad) {
        state.fleetLoadId = null;
        state.desyncDetected = true;
      }
    } else if (faultType === "ESTOP") {
      addLog(
        "error",
        "fault",
        `[E-STOP TRIGGERED] Hardware safety loop opened. Robot halted immediately. Press "Manual Recovery" to compare Mode A vs Mode B recovery.`
      );
    } else if (faultType === "OBSTACLE") {
      addLog(
        "warn",
        "fault",
        `[OBSTACLE DETECTED] Lidar safety field obstructed in aisle. Press "Manual Recovery" once aisle is cleared.`
      );
    } else {
      addLog(
        "warn",
        "fault",
        `[MODE B · MISSION ABORT] Mission ${state.orderId} canceled, but Persistent Vehicle Ledger preserved ${state.persistentLedgerId || "empty state"}!`
      );
    }

    updateUI();
  }

  function runManualRecovery() {
    const prevFault = state.activeFault;
    state.activeFault = null;

    if (state.mode === "stateless") {
      if (state.physicalLoad) {
        state.fleetLoadId = null;
        state.desyncDetected = true;
        addLog(
          "error",
          "fault",
          `[MODE A · RECOVERY WIPE] Manual recovery after ${prevFault || "DESYNC"} reset the AMR controller to IDLE/EMPTY. loadId is now NULL even though ${state.physicalLoad} is physically on deck!`
        );
      } else {
        addLog("info", "sync", "[MODE A] Manual recovery complete. Robot cleared to resume.");
      }
    } else {
      if (state.physicalLoad) {
        state.fleetLoadId = state.persistentLedgerId || state.physicalLoad;
        state.persistentLedgerId = state.fleetLoadId;
        state.desyncDetected = false;
        addLog(
          "ok",
          "sync",
          `[MODE B · RECONCILIATION GATE] Recovery checked photo-eye (OCCUPIED) + barcode re-verify against Persistent Ledger → restored ${state.fleetLoadId} cleanly with zero state loss!`
        );
      } else {
        state.desyncDetected = false;
        addLog("ok", "sync", "[MODE B] Reconciliation gate verified deck CLEAR. Safe to resume.");
      }
    }

    updateUI();
  }

  function resetSim(silent = false) {
    clearTimeout(state.stepTimer);
    state.playing = false;
    state.moving = false;
    state.pathQueue = [];
    state.onArrival = null;
    state.stepIndex = 0;
    state.x = STATIONS.DOCK.x;
    state.y = STATIONS.DOCK.y;
    state.angle = -90;
    state.orderId = "NONE";
    state.orderUpdateId = 0;
    state.physicalLoad = null;
    state.fleetLoadId = null;
    state.persistentLedgerId = null;
    state.wmsLocation = "STN-PICK-01";
    state.wmsSynced = true;
    state.photoEyeOccupied = false;
    state.acks = { pick: false, transit: false, drop: false };
    state.desyncDetected = false;
    state.activeFault = null;
    state.autoFaultTriggered = false;
    state.battery = 88;
    el.trackActive.setAttribute("d", "");

    if (!silent) {
      addLog(
        "info",
        "sync",
        `Simulator reset (${state.mode === "persistent" ? "Mode B: Persistent Ledger + VDA 5050" : "Mode A: Stateless / Mission-Scoped"}). Ready to run.`
      );
    }
    updateUI();
  }

  // Animation loop
  let lastTs = performance.now();
  function tick(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    if (state.moving && !state.activeFault && state.pathQueue.length > 0) {
      const target = state.pathQueue[0];
      const dx = target.x - state.x;
      const dy = target.y - state.y;
      const dist = Math.hypot(dx, dy);
      const pxPerSec = 135 * state.speed;
      const stepDist = pxPerSec * dt;

      if (dist > 0.5) {
        state.angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      }

      if (dist <= stepDist) {
        state.x = target.x;
        state.y = target.y;
        state.pathQueue.shift();
        if (state.pathQueue.length === 0) {
          state.moving = false;
          const cb = state.onArrival;
          state.onArrival = null;
          updateUI();
          if (cb) cb();
        }
      } else {
        state.x += (dx / dist) * stepDist;
        state.y += (dy / dist) * stepDist;
        state.battery = Math.max(20, state.battery - dt * 0.45);
      }

      // Lightweight live transform update during motion
      el.amrUnit.setAttribute(
        "transform",
        `translate(${state.x.toFixed(1)}, ${state.y.toFixed(1)}) rotate(${state.angle.toFixed(1)})`
      );
      el.amrBadgeGroup.setAttribute(
        "transform",
        `rotate(${(-state.angle).toFixed(1)}) translate(0, -34)`
      );
      el.hudPos.textContent = `(${(state.x / 12).toFixed(1)}, ${((460 - state.y) / 12).toFixed(1)})`;
      el.hudBattery.textContent = `${Math.round(state.battery)}%`;
    }

    requestAnimationFrame(tick);
  }

  // Event wiring
  function setMode(mode) {
    if (state.mode === mode) return;
    state.mode = mode;
    resetSim(true);
    addLog(
      mode === "persistent" ? "ok" : "warn",
      "sync",
      mode === "persistent"
        ? "Switched to Mode B: Persistent Vehicle Asset-Ledger + VDA 5050 Atomic Handoffs."
        : "Switched to Mode A: Stateless / Mission-Scoped (demonstrates why AMR loads get dropped)."
    );
    updateUI();
  }

  el.btnModeA.addEventListener("click", () => setMode("stateless"));
  el.btnModeB.addEventListener("click", () => setMode("persistent"));

  document.querySelectorAll(".scenario-pills .pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".scenario-pills .pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.scenario = btn.dataset.scenario;
      el.scenarioHint.textContent = SCENARIO_HINTS[state.scenario];
      resetSim(true);
      addLog("info", "sync", `Loaded scenario: ${btn.textContent.trim()}`);
      updateUI();
    });
  });

  el.btnPlay.addEventListener("click", () => {
    if (state.activeFault) {
      addLog("warn", "fault", "Clear the active fault with Manual Recovery before resuming.");
      return;
    }
    if (state.stepIndex >= STEPS.length - 1 && !state.moving) {
      resetSim(true);
    }
    state.playing = !state.playing;
    if (state.playing) {
      if (state.stepIndex === 0 && !state.moving) {
        executeStep(1);
      } else if (!state.moving) {
        scheduleNextStep();
      }
    } else {
      clearTimeout(state.stepTimer);
    }
    updateUI();
  });

  el.btnStep.addEventListener("click", () => {
    if (state.activeFault) {
      addLog("warn", "fault", "Clear the active fault with Manual Recovery before stepping.");
      return;
    }
    if (state.moving) return;
    state.playing = false;
    clearTimeout(state.stepTimer);
    if (state.stepIndex < STEPS.length - 1) {
      executeStep(state.stepIndex + 1);
    } else {
      resetSim();
    }
  });

  el.btnReset.addEventListener("click", () => resetSim());

  el.speedSlider.addEventListener("input", (e) => {
    state.speed = Number(e.target.value);
    el.speedLabel.textContent = `${state.speed.toFixed(2).replace(/\.00$/, ".0")}x`;
  });

  el.btnFaultEstop.addEventListener("click", () => injectFault("ESTOP"));
  el.btnFaultObstacle.addEventListener("click", () => injectFault("OBSTACLE"));
  el.btnFaultWifi.addEventListener("click", () => injectFault("WIFI_DROP"));
  el.btnFaultAbort.addEventListener("click", () => injectFault("ABORT"));
  el.btnRecover.addEventListener("click", () => runManualRecovery());

  document.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.logFilter = btn.dataset.filter;
      renderLogs();
    });
  });

  // Drawer controls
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

  // Init
  addLog(
    "info",
    "sync",
    "HMI initialized. Press Play in Mode A (Stateless) to watch a load drop at the Buffer handoff, then toggle to Mode B (Persistent Ledger + VDA 5050) to see the fix!"
  );
  updateUI();
  requestAnimationFrame(tick);
})();
