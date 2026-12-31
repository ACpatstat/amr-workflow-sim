(() => {
  "use strict";

  function pyVal(v) {
    if (v == null || v === "" || v === "null") return "None";
    if (v === true || v === false) return v ? "True" : "False";
    if (typeof v === "number") return String(v);
    return JSON.stringify(String(v));
  }

  function asBool(v) {
    return v === true || v === 1 || v === "1";
  }

  function sampleRobot(bb) {
    const src = bb || {};
    return {
      lab_id: src.labId || "lab1",
      has_load: src.hasLoad == null ? src.deckOccupied === true : asBool(src.hasLoad),
      in_automatic: asBool(src.inAutomatic),
      group_test: asBool(src.groupTest),
      group_maint: asBool(src.groupMaint),
      robot_load_id: src.robotLoadId || src.boundLoadId || null,
      carrier_id: src.carrierId || null,
      tracked_load_id: src.trackedLoadId || null,
      fleet_location: src.fleetLocation || src.robotPos || null,
      tophatt_vacant: asBool(src.tophattVacant),
      position_initialized: asBool(src.positionInitialized),
      plant_started: asBool(src.plantStarted),
      deck_occupied: src.deckOccupied === true,
      physical_lpn: src.physicalLpn || null,
      scanned_lpn: src.scannedLpn || null,
      bound_load_id: src.boundLoadId || null,
      wms_ledger_load_id: src.wmsLedgerLoadId || null,
      plc_ready: src.plcReady === true,
      plc_transfer_req: src.plcTransferReq === true,
      plc_ack: src.plcAck === true,
      robot_pos: src.robotPos || null,
      battery: src.battery == null ? 88 : src.battery,
      part_bin_lpn: src.partBinLpn || null,
      part_number: src.partNumber || null,
      part_name: src.partName || null,
      material_group: src.materialGroup || null,
      material_spec: src.materialSpec || null,
      esd_sensitive: src.esdSensitive === true,
      fragile: src.fragile === true,
      stackable: src.stackable === true,
      recyclable: src.recyclable === true,
      picked_at_pick01: src.pickedAtPick01 === true,
      ever_bound_to_wms: src.everBoundToWms === true,
      delivered_cleanly: src.deliveredCleanly === true,
      delivered_station: src.deliveredStation || null,
      ghost_load: src.ghostLoad === true,
      glitch_injected: src.glitchInjected === true,
      plc_transfer_committed: src.plcTransferCommitted === true,
      safety_interlock_ok: src.safetyInterlockOk !== false,
    };
  }

  function dictLiteral(robot) {
    const keys = Object.keys(robot);
    const lines = ["robot = {"];
    keys.forEach((k, i) => {
      const comma = i === keys.length - 1 ? "" : ",";
      lines.push("    '" + k + "': " + pyVal(robot[k]) + comma + "  # live value from the blackboard");
    });
    lines.push("}");
    return lines.join("\n");
  }

  function kids(node) {
    return Array.isArray(node && node.children) ? node.children : [];
  }

  function nodeFn(node, used) {
    const reserved = { and: "and_node", or: "or_node", if: "if_node", not: "not_node", in: "in_node", is: "is_node", for: "for_node", while: "while_node", pass: "pass_node", return: "return_node", class: "class_node", def: "def_node", from: "from_node", import: "import_node", lambda: "lambda_node", with: "with_node", as: "as_node", try: "try_node", except: "except_node", finally: "finally_node", raise: "raise_node", yield: "yield_node", global: "global_node", nonlocal: "nonlocal_node", assert: "assert_node", break: "break_node", continue: "continue_node", del: "del_node", elif: "elif_node", else: "else_node", True: "true_node", False: "false_node", None: "none_node" };
    const raw = String((node && node.type) || "step").toLowerCase();
    const base = reserved[raw] || raw;
    if (!used) return base;
    let name = base;
    let n = 2;
    while (used[name]) {
      name = base + "_" + n;
      n += 1;
    }
    used[name] = true;
    node._pyName = name;
    return name;
  }

  function fnOf(node) {
    return (node && node._pyName) || String((node && node.type) || "step").toLowerCase();
  }

  function commentFor(node) {
    const labels = {
      SEQUENCE: "Run these steps in order and stop at the first failure.",
      FALLBACK: "Try the next step only if the previous one failed.",
      RETRY: "Repeat the child step if it fails.",
      AND: "AND is True only when every check is True.",
      OR: "OR is True when at least one check is True.",
      IF: "If the question is True, run the yes path. Otherwise run the no path.",
      START: "Start the plant workflow.",
      TRACK_LOAD: "Remember the load id.",
      UPDATE_PICK: "Record that the load is now on the robot.",
      UPDATE_DELIVER: "Record that the load was delivered.",
      MOVE_TO: "Drive to the next station.",
      LIFT_UP: "Raise the lift and pick up the pallet.",
      LIFT_DOWN: "Lower the lift and put the pallet down.",
      HAS_LOAD: "True when a load is on the deck.",
      ID_MATCH: "True when the robot load id matches the carrier or the tracked load.",
      IN_AUTOMATIC: "True when the robot is in automatic mode.",
      NOT_GROUP: "True when the robot is not in TEST or MAINTENANCE.",
      LOAD_AT_LINESIDE: "True when the fleet record says the load is at lineside.",
      LOAD_AT_TOPHATT: "True when the load record is at Tophatt.",
      TOPHATT_VACANT: "True when Tophatt is vacant.",
      ROBOT_READY: "True when position is initialized and the robot is in automatic mode.",
      LOAD_ON_ROBOT: "True only when the load, id, automatic mode, and group checks all pass.",
      CHECK_DECK_SENSOR: "True when the photo-eye says the deck is occupied.",
      CHECK_PART_VAR: "True when the selected part check matches.",
    };
    return labels[node.type] || ("Run the " + node.type + " step.");
  }

  function leafBody(node) {
    const p = (node && node.params) || {};
    switch (node.type) {
      case "START":
        return [
          "robot['plant_started'] = True",
          "return True",
        ];
      case "TRACK_LOAD":
        return ["return True"];
      case "HAS_LOAD":
        return ["return robot['has_load'] is True"];
      case "ID_MATCH":
        return [
          "load_id = robot['robot_load_id']",
          "return bool(load_id) and (load_id == robot['carrier_id'] or load_id == robot['tracked_load_id'])",
        ];
      case "IN_AUTOMATIC":
        return ["return robot['in_automatic'] is True"];
      case "NOT_GROUP":
        return ["return (not robot['group_test']) and (not robot['group_maint'])"];
      case "LOAD_AT_LINESIDE":
        return ["return robot['fleet_location'] == 'PICK-01'"];
      case "LOAD_AT_TOPHATT":
        return ["return robot['fleet_location'] == 'TOPHATT'"];
      case "TOPHATT_VACANT":
        return ["return robot['tophatt_vacant'] is True"];
      case "ROBOT_READY":
        return ["return robot['position_initialized'] is True and robot['in_automatic'] is True"];
      case "LOAD_ON_ROBOT":
        return [
          "load_id = robot['robot_load_id']",
          "id_ok = bool(load_id) and (load_id == robot['carrier_id'] or load_id == robot['tracked_load_id'])",
          "return robot['has_load'] is True and id_ok and robot['in_automatic'] is True and (not robot['group_test']) and (not robot['group_maint'])",
        ];
      case "UPDATE_PICK":
        return [
          "robot['has_load'] = True",
          "robot['fleet_location'] = 'ON_ROBOT'",
          "robot['picked_at_pick01'] = True",
          "return True",
        ];
      case "UPDATE_DELIVER":
        return [
          "robot['has_load'] = False",
          "robot['fleet_location'] = 'TOPHATT'",
          "robot['delivered_cleanly'] = True",
          "robot['delivered_station'] = 'TOPHATT'",
          "return True",
        ];
      case "MOVE_TO":
        return [
          "dest = " + pyVal(p.station || "PICK-01"),
          "robot['robot_pos'] = dest",
          "robot['battery'] = max(15, robot['battery'] - 4)",
          "if dest != 'CONV-PLC':",
          "    robot['plc_ready'] = False",
          "    robot['plc_transfer_req'] = False",
          "    robot['plc_ack'] = False",
          "if robot['lab_id'] == 'lab3' and (not robot['glitch_injected']) and robot['deck_occupied'] and dest != 'PICK-01':",
          "    robot['glitch_injected'] = True",
          "    robot['bound_load_id'] = None",
          "    robot['scanned_lpn'] = None",
          "return True",
        ];
      case "CHARGE_IF_LOW":
        return [
          "if robot['battery'] < 25:",
          "    robot['robot_pos'] = 'CHARGE'",
          "    robot['battery'] = 90",
          "return True",
        ];
      case "LIFT_UP":
        return [
          "if robot['deck_occupied']:",
          "    return False",
          "if robot['robot_pos'] not in ('PICK-01', 'BUF-02'):",
          "    return False",
          "robot['deck_occupied'] = True",
          "robot['physical_lpn'] = robot['part_bin_lpn'] or 'LPN-401'",
          "if robot['robot_pos'] == 'PICK-01':",
          "    robot['picked_at_pick01'] = True",
          "return True",
        ];
      case "CHECK_DECK_SENSOR":
        return ["return robot['deck_occupied'] is True"];
      case "SCAN_LPN_RFID":
        return [
          "if (not robot['deck_occupied']) or (not robot['physical_lpn']):",
          "    return False",
          "robot['scanned_lpn'] = robot['physical_lpn']",
          "return True",
        ];
      case "BIND_LOAD_TO_LEDGER":
        return [
          "if not robot['scanned_lpn']:",
          "    return False",
          "robot['bound_load_id'] = robot['scanned_lpn']",
          "robot['wms_ledger_load_id'] = robot['scanned_lpn']",
          "robot['ever_bound_to_wms'] = True",
          "return True",
        ];
      case "CLEAR_LOAD_LOCAL":
        return [
          "robot['bound_load_id'] = None",
          "return True",
        ];
      case "LIFT_DOWN":
        return [
          "if not robot['deck_occupied']:",
          "    return False",
          "if robot['robot_pos'] not in ('DROP-04', 'BUF-02'):",
          "    return False",
          "if (not robot['bound_load_id']) or (not robot['wms_ledger_load_id']) or robot['bound_load_id'] != robot['physical_lpn']:",
          "    robot['ghost_load'] = True",
          "    robot['deck_occupied'] = False",
          "    return False",
          "robot['deck_occupied'] = False",
          "robot['physical_lpn'] = None",
          "robot['bound_load_id'] = None",
          "robot['scanned_lpn'] = None",
          "robot['delivered_cleanly'] = True",
          "robot['delivered_station'] = robot['robot_pos']",
          "return True",
        ];
      case "WAIT_PLC_READY":
        return [
          "if robot['robot_pos'] != 'CONV-PLC':",
          "    return False",
          "robot['plc_ready'] = True",
          "return True",
        ];
      case "SEND_TRANSFER_REQ":
        return [
          "if robot['robot_pos'] != 'CONV-PLC' or (not robot['plc_ready']):",
          "    return False",
          "if not robot['deck_occupied']:",
          "    return False",
          "robot['plc_transfer_req'] = True",
          "return True",
        ];
      case "WAIT_TRANSFER_ACK":
        return [
          "if not robot['plc_transfer_req']:",
          "    return False",
          "robot['plc_ack'] = True",
          "robot['safety_interlock_ok'] = True",
          "return True",
        ];
      case "RELEASE_LOAD_ON_ACK":
        return [
          "if robot['robot_pos'] != 'CONV-PLC':",
          "    return False",
          "if (not robot['plc_ready']) or (not robot['plc_transfer_req']) or (not robot['plc_ack']):",
          "    return False",
          "if (not robot['bound_load_id']) or (not robot['wms_ledger_load_id']):",
          "    robot['ghost_load'] = True",
          "    return False",
          "robot['deck_occupied'] = False",
          "robot['physical_lpn'] = None",
          "robot['bound_load_id'] = None",
          "robot['scanned_lpn'] = None",
          "robot['plc_transfer_committed'] = True",
          "robot['delivered_cleanly'] = True",
          "return True",
        ];
      case "CHECK_PART_VAR":
        return [
          "check = " + pyVal(p.check || "material == Plastics"),
          "if (not robot['part_number']) or (not robot['material_group']):",
          "    return False",
          "if check.startswith('material == '):",
          "    return robot['material_group'] == check[len('material == '):]",
          "key = check.split(' ')[0]",
          "flag = {",
          "    'esdSensitive': robot['esd_sensitive'],",
          "    'fragile': robot['fragile'],",
          "    'stackable': robot['stackable'],",
          "    'recyclable': robot['recyclable'],",
          "}.get(key, False)",
          "return flag is True",
        ];
      default:
        return ["return False"];
    }
  }

  function assignNames(node, used) {
    if (!node) return;
    nodeFn(node, used);
    kids(node).forEach((ch) => assignNames(ch, used));
  }

  function emitNode(node, lines) {
    if (!node) return;
    kids(node).forEach((ch) => emitNode(ch, lines));
    const name = fnOf(node);
    const ch = kids(node);
    lines.push("def " + name + "():");
    lines.push("    # " + commentFor(node));
    if (node.type === "SEQUENCE" || node.type === "AND") {
      if (!ch.length) {
        lines.push("    return False");
      } else {
        ch.forEach((child) => {
          lines.push("    if not " + fnOf(child) + "():");
          lines.push("        return False");
        });
        lines.push("    return True");
      }
    } else if (node.type === "FALLBACK" || node.type === "OR") {
      if (!ch.length) {
        lines.push("    return False");
      } else {
        ch.forEach((child) => {
          lines.push("    if " + fnOf(child) + "():");
          lines.push("        return True");
        });
        lines.push("    return False");
      }
    } else if (node.type === "RETRY") {
      const attempts = (node.params && node.params.attempts) || 2;
      if (!ch.length) {
        lines.push("    return False");
      } else {
        lines.push("    for _ in range(" + Number(attempts) + "):");
        lines.push("        if " + fnOf(ch[0]) + "():");
        lines.push("            return True");
        lines.push("    return False");
      }
    } else if (node.type === "IF") {
      if (!ch[0]) {
        lines.push("    return False");
      } else {
        lines.push("    question_ok = " + fnOf(ch[0]) + "()");
        lines.push("    if question_ok:");
        if (ch[1]) {
          lines.push("        return " + fnOf(ch[1]) + "()");
        } else {
          lines.push("        return True");
        }
        if (ch[2]) {
          lines.push("    return " + fnOf(ch[2]) + "()");
        } else {
          lines.push("    return False");
        }
      }
    } else {
      leafBody(node).forEach((line) => lines.push("    " + line));
    }
    lines.push("");
  }

  function cloneTree(node) {
    if (!node) return null;
    return {
      id: node.id,
      type: node.type,
      params: Object.assign({}, node.params || {}),
      children: kids(node).map(cloneTree),
    };
  }

  function render(tree, bb) {
    const robot = sampleRobot(bb);
    tree = cloneTree(tree);
    const lines = [
      "# Python view of the workflow you have placed.",
      "# Python writes True and False with a capital letter. True equals 1 and False equals 0.",
      "# Missing values are None.",
      "import sys",
      "",
      dictLiteral(robot),
      "",
    ];
    if (!tree) {
      lines.push("def run_workflow():");
      lines.push("    return False");
    } else {
      assignNames(tree, {});
      emitNode(tree, lines);
      lines.push("def run_workflow():");
      lines.push("    # Evaluate the root node and return its real result.");
      if (!kids(tree).length && (tree.type === "SEQUENCE" || tree.type === "FALLBACK" || tree.type === "RETRY" || tree.type === "AND" || tree.type === "OR" || tree.type === "IF")) {
        lines.push("    return False");
      } else {
        lines.push("    return " + fnOf(tree) + "()");
      }
    }
    lines.push("");
    lines.push("if __name__ == '__main__':");
    lines.push("    result = run_workflow()");
    lines.push("    print('True (1)' if result else 'False (0)')");
    lines.push("    if not result:");
    lines.push("        sys.exit(1)");
    lines.push("");
    return lines.join("\n");
  }

  function referenceLab9() {
    const WF = (typeof window !== "undefined" && window.AMRWorkflows)
      || (typeof module !== "undefined" && module.exports && require("./workflows.js"));
    if (!WF) return null;
    return WF.makeNode("SEQUENCE", {}, [
      WF.makeNode("START"),
      WF.makeNode("TRACK_LOAD"),
      WF.makeNode("IF", {}, [
        WF.makeNode("LOAD_AT_LINESIDE"),
        WF.makeNode("UPDATE_PICK"),
        WF.makeNode("AND", {}, [
          WF.makeNode("HAS_LOAD"),
          WF.makeNode("ID_MATCH"),
          WF.makeNode("IN_AUTOMATIC"),
          WF.makeNode("NOT_GROUP"),
        ]),
      ]),
      WF.makeNode("LOAD_ON_ROBOT"),
    ]);
  }

  function runGenerated(tree, bb) {
    const fs = require("fs");
    const os = require("os");
    const path = require("path");
    const { spawnSync } = require("child_process");
    const file = path.join(os.tmpdir(), "amr-tree-python-self-check.py");
    fs.writeFileSync(file, render(tree, bb));
    const ran = spawnSync("python3", [file], { encoding: "utf8" });
    return { code: ran.status, out: String(ran.stdout || "").trim(), err: String(ran.stderr || "").trim() };
  }

  function assertAgrees(name, tree, labId, jogged) {
    const WF = require("./workflows.js");
    const runner = WF.createRunner(tree, labId, null, { jogged: Boolean(jogged) });
    const bb = runner.getBlackboard();
    const ui = runner.runToCompletion();
    const py = runGenerated(tree, bb);
    const uiOk = ui.status === "SUCCESS";
    const pyOk = py.code === 0 && py.out === "True (1)";
    const pyFail = py.code === 1 && py.out === "False (0)";
    if (uiOk !== pyOk || (!uiOk && !pyFail)) {
      throw new Error(name + " mismatch: UI " + ui.status + ", Python " + py.out + " exit " + py.code + (py.err ? " " + py.err : ""));
    }
  }

  function selfCheck() {
    const WF = require("./workflows.js");
    assertAgrees("Level 9 tree", referenceLab9(), "lab9", false);
    assertAgrees("Level 9 tree after jog", referenceLab9(), "lab9", true);
    const ifOnly = WF.makeNode("SEQUENCE", {}, [
      WF.makeNode("IF", {}, [WF.makeNode("HAS_LOAD")]),
    ]);
    assertAgrees("IF with only the question", ifOnly, "lab9", false);
    const ifNoPath = WF.makeNode("SEQUENCE", {}, [
      WF.makeNode("IF", {}, [WF.makeNode("LOAD_AT_LINESIDE")]),
    ]);
    assertAgrees("IF with only the question and a False answer", ifNoPath, "lab9", false);
    return true;
  }

  const api = { render: render, sampleRobot: sampleRobot, referenceLab9: referenceLab9, selfCheck: selfCheck };
  if (typeof window !== "undefined") window.AMRTreePython = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
    if (require.main === module) {
      selfCheck();
      console.log("tree python self-check ok");
    }
  }
})();
