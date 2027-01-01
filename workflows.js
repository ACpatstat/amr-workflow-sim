(() => {
  "use strict";

  const PyLabelsApi = (typeof window !== "undefined" && window.PyLabels)
    ? window.PyLabels
    : (typeof require === "function" ? require("./py-labels.js") : null);

  function fmtBool(v) {
    if (PyLabelsApi && PyLabelsApi.fmtBool) return PyLabelsApi.fmtBool(v);
    if (v == null || v === "") return "None";
    if (v === true || v === 1 || v === "1") return "True (1)";
    if (v === false || v === 0 || v === "0") return "False (0)";
    return "None";
  }

  const NODE_CATALOG = {
    // Control Nodes
    SEQUENCE: {
      type: "SEQUENCE",
      category: "control",
      isControl: true,
      label: "SEQUENCE",
      icon: "→",
      desc: "Runs children in order from top to bottom. Stops immediately on the first FAILURE.",
      reads: "Child statuses", writes: "Control flow",
    },
    FALLBACK: {
      type: "FALLBACK",
      category: "control",
      isControl: true,
      label: "FALLBACK",
      icon: "?",
      desc: "Tries children in order as backups. Succeeds as soon as ONE child returns SUCCESS.",
      reads: "Child statuses", writes: "Recovery flow",
    },
    RETRY: {
      type: "RETRY",
      category: "control",
      isControl: true,
      label: "RETRY",
      icon: "↻",
      defaultParams: { attempts: 2 },
      desc: "Retries its child up to N times if it fails.",
      reads: "Child status", writes: "Retry loop",
    },
    AND: {
      type: "AND",
      category: "logic",
      isControl: true,
      label: "AND",
      icon: "&",
      desc: "AND is True (1) only when every child is True (1). If any child is False (0), AND is False (0).",
      reads: "Child results", writes: "AND result",
    },
    OR: {
      type: "OR",
      category: "logic",
      isControl: true,
      label: "OR",
      icon: "|",
      desc: "OR is True (1) when at least one child is True (1). OR is False (0) only when every child is False (0).",
      reads: "Child results", writes: "OR result",
    },
    IF: {
      type: "IF",
      category: "logic",
      isControl: true,
      label: "IF",
      icon: "?",
      desc: "IF asks child 1. If that answer is True (1), run child 2 (yes). If that answer is False (0), run child 3 (no).",
      reads: "Question result", writes: "Chosen path",
    },
    START: {
      type: "START",
      category: "plant",
      isControl: false,
      label: "Start",
      icon: "▶",
      desc: "Starts the plant workflow.",
      reads: "None", writes: "plantStarted",
    },
    TRACK_LOAD: {
      type: "TRACK_LOAD",
      category: "plant",
      isControl: false,
      label: "Track Load",
      icon: "🏷",
      desc: "Tracks the load ID on the blackboard.",
      reads: "trackedLoadId", writes: "tracking",
    },
    LOAD_AT_LINESIDE: {
      type: "LOAD_AT_LINESIDE",
      category: "plant",
      isControl: false,
      label: "Load at Lineside?",
      icon: "?",
      desc: "SUCCESS when the fleet record says the load is at lineside PICK-01.",
      reads: "fleetLocation", writes: "None",
    },
    LOAD_ON_ROBOT: {
      type: "LOAD_ON_ROBOT",
      category: "plant",
      isControl: false,
      label: "Load on Robot?",
      icon: "?",
      desc: "SUCCESS only when HAS_LOAD is True (1), the load ID matches, automatic mode is True (1), and the robot is not in TEST or MAINTENANCE.",
      reads: "hasLoad, robotLoadId, inAutomatic, groups", writes: "None",
    },
    HAS_LOAD: {
      type: "HAS_LOAD",
      category: "plant",
      isControl: false,
      label: "Load on deck?",
      icon: "?",
      desc: "SUCCESS when HAS_LOAD is True (1).",
      reads: "hasLoad", writes: "None",
    },
    ID_MATCH: {
      type: "ID_MATCH",
      category: "plant",
      isControl: false,
      label: "Load ID match?",
      icon: "?",
      desc: "SUCCESS when Robot.LOAD_ID matches CARRIER_ID or the tracked LOAD_ID.",
      reads: "robotLoadId, carrierId, trackedLoadId", writes: "None",
    },
    CARRIER_MATCH: {
      type: "CARRIER_MATCH",
      category: "plant",
      isControl: false,
      label: "LOAD_ID matches CARRIER_ID?",
      icon: "?",
      desc: "SUCCESS when Robot.LOAD_ID matches CARRIER_ID.",
      reads: "robotLoadId, carrierId", writes: "None",
    },
    IN_AUTOMATIC: {
      type: "IN_AUTOMATIC",
      category: "plant",
      isControl: false,
      label: "In automatic mode?",
      icon: "?",
      desc: "SUCCESS when the robot is in automatic mode.",
      reads: "inAutomatic", writes: "None",
    },
    NOT_GROUP: {
      type: "NOT_GROUP",
      category: "plant",
      isControl: false,
      label: "Not in TEST or MAINTENANCE?",
      icon: "?",
      desc: "SUCCESS when both group flags are False (0).",
      reads: "groupTest, groupMaint", writes: "None",
    },
    ROBOT_READY: {
      type: "ROBOT_READY",
      category: "plant",
      isControl: false,
      label: "Robot Ready?",
      icon: "?",
      desc: "SUCCESS when position is initialized and the robot is in automatic mode.",
      reads: "positionInitialized, inAutomatic", writes: "None",
    },
    LOAD_AT_TOPHATT: {
      type: "LOAD_AT_TOPHATT",
      category: "plant",
      isControl: false,
      label: "Load at Tophatt?",
      icon: "?",
      desc: "SUCCESS when the load record is at Tophatt.",
      reads: "fleetLocation", writes: "None",
    },
    TOPHATT_VACANT: {
      type: "TOPHATT_VACANT",
      category: "plant",
      isControl: false,
      label: "Tophatt Vacant?",
      icon: "?",
      desc: "SUCCESS when Tophatt is vacant.",
      reads: "tophattVacant", writes: "None",
    },
    UPDATE_PICK: {
      type: "UPDATE_PICK",
      category: "plant",
      isControl: false,
      label: "Update - PICK",
      icon: "⬆",
      desc: "Records the pick. The load is now on the robot.",
      reads: "fleetLocation", writes: "fleetLocation, hasLoad",
    },
    UPDATE_DELIVER: {
      type: "UPDATE_DELIVER",
      category: "plant",
      isControl: false,
      label: "Update - Deliver",
      icon: "⬇",
      desc: "Records the delivery at Tophatt.",
      reads: "fleetLocation", writes: "fleetLocation, deliveredCleanly",
    },

    // Navigation
    MOVE_TO: {
      type: "MOVE_TO",
      category: "navigation",
      isControl: false,
      label: "MOVE_TO",
      icon: "🧭",
      defaultParams: { station: "PICK-01" },
      desc: "Drives Sonic T3L2-07 along A* aisles to the chosen station.",
      reads: "station param", writes: "robotPos, battery",
    },
    CHARGE_IF_LOW: {
      type: "CHARGE_IF_LOW",
      category: "navigation",
      isControl: false,
      label: "CHARGE_IF_LOW",
      icon: "⚡",
      desc: "Checks battery. If below 25%, routes to Charge Bay and recharges to 90%.",
      reads: "battery", writes: "robotPos, battery",
    },
    WAIT_AISLE: {
      type: "WAIT_AISLE",
      category: "navigation",
      isControl: false,
      label: "WAIT_AISLE",
      icon: "⏳",
      desc: "Waits until a blocked aisle is clear.",
      reads: "aisleBlocked", writes: "aisleBlocked",
    },
    CLEAR_ESTOP: {
      type: "CLEAR_ESTOP",
      category: "navigation",
      isControl: false,
      label: "CLEAR_ESTOP",
      icon: "⏹",
      desc: "Clears an active e-stop so the robot can drive.",
      reads: "estop", writes: "estop",
    },
    LEAVE_GROUP: {
      type: "LEAVE_GROUP",
      category: "plant",
      isControl: false,
      label: "Leave TEST / MAINTENANCE",
      icon: "↩",
      desc: "Takes the robot out of the TEST and MAINTENANCE groups.",
      reads: "groupTest, groupMaint", writes: "groupTest, groupMaint",
    },
    RESUME_AUTO: {
      type: "RESUME_AUTO",
      category: "plant",
      isControl: false,
      label: "Resume automatic",
      icon: "▶",
      desc: "Returns the robot to automatic mode after a manual move.",
      reads: "inAutomatic", writes: "inAutomatic",
    },

    // Load & Sensors
    LIFT_UP: {
      type: "LIFT_UP",
      category: "load",
      isControl: false,
      label: "LIFT_UP",
      icon: "⬆",
      desc: "Raises the Sonic T3L2 lift deck to physically pick up a pallet at PICK-01 or BUF-02.",
      reads: "robotPos, deckOccupied", writes: "deckOccupied, physicalLpn",
    },
    LIFT_DOWN: {
      type: "LIFT_DOWN",
      category: "load",
      isControl: false,
      label: "LIFT_DOWN",
      icon: "⬇",
      desc: "Lowers the lift deck to drop the pallet at DROP-04 or BUF-02. Checks WMS binding!",
      reads: "robotPos, deckOccupied, boundLoadId, wmsLedgerLoadId", writes: "deckOccupied, deliveredCleanly (or ghostLoad)",
    },
    CHECK_DECK_SENSOR: {
      type: "CHECK_DECK_SENSOR",
      category: "load",
      isControl: false,
      label: "CHECK_DECK_SENSOR",
      icon: "👁",
      desc: "Reads physical deck photo-eye. Returns SUCCESS if deckOccupied is True (1).",
      reads: "deckOccupied", writes: "None (condition check)",
    },
    SCAN_LPN_RFID: {
      type: "SCAN_LPN_RFID",
      category: "load",
      isControl: false,
      label: "SCAN_LPN_RFID",
      icon: "📡",
      desc: "Scans the physical pallet barcode/RFID tag to read its LPN ID (e.g., LPN-401).",
      reads: "deckOccupied, physicalLpn", writes: "scannedLpn",
    },
    BIND_LOAD_TO_LEDGER: {
      type: "BIND_LOAD_TO_LEDGER",
      category: "load",
      isControl: false,
      label: "BIND_LOAD_TO_LEDGER",
      icon: "🔒",
      desc: "Locks the scanned LPN into both the Fleet Controller and WMS Inventory Ledger.",
      reads: "scannedLpn", writes: "boundLoadId, wmsLedgerLoadId",
    },
    CLEAR_LOAD_LOCAL: {
      type: "CLEAR_LOAD_LOCAL",
      category: "load",
      isControl: false,
      label: "CLEAR_LOAD_LOCAL",
      icon: "⚠",
      desc: "Wipes local boundLoadId without syncing WMS. That can leave a load-record mismatch.",
      reads: "None", writes: "boundLoadId = null (danger!)",
    },

    // PLC Handshake
    WAIT_PLC_READY: {
      type: "WAIT_PLC_READY",
      category: "plc",
      isControl: false,
      label: "WAIT_PLC_READY",
      icon: "🟢",
      desc: "At CONV-PLC, waits for CONV_READY_TO_RCV signal from the conveyor PLC.",
      reads: "robotPos", writes: "plcReady = True (1)",
    },
    SEND_TRANSFER_REQ: {
      type: "SEND_TRANSFER_REQ",
      category: "plc",
      isControl: false,
      label: "SEND_TRANSFER_REQ",
      icon: "📤",
      desc: "Asserts TRANSFER_REQ to start the powered roller transfer into CONV-PLC.",
      reads: "robotPos, plcReady, deckOccupied", writes: "plcTransferReq = True (1)",
    },
    WAIT_TRANSFER_ACK: {
      type: "WAIT_TRANSFER_ACK",
      category: "plc",
      isControl: false,
      label: "WAIT_TRANSFER_ACK",
      icon: "✅",
      desc: "Waits for PLC TRANSFER_ACK and SAFETY_INTERLOCK_OK before releasing ownership.",
      reads: "plcTransferReq", writes: "plcAck = True (1)",
    },
    // v8.1: Condition / Variable Check
    CHECK_PART_VAR: {
      type: "CHECK_PART_VAR",
      category: "condition",
      isControl: false,
      label: "CHECK_PART_VAR",
      icon: "🧪",
      defaultParams: { check: "material == Plastics" },
      desc: "Condition node: reads the active part's material & handling variables on the Blackboard and returns SUCCESS if the selected check matches (e.g. material == Plastics), otherwise FAILURE. Combine with FALLBACK / SEQUENCE to branch on part variables.",
      reads: "partNumber, materialGroup, esdSensitive, fragile, stackable, recyclable", writes: "None (condition check)",
    },

    RELEASE_LOAD_ON_ACK: {
      type: "RELEASE_LOAD_ON_ACK",
      category: "plc",
      isControl: false,
      label: "RELEASE_LOAD_ON_ACK",
      icon: "🤝",
      desc: "Atomically commits the CONV-PLC handoff and clears the deck only after PLC ACK.",
      reads: "plcReady, plcTransferReq, plcAck, boundLoadId, wmsLedgerLoadId", writes: "deckOccupied = False (0), plcTransferCommitted",
    },
  };

  const STATIONS = ["PICK-01", "BUF-02", "CONV-PLC", "DROP-04", "CHARGE"];

  let idSeq = 1;
  function collectTreeIds(node, ids, seen) {
    if (!node || seen.has(node)) return;
    seen.add(node);
    if (node.id) ids.add(node.id);
    if (Array.isArray(node.children)) {
      node.children.forEach((child) => collectTreeIds(child, ids, seen));
    }
  }

  function claimUniqueId(base, ids) {
    let id = base;
    let suffix = 2;
    while (ids.has(id)) {
      id = base + "_" + suffix;
      suffix += 1;
    }
    ids.add(id);
    return id;
  }

  function makeNode(type, params, children, usedIds) {
    const def = NODE_CATALOG[type];
    const p = Object.assign({}, def && def.defaultParams ? def.defaultParams : {}, params || {});
    const ids = usedIds instanceof Set ? usedIds : new Set();
    if (Array.isArray(children)) {
      children.forEach((child) => collectTreeIds(child, ids, new Set()));
    }
    const node = {
      id: claimUniqueId("n_" + (idSeq++), ids),
      type: type,
      params: p,
      breakpoint: false,
    };
    if (def && def.isControl) {
      node.children = Array.isArray(children) ? children : [];
    }
    return node;
  }

  function cloneTree(node) {
    if (!node) return null;
    const ids = new Set();
    collectTreeIds(node, ids, new Set());
    const seenIds = new Set();
    function copyNode(src, path) {
      let id;
      if (src.id && !seenIds.has(src.id)) {
        id = src.id;
        seenIds.add(id);
        ids.add(id);
      } else {
        id = claimUniqueId(src.id || ("n_" + path), ids);
        seenIds.add(id);
      }
      const copy = {
        id: id,
        type: src.type,
        params: Object.assign({}, src.params || {}),
        breakpoint: Boolean(src.breakpoint),
      };
      if (Array.isArray(src.children)) {
        copy.children = src.children.map((child, index) => copyNode(child, path + "_" + index));
      }
      return copy;
    }
    return copyNode(node, "0");
  }

  function createBlankTree() {
    return makeNode("SEQUENCE", {}, []);
  }

  // === 5 PROGRESSIVE BEGINNER DEBUG LABS ===
  const LABS = [
    {
      id: "lab1",
      level: "Level 1 · Start Here",
      title: "Missing load bind",
      brief:
        "T3L2-07 picks up a pallet at PICK-01 and drives it to DROP-04, but WMS rejects the drop because the load record was never bound. This is one possible bug. Run or Step through the tree, then add the missing sensor and ledger steps.",
      hint:
        "Look at the Blackboard right after the pallet is lifted onto the deck: deckOccupied turns True (1), but what are scannedLpn, boundLoadId, and wmsLedgerLoadId still set to before the drop?",
      buildStarterTree: () =>
        makeNode("SEQUENCE", {}, [
          makeNode("MOVE_TO", { station: "PICK-01" }),
          makeNode("LIFT_UP"),
          makeNode("MOVE_TO", { station: "DROP-04" }),
          makeNode("LIFT_DOWN"),
        ]),
    },
    {
      id: "lab2",
      level: "Level 2 · Fix Order",
      title: "Wrong Order (Backwards Lift & Early Wipe)",
      brief:
        "Someone wired this workflow with TWO classic beginner bugs: one block unexpectedly erases the robot's digital memory, and another happens at the wrong station. Step through node-by-node and watch robotPos and boundLoadId on the Blackboard!",
      hint:
        "Watch two things on the Blackboard as you tap Step Next: (1) Which block turns boundLoadId back into null? (2) What is robotPos set to right when the robot tries to lower its deck?",
      buildStarterTree: () =>
        makeNode("SEQUENCE", {}, [
          makeNode("MOVE_TO", { station: "PICK-01" }),
          makeNode("LIFT_UP"),
          makeNode("SCAN_LPN_RFID"),
          makeNode("BIND_LOAD_TO_LEDGER"),
          makeNode("CLEAR_LOAD_LOCAL"),
          makeNode("LIFT_DOWN"),
          makeNode("MOVE_TO", { station: "DROP-04" }),
        ]),
    },
    {
      id: "lab3",
      level: "Level 3 · Recovery",
      title: "Fault Recovery with a Fallback Branch",
      brief:
        "Halfway to DROP-04, a simulated Wi-Fi glitch wipes T3L2-07's local memory! Step through the run to see what changes on the Blackboard during transit, then add a recovery branch so the robot restores its digital identity before dropping.",
      hint:
        "After the mid-transit glitch, check the Blackboard: the physical pallet is STILL on the deck (deckOccupied is True (1)), even though local memory was cleared. How can the robot re-verify and re-lock what is physically sitting on its deck before dropping?",
      buildStarterTree: () =>
        makeNode("SEQUENCE", {}, [
          makeNode("MOVE_TO", { station: "PICK-01" }),
          makeNode("LIFT_UP"),
          makeNode("SCAN_LPN_RFID"),
          makeNode("BIND_LOAD_TO_LEDGER"),
          makeNode("MOVE_TO", { station: "DROP-04" }),
          makeNode("LIFT_DOWN"),
        ]),
    },
    {
      id: "lab4",
      level: "Level 4 · PLC I/O",
      title: "Conveyor PLC Handshake Bug",
      brief:
        "T3L2-07 brings a bound pallet to CONV-PLC and tries to hand it off, but the conveyor rejects it (PLC_HANDSHAKE_MISSING). Watch the PLC fields on the Blackboard to see which electrical interlock signals are still False (0)!",
      hint:
        "Open the Tutorial Guide's Node Reference (PLC Handshake group) and check plcReady and plcAck on the Blackboard right before the crash. A conveyor must confirm readiness, receive a transfer request, and send back an ACK before ownership is released.",
      buildStarterTree: () =>
        makeNode("SEQUENCE", {}, [
          makeNode("MOVE_TO", { station: "PICK-01" }),
          makeNode("LIFT_UP"),
          makeNode("SCAN_LPN_RFID"),
          makeNode("BIND_LOAD_TO_LEDGER"),
          makeNode("MOVE_TO", { station: "CONV-PLC" }),
          makeNode("RELEASE_LOAD_ON_ACK"),
        ]),
    },
    {
      id: "lab5",
      level: "Level 5 · Sandbox",
      title: "Build Your Own Tree from Scratch",
      brief:
        "You have a blank SEQUENCE root. Build a complete Sonic T3L2 workflow from the node palette: pick a pallet at PICK-01, scan and bind its LPN to WMS, and deliver it to DROP-04 or commit a full CONV-PLC handshake.",
      hint:
        "Think in 3 phases: (1) Drive to PICK-01 and physically lift the pallet, (2) Read the pallet's tag and lock its identity into the Fleet & WMS Ledger, and (3) Drive to an outbound station and complete a clean drop or full PLC handshake.",
      buildStarterTree: () => createBlankTree(),
    },
    {
      id: "lab6",
      level: "Level 6 · Material Routing",
      title: "Plastics vs. Metals Routing",
      defaultPartNumber: "PN-1001",
      brief:
        "Right now every part drops at DROP-04 regardless of material. Inspect PN-1001 on the Blackboard, then add material branching so Plastics parts route to BUF-02 while Metals parts continue to DROP-04 — both materials are verified automatically!",
      hint:
        "Check the Condition / Variable Check group in the palette and the Backup-branch control block in the Tutorial Guide. If branch 1 checks whether the active part is Plastics (and fails when given a Metals part), which control block automatically runs branch 2?",
      buildStarterTree: () =>
        makeNode("SEQUENCE", {}, [
          makeNode("MOVE_TO", { station: "PICK-01" }),
          makeNode("LIFT_UP"),
          makeNode("SCAN_LPN_RFID"),
          makeNode("BIND_LOAD_TO_LEDGER"),
          makeNode("MOVE_TO", { station: "DROP-04" }),
          makeNode("LIFT_DOWN"),
        ]),
    },
    {
      id: "lab7",
      level: "Level 7 · ESD Handling",
      title: "ESD-Safe Handling Branch",
      defaultPartNumber: "PN-1004",
      brief:
        "PN-1004 (Servo Drive Harnesses) is ESD-sensitive, yet this starter workflow drops it without verifying the ESD handling flag or binding its digital identity to WMS. Inspect the Blackboard and build a verified ESD-safe workflow.",
      hint:
        "Look at two areas on the Blackboard right after picking: the ESD handling flag and the digital load identity fields. Use the Condition / Variable Check palette to verify ESD sensitivity, and make sure the pallet tag is read and locked into the Fleet & WMS ledger before lowering the deck.",
      buildStarterTree: () =>
        makeNode("SEQUENCE", {}, [
          makeNode("MOVE_TO", { station: "PICK-01" }),
          makeNode("LIFT_UP"),
          makeNode("MOVE_TO", { station: "DROP-04" }),
          makeNode("LIFT_DOWN"),
        ]),
    },
    {
      id: "lab8",
      level: "Level 8 · Multi-Bin QPC",
      title: "Multi-Bin Plastics + PLC Handoff",
      defaultPartNumber: "PN-1011",
      brief:
        "PN-1011 (PC Trim Bezels) is a 3-bin Plastics order headed for CONV-PLC, but the conveyor rejects the release and the workflow never confirms the part's material first. Fix the full end-to-end Plastics + conveyor interlock workflow.",
      hint:
        "Check two things on the Blackboard: PN-1011's material group and the conveyor interlock signals right before release. Verify the part's material using the Condition / Variable Check group, then complete all three conveyor readiness, request, and acknowledgment steps before releasing ownership.",
      buildStarterTree: () =>
        makeNode("SEQUENCE", {}, [
          makeNode("MOVE_TO", { station: "PICK-01" }),
          makeNode("LIFT_UP"),
          makeNode("SCAN_LPN_RFID"),
          makeNode("BIND_LOAD_TO_LEDGER"),
          makeNode("MOVE_TO", { station: "CONV-PLC" }),
          makeNode("RELEASE_LOAD_ON_ACK"),
        ]),
    },
    {
      id: "lab9",
      level: "Level 9 · Plant workflow",
      title: "Build the plant workflow",
      brief:
        "Build the workflow from the plant pictures. Click a node to expand it. Drag AND, OR, IF, and the plant steps onto the tree. Load on Robot? is an AND of load on deck, ID match, automatic mode, and group flags.",
      hint:
        "Put Start and Track Load first. Use IF for Load at Lineside?. Put Load on Robot? under an AND. If you jog the robot, automatic mode becomes False (0) and that AND fails.",
      buildStarterTree: () => makeNode("AND", {}, []),
    },
  ];

  // === TREE EDITING HELPERS ===
  function findNode(root, id) {
    if (!root) return null;
    if (root.id === id) return root;
    if (Array.isArray(root.children)) {
      for (const ch of root.children) {
        const hit = findNode(ch, id);
        if (hit) return hit;
      }
    }
    return null;
  }

  function findParent(root, id) {
    if (!root || !Array.isArray(root.children)) return null;
    for (let i = 0; i < root.children.length; i++) {
      if (root.children[i].id === id) return { parent: root, index: i };
      const deeper = findParent(root.children[i], id);
      if (deeper) return deeper;
    }
    return null;
  }

  function addChildNode(root, parentId, nodeType, customParams) {
    if (!NODE_CATALOG[nodeType]) return null;
    let target = findNode(root, parentId);
    if (!target || !Array.isArray(target.children)) target = root;
    const ids = new Set();
    collectTreeIds(root, ids, new Set());
    const child = makeNode(nodeType, customParams, undefined, ids);
    target.children.push(child);
    return child;
  }

  function deleteNode(root, id) {
    if (!root || root.id === id) return false;
    const info = findParent(root, id);
    if (!info) return false;
    info.parent.children.splice(info.index, 1);
    return true;
  }

  function isDescendant(root, ancestorId, maybeChildId) {
    const ancestor = findNode(root, ancestorId);
    if (!ancestor) return false;
    return Boolean(findNode(ancestor, maybeChildId)) && ancestorId !== maybeChildId;
  }

  function reparentNode(root, id, newParentId) {
    if (!root || !id || id === root.id || id === newParentId) return false;
    if (isDescendant(root, id, newParentId)) return false;
    const parent = findNode(root, newParentId);
    const def = parent && NODE_CATALOG[parent.type];
    if (!parent || !def || !def.isControl || !Array.isArray(parent.children)) return false;
    const info = findParent(root, id);
    if (!info) return false;
    const node = info.parent.children.splice(info.index, 1)[0];
    parent.children.push(node);
    return true;
  }

  function moveNode(root, id, direction) {
    const info = findParent(root, id);
    if (!info) return false;
    const arr = info.parent.children;
    const idx = info.index;
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= arr.length) return false;
    const tmp = arr[idx];
    arr[idx] = arr[targetIdx];
    arr[targetIdx] = tmp;
    return true;
  }

  function updateNodeParam(root, id, key, value) {
    const node = findNode(root, id);
    if (!node) return false;
    node.params = node.params || {};
    node.params[key] = value;
    return true;
  }

  function toggleBreakpoint(root, id) {
    const node = findNode(root, id);
    if (!node) return false;
    node.breakpoint = !node.breakpoint;
    return node.breakpoint;
  }

  // === STEP-BY-STEP BEHAVIOR TREE EXECUTION ENGINE ===
  function createInitialBlackboard(labId) {
    const bb = {
      labId: labId || "lab1",
      robotPos: "BAY-1",
      battery: 88,
      deckOccupied: false,
      physicalLpn: null,
      scannedLpn: null,
      boundLoadId: null,
      wmsLedgerLoadId: null,
      plcReady: false,
      plcTransferReq: false,
      plcAck: false,
      safetyInterlockOk: true,
      ghostLoad: false,
      pickedAtPick01: false,
      everBoundToWms: false,
      deliveredCleanly: false,
      deliveredStation: null,
      plcTransferCommitted: false,
      glitchInjected: false,
      checkedPartVars: [],
      plantStarted: 0,
      hasLoad: 1,
      inAutomatic: 1,
      robotLoadId: "LPN-401",
      carrierId: "CART-401",
      trackedLoadId: "LPN-401",
      groupTest: 0,
      groupMaint: 0,
      fleetLocation: "ON_ROBOT",
      tophattVacant: 1,
      positionInitialized: 1,
      aisleBlocked: 0,
      estop: 0,
    };
    const JobsApi = (typeof window !== "undefined" && window.AMRJobs)
      ? window.AMRJobs
      : (typeof require === "function" ? require("./jobs.js") : null);
    if (JobsApi && String(labId || "").indexOf("job") === 0) JobsApi.setupBlackboard(labId, bb);
    return bb;
  }

  function evaluateLeaf(node, bb) {
    const JobsApi = (typeof window !== "undefined" && window.AMRJobs)
      ? window.AMRJobs
      : (typeof require === "function" ? require("./jobs.js") : null);
    if (JobsApi && String(bb.labId || "").indexOf("job") === 0) {
      const blocked = JobsApi.beforeLeaf(bb.labId, node, bb);
      if (blocked) return blocked;
    }
    const result = evaluateLeafCore(node, bb);
    if (JobsApi && String(bb.labId || "").indexOf("job") === 0) JobsApi.afterLeaf(bb.labId, node, bb);
    return result;
  }

  function evaluateLeafCore(node, bb) {
    const p = node.params || {};
    switch (node.type) {
      case "MOVE_TO": {
        const dest = p.station || "PICK-01";
        bb.robotPos = dest;
        bb.battery = Math.max(15, bb.battery - 4);
        // Reset PLC signals if leaving CONV-PLC
        if (dest !== "CONV-PLC") {
          bb.plcReady = false;
          bb.plcTransferReq = false;
          bb.plcAck = false;
        }
        // Lab 3 simulated mid-transit Wi-Fi / controller glitch after picking!
        if (bb.labId === "lab3" && !bb.glitchInjected && bb.deckOccupied && dest !== "PICK-01") {
          bb.glitchInjected = true;
          bb.boundLoadId = null;
          bb.scannedLpn = null;
          return {
            status: "SUCCESS",
            msg: "Moved to " + dest + " — ⚡ MID-TRANSIT WI-FI GLITCH wiped local boundLoadId & scannedLpn! Physical pallet (" + bb.physicalLpn + ") is still on deck.",
            level: "warn",
          };
        }
        return { status: "SUCCESS", msg: "T3L2-07 drove to " + dest + ".", level: "info" };
      }

      case "LIFT_UP": {
        if (bb.deckOccupied) {
          return { status: "FAILURE", msg: "Failed: Deck is already carrying " + bb.physicalLpn + "!", level: "error" };
        }
        if (bb.robotPos !== "PICK-01" && bb.robotPos !== "BUF-02") {
          return { status: "FAILURE", msg: "Failed: No pallet to pick at " + bb.robotPos + ". Move to PICK-01 or BUF-02 first.", level: "error" };
        }
        bb.deckOccupied = true;
        bb.physicalLpn = bb.partBinLpn || "LPN-401";
        if (bb.robotPos === "PICK-01") bb.pickedAtPick01 = true;
        return { status: "SUCCESS", msg: "Raised lift deck at " + bb.robotPos + ": physically carrying " + bb.physicalLpn + " (photo-eye " + fmtBool(1) + ").", level: "ok" };
      }

      case "CHECK_DECK_SENSOR": {
        if (bb.deckOccupied) {
          return { status: "SUCCESS", msg: "Photo-eye sensor confirmed deckOccupied = " + fmtBool(1) + ".", level: "ok" };
        }
        return { status: "FAILURE", msg: "Failed: Photo-eye sensor reports deckOccupied = " + fmtBool(0) + " (deck is empty).", level: "error" };
      }

      case "SCAN_LPN_RFID": {
        if (!bb.deckOccupied || !bb.physicalLpn) {
          return { status: "FAILURE", msg: "Failed: RFID scanner found no pallet on deck. Run LIFT_UP at PICK-01 first!", level: "error" };
        }
        bb.scannedLpn = bb.physicalLpn;
        return { status: "SUCCESS", msg: "RFID/Barcode scanned physical tag: " + bb.scannedLpn + ".", level: "ok" };
      }

      case "BIND_LOAD_TO_LEDGER": {
        if (!bb.scannedLpn) {
          return { status: "FAILURE", msg: "Failed: No scannedLpn to bind! Add SCAN_LPN_RFID before BIND_LOAD_TO_LEDGER.", level: "error" };
        }
        bb.boundLoadId = bb.scannedLpn;
        bb.wmsLedgerLoadId = bb.scannedLpn;
        bb.everBoundToWms = true;
        return { status: "SUCCESS", msg: "Bound " + bb.boundLoadId + " into Fleet Controller & WMS Inventory Ledger.", level: "ok" };
      }

      case "CLEAR_LOAD_LOCAL": {
        bb.boundLoadId = null;
        return { status: "SUCCESS", msg: "⚠ CLEAR_LOAD_LOCAL wiped boundLoadId -> null without notifying WMS!", level: "warn" };
      }

      case "LIFT_DOWN": {
        if (!bb.deckOccupied) {
          return { status: "FAILURE", msg: "Failed: Deck is empty — nothing to drop!", level: "error" };
        }
        if (bb.robotPos !== "DROP-04" && bb.robotPos !== "BUF-02") {
          return {
            status: "FAILURE",
            msg: "Failed: Tried to lower deck at " + bb.robotPos + "! Move to DROP-04 before LIFT_DOWN.",
            level: "error",
          };
        }
        if (!bb.boundLoadId || !bb.wmsLedgerLoadId || bb.boundLoadId !== bb.physicalLpn) {
          bb.ghostLoad = true;
          bb.deckOccupied = false;
          return {
            status: "FAILURE",
            msg: "Failed: T3L2-07 tried to drop at " + bb.robotPos + ", but Fleet/WMS has no bound loadId — GHOST LOAD! Add SCAN_LPN_RFID and BIND_LOAD_TO_LEDGER before dropping.",
            level: "error",
          };
        }
        const delivered = bb.physicalLpn;
        bb.deckOccupied = false;
        bb.physicalLpn = null;
        bb.boundLoadId = null;
        bb.scannedLpn = null;
        bb.deliveredCleanly = true;
        bb.deliveredStation = bb.robotPos;
        return { status: "SUCCESS", msg: "Drop confirmed at " + bb.robotPos + "! " + delivered + " reconciled cleanly in WMS.", level: "ok" };
      }

      case "WAIT_PLC_READY": {
        if (bb.robotPos !== "CONV-PLC") {
          return { status: "FAILURE", msg: "Failed: Must be docked at CONV-PLC to read CONV_READY_TO_RCV (currently at " + bb.robotPos + ").", level: "error" };
        }
        bb.plcReady = true;
        return { status: "SUCCESS", msg: "CONV-PLC confirmed CONV_READY_TO_RCV = " + fmtBool(1) + ".", level: "ok" };
      }

      case "SEND_TRANSFER_REQ": {
        if (bb.robotPos !== "CONV-PLC" || !bb.plcReady) {
          return { status: "FAILURE", msg: "Failed: Cannot send TRANSFER_REQ before WAIT_PLC_READY at CONV-PLC.", level: "error" };
        }
        if (!bb.deckOccupied) {
          return { status: "FAILURE", msg: "Failed: No pallet on deck to transfer into CONV-PLC.", level: "error" };
        }
        bb.plcTransferReq = true;
        return { status: "SUCCESS", msg: "T3L2-07 asserted TRANSFER_REQ to CONV-PLC.", level: "info" };
      }

      case "WAIT_TRANSFER_ACK": {
        if (!bb.plcTransferReq) {
          return { status: "FAILURE", msg: "Failed: Must run SEND_TRANSFER_REQ before waiting for TRANSFER_ACK.", level: "error" };
        }
        bb.plcAck = true;
        bb.safetyInterlockOk = true;
        return { status: "SUCCESS", msg: "CONV-PLC returned TRANSFER_ACK + SAFETY_INTERLOCK_OK = " + fmtBool(1) + ".", level: "ok" };
      }

      case "RELEASE_LOAD_ON_ACK": {
        if (bb.robotPos !== "CONV-PLC") {
          return { status: "FAILURE", msg: "Failed: Not docked at CONV-PLC (currently at " + bb.robotPos + ").", level: "error" };
        }
        if (!bb.plcReady || !bb.plcTransferReq || !bb.plcAck) {
          return {
            status: "FAILURE",
            msg: "Failed (PLC_HANDSHAKE_MISSING): Cannot release pallet without WAIT_PLC_READY → SEND_TRANSFER_REQ → WAIT_TRANSFER_ACK first!",
            level: "error",
          };
        }
        if (!bb.boundLoadId || !bb.wmsLedgerLoadId) {
          bb.ghostLoad = true;
          return {
            status: "FAILURE",
            msg: "Failed: GHOST LOAD at CONV-PLC — pallet has no boundLoadId in WMS! Scan & bind before transferring.",
            level: "error",
          };
        }
        const transferred = bb.physicalLpn;
        bb.deckOccupied = false;
        bb.physicalLpn = null;
        bb.boundLoadId = null;
        bb.scannedLpn = null;
        bb.plcTransferCommitted = true;
        bb.deliveredCleanly = true;
        return { status: "SUCCESS", msg: "Atomic 2PC CONV-PLC handoff committed! " + transferred + " transferred & synced to WMS.", level: "ok" };
      }

      case "CHECK_PART_VAR": {
        const res = evaluatePartVarCheck(p.check, bb);
        if (Array.isArray(bb.checkedPartVars)) {
          bb.checkedPartVars.push({ check: p.check || PART_VAR_CHECKS[0], ok: res.status === "SUCCESS", materialGroup: bb.materialGroup || null, esdSensitive: Boolean(bb.esdSensitive) });
        }
        return res;
      }

      case "START": {
        bb.plantStarted = 1;
        return { status: "SUCCESS", msg: "Plant workflow started.", level: "ok" };
      }
      case "TRACK_LOAD": {
        return { status: "SUCCESS", msg: "Tracking " + (bb.trackedLoadId || "LPN-401") + ".", level: "ok" };
      }
      case "LOAD_AT_LINESIDE": {
        const ok = bb.fleetLocation === "PICK-01";
        return { status: ok ? "SUCCESS" : "FAILURE", msg: "Load at Lineside? fleet location is " + bb.fleetLocation + ".", level: ok ? "ok" : "warn" };
      }
      case "HAS_LOAD": {
        const ok = bb.hasLoad === 1;
        return { status: ok ? "SUCCESS" : "FAILURE", msg: "Load on deck? " + fmtBool(ok) + ".", level: ok ? "ok" : "error" };
      }
      case "ID_MATCH": {
        const ok = bb.robotLoadId && (bb.robotLoadId === bb.carrierId || bb.robotLoadId === bb.trackedLoadId);
        return { status: ok ? "SUCCESS" : "FAILURE", msg: "Load ID match? " + fmtBool(ok) + ".", level: ok ? "ok" : "error" };
      }
      case "CARRIER_MATCH": {
        const ok = Boolean(bb.robotLoadId) && bb.robotLoadId === bb.carrierId;
        return { status: ok ? "SUCCESS" : "FAILURE", msg: "LOAD_ID matches CARRIER_ID? " + fmtBool(ok) + ".", level: ok ? "ok" : "error" };
      }
      case "IN_AUTOMATIC": {
        const ok = bb.inAutomatic === 1;
        return { status: ok ? "SUCCESS" : "FAILURE", msg: "In automatic mode? " + fmtBool(ok) + ".", level: ok ? "ok" : "error" };
      }
      case "NOT_GROUP": {
        const ok = bb.groupTest !== 1 && bb.groupMaint !== 1;
        return { status: ok ? "SUCCESS" : "FAILURE", msg: "Not in TEST or MAINTENANCE? " + fmtBool(ok) + ".", level: ok ? "ok" : "error" };
      }
      case "LOAD_ON_ROBOT": {
        const idOk = bb.robotLoadId && (bb.robotLoadId === bb.carrierId || bb.robotLoadId === bb.trackedLoadId);
        const ok = bb.hasLoad === 1 && idOk && bb.inAutomatic === 1 && bb.groupTest !== 1 && bb.groupMaint !== 1;
        return {
          status: ok ? "SUCCESS" : "FAILURE",
          msg: "Load on Robot? HAS_LOAD=" + fmtBool(bb.hasLoad) + " ID_match=" + fmtBool(idOk) + " automatic=" + fmtBool(bb.inAutomatic) + ".",
          level: ok ? "ok" : "error",
        };
      }
      case "ROBOT_READY": {
        const ok = bb.positionInitialized === 1 && bb.inAutomatic === 1;
        return { status: ok ? "SUCCESS" : "FAILURE", msg: "Robot Ready? position initialized=" + fmtBool(bb.positionInitialized) + " automatic=" + fmtBool(bb.inAutomatic) + ".", level: ok ? "ok" : "error" };
      }
      case "LOAD_AT_TOPHATT": {
        const ok = bb.fleetLocation === "TOPHATT";
        return { status: ok ? "SUCCESS" : "FAILURE", msg: "Load at Tophatt? " + fmtBool(ok) + ".", level: ok ? "ok" : "warn" };
      }
      case "TOPHATT_VACANT": {
        const ok = bb.tophattVacant === 1;
        return { status: ok ? "SUCCESS" : "FAILURE", msg: "Tophatt Vacant? " + fmtBool(ok) + ".", level: ok ? "ok" : "error" };
      }
      case "UPDATE_PICK": {
        bb.hasLoad = 1;
        bb.fleetLocation = "ON_ROBOT";
        bb.pickedAtPick01 = true;
        return { status: "SUCCESS", msg: "Update - PICK. Load is on the robot.", level: "ok" };
      }
      case "UPDATE_DELIVER": {
        bb.hasLoad = 0;
        bb.fleetLocation = "TOPHATT";
        bb.deliveredCleanly = true;
        bb.deliveredStation = "TOPHATT";
        return { status: "SUCCESS", msg: "Update - Deliver. Load is at Tophatt.", level: "ok" };
      }

      case "WAIT_AISLE": {
        return { status: "SUCCESS", msg: "Aisle wait finished.", level: "ok" };
      }
      case "CLEAR_ESTOP": {
        return { status: "SUCCESS", msg: "E-stop cleared.", level: "ok" };
      }
      case "LEAVE_GROUP": {
        return { status: "SUCCESS", msg: "Left TEST and MAINTENANCE.", level: "ok" };
      }
      case "RESUME_AUTO": {
        return { status: "SUCCESS", msg: "Automatic mode is True (1).", level: "ok" };
      }

      case "CHARGE_IF_LOW": {
        if (bb.battery < 25) {
          bb.robotPos = "CHARGE";
          bb.battery = 90;
          return { status: "SUCCESS", msg: "Battery was low — routed to Charge Bay and recharged to 90%.", level: "ok" };
        }
        return { status: "SUCCESS", msg: "Battery at " + bb.battery + "% (OK, no charge needed).", level: "info" };
      }

      default:
        return { status: "FAILURE", msg: "Unknown node type: " + node.type, level: "error" };
    }
  }

  function runSilentProbe(tree, labId, probePart) {
    if (!tree) return null;
    const probeRunner = createRunner(cloneTree(tree), labId, {
      part: probePart,
      bin: { binQty: probePart.orderQty, totalBins: 1, lpn: "LPN-" + probePart.partNumber.replace(/[^0-9]/g, "") + "-B1OF1", binWeightKg: 5.0 },
    }, { skipDualCheck: true });
    probeRunner.runToCompletion(80);
    return { status: probeRunner.getStatus(), bb: probeRunner.getBlackboard() };
  }

  function treeHasLogic(node) {
    if (!node) return false;
    if (node.type === "AND" || node.type === "OR" || node.type === "IF") return true;
    return (node.children || []).some(treeHasLogic);
  }

  function evaluateLabGoals(labId, bb, runStatus, tree, opts) {
    if (labId === "lab9") {
      const items = [
        { text: "Start the plant workflow", done: bb.plantStarted === 1 },
        { text: "Load on Robot? passed while automatic mode is True (1)", done: runStatus === "SUCCESS" && bb.inAutomatic === 1 },
        { text: "Tree uses AND, OR, or IF", done: Boolean(tree && (tree.children || []).length > 0 && treeHasLogic(tree)) },
      ];
      return { passed: items.every((i) => i.done), items: items };
    }
    if (labId === "lab6") {
      const ran = runStatus === "SUCCESS" || runStatus === "FAILURE";
      const checkedPlasticsOnRun = Array.isArray(bb.checkedPartVars) && bb.checkedPartVars.some((c) => c.check === "material == Plastics");
      let plasticsOk = false;
      let metalsOk = false;
      if (ran && tree && !(opts && opts.skipDualCheck)) {
        const pProbe = runSilentProbe(tree, "lab6", {
          partNumber: "PN-1001", name: "ABS Sensor Housings", orderQty: 40, qpc: 50,
          materialGroup: "Plastics", materialSpec: "ABS", containerType: "Plastic KLT Tote",
          unitWeightKg: 0.085, tareWeightKg: 1.4, maxBinWeightKg: 15, esdSensitive: false, fragile: false, stackable: true, recyclable: true,
        });
        const mProbe = runSilentProbe(tree, "lab6", {
          partNumber: "PN-1002", name: "Lidar Mounting Brackets", orderQty: 100, qpc: 100,
          materialGroup: "Metals", materialSpec: "6061 Aluminum", containerType: "Steel Wire Basket",
          unitWeightKg: 0.18, tareWeightKg: 4.0, maxBinWeightKg: 30, esdSensitive: false, fragile: false, stackable: true, recyclable: true,
        });
        plasticsOk = Boolean(pProbe && pProbe.status === "SUCCESS" && !pProbe.bb.ghostLoad && pProbe.bb.deliveredCleanly && pProbe.bb.deliveredStation === "BUF-02" && pProbe.bb.pickedAtPick01 && pProbe.bb.everBoundToWms && pProbe.bb.checkedPartVars.some((c) => c.check === "material == Plastics"));
        metalsOk = Boolean(mProbe && mProbe.status === "SUCCESS" && !mProbe.bb.ghostLoad && mProbe.bb.deliveredCleanly && mProbe.bb.deliveredStation === "DROP-04" && mProbe.bb.pickedAtPick01 && mProbe.bb.everBoundToWms);
      }
      const items = [
        { text: "Pick pallet at PICK-01 & bind LPN to WMS", done: bb.pickedAtPick01 && bb.everBoundToWms },
        { text: "Check material variable on the Blackboard", done: checkedPlasticsOnRun || plasticsOk },
        { text: "Plastics check (PN-1001): routes cleanly to BUF-02", done: plasticsOk },
        { text: "Metals check (PN-1002): routes cleanly to DROP-04", done: metalsOk },
      ];
      return { passed: runStatus === "SUCCESS" && !bb.ghostLoad && items.every((i) => i.done), items: items };
    }
    if (labId === "lab7") {
      const esdChecked = Array.isArray(bb.checkedPartVars) && bb.checkedPartVars.some((c) => c.check === "esdSensitive == true" && c.ok);
      const items = [
        { text: "Pick ESD-sensitive part (PN-1004) at PICK-01", done: bb.pickedAtPick01 },
        { text: "Verify ESD handling flag on the Blackboard", done: esdChecked },
        { text: "Scan RFID & bind LPN into WMS Ledger", done: bb.everBoundToWms },
        { text: "Deliver cleanly with matching load records", done: bb.deliveredCleanly && !bb.ghostLoad && runStatus === "SUCCESS" },
      ];
      return { passed: runStatus === "SUCCESS" && items.every((i) => i.done), items: items };
    }
    if (labId === "lab8") {
      const plasticsChecked = Array.isArray(bb.checkedPartVars) && bb.checkedPartVars.some((c) => c.check === "material == Plastics" && c.ok);
      const items = [
        { text: "Pick 3-bin Plastics order (PN-1011) & bind LPN to WMS", done: bb.pickedAtPick01 && bb.everBoundToWms },
        { text: "Verify Plastics material variable before conveyor handoff", done: plasticsChecked },
        { text: "Complete full CONV-PLC handshake (READY → REQ → ACK) & release", done: bb.plcReady && bb.plcTransferReq && bb.plcAck && bb.plcTransferCommitted },
        { text: "Load records still match", done: !bb.ghostLoad && runStatus === "SUCCESS" },
      ];
      return { passed: runStatus === "SUCCESS" && items.every((i) => i.done), items: items };
    }
    if (labId === "lab4") {
      const items = [
        { text: "Pick pallet at PICK-01 & bind LPN to WMS", done: bb.pickedAtPick01 && bb.everBoundToWms },
        { text: "Run full CONV-PLC handshake (READY → REQ → ACK)", done: bb.plcReady && bb.plcTransferReq && bb.plcAck },
        { text: "Commit RELEASE_LOAD_ON_ACK cleanly", done: bb.plcTransferCommitted },
        { text: "Load records still match", done: !bb.ghostLoad && runStatus === "SUCCESS" },
      ];
      return { passed: runStatus === "SUCCESS" && items.every((i) => i.done), items: items };
    }
    if (labId === "lab5") {
      const items = [
        { text: "Pick pallet at PICK-01", done: bb.pickedAtPick01 },
        { text: "Scan & Bind LPN to WMS Ledger", done: bb.everBoundToWms },
        { text: "Complete safe DROP-04 drop OR CONV-PLC handshake", done: bb.deliveredCleanly },
        { text: "Load records still match", done: !bb.ghostLoad && runStatus === "SUCCESS" },
      ];
      return { passed: runStatus === "SUCCESS" && items.every((i) => i.done), items: items };
    }
    // Labs 1, 2, 3
    const items = [
      { text: "Pick pallet physically at PICK-01", done: bb.pickedAtPick01 },
      { text: "Scan RFID & Bind LPN into WMS Ledger", done: bb.everBoundToWms },
      { text: "Deliver pallet cleanly at DROP-04", done: bb.deliveredCleanly },
      { text: "Load records still match", done: !bb.ghostLoad && runStatus === "SUCCESS" },
    ];
    return { passed: runStatus === "SUCCESS" && items.every((i) => i.done), items: items };
  }

  // v8.1: part variable checks (kept in sync with parts.js PART_VAR_CHECKS)
  const PART_VAR_CHECKS = ["material == Plastics", "material == Metals", "material == Electronics", "material == Elastomers", "material == Thermal", "esdSensitive == true", "fragile == true", "stackable == true", "recyclable == true"];

  function evaluatePartVarCheck(check, bb) {
    const c = PART_VAR_CHECKS.indexOf(check) >= 0 ? check : PART_VAR_CHECKS[0];
    if (!bb.partNumber || !bb.materialGroup) {
      return { status: "FAILURE", msg: "CHECK_PART_VAR (" + c + "): no part selected — choose a part in the 📦 Part Load Selector so its material variables appear on the Blackboard.", level: "error" };
    }
    const who = bb.partNumber + (bb.partName ? " " + bb.partName : "");
    let ok, actual;
    if (c.indexOf("material == ") === 0) {
      const expect = c.slice("material == ".length);
      actual = "materialGroup = " + bb.materialGroup + (bb.materialSpec ? " (" + bb.materialSpec + ")" : "");
      ok = String(bb.materialGroup) === expect;
    } else {
      const key = c.split(" ")[0];
      actual = key + " = " + Boolean(bb[key]);
      ok = Boolean(bb[key]) === true;
    }
    return {
      status: ok ? "SUCCESS" : "FAILURE",
      msg: "CHECK_PART_VAR (" + c + ") on " + who + ": " + actual + " -> " + (ok ? "MATCH, SUCCESS." : "NO MATCH, FAILURE."),
      level: ok ? "ok" : "warn",
    };
  }

  // v8.1: optional 3rd arg partContext = { part, bin } puts the selected part's material & handling variables on the Blackboard.
  function createRunner(tree, labId, partContext, opts) {
    const bb = createInitialBlackboard(labId);
    if (opts && opts.jogged) bb.inAutomatic = 0;
    if (partContext && partContext.part) {
      const part = partContext.part;
      const bin = partContext.bin || {};
      bb.partNumber = part.partNumber;
      bb.partName = part.name;
      bb.orderQty = Number(part.orderQty);
      bb.qpc = Number(part.qpc);
      bb.binQty = bin.binQty != null ? bin.binQty : null;
      bb.binIndex = 1;
      bb.totalBins = bin.totalBins != null ? bin.totalBins : null;
      bb.binLabel = bin.totalBins != null ? "Bin 1/" + bin.totalBins : null;
      bb.partBinLpn = bin.lpn || null;
      bb.materialGroup = part.materialGroup || null;
      bb.materialSpec = part.materialSpec || null;
      bb.containerType = part.containerType || null;
      bb.unitWeightKg = part.unitWeightKg != null ? Number(part.unitWeightKg) : null;
      bb.tareWeightKg = part.tareWeightKg != null ? Number(part.tareWeightKg) : null;
      bb.binWeightKg = bin.binWeightKg != null ? bin.binWeightKg : null;
      bb.maxBinWeightKg = part.maxBinWeightKg != null ? Number(part.maxBinWeightKg) : null;
      bb.esdSensitive = Boolean(part.esdSensitive);
      bb.fragile = Boolean(part.fragile);
      bb.stackable = Boolean(part.stackable);
      bb.recyclable = Boolean(part.recyclable);
    }
    const nodeStatus = {}; // id -> IDLE | RUNNING | SUCCESS | FAILURE
    const nodeMessage = {};
    const trace = [];
    let status = "IDLE"; // IDLE | RUNNING | PAUSED_BP | SUCCESS | FAILURE
    let activeNodeId = null;
    let lastError = null;
    let pendingBreakpointNodeId = null;

    // Frame stack for iterative step-by-step BT execution
    const stack = [{ node: tree, childIdx: 0, attemptsLeft: (tree.params && tree.params.attempts) || 2 }];

    function recordTrace(node, level, msg) {
      trace.unshift({
        step: trace.length + 1,
        nodeId: node.id,
        nodeType: node.type,
        level: level,
        msg: msg,
      });
    }

    function propagateResult(childResult) {
      while (stack.length > 0) {
        const top = stack[stack.length - 1];
        const n = top.node;
        if (n.type === "SEQUENCE" || n.type === "AND") {
          if (childResult === "FAILURE") {
            nodeStatus[n.id] = "FAILURE";
            stack.pop();
            childResult = "FAILURE";
            continue;
          }
          top.childIdx += 1;
          if (top.childIdx >= (n.children || []).length) {
            nodeStatus[n.id] = "SUCCESS";
            stack.pop();
            childResult = "SUCCESS";
            continue;
          }
          return null; // more children to run
        } else if (n.type === "FALLBACK" || n.type === "OR") {
          if (childResult === "SUCCESS") {
            nodeStatus[n.id] = "SUCCESS";
            stack.pop();
            childResult = "SUCCESS";
            continue;
          }
          top.childIdx += 1;
          if (top.childIdx >= (n.children || []).length) {
            nodeStatus[n.id] = "FAILURE";
            stack.pop();
            childResult = "FAILURE";
            continue;
          }
          return null;
        } else if (n.type === "IF") {
          const kids = n.children || [];
          if (top.ifPhase !== "branch") {
            top.ifPhase = "branch";
            top.childIdx = childResult === "SUCCESS" ? 1 : 2;
            if (top.childIdx < kids.length) return null;
            nodeStatus[n.id] = childResult;
            stack.pop();
            continue;
          }
          nodeStatus[n.id] = childResult;
          stack.pop();
          continue;
        } else if (n.type === "RETRY") {
          if (childResult === "SUCCESS") {
            nodeStatus[n.id] = "SUCCESS";
            stack.pop();
            childResult = "SUCCESS";
            continue;
          }
          top.attemptsLeft -= 1;
          if (top.attemptsLeft > 0 && n.children && n.children.length > 0) {
            top.childIdx = 0;
            return null;
          }
          nodeStatus[n.id] = "FAILURE";
          stack.pop();
          childResult = "FAILURE";
          continue;
        } else {
          stack.pop();
        }
      }
      return childResult;
    }

    function step(ignoreBreakpointOnce) {
      if (status === "SUCCESS" || status === "FAILURE") {
        return { done: true, status: status };
      }

      if (!tree.children || tree.children.length === 0) {
        status = "FAILURE";
        lastError = "Tree is empty! Add nodes from the palette to build your workflow.";
        recordTrace(tree, "error", lastError);
        return { done: true, status: status, error: lastError };
      }

      status = "RUNNING";

      // Descend to next leaf node
      while (stack.length > 0) {
        const top = stack[stack.length - 1];
        const n = top.node;
        const def = NODE_CATALOG[n.type];

        if (def && def.isControl) {
          nodeStatus[n.id] = "RUNNING";
          const kids = n.children || [];
          if (kids.length === 0) {
            const finalRes = propagateResult("FAILURE");
            if (finalRes) {
              status = finalRes;
              return { done: true, status: status };
            }
            continue;
          }
          if (n.type === "IF") {
            if (top.ifPhase !== "branch") top.childIdx = 0;
            if (top.childIdx < kids.length && !(top.ifPhase === "branch" && top.childIdx >= kids.length)) {
              const nextChild = kids[top.childIdx];
              if (nextChild) {
                stack.push({
                  node: nextChild,
                  childIdx: 0,
                  attemptsLeft: (nextChild.params && nextChild.params.attempts) || 2,
                });
                continue;
              }
            }
            const stuck = propagateResult("FAILURE");
            if (stuck) {
              status = stuck;
              return { done: true, status: status };
            }
            continue;
          } else if (top.childIdx < kids.length) {
            const nextChild = kids[top.childIdx];
            stack.push({
              node: nextChild,
              childIdx: 0,
              attemptsLeft: (nextChild.params && nextChild.params.attempts) || 2,
            });
            continue;
          }
        } else {
          // Leaf node! Check breakpoint first
          if (n.breakpoint && !ignoreBreakpointOnce && pendingBreakpointNodeId !== n.id) {
            pendingBreakpointNodeId = n.id;
            activeNodeId = n.id;
            nodeStatus[n.id] = "RUNNING";
            status = "PAUSED_BP";
            recordTrace(n, "warn", "⏸ Hit Breakpoint before " + n.type + ". Inspect Blackboard, then click Step Next or Run.");
            return { done: false, pausedAtBreakpoint: true, nodeId: n.id, status: status };
          }
          pendingBreakpointNodeId = null;
          activeNodeId = n.id;

          const res = evaluateLeaf(n, bb);
          nodeStatus[n.id] = res.status;
          nodeMessage[n.id] = res.msg;
          recordTrace(n, res.level || "info", res.msg);
          if (res.status === "FAILURE") lastError = res.msg;

          stack.pop(); // pop leaf
          const finalRes = propagateResult(res.status);
          if (finalRes) {
            status = finalRes;
            return { done: true, status: status, nodeId: n.id, leafResult: res };
          }
          return { done: false, status: "RUNNING", nodeId: n.id, leafResult: res };
        }
      }

      status = "SUCCESS";
      return { done: true, status: status };
    }

    function runToCompletion(maxSteps) {
      const limit = maxSteps || 80;
      for (let i = 0; i < limit; i++) {
        const out = step(false);
        if (out.done || out.pausedAtBreakpoint) return out;
      }
      status = "FAILURE";
      lastError = "Exceeded max step limit.";
      return { done: true, status: status };
    }

    return {
      getBlackboard: () => Object.assign({}, bb),
      getNodeStatus: () => Object.assign({}, nodeStatus),
      getNodeMessages: () => Object.assign({}, nodeMessage),
      getTrace: () => trace.slice(),
      getStatus: () => status,
      getActiveNodeId: () => activeNodeId,
      getLastError: () => lastError,
      getGoals: () => {
        if (String(labId || "").indexOf("job") === 0) {
          const JobsApi = (typeof window !== "undefined" && window.AMRJobs)
            ? window.AMRJobs
            : (typeof require === "function" ? require("./jobs.js") : null);
          if (JobsApi) {
            const result = JobsApi.evaluateJob(labId, bb, status, tree);
            return { passed: result.passed, items: [{ text: result.passText, done: result.passed }] };
          }
        }
        return evaluateLabGoals(labId, bb, status, tree, opts);
      },
      step: step,
      runToCompletion: runToCompletion,
    };
  }

  const api = {
    NODE_CATALOG: NODE_CATALOG,
    STATIONS: STATIONS,
    LABS: LABS,
    makeNode: makeNode,
    cloneTree: cloneTree,
    createBlankTree: createBlankTree,
    findNode: findNode,
    findParent: findParent,
    addChildNode: addChildNode,
    deleteNode: deleteNode,
    moveNode: moveNode,
    reparentNode: reparentNode,
    updateNodeParam: updateNodeParam,
    toggleBreakpoint: toggleBreakpoint,
    createRunner: createRunner,
    PART_VAR_CHECKS: PART_VAR_CHECKS,
  };

  if (typeof window !== "undefined") window.AMRWorkflows = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
