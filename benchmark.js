(() => {
  "use strict";

  const WAVE_MISSIONS = [
    { id: 1,  origin: "PICK-01",  dest: "DROP-04",  chained: true,  usesPlc: false, fault: null },
    { id: 2,  origin: "PICK-01",  dest: "CONV-PLC", chained: false, usesPlc: true,  fault: "PLC_TIMEOUT" },
    { id: 3,  origin: "BUF-02",   dest: "DROP-04",  chained: false, usesPlc: false, fault: "ESTOP" },
    { id: 4,  origin: "PICK-01",  dest: "DROP-04",  chained: true,  usesPlc: false, fault: null },
    { id: 5,  origin: "CONV-PLC", dest: "DROP-04",  chained: false, usesPlc: true,  fault: null },
    { id: 6,  origin: "PICK-01",  dest: "DROP-04",  chained: true,  usesPlc: false, fault: "WIFI_DROP" },
    { id: 7,  origin: "BUF-02",   dest: "CONV-PLC", chained: false, usesPlc: true,  fault: "PLC_TIMEOUT" },
    { id: 8,  origin: "PICK-01",  dest: "DROP-04",  chained: true,  usesPlc: false, fault: "FORKLIFT_BLOCK" },
    { id: 9,  origin: "PICK-01",  dest: "CONV-PLC", chained: false, usesPlc: true,  fault: null },
    { id: 10, origin: "BUF-02",   dest: "DROP-04",  chained: false, usesPlc: false, fault: "ESTOP" },
    { id: 11, origin: "PICK-01",  dest: "DROP-04",  chained: true,  usesPlc: false, fault: null },
    { id: 12, origin: "CONV-PLC", dest: "DROP-04",  chained: false, usesPlc: true,  fault: null },
  ];

  function simulateRun(config, hw) {
    const isPersistent = config.mode === "persistent";
    const hasRfid = config.sensor === "rfid_barcode";
    const speedFactor = hw && hw.maxSpeedMps ? Math.max(0.6, Math.min(1.6, 1.5 / hw.maxSpeedMps)) : 1.0;

    let missionsCompleted = 0;
    let ghostLoads = 0;
    let autoReconciled = 0;
    let orphanedPlcTransfers = 0;
    let totalHandoffs = 0;
    let failedHandoffs = 0;
    const recoveryTimesSec = [];

    for (const m of WAVE_MISSIONS) {
      totalHandoffs += m.chained ? 2 : 1;
      let desynced = false;

      // Chained mission boundary at BUF-02
      if (m.chained && !isPersistent) {
        if (hasRfid) {
          autoReconciled += 1;
        } else {
          desynced = true;
          ghostLoads += 1;
          failedHandoffs += 1;
          recoveryTimesSec.push(Math.round(145 * speedFactor));
        }
      }

      // Injected fault handling
      if (m.fault === "PLC_TIMEOUT") {
        if (isPersistent) {
          // 2PC PENDING_COMMIT preserves load safely until PLC interlock resets
          autoReconciled += 1;
          recoveryTimesSec.push(Math.round(11 * speedFactor));
        } else {
          orphanedPlcTransfers += 1;
          if (!desynced) {
            desynced = true;
            ghostLoads += 1;
          }
          failedHandoffs += 1;
          recoveryTimesSec.push(Math.round(210 * speedFactor));
        }
      } else if (m.fault === "ESTOP" || m.fault === "WIFI_DROP") {
        if (isPersistent) {
          autoReconciled += 1;
          recoveryTimesSec.push(Math.round(9 * speedFactor));
        } else if (hasRfid) {
          autoReconciled += 1;
          recoveryTimesSec.push(Math.round(18 * speedFactor));
        } else {
          if (!desynced) {
            desynced = true;
            ghostLoads += 1;
          }
          failedHandoffs += 1;
          recoveryTimesSec.push(Math.round(175 * speedFactor));
        }
      } else if (m.fault === "FORKLIFT_BLOCK") {
        // Dynamic A* detour handles blockage cleanly in both modes, minor delay
        recoveryTimesSec.push(Math.round((isPersistent ? 6 : 14) * speedFactor));
      }

      if (!desynced) {
        missionsCompleted += 1;
      }
    }

    const integrityPct = Math.max(0, Math.min(100, Math.round(((totalHandoffs - failedHandoffs) / Math.max(1, totalHandoffs)) * 100)));
    const avgRecoverySec = recoveryTimesSec.length
      ? Number((recoveryTimesSec.reduce((a, b) => a + b, 0) / recoveryTimesSec.length).toFixed(1))
      : 0;

    // Estimated operator intervention minutes per 12-hr shift (assuming ~8 waves/shift, ~3.5 min per Ghost Load/PLC manual cycle-count)
    const wavesPerShift = 8;
    const manualInterventionMinPerShift = Math.round((ghostLoads * 3.5 + orphanedPlcTransfers * 2.5) * wavesPerShift);

    return {
      label: config.label,
      mode: config.mode,
      sensor: config.sensor,
      missionsTotal: WAVE_MISSIONS.length,
      missionsCompleted: missionsCompleted,
      ghostLoads: ghostLoads,
      autoReconciled: autoReconciled,
      dataIntegrityPct: integrityPct,
      orphanedPlcTransfers: orphanedPlcTransfers,
      avgRecoverySec: avgRecoverySec,
      manualInterventionMinPerShift: manualInterventionMinPerShift,
    };
  }

  function runABBenchmark(hwConfig) {
    const hw = Object.assign(
      { model: "Sonic T3L2", fleetSize: 3, topModule: "lift_deck", maxSpeedMps: 1.8, maxPayloadKg: 1000 },
      hwConfig || {}
    );
    const runA = simulateRun(
      { label: "Mode A: Stateless + Photo-Eye Only", mode: "stateless", sensor: "photo_eye" },
      hw
    );
    const runB = simulateRun(
      { label: "Mode B: VDA 5050 + Photo-Eye & RFID", mode: "persistent", sensor: "rfid_barcode" },
      hw
    );
    const minutesSavedPer12HrShift = Math.max(0, runA.manualInterventionMinPerShift - runB.manualInterventionMinPerShift);

    return {
      generatedAt: new Date().toISOString(),
      hardwareConfig: hw,
      missionCount: WAVE_MISSIONS.length,
      injectedFaults: { estop: 2, wifiDrop: 1, plcTimeout: 2, forkliftBlockage: 1 },
      runA: runA,
      runB: runB,
      delta: {
        missionsCompletedGain: runB.missionsCompleted - runA.missionsCompleted,
        ghostLoadsEliminated: runA.ghostLoads - runB.ghostLoads,
        integrityGainPct: runB.dataIntegrityPct - runA.dataIntegrityPct,
        orphanedPlcEliminated: runA.orphanedPlcTransfers - runB.orphanedPlcTransfers,
        recoverySpeedupSec: Number((runA.avgRecoverySec - runB.avgRecoverySec).toFixed(1)),
        manualMinutesSavedPer12HrShift: minutesSavedPer12HrShift,
      },
    };
  }

  function formatMarkdownReport(res) {
    const r = res || runABBenchmark();
    return [
      "## Sonic T3L2 AMR Fleet — A/B Architecture Benchmark Scorecard",
      "",
      "**Fleet Profile:** " + r.hardwareConfig.model + " (" + r.hardwareConfig.fleetSize + " units · " + r.hardwareConfig.maxSpeedMps + " m/s · " + r.hardwareConfig.maxPayloadKg + " kg)",
      "**Test Wave:** " + r.missionCount + " missions with identical injected faults (2x E-Stop, 1x Wi-Fi Drop, 2x CONV-PLC Timeout, 1x Forklift Blockage)",
      "",
      "| Metric | Mode A (Stateless + Photo-Eye) | Mode B (VDA 5050 + RFID) | Improvement |",
      "| --- | ---: | ---: | ---: |",
      "| Missions Completed | " + r.runA.missionsCompleted + " / " + r.missionCount + " | " + r.runB.missionsCompleted + " / " + r.missionCount + " | +" + r.delta.missionsCompletedGain + " |",
      "| Ghost Loads Triggered | " + r.runA.ghostLoads + " | " + r.runB.ghostLoads + " | -" + r.delta.ghostLoadsEliminated + " |",
      "| Auto-Reconciled Loads | " + r.runA.autoReconciled + " | " + r.runB.autoReconciled + " | +" + (r.runB.autoReconciled - r.runA.autoReconciled) + " |",
      "| Data Integrity % | " + r.runA.dataIntegrityPct + "% | " + r.runB.dataIntegrityPct + "% | +" + r.delta.integrityGainPct + "% |",
      "| Orphaned PLC Transfers | " + r.runA.orphanedPlcTransfers + " | " + r.runB.orphanedPlcTransfers + " | -" + r.delta.orphanedPlcEliminated + " |",
      "| Avg Recovery Time (s) | " + r.runA.avgRecoverySec + " s | " + r.runB.avgRecoverySec + " s | -" + r.delta.recoverySpeedupSec + " s |",
      "| Est. Manual Minutes Saved / 12-hr Shift | 0 min | **" + r.delta.manualMinutesSavedPer12HrShift + " min saved** | **-" + r.delta.manualMinutesSavedPer12HrShift + " min/shift** |",
      "",
      "_Generated by Sonic T3L2 AMR Fleet & Load-Handoff Simulator v5 (https://acpatstat.github.io/amr-workflow-sim/)_",
    ].join("\n");
  }

  const api = {
    runABBenchmark: runABBenchmark,
    formatMarkdownReport: formatMarkdownReport,
  };

  if (typeof window !== "undefined") window.AMRBenchmark = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
