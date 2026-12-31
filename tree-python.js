(() => {
  "use strict";

  function pyBool(v) {
    return v === true || v === 1 || v === "1" ? "True" : "False";
  }

  function pyVal(v) {
    if (v == null || v === "" || v === "null") return "None";
    if (v === true || v === false) return v ? "True" : "False";
    if (typeof v === "number") return String(v);
    return JSON.stringify(String(v));
  }

  function sampleRobot(bb) {
    const src = bb || {};
    return {
      has_load: src.hasLoad === 1 || src.hasLoad === true || src.deckOccupied === true,
      in_automatic: src.inAutomatic === 1 || src.inAutomatic === true,
      group_test: src.groupTest === 1 || src.groupTest === true,
      group_maint: src.groupMaint === 1 || src.groupMaint === true,
      robot_load_id: src.robotLoadId || src.boundLoadId || null,
      carrier_id: src.carrierId || null,
      tracked_load_id: src.trackedLoadId || null,
      fleet_location: src.fleetLocation || src.robotPos || null,
      tophatt_vacant: src.tophattVacant === 1 || src.tophattVacant === true,
      position_initialized: src.positionInitialized === 1 || src.positionInitialized === true,
      plant_started: src.plantStarted === 1 || src.plantStarted === true,
      deck_occupied: src.deckOccupied === true,
      scanned_lpn: src.scannedLpn || null,
      bound_load_id: src.boundLoadId || null,
      wms_ledger_load_id: src.wmsLedgerLoadId || null,
      plc_ready: src.plcReady === true,
      plc_ack: src.plcAck === true,
      robot_pos: src.robotPos || null,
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

  const COND = {
    HAS_LOAD: { expr: "robot['has_load']", comment: "True when a load is on the deck." },
    ID_MATCH: { expr: "(robot['robot_load_id'] == robot['carrier_id'] or robot['robot_load_id'] == robot['tracked_load_id'])", comment: "True when the robot load id matches the carrier or the tracked load." },
    IN_AUTOMATIC: { expr: "robot['in_automatic']", comment: "True when the robot is in automatic mode." },
    NOT_GROUP: { expr: "(not robot['group_test'] and not robot['group_maint'])", comment: "True when the robot is not in TEST or MAINTENANCE." },
    LOAD_AT_LINESIDE: { expr: "(robot['fleet_location'] == 'PICK-01')", comment: "True when the fleet record says the load is at lineside." },
    LOAD_AT_TOPHATT: { expr: "(robot['fleet_location'] == 'TOPHATT')", comment: "True when the load record is at Tophatt." },
    TOPHATT_VACANT: { expr: "robot['tophatt_vacant']", comment: "True when Tophatt is vacant." },
    ROBOT_READY: { expr: "(robot['position_initialized'] and robot['in_automatic'])", comment: "True when position is initialized and the robot is in automatic mode." },
    LOAD_ON_ROBOT: { expr: "(robot['has_load'] and (robot['robot_load_id'] == robot['carrier_id'] or robot['robot_load_id'] == robot['tracked_load_id']) and robot['in_automatic'] and not robot['group_test'] and not robot['group_maint'])", comment: "True only when the load, id, automatic mode, and group checks all pass." },
    CHECK_DECK_SENSOR: { expr: "robot['deck_occupied']", comment: "True when the photo-eye says the deck is occupied." },
    CHECK_PART_VAR: { expr: "True", comment: "Part-variable check. This sample treats the check as True." },
  };

  function kids(node) {
    return Array.isArray(node && node.children) ? node.children : [];
  }

  function exprOf(node) {
    if (!node) return "False";
    if (COND[node.type]) return COND[node.type].expr;
    if (node.type === "AND") {
      const parts = kids(node).map(exprOf);
      return parts.length ? "(" + parts.join(" and ") + ")" : "True";
    }
    if (node.type === "OR") {
      const parts = kids(node).map(exprOf);
      return parts.length ? "(" + parts.join(" or ") + ")" : "False";
    }
    if (node.type === "IF") {
      const q = kids(node)[0] ? exprOf(kids(node)[0]) : "False";
      return q;
    }
    return "bool(" + fnName(node) + "())";
  }

  function fnName(node) {
    return String(node.type || "step").toLowerCase();
  }

  function commentFor(node) {
    if (COND[node.type]) return COND[node.type].comment;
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
    };
    return labels[node.type] || ("Run the " + node.type + " step.");
  }

  function indent(lines, n) {
    const pad = "    ".repeat(n);
    return lines.map((line) => (line ? pad + line : line));
  }

  function emitStmt(node, level) {
    if (!node) return indent(["pass  # No step is placed here yet."], level);
    const note = "  # " + commentFor(node);
    if (node.type === "SEQUENCE" || node.type === "FALLBACK" || node.type === "RETRY") {
      const out = [node.type.toLowerCase() + "_ok = True" + note];
      kids(node).forEach((ch) => {
        out.push.apply(out, emitStmt(ch, 0));
      });
      if (!kids(node).length) out.push("pass  # Add a step under this " + node.type + ".");
      return indent(out, level);
    }
    if (node.type === "AND" || node.type === "OR") {
      return indent([fnName(node) + "_ok = " + exprOf(node) + note], level);
    }
    if (node.type === "IF") {
      const ch = kids(node);
      const out = ["if " + (ch[0] ? exprOf(ch[0]) : "False") + ":  # " + commentFor(node)];
      out.push.apply(out, ch[1] ? emitStmt(ch[1], 1) : indent(["pass  # Yes path is empty."], 1));
      out.push("else:");
      out.push.apply(out, ch[2] ? emitStmt(ch[2], 1) : indent(["pass  # No path is empty."], 1));
      return indent(out, level);
    }
    if (COND[node.type]) {
      return indent(["check_ok = " + COND[node.type].expr + note], level);
    }
    return indent([fnName(node) + "()"], level).map((line, i) => (i === 0 ? line + note : line));
  }

  function helperFns(node, seen) {
    const out = [];
    if (!node || seen[node.type]) {
      kids(node).forEach((ch) => out.push.apply(out, helperFns(ch, seen)));
      return out;
    }
    seen[node.type] = true;
    if (!COND[node.type] && node.type !== "SEQUENCE" && node.type !== "FALLBACK" && node.type !== "RETRY" && node.type !== "AND" && node.type !== "OR" && node.type !== "IF") {
      out.push("def " + fnName(node) + "():");
      out.push("    # " + commentFor(node));
      if (node.type === "START") out.push("    robot['plant_started'] = True");
      if (node.type === "UPDATE_PICK") {
        out.push("    robot['has_load'] = True");
        out.push("    robot['fleet_location'] = 'ON_ROBOT'");
      }
      if (node.type === "UPDATE_DELIVER") {
        out.push("    robot['has_load'] = False");
        out.push("    robot['fleet_location'] = 'TOPHATT'");
      }
      if (node.type === "MOVE_TO") out.push("    robot['robot_pos'] = " + pyVal((node.params && node.params.station) || "PICK-01"));
      out.push("    return True");
      out.push("");
    }
    kids(node).forEach((ch) => out.push.apply(out, helperFns(ch, seen)));
    return out;
  }

  function render(tree, bb) {
    const robot = sampleRobot(bb);
    const lines = [
      "# Python view of the workflow you have placed.",
      "# Python writes True and False with a capital letter. True equals 1 and False equals 0.",
      "# Missing values are None.",
      dictLiteral(robot),
      "",
    ];
    lines.push.apply(lines, helperFns(tree, {}));
    lines.push("def run_workflow():");
    lines.push("    # This function follows the nodes currently on the tree.");
    lines.push.apply(lines, emitStmt(tree, 1));
    lines.push("    return True");
    lines.push("");
    lines.push("if __name__ == '__main__':");
    lines.push("    result = run_workflow()");
    lines.push("    print('True (1)' if result else 'False (0)')");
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

  const api = { render: render, sampleRobot: sampleRobot, referenceLab9: referenceLab9 };
  if (typeof window !== "undefined") window.AMRTreePython = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
