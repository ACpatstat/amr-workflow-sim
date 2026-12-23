(() => {
  "use strict";

  const MAX_MESSAGES = 80;
  let messages = [];
  let recentTimestamps = [];
  let ws = null;
  let wsStatus = "SIMULATED"; // SIMULATED | CONNECTING | CONNECTED | ERROR
  let wsUrl = "";
  let statusListeners = [];

  const TOP_MODULE_LABELS = {
    lift_deck: "Lift-Deck (Pallet/Rack)",
    roller_conveyor: "Powered Roller Conveyor",
    tugger_hitch: "Tugger / Cart Hitch",
  };

  function buildFactsheet(serialNumber, sensorMode, hwConfig) {
    const hw = Object.assign(
      {
        topModule: "lift_deck",
        fleetSize: 3,
        maxSpeedMps: 1.8,
        maxPayloadKg: 1000,
        lidarRangeM: 1.6,
        batteryDrainMult: 1.0,
      },
      hwConfig || {}
    );
    const modLabel = TOP_MODULE_LABELS[hw.topModule] || TOP_MODULE_LABELS.lift_deck;
    return {
      headerId: Math.floor(Date.now() / 1000),
      timestamp: new Date().toISOString(),
      version: "2.0.0",
      manufacturer: "Sonic",
      seriesName: "T3L2",
      serialNumber: serialNumber || "T3L2-07",
      specsSource: "SIMULATED_DEFAULTS (no public Sonic T3L2 datasheet published; user-tunable via T3L2 Config)",
      typeSpecification: {
        seriesName: "T3L2",
        seriesDescription: "Sonic T3L2 Industrial AMR — " + modLabel,
        topModule: hw.topModule,
        topModuleLabel: modLabel,
        agvKinematic: "DIFF",
        agvClass: hw.topModule === "tugger_hitch" ? "TRACTOR" : "CARRIER",
        maxLoadMassKg: Number(hw.maxPayloadKg),
        fleetSizeConfigured: Number(hw.fleetSize),
        localizationTypes: ["SLAM_LIDAR", "GRID_ODOMETRY"],
        navigationTypes: ["AUTONOMOUS_ASTAR"],
      },
      physicalParameters: {
        note: "Simulated kinematics (live-tuned from T3L2 Config)",
        speedMinMps: 0.1,
        speedMaxMps: Number(hw.maxSpeedMps),
        accelerationMaxMps2: 0.8,
        decelerationMaxMps2: 1.2,
        lidarProtectiveFieldM: Number(hw.lidarRangeM),
        batteryDrainMultiplier: Number(hw.batteryDrainMult),
        heightMinM: 0.28,
        heightMaxM: 0.36,
        widthM: 0.82,
        lengthM: 1.18,
      },
      sensorSuite: {
        frontLidar: "270-deg Safety Laser Scanner (" + hw.lidarRangeM + "m protective field)",
        rearLidar: "270-deg Safety Laser Scanner (" + hw.lidarRangeM + "m protective field)",
        deckPresence: "Photo-Eye Optical Sensor",
        loadIdentity: sensorMode === "rfid_barcode" ? "UHF RFID + 2D Barcode Auto-Verify (ENABLED)" : "NOT_EQUIPPED (Photo-Eye Only)",
      },
      protocolLimits: {
        vda5050Version: "2.0.0",
        mqttTopics: [
          "uagv/v2/Sonic/" + (serialNumber || "T3L2-07") + "/order",
          "uagv/v2/Sonic/" + (serialNumber || "T3L2-07") + "/state",
          "uagv/v2/Sonic/" + (serialNumber || "T3L2-07") + "/factsheet",
          "uagv/v2/Sonic/" + (serialNumber || "T3L2-07") + "/connection",
        ],
      },
    };
  }

  function notifyStatus(detail) {
    statusListeners.forEach((fn) => {
      try { fn(wsStatus, detail || ""); } catch (_) {}
    });
  }

  function onStatus(fn) {
    statusListeners.push(fn);
  }

  function publish(serialNumber, topicKind, payload, opts) {
    const options = opts || {};
    const topic = "uagv/v2/Sonic/" + serialNumber + "/" + topicKind;
    const jsonStr = JSON.stringify(payload);
    const now = Date.now();
    const entry = {
      time: new Date(now).toTimeString().slice(0, 8),
      topic: topic,
      kind: topicKind,
      qos: options.qos !== undefined ? options.qos : (topicKind === "state" ? 0 : 1),
      retain: Boolean(options.retain || topicKind === "factsheet" || topicKind === "connection"),
      bytes: jsonStr.length,
      summary: options.summary || topicKind.toUpperCase(),
      payload: payload,
    };

    messages.unshift(entry);
    if (messages.length > MAX_MESSAGES) messages.pop();

    recentTimestamps.push(now);
    const cutoff = now - 5000;
    while (recentTimestamps.length && recentTimestamps[0] < cutoff) {
      recentTimestamps.shift();
    }

    if (ws && wsStatus === "CONNECTED" && ws.readyState === 1) {
      try {
        ws.send(JSON.stringify({ topic: topic, qos: entry.qos, retain: entry.retain, payload: payload }));
      } catch (_) {}
    }
    return entry;
  }

  function getRatePerSec() {
    const now = Date.now();
    const cutoff = now - 5000;
    while (recentTimestamps.length && recentTimestamps[0] < cutoff) {
      recentTimestamps.shift();
    }
    return Number((recentTimestamps.length / 5).toFixed(1));
  }

  function getMessages(filterKind) {
    if (!filterKind || filterKind === "all") return messages;
    return messages.filter((m) => m.kind === filterKind);
  }

  function connectWebSocket(url) {
    const clean = (url || "").trim();
    if (!clean || !/^wss?:\/\//i.test(clean)) {
      wsStatus = "ERROR";
      notifyStatus("URL must start with ws:// or wss://");
      return false;
    }
    disconnectWebSocket(true);
    wsUrl = clean;
    wsStatus = "CONNECTING";
    notifyStatus("Connecting to " + clean + "...");
    try {
      ws = new WebSocket(clean);
      ws.onopen = () => {
        wsStatus = "CONNECTED";
        notifyStatus("Streaming live VDA 5050 frames to " + clean);
      };
      ws.onerror = () => {
        wsStatus = "ERROR";
        notifyStatus("WebSocket connection failed (continuing on Local Simulated Broker)");
      };
      ws.onclose = () => {
        if (wsStatus === "CONNECTED" || wsStatus === "CONNECTING") {
          wsStatus = "SIMULATED";
          notifyStatus("Disconnected — back on Local Simulated Broker");
        }
        ws = null;
      };
      return true;
    } catch (err) {
      wsStatus = "ERROR";
      notifyStatus("WebSocket error: " + (err && err.message ? err.message : "blocked"));
      ws = null;
      return false;
    }
  }

  function disconnectWebSocket(silent) {
    if (ws) {
      try { ws.close(); } catch (_) {}
      ws = null;
    }
    wsStatus = "SIMULATED";
    if (!silent) notifyStatus("Local Simulated Broker active");
  }

  function getStatus() {
    return { status: wsStatus, url: wsUrl };
  }

  function reset() {
    messages = [];
    recentTimestamps = [];
  }

  const api = {
    buildFactsheet: buildFactsheet,
    publish: publish,
    getRatePerSec: getRatePerSec,
    getMessages: getMessages,
    connectWebSocket: connectWebSocket,
    disconnectWebSocket: disconnectWebSocket,
    getStatus: getStatus,
    onStatus: onStatus,
    reset: reset,
  };

  if (typeof window !== "undefined") window.AMRBroker = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
