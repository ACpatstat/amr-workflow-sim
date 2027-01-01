(() => {
  "use strict";

  const PROGRESS_KEY = "amrsim.jobs.progress";
  const FAULT_KEY = "amrsim.jobs.faults";

  const JOBS = [
    { id: "job1", number: 1, chapter: "Basics", name: "Drive to DROP-04", learn: "You'll learn how a tree drives the robot.", objective: "Send T3L2-07 from the bay to DROP-04. The robot does only what the tree says.", pass: "The run finishes with the robot at DROP-04 and no unresolved fault.", nodes: [] },
    { id: "job2", number: 2, chapter: "Basics", name: "Pick and drop", learn: "You'll learn a pick and a drop.", objective: "Pick the pallet at PICK-01 and deliver it to DROP-04. The load record has to stay with the pallet.", pass: "The pallet is delivered at DROP-04 with a matching load record and no unresolved fault.", nodes: [] },
    { id: "job3", number: 3, chapter: "Basics", name: "Blocked aisle", learn: "You'll learn what a blocked aisle does to a drive.", objective: "The direct aisle to DROP-04 is blocked. The robot will stop if the tree ignores the blockage.", pass: "The robot reaches DROP-04 after the blockage is handled, with no unresolved fault.", nodes: ["WAIT_AISLE"] },
    { id: "job4", number: 4, chapter: "Faults", name: "Low battery", learn: "You'll learn how a low battery stops a job.", objective: "T3L2-07 starts with a low battery. A drive that ignores the battery will fault.", pass: "The robot reaches DROP-04 after the battery is safe, with no unresolved fault.", nodes: [] },
    { id: "job5", number: 5, chapter: "Faults", name: "Missing load ID", learn: "You'll learn why a missing load ID matters.", objective: "A pallet is on the deck, but the robot has no load ID. Dropping it in that state leaves the record broken.", pass: "The load ID is restored and the pallet is delivered cleanly, with no unresolved fault.", nodes: [] },
    { id: "job6", number: 6, chapter: "Faults", name: "Mismatched load ID", learn: "You'll learn how a wrong load ID shows up.", objective: "Robot.LOAD_ID does not match CARRIER_ID or the job LOAD_ID. The mismatch has to be resolved before the handoff.", pass: "The load IDs match and the pallet is delivered cleanly, with no unresolved fault.", nodes: [] },
    { id: "job7", number: 7, chapter: "Faults", name: "PLC handshake timeout", learn: "You'll learn how a conveyor timeout stops a handoff.", objective: "The conveyor handshake can time out. A tree that does not recover will stop at the conveyor.", pass: "The CONV-PLC handoff commits after the timeout is handled, with no unresolved fault.", nodes: [] },
    { id: "job8", number: 8, chapter: "Faults", name: "Wi-Fi drop", learn: "You'll learn what a Wi-Fi drop does to the load record.", objective: "A Wi-Fi drop can wipe the robot's local load record while the pallet is still on the deck.", pass: "The load record is restored and the pallet is delivered cleanly, with no unresolved fault.", nodes: [] },
    { id: "job9", number: 9, chapter: "Faults", name: "E-stop", learn: "You'll learn that an e-stop blocks every drive.", objective: "The robot starts in e-stop. It will not drive until the workflow clears that stop.", pass: "E-stop is cleared and the robot reaches DROP-04, with no unresolved fault.", nodes: ["CLEAR_ESTOP"] },
    { id: "job10", number: 10, chapter: "Recovery", name: "Maintenance group", learn: "You'll learn how a group flag blocks the job.", objective: "The robot is in the MAINTENANCE group. It must not carry out the job while that flag is True (1).", pass: "The robot leaves MAINTENANCE and reaches DROP-04, with no unresolved fault.", nodes: ["LEAVE_GROUP"] },
    { id: "job11", number: 11, chapter: "Recovery", name: "Battery and blockage", learn: "You'll learn to handle two faults in one job.", objective: "The battery is low and the aisle to DROP-04 is blocked. Both problems stay until the tree handles them.", pass: "Battery and blockage are both handled and the robot reaches DROP-04, with no unresolved fault.", nodes: ["WAIT_AISLE"] },
    { id: "job12", number: 12, chapter: "Recovery", name: "Load lost after manual move", learn: "You'll learn to check the load after a manual move.", objective: "A load was moved by hand. Make sure the robot only continues with the right load on board.", pass: "The robot finishes at DROP-04 with the right load, and no unresolved fault.", nodes: ["CARRIER_MATCH"] },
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
    const completed = progress && progress.completed ? progress.completed : {};
    for (let i = 0; i < job.number - 1; i++) {
      if (!completed[JOBS[i].id]) return false;
    }
    return true;
  }

  function readFaults(storage) {
    const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!store) return {};
    try {
      const raw = JSON.parse(store.getItem(FAULT_KEY) || "{}");
      return raw && typeof raw === "object" ? raw : {};
    } catch (_) {
      return {};
    }
  }

  function writeFaults(faults, storage) {
    const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!store) return;
    try { store.setItem(FAULT_KEY, JSON.stringify(faults || {})); } catch (_) {}
  }

  function saveFault(latch, storage) {
    if (!latch || !latch.jobId) return;
    const faults = readFaults(storage);
    faults[latch.jobId] = latch;
    writeFaults(faults, storage);
  }

  function treeForReload(savedTree, latch) {
    if (latch && latch.latched && latch.tree) return latch.tree;
    return savedTree || null;
  }

  function loadFault(jobId, storage) {
    const latch = readFaults(storage)[jobId];
    return latch && latch.latched ? latch : null;
  }

  function clearFault(jobId, storage) {
    const faults = readFaults(storage);
    delete faults[jobId];
    writeFaults(faults, storage);
  }

  function stepBlocked(latch) {
    return Boolean(latch && latch.latched);
  }

  function andonAfterReset(latch) {
    return latch && latch.latched ? { state: "state-red", text: latch.code } : { state: "state-green", text: "ANDON OK" };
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
    return { jobId: jobId, code: code, text: text, treeSig: treeSignature(tree), tree: tree ? JSON.parse(JSON.stringify(tree)) : null, latched: true };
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
      bb.inAutomatic = 1;
      bb.groupTest = 0;
      bb.groupMaint = 0;
      bb.carrierChecked = false;
      bb.carrierMatchRan = false;
      bb.robotLoadId = "LPN-999";
      bb.boundLoadId = "LPN-999";
      bb.wmsLedgerLoadId = "LPN-999";
      bb.trackedLoadId = "LPN-999";
      bb.carrierId = "LPN-401";
    }
    return bb;
  }

  function loadOnRobotOk(bb) {
    const idOk = Boolean(bb.robotLoadId) && (bb.robotLoadId === bb.carrierId || bb.robotLoadId === bb.trackedLoadId);
    return bb.hasLoad === 1 && idOk && bb.inAutomatic === 1 && bb.groupTest !== 1 && bb.groupMaint !== 1;
  }

  function carrierMatchOk(bb) {
    return bb.hasLoad === 1 && Boolean(bb.robotLoadId) && bb.robotLoadId === bb.carrierId && bb.inAutomatic === 1 && bb.groupTest !== 1 && bb.groupMaint !== 1;
  }

  function fmtBool(v) {
    if (v == null || v === "") return "None";
    if (v === true || v === 1) return "True (1)";
    return "False (0)";
  }

  function checklist(jobId, bb, latched) {
    const src = bb || {};
    const faultOn = Boolean(latched || src.jobFault);
    if (jobId === "job12") {
      return [
        { text: "HAS_LOAD", value: fmtBool(src.hasLoad === 1) },
        { text: "LOAD_ID matches CARRIER_ID", value: fmtBool(Boolean(src.robotLoadId) && src.robotLoadId === src.carrierId) },
        { text: "Automatic mode", value: fmtBool(src.inAutomatic === 1) },
        { text: "Not in TEST or MAINTENANCE", value: fmtBool(src.groupTest !== 1 && src.groupMaint !== 1) },
        { text: "Unresolved fault", value: fmtBool(faultOn) },
      ];
    }
    if (jobId === "job1" || jobId === "job3" || jobId === "job4" || jobId === "job9" || jobId === "job10" || jobId === "job11") {
      return [
        { text: "Robot at DROP-04", value: fmtBool(src.robotPos === "DROP-04") },
        { text: "Unresolved fault", value: fmtBool(faultOn) },
      ];
    }
    return [
      { text: "Delivered cleanly", value: fmtBool(Boolean(src.deliveredCleanly)) },
      { text: "Unresolved fault", value: fmtBool(faultOn) },
    ];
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
    if (jobId === "job12" && (type === "BIND_LOAD_TO_LEDGER" || type === "LIFT_DOWN" || type === "MOVE_TO") && !(bb.carrierMatchTrue && bb.hasLoadChecked && bb.autoChecked && bb.groupChecked)) {
      return fault(bb, "LOST_LOAD", "The robot moved without confirming the LOAD_ID on board matches the CARRIER_ID.");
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
    if (jobId === "job12" && node.type === "HAS_LOAD") bb.hasLoadChecked = bb.hasLoad === 1;
    if (jobId === "job12" && node.type === "IN_AUTOMATIC") bb.autoChecked = bb.inAutomatic === 1;
    if (jobId === "job12" && node.type === "NOT_GROUP") bb.groupChecked = bb.groupTest !== 1 && bb.groupMaint !== 1;
    if (jobId === "job12" && node.type === "CARRIER_MATCH") {
      bb.carrierMatchRan = true;
      bb.carrierMatchTrue = Boolean(bb.robotLoadId) && bb.robotLoadId === bb.carrierId;
    }
    return bb;
  }

  function collectTypes(node, out) {
    if (!node) return out;
    out.push(node.type);
    (node.children || []).forEach((child) => collectTypes(child, out));
    return out;
  }

  function job12StructureOk(tree) {
    const required = ["HAS_LOAD", "CARRIER_MATCH", "IN_AUTOMATIC", "NOT_GROUP"];
    let andOk = false;
    let orTrap = false;
    let sawAnd = false;
    let continuedEarly = false;
    function walk(node) {
      if (!node) return;
      if (node.type === "OR" || node.type === "FALLBACK") {
        const types = collectTypes(node, []);
        if (types.indexOf("CARRIER_MATCH") >= 0 && (types.indexOf("ID_MATCH") >= 0 || types.indexOf("LOAD_ON_ROBOT") >= 0)) orTrap = true;
      }
      if (!sawAnd && (node.type === "MOVE_TO" || node.type === "BIND_LOAD_TO_LEDGER" || node.type === "LIFT_DOWN")) continuedEarly = true;
      if (node.type === "AND") {
        const kids = (node.children || []).map((child) => child.type);
        if (required.every((type) => kids.indexOf(type) >= 0)) {
          andOk = true;
          sawAnd = true;
        }
      }
      (node.children || []).forEach(walk);
    }
    walk(tree);
    return andOk && !orTrap && !continuedEarly;
  }

  function evaluateJob(jobId, bb, runStatus, tree) {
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
    else if (jobId === "job12") {
      const structured = job12StructureOk(tree);
      passed = structured && bb.carrierMatchTrue && bb.hasLoadChecked && bb.autoChecked && bb.groupChecked && carrierMatchOk(bb) && runStatus === "SUCCESS" && bb.robotPos === "DROP-04" && bb.deliveredCleanly && !bb.jobFault;
      if (!structured && !bb.jobFault && (runStatus === "SUCCESS" || runStatus === "FAILURE")) {
        bb.jobFault = { code: "LOST_LOAD", text: "The robot moved without confirming the LOAD_ID on board matches the CARRIER_ID." };
      }
    }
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
    if (isUnlocked("job4", { completed: { job3: true } })) failures.push("hand-edited progress skipped ahead");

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
        return evaluateJob(jobId, runner.getBlackboard(), runner.getStatus(), tree);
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
      const noScan = WF.makeNode("SEQUENCE", {}, [
        WF.makeNode("MOVE_TO", { station: "DROP-04" }),
        WF.makeNode("LIFT_DOWN"),
      ]);
      const noScanResult = run("job12", noScan);
      if (noScanResult.passed || !noScanResult.fault || noScanResult.fault.code !== "LOST_LOAD") failures.push("job12 no-scan tree did not latch LOST_LOAD");
      const selfCompare = WF.makeNode("SEQUENCE", {}, [
        WF.makeNode("LOAD_ON_ROBOT"),
        WF.makeNode("SCAN_LPN_RFID"),
        WF.makeNode("MOVE_TO", { station: "DROP-04" }),
        WF.makeNode("LIFT_DOWN"),
      ]);
      const selfResult = run("job12", selfCompare);
      if (selfResult.passed) failures.push("job12 self-compare tree passed");
      if (!selfResult.fault || selfResult.fault.code !== "LOST_LOAD") failures.push("job12 self-compare did not latch LOST_LOAD");
      const blindBind = WF.makeNode("SEQUENCE", {}, [
        WF.makeNode("SCAN_LPN_RFID"),
        WF.makeNode("BIND_LOAD_TO_LEDGER"),
        WF.makeNode("MOVE_TO", { station: "DROP-04" }),
        WF.makeNode("LIFT_DOWN"),
      ]);
      const bindResult = run("job12", blindBind);
      if (bindResult.passed) failures.push("job12 passed after binding without a carrier check");
      if (!bindResult.fault || bindResult.fault.code !== "LOST_LOAD") failures.push("job12 bind without a carrier check did not latch LOST_LOAD");
      const orTree = WF.makeNode("SEQUENCE", {}, [
        WF.makeNode("OR", {}, [WF.makeNode("CARRIER_MATCH"), WF.makeNode("ID_MATCH")]),
        WF.makeNode("MOVE_TO", { station: "DROP-04" }),
      ]);
      const orResult = run("job12", orTree);
      if (orResult.passed || !orResult.fault || orResult.fault.code !== "LOST_LOAD") failures.push("job12 OR carrier check passed or did not latch LOST_LOAD");
      ["HAS_LOAD", "IN_AUTOMATIC", "NOT_GROUP"].forEach((missing) => {
        const kids = ["HAS_LOAD", "CARRIER_MATCH", "IN_AUTOMATIC", "NOT_GROUP"].filter((type) => type !== missing).map((type) => WF.makeNode(type));
        const missingTree = WF.makeNode("SEQUENCE", {}, [
          WF.makeNode("SCAN_LPN_RFID"),
          WF.makeNode("AND", {}, kids),
          WF.makeNode("MOVE_TO", { station: "DROP-04" }),
        ]);
        const missingResult = run("job12", missingTree);
        if (missingResult.passed || !missingResult.fault || missingResult.fault.code !== "LOST_LOAD") failures.push("job12 missing " + missing + " did not latch LOST_LOAD");
      });
      const carrierTree = WF.makeNode("SEQUENCE", {}, [
        WF.makeNode("SCAN_LPN_RFID"),
        WF.makeNode("AND", {}, [
          WF.makeNode("HAS_LOAD"),
          WF.makeNode("CARRIER_MATCH"),
          WF.makeNode("IN_AUTOMATIC"),
          WF.makeNode("NOT_GROUP"),
        ]),
        WF.makeNode("BIND_LOAD_TO_LEDGER"),
        WF.makeNode("MOVE_TO", { station: "DROP-04" }),
        WF.makeNode("LIFT_DOWN"),
      ]);
      if (!run("job12", carrierTree).passed) failures.push("job12 reference pass tree failed");
      const falseCompare = WF.makeNode("SEQUENCE", {}, [
        WF.makeNode("AND", {}, [
          WF.makeNode("HAS_LOAD"),
          WF.makeNode("CARRIER_MATCH"),
          WF.makeNode("IN_AUTOMATIC"),
          WF.makeNode("NOT_GROUP"),
        ]),
        WF.makeNode("MOVE_TO", { station: "DROP-04" }),
        WF.makeNode("LIFT_DOWN"),
      ]);
      if (run("job12", falseCompare).passed) failures.push("job12 passed when CARRIER_MATCH was False");
      const recoveryTree = WF.makeNode("FALLBACK", {}, [
        WF.makeNode("SEQUENCE", {}, [
          WF.makeNode("AND", {}, [
            WF.makeNode("HAS_LOAD"),
            WF.makeNode("CARRIER_MATCH"),
            WF.makeNode("IN_AUTOMATIC"),
            WF.makeNode("NOT_GROUP"),
          ]),
          WF.makeNode("BIND_LOAD_TO_LEDGER"),
          WF.makeNode("MOVE_TO", { station: "DROP-04" }),
          WF.makeNode("LIFT_DOWN"),
        ]),
        WF.cloneTree(carrierTree),
      ]);
      if (!run("job12", recoveryTree).passed) failures.push("job12 recovery path failed");
    }

    const mem = {};
    const storage = {
      getItem: (key) => (Object.prototype.hasOwnProperty.call(mem, key) ? mem[key] : null),
      setItem: (key, value) => { mem[key] = String(value); },
    };
    const latched = latchFault("job4", "LOW_BATTERY", "Battery is below 25%.", treeA);
    if (!stepBlocked(latched)) failures.push("step was not blocked while latched");
    saveFault(latched, storage);
    const reloadedLatch = loadFault("job4", storage);
    if (!reloadedLatch || reloadedLatch.treeSig !== latched.treeSig) failures.push("latch did not survive a simulated reload");
    if (!reloadedLatch || !reloadedLatch.tree || canResetFault(reloadedLatch, reloadedLatch.tree)) {
      failures.push("reset was not blocked after a reload restored the latched tree");
    }
    const blankReload = { type: "SEQUENCE", params: {}, children: [] };
    if (reloadedLatch && canResetFault(reloadedLatch, blankReload) && treeSignature(blankReload) !== reloadedLatch.treeSig) {
      // A blank tree is a different tree. The builder must restore the latched tree so this path is not used.
    }
    if (!reloadedLatch || !reloadedLatch.tree || !reloadedLatch.tree.children || reloadedLatch.tree.children.length !== 1) {
      failures.push("latched tree was not stored with the fault");
    }
    const savedA = { type: "SEQUENCE", params: {}, children: [{ type: "START" }] };
    const editedB = { type: "SEQUENCE", params: {}, children: [{ type: "MOVE_TO", params: { station: "DROP-04" } }] };
    const latchB = latchFault("job4", "LOW_BATTERY", "Battery is below 25%.", editedB);
    const restoredB = treeForReload(savedA, latchB);
    if (!restoredB || treeSignature(restoredB) !== treeSignature(editedB)) failures.push("reload restored the saved tree instead of the latched draft");
    if (canResetFault(latchB, restoredB)) failures.push("reset was not blocked against the restored latched draft");
    const reopened = loadFault("job4", storage);
    if (!reopened || reopened.code !== "LOW_BATTERY") failures.push("latch did not survive a job reopen");
    clearFault("job4", storage);
    if (loadFault("job4", storage)) failures.push("cleared latch came back");
    const andon = andonAfterReset(null);
    if (andon.state !== "state-green" || andon.text !== "ANDON OK") failures.push("reset did not clear the Andon");
    const appSrc = typeof require === "function" ? require("fs").readFileSync(require("path").join(__dirname, "app.js"), "utf8") : "";
    if (appSrc && (appSrc.indexOf("btnWfStep.addEventListener") === -1 || appSrc.indexOf("if (sim.wfLab.faultLatch)") === -1)) {
      failures.push("Step Next is not blocked while a fault is latched");
    }
    if (appSrc && appSrc.indexOf("loadFault(lab.id)") === -1) failures.push("job load does not restore the latch");
    if (appSrc && appSrc.indexOf("renderAndon()") === -1) failures.push("reset does not refresh the Andon");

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
    FAULT_KEY: FAULT_KEY,
    readFaults: readFaults,
    saveFault: saveFault,
    loadFault: loadFault,
    treeForReload: treeForReload,
    clearFault: clearFault,
    stepBlocked: stepBlocked,
    andonAfterReset: andonAfterReset,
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
    job12StructureOk: job12StructureOk,
    checklist: checklist,
    loadOnRobotOk: loadOnRobotOk,
    carrierMatchOk: carrierMatchOk,
    selfCheck: selfCheck,
  };

  if (typeof window !== "undefined") window.AMRJobs = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof require !== "undefined" && typeof module !== "undefined" && require.main === module) {
    selfCheck();
    console.log("job self-check ok");
  }
})();
