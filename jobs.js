(() => {
  "use strict";

  const PROGRESS_KEY = "amrsim.jobs.progress";

  const JOBS = [
    { id: "job1", number: 1, name: "Drive to DROP-04", objective: "Send T3L2-07 from the bay to DROP-04. The robot does only what the tree says.", pass: "The run finishes with the robot at DROP-04 and no unresolved fault." },
    { id: "job2", number: 2, name: "Pick and drop", objective: "Pick the pallet at PICK-01 and deliver it to DROP-04. The load record has to stay with the pallet.", pass: "The pallet is delivered at DROP-04 with a matching load record and no unresolved fault." },
    { id: "job3", number: 3, name: "Blocked aisle", objective: "The direct aisle to DROP-04 is blocked. The robot will stop if the tree ignores the blockage.", pass: "The robot reaches DROP-04 after the blockage is handled, with no unresolved fault." },
    { id: "job4", number: 4, name: "Low battery", objective: "T3L2-07 starts with a low battery. A drive that ignores the battery will fault.", pass: "The robot reaches DROP-04 after the battery is safe, with no unresolved fault." },
    { id: "job5", number: 5, name: "Missing load ID", objective: "A pallet is on the deck, but the robot has no load ID. Dropping it in that state leaves the record broken.", pass: "The load ID is restored and the pallet is delivered cleanly, with no unresolved fault." },
    { id: "job6", number: 6, name: "Mismatched load ID", objective: "Robot.LOAD_ID does not match CARRIER_ID or the job LOAD_ID. The mismatch has to be resolved before the handoff.", pass: "The load IDs match and the pallet is delivered cleanly, with no unresolved fault." },
    { id: "job7", number: 7, name: "PLC handshake timeout", objective: "The conveyor handshake can time out. A tree that does not recover will stop at the conveyor.", pass: "The CONV-PLC handoff commits after the timeout is handled, with no unresolved fault." },
    { id: "job8", number: 8, name: "Wi-Fi drop", objective: "A Wi-Fi drop can wipe the robot's local load record while the pallet is still on the deck.", pass: "The load record is restored and the pallet is delivered cleanly, with no unresolved fault." },
    { id: "job9", number: 9, name: "E-stop", objective: "The robot starts in e-stop. It will not drive until the workflow clears that stop.", pass: "E-stop is cleared and the robot reaches DROP-04, with no unresolved fault." },
    { id: "job10", number: 10, name: "Maintenance group", objective: "The robot is in the MAINTENANCE group. It must not carry out the job while that flag is True (1).", pass: "The robot leaves MAINTENANCE and reaches DROP-04, with no unresolved fault." },
    { id: "job11", number: 11, name: "Battery and blockage", objective: "The battery is low and the aisle to DROP-04 is blocked. Both problems stay until the tree handles them.", pass: "Battery and blockage are both handled and the robot reaches DROP-04, with no unresolved fault." },
    { id: "job12", number: 12, name: "Load lost after manual move", objective: "After a manual move, HAS_LOAD can still be True (1) while automatic mode is False (0) and the load ID is missing. Load on Robot? is True (1) only when HAS_LOAD is True (1) and ((LOAD_ID equals CARRIER_ID or LOAD_ID equals LOAD_ID) and IN_AUTOMATIC_OP_MODE is True (1)) and the robot is not in TEST and not in MAINTENANCE.", pass: "Load on Robot? is True (1) and the pallet is delivered cleanly, with no unresolved fault." },
  ];

  function jobById(id) {
    return JOBS.find((job) => job.id === id) || JOBS[0];
  }

  function emptyProgress() {
    return { completed: {}, current: "job1" };
  }

  function readProgress(storage) {
    const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!store) return emptyProgress();
    try {
      const raw = JSON.parse(store.getItem(PROGRESS_KEY) || "null");
      if (!raw || typeof raw !== "object") return emptyProgress();
      return { completed: raw.completed && typeof raw.completed === "object" ? raw.completed : {}, current: raw.current || "job1" };
    } catch (_) {
      return emptyProgress();
    }
  }

  function writeProgress(progress, storage) {
    const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!store) return;
    try { store.setItem(PROGRESS_KEY, JSON.stringify(progress)); } catch (_) {}
  }

  function isUnlocked(jobId, progress) {
    const job = jobById(jobId);
    if (job.number === 1) return true;
    const prev = JOBS[job.number - 2];
    return Boolean(progress && progress.completed && progress.completed[prev.id]);
  }

  function markPassed(jobId, progress) {
    const next = { completed: Object.assign({}, progress.completed), current: progress.current };
    next.completed[jobId] = true;
    const job = jobById(jobId);
    const following = JOBS[job.number];
    if (following) next.current = following.id;
    return next;
  }

  function resetProgress(storage) {
    const next = emptyProgress();
    writeProgress(next, storage);
    return next;
  }

  function treeSignature(tree) {
    function walk(node) {
      if (!node) return null;
      return {
        type: node.type,
        params: node.params || {},
        children: Array.isArray(node.children) ? node.children.map(walk) : undefined,
      };
    }
    return JSON.stringify(walk(tree));
  }

  function latchFault(jobId, code, text, tree) {
    return { jobId: jobId, code: code, text: text, treeSig: treeSignature(tree), latched: true };
  }

  function canResetFault(latch, tree) {
    return Boolean(latch && latch.latched && treeSignature(tree) !== latch.treeSig);
  }

  function resetFault(latch, tree) {
    if (!canResetFault(latch, tree)) return latch;
    return null;
  }

  function setupBlackboard(jobId, bb) {
    bb.labId = jobId;
    bb.jobFault = null;
    if (jobId === "job1" || jobId === "job9") {
      bb.hasLoad = 0;
      bb.deckOccupied = false;
      bb.robotLoadId = null;
    }
    if (jobId === "job4" || jobId === "job11") bb.battery = 18;
    if (jobId === "job3" || jobId === "job11") bb.aisleBlocked = 1;
    if (jobId === "job5") {
      bb.deckOccupied = true;
      bb.hasLoad = 1;
      bb.physicalLpn = "LPN-401";
      bb.robotLoadId = null;
      bb.boundLoadId = null;
      bb.wmsLedgerLoadId = null;
      bb.trackedLoadId = "LPN-401";
      bb.carrierId = "CART-401";
    }
    if (jobId === "job6") {
      bb.deckOccupied = true;
      bb.hasLoad = 1;
      bb.physicalLpn = "LPN-401";
      bb.robotLoadId = "LPN-999";
      bb.boundLoadId = "LPN-999";
      bb.wmsLedgerLoadId = "LPN-999";
      bb.trackedLoadId = "LPN-401";
      bb.carrierId = "CART-401";
    }
    if (jobId === "job9") bb.estop = 1;
    if (jobId === "job10") bb.groupMaint = 1;
    if (jobId === "job12") {
      bb.deckOccupied = true;
      bb.hasLoad = 1;
      bb.physicalLpn = "LPN-401";
      bb.inAutomatic = 0;
      bb.robotLoadId = null;
      bb.boundLoadId = null;
      bb.wmsLedgerLoadId = null;
      bb.trackedLoadId = "LPN-401";
      bb.carrierId = "CART-401";
    }
    return bb;
  }

  function loadOnRobotOk(bb) {
    const idOk = Boolean(bb.robotLoadId) && (bb.robotLoadId === bb.carrierId || bb.robotLoadId === bb.trackedLoadId);
    return bb.hasLoad === 1 && idOk && bb.inAutomatic === 1 && bb.groupTest !== 1 && bb.groupMaint !== 1;
  }

  function fault(bb, code, text) {
    bb.jobFault = { code: code, text: text };
    return { status: "FAILURE", msg: code + ": " + text, level: "error", fault: bb.jobFault };
  }

  function beforeLeaf(jobId, node, bb) {
    const type = node.type;
    if ((jobId === "job3" || jobId === "job11") && type === "MOVE_TO" && (node.params && node.params.station) === "DROP-04" && bb.aisleBlocked === 1 && bb.robotPos !== "BUF-02") {
      return fault(bb, "AISLE_BLOCKED", "The aisle to DROP-04 is blocked. The robot stopped.");
    }
    if ((jobId === "job4" || jobId === "job11") && type === "MOVE_TO" && bb.battery < 25) {
      return fault(bb, "LOW_BATTERY", "Battery is below 25%. The robot stopped before the drive.");
    }
    if (jobId === "job7" && type === "WAIT_TRANSFER_ACK" && !bb.plcTimeoutSeen) {
      bb.plcTimeoutSeen = true;
      return fault(bb, "PLC_TIMEOUT", "The conveyor handshake timed out. The robot stopped.");
    }
    if (jobId === "job8" && type === "MOVE_TO" && bb.deckOccupied && (node.params && node.params.station) !== "PICK-01" && !bb.wifiDropped) {
      bb.wifiDropped = true;
      bb.boundLoadId = null;
      bb.scannedLpn = null;
      bb.robotLoadId = null;
      return fault(bb, "WIFI_DROP", "Wi-Fi dropped and the local load ID was wiped. The pallet is still on the deck.");
    }
    if (jobId === "job9" && type === "MOVE_TO" && bb.estop === 1) {
      return fault(bb, "ESTOP", "E-stop is active. The robot will not drive.");
    }
    if (jobId === "job10" && type === "MOVE_TO" && bb.groupMaint === 1) {
      return fault(bb, "GROUP_LOCK", "The robot is in the MAINTENANCE group. The drive was refused.");
    }
    if (jobId === "job12" && (type === "LIFT_DOWN" || type === "MOVE_TO") && !loadOnRobotOk(bb)) {
      return fault(bb, "LOAD_LOST", "Load on Robot? is False (0) after the manual move. The robot stopped.");
    }
    if ((jobId === "job5" || jobId === "job6") && type === "LIFT_DOWN" && !loadOnRobotOk(bb)) {
      return fault(bb, "LOAD_ID", "The load ID is missing or does not match. The robot stopped before the drop.");
    }
    return null;
  }

  function afterLeaf(jobId, node, bb) {
    if (node.type === "WAIT_AISLE") bb.aisleBlocked = 0;
    if (node.type === "CLEAR_ESTOP") bb.estop = 0;
    if (node.type === "LEAVE_GROUP") { bb.groupMaint = 0; bb.groupTest = 0; }
    if (node.type === "RESUME_AUTO") bb.inAutomatic = 1;
    if (node.type === "SCAN_LPN_RFID" && bb.scannedLpn) bb.robotLoadId = bb.scannedLpn;
    if (node.type === "BIND_LOAD_TO_LEDGER" && bb.boundLoadId) bb.robotLoadId = bb.boundLoadId;
    return bb;
  }

  function evaluateJob(jobId, bb, runStatus) {
    const job = jobById(jobId);
    let passed = false;
    if (jobId === "job1") passed = runStatus === "SUCCESS" && bb.robotPos === "DROP-04";
    else if (jobId === "job2") passed = runStatus === "SUCCESS" && bb.deliveredCleanly && bb.everBoundToWms && !bb.ghostLoad;
    else if (jobId === "job3") passed = runStatus === "SUCCESS" && bb.robotPos === "DROP-04" && bb.aisleBlocked !== 1;
    else if (jobId === "job4") passed = runStatus === "SUCCESS" && bb.robotPos === "DROP-04" && bb.battery >= 25;
    else if (jobId === "job5" || jobId === "job6") passed = runStatus === "SUCCESS" && bb.deliveredCleanly && loadOnRobotOk(Object.assign({}, bb, { hasLoad: 1, inAutomatic: 1 }));
    else if (jobId === "job7") passed = runStatus === "SUCCESS" && bb.plcTransferCommitted;
    else if (jobId === "job8") passed = runStatus === "SUCCESS" && bb.deliveredCleanly && !bb.ghostLoad;
    else if (jobId === "job9") passed = runStatus === "SUCCESS" && bb.robotPos === "DROP-04" && bb.estop !== 1;
    else if (jobId === "job10") passed = runStatus === "SUCCESS" && bb.robotPos === "DROP-04" && bb.groupMaint !== 1;
    else if (jobId === "job11") passed = runStatus === "SUCCESS" && bb.robotPos === "DROP-04" && bb.battery >= 25 && bb.aisleBlocked !== 1;
    else if (jobId === "job12") passed = runStatus === "SUCCESS" && bb.deliveredCleanly && loadOnRobotOk(bb);
    if (bb.jobFault && runStatus !== "SUCCESS") passed = false;
    return { passed: passed, passText: job.pass, fault: bb.jobFault || null };
  }

  function selfCheck() {
    const failures = [];
    const progress = emptyProgress();
    if (!isUnlocked("job1", progress)) failures.push("job1 should start unlocked");
    if (isUnlocked("job2", progress)) failures.push("job2 unlocked before job1 passed");
    const after = markPassed("job1", progress);
    if (!isUnlocked("job2", after) || isUnlocked("job3", after)) failures.push("unlock should open only the next job");

    const treeA = { type: "SEQUENCE", params: {}, children: [{ type: "MOVE_TO", params: { station: "DROP-04" } }] };
    const treeB = { type: "SEQUENCE", params: {}, children: [{ type: "CHARGE_IF_LOW", params: {} }, { type: "MOVE_TO", params: { station: "DROP-04" } }] };
    let latch = latchFault("job4", "LOW_BATTERY", "Battery is below 25%.", treeA);
    if (!latch.latched) failures.push("fault did not latch");
    if (canResetFault(latch, treeA)) failures.push("fault reset before the tree changed");
    latch = resetFault(latch, treeA);
    if (!latch) failures.push("unchanged tree cleared the latch");
    if (!canResetFault(latch, treeB)) failures.push("changed tree could not reset the fault");
    latch = resetFault(latch, treeB);
    if (latch) failures.push("reset after a tree change left the fault latched");

    const WF = typeof require === "function" ? require("./workflows.js") : null;
    if (WF) {
      function run(jobId, tree) {
        const runner = WF.createRunner(tree, jobId, null, { jobId: jobId });
        runner.runToCompletion(80);
        return evaluateJob(jobId, runner.getBlackboard(), runner.getStatus());
      }
      const move = WF.makeNode("SEQUENCE", {}, [WF.makeNode("MOVE_TO", { station: "DROP-04" })]);
      if (!run("job1", move).passed) failures.push("job1 pass condition failed for a direct move");
      const pick = WF.makeNode("SEQUENCE", {}, [
        WF.makeNode("MOVE_TO", { station: "PICK-01" }),
        WF.makeNode("LIFT_UP"),
        WF.makeNode("SCAN_LPN_RFID"),
        WF.makeNode("BIND_LOAD_TO_LEDGER"),
        WF.makeNode("MOVE_TO", { station: "DROP-04" }),
        WF.makeNode("LIFT_DOWN"),
      ]);
      if (!run("job2", pick).passed) failures.push("job2 pass condition failed for pick and drop");
      const lost = WF.makeNode("SEQUENCE", {}, [
        WF.makeNode("SCAN_LPN_RFID"),
        WF.makeNode("BIND_LOAD_TO_LEDGER"),
        WF.makeNode("RESUME_AUTO"),
        WF.makeNode("LOAD_ON_ROBOT"),
        WF.makeNode("MOVE_TO", { station: "DROP-04" }),
        WF.makeNode("LIFT_DOWN"),
      ]);
      if (!run("job12", lost).passed) failures.push("job12 pass condition failed for the recovered load");
      const bare = WF.makeNode("SEQUENCE", {}, [WF.makeNode("MOVE_TO", { station: "DROP-04" }), WF.makeNode("LIFT_DOWN")]);
      if (run("job12", bare).passed) failures.push("job12 passed without handling the lost load");
    }

    if (failures.length) {
      failures.forEach((line) => console.error(line));
      throw new Error("job self-check failed");
    }
    return true;
  }

  const api = {
    JOBS: JOBS,
    PROGRESS_KEY: PROGRESS_KEY,
    jobById: jobById,
    readProgress: readProgress,
    writeProgress: writeProgress,
    isUnlocked: isUnlocked,
    markPassed: markPassed,
    resetProgress: resetProgress,
    treeSignature: treeSignature,
    latchFault: latchFault,
    canResetFault: canResetFault,
    resetFault: resetFault,
    setupBlackboard: setupBlackboard,
    beforeLeaf: beforeLeaf,
    afterLeaf: afterLeaf,
    evaluateJob: evaluateJob,
    loadOnRobotOk: loadOnRobotOk,
    selfCheck: selfCheck,
  };

  if (typeof window !== "undefined") window.AMRJobs = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof require !== "undefined" && typeof module !== "undefined" && require.main === module) {
    selfCheck();
    console.log("job self-check ok");
  }
})();
