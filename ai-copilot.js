(() => {
  "use strict";

  const VALID_STATIONS = ["PICK-01", "BUF-02", "CONV-PLC", "DROP-04"];
  const VALID_ROBOTS = ["T3L2-07", "T3L2-12", "T3L2-19", "T3L2-24", "T3L2-31"];

  function extractRobotId(text) {
    const m = (text || "").toUpperCase().match(/(?:T3L2|AMR)-(07|12|19|24|31)/);
    return m ? "T3L2-" + m[1] : null;
  }

  function parseCommand(rawText) {
    const text = (rawText || "").trim();
    const lower = text.toLowerCase();
    if (!lower) return { type: "EMPTY", message: "Enter a Sonic T3L2 fleet command." };

    if (/\b(stress\s*test|stress)\b/.test(lower)) {
      return { type: "STRESS_TEST" };
    }
    if (/\b(reconcile\s*all|reconcile|fix\s*ghosts?)\b/.test(lower)) {
      return { type: "RECONCILE_ALL" };
    }
    if (/\b(clear\s*obstacles?|unblock|clear\s*aisle)\b/.test(lower)) {
      return { type: "CLEAR_OBSTACLES" };
    }
    if (/\b(block\s*aisle|drop\s*forklift|drop\s*obstacle|block)\b/.test(lower)) {
      return { type: "BLOCK_AISLE" };
    }
    if (/\b(vda\s*5050|vda5050|persistent|mode\s*b)\b/.test(lower)) {
      return { type: "SET_MODE", mode: "persistent" };
    }
    if (/\b(stateless|mode\s*a)\b/.test(lower)) {
      return { type: "SET_MODE", mode: "stateless" };
    }
    if (/\b(rfid|barcode)\b/.test(lower)) {
      return { type: "SET_SENSOR", sensor: "rfid_barcode" };
    }
    if (/\b(photo\s*eye|photoeye)\b/.test(lower)) {
      return { type: "SET_SENSOR", sensor: "photo_eye" };
    }
    if (/\b(demo|walkthrough)\b/.test(lower)) {
      return { type: "START_DEMO" };
    }

    // Fault commands: fault estop T3L2-07 | fault estop AMR-07 | fault plc | fault wifi T3L2-12 | fault abort
    if (/\b(fault|inject|estop|e-stop|plc\s*timeout)\b/.test(lower)) {
      const robotId = extractRobotId(text);
      if (/\bplc\b/.test(lower)) return { type: "FAULT", fault: "PLC_TIMEOUT", robotId: robotId };
      if (/\b(wifi|wi-fi|mqtt)\b/.test(lower)) return { type: "FAULT", fault: "WIFI_DROP", robotId: robotId };
      if (/\babort\b/.test(lower)) return { type: "FAULT", fault: "ABORT", robotId: robotId };
      if (/\b(battery|bat)\b/.test(lower)) return { type: "FAULT", fault: "LOW_BAT", robotId: robotId };
      return { type: "FAULT", fault: "ESTOP", robotId: robotId };
    }

    if (/\b(pause|stop)\b/.test(lower) && !/e-stop|estop/.test(lower)) {
      return { type: "PAUSE" };
    }
    if (/\b(play|resume|start)\b/.test(lower)) {
      return { type: "PLAY" };
    }
    if (/\b(reset)\b/.test(lower)) {
      return { type: "RESET" };
    }

    // Dispatch command: dispatch [rush] [LPN-904] from PICK-01 to DROP-04 [on T3L2-07 | AMR-07]
    if (/\b(dispatch|send|queue|move)\b/.test(lower)) {
      const upper = text.toUpperCase();
      const priority = /\bRUSH\b/.test(upper) ? "RUSH" : "NORMAL";
      const lpnMatch = upper.match(/\b(LPN-[A-Z0-9]+|PALLET-[A-Z0-9]+)\b/);
      const robotId = extractRobotId(upper);

      const stationsFound = [];
      const stnRegex = /\b(PICK-\d+|BUF-\d+|CONV-PLC|DROP-\d+|CHARGE-\d+)\b/g;
      let m;
      while ((m = stnRegex.exec(upper)) !== null) {
        stationsFound.push(m[1]);
      }

      const origin = stationsFound[0] || "PICK-01";
      let dest = stationsFound[1] || "DROP-04";
      if (origin === dest) dest = origin === "DROP-04" ? "PICK-01" : "DROP-04";

      return {
        type: "DISPATCH",
        origin: origin,
        dest: dest,
        lpn: lpnMatch ? lpnMatch[1] : "",
        priority: priority,
        targetRobot: robotId && VALID_ROBOTS.indexOf(robotId) !== -1 ? robotId : "AUTO",
      };
    }

    return {
      type: "UNKNOWN",
      message: "Unrecognized command. Try: 'dispatch rush LPN-904 from PICK-01 to DROP-04', 'fault estop T3L2-07', 'fault plc', 'block aisle', 'reconcile all', or 'stress test'.",
    };
  }

  function analyzeFleet(snapshot) {
    const findings = [];
    let recommendedFix = null;

    const openExc = snapshot.exceptions.filter((e) => !e.resolved);
    const blockedRobots = snapshot.robots.filter((r) => r.pathBlocked);
    const lowBat = snapshot.robots.filter((r) => r.battery <= 28);
    const faulted = snapshot.robots.filter((r) => r.fault);

    if (snapshot.plcTimeoutActive) {
      findings.push({
        severity: "error",
        text: "CONV-PLC Handshake Timeout active: TRANSFER_ACK / SAFETY_INTERLOCK_OK dropped. " +
          (snapshot.mode === "persistent"
            ? "Mode B 2PC is holding Sonic T3L2 asset in PENDING_COMMIT safely."
            : "Mode A stateless transfer orphaned load — switch to VDA 5050 + 2PC!"),
      });
      if (!recommendedFix) {
        recommendedFix = { label: "Restore PLC Interlock & Switch to VDA 5050", action: "FIX_PLC_AND_VDA" };
      }
    }

    if (openExc.length > 0) {
      findings.push({
        severity: "error",
        text: openExc.length + " open WMS Ghost Load exception(s). Root cause: " +
          (snapshot.mode === "stateless" ? "Mission-scoped state wiped loadId" : "Sensor mismatch") +
          (snapshot.sensor === "photo_eye" ? " with Photo-Eye Only (no RFID LPN re-read)." : "."),
      });
      if (!recommendedFix) {
        recommendedFix = { label: "Reconcile All + Enable VDA 5050 & RFID", action: "FIX_HARDEN_AND_RECONCILE" };
      }
    }

    if (blockedRobots.length > 0) {
      findings.push({
        severity: "warn",
        text: blockedRobots.map((r) => r.id).join(", ") + " reporting PATH_BLOCKED due to aisle obstacles.",
      });
      if (!recommendedFix) {
        recommendedFix = { label: "Clear Floor Obstacles & Resume A*", action: "CLEAR_OBSTACLES" };
      }
    }

    if (faulted.length > 0 && !snapshot.plcTimeoutActive) {
      findings.push({
        severity: "warn",
        text: faulted.map((r) => r.id + " (" + r.fault + ")").join(", ") + " halted in MANUAL mode.",
      });
      if (!recommendedFix) {
        recommendedFix = { label: "Recover Faulted Sonic T3L2s", action: "RECOVER_ALL" };
      }
    }

    if (snapshot.mode === "stateless" && snapshot.sensor === "photo_eye" && findings.length === 0) {
      findings.push({
        severity: "warn",
        text: "High drift exposure: Mode A (Stateless) + Photo-Eye Only will drop Sonic T3L2 LPNs on chained handoffs, PLC timeouts, or fault recovery.",
      });
      recommendedFix = { label: "Harden Fleet: VDA 5050 + RFID", action: "HARDEN_FLEET" };
    }

    if (lowBat.length > 0) {
      findings.push({
        severity: "info",
        text: lowBat.map((r) => r.id + " (" + Math.round(r.battery) + "%)").join(", ") + " below 28% SoC — auto-routing to Charge Bay.",
      });
    }

    if (findings.length === 0) {
      findings.push({
        severity: "ok",
        text: "Sonic T3L2 fleet nominal: Persistent VDA 5050 ledger, A* rerouting, and 2PC PLC interlocks keeping Data Integrity at " + snapshot.integrityPct + "%.",
      });
    }

    return { findings: findings, recommendedFix: recommendedFix };
  }

  const api = {
    VALID_STATIONS: VALID_STATIONS,
    VALID_ROBOTS: VALID_ROBOTS,
    extractRobotId: extractRobotId,
    parseCommand: parseCommand,
    analyzeFleet: analyzeFleet,
  };

  if (typeof window !== "undefined") window.AMRCopilot = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
