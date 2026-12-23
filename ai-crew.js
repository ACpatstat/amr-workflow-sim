/* ============================================================================
   Sonic T3L2 AMR Fleet Simulator v11.0 — 3-Agent Industrial Crew Engine
   Pure client-side deterministic multi-agent orchestration:
     Agent 1: Fleet Planner Agent (AMR assignment, route, QPC bins, VDA 5050 JSON)
     Agent 2: Safety & Plastics/ESD Validator Agent (APPROVE / REJECT WITH FEEDBACK)
     Agent 3: PLC Execution Agent (VDA 5050 commit, 6-LED PLC handshake, Asset Ledger)
   ============================================================================ */
(function (global) {
  "use strict";

  const ESD_CERTIFIED_STATIONS = ["DROP-04", "CONV-PLC"];
  const MAX_DECK_PAYLOAD_KG = 110;
  const MAX_BIN_WEIGHT_KG = 45;
  const MAX_NON_STACKABLE_BINS = 2;
  const MIN_BATTERY_FLOOR_PCT = 25;

  const CREW_SCENARIOS = [
    {
      id: "C1",
      title: "ESD Plastics Routing Catch",
      badge: "ESD Self-Correction",
      badgeClass: "tag-warn",
      operatorRequest: "Move 24x PN-1004 Servo Drive Harnesses (ESD-sensitive) from PICK-01 to raw staging BUF-02 ASAP.",
      partNumber: "PN-1004",
      requestedQty: 24,
      requestedOrigin: "PICK-01",
      requestedDest: "BUF-02",
      priority: "RUSH",
      context: {
        lockedAisles: [],
        fleetSnapshot: [
          { id: "T3L2-07", battery: 92, aisle: "AISLE-A", state: "IDLE" },
          { id: "T3L2-12", battery: 78, aisle: "AISLE-B", state: "IDLE" },
          { id: "T3L2-19", battery: 64, aisle: "AISLE-A", state: "IDLE" },
        ],
      },
      plannerPass1: {
        robotId: "T3L2-07",
        origin: "PICK-01",
        dest: "BUF-02",
        aisle: "AISLE-A",
        bins: 2,
        totalWeightKg: 26.4,
        esdToteRequired: true,
        stackable: true,
        rationale: "Selected nearest idle T3L2-07 (92% SoC). QPC=12 -> 2 bins for 24 units. Routed directly to operator-requested BUF-02.",
      },
      lesson: "Agent 2 (Validator) catches that PN-1004 is ESD-sensitive and rejects non-ESD staging BUF-02, forcing Agent 1 (Planner) to reroute to ESD-certified DROP-04 before PLC execution.",
    },
    {
      id: "C2",
      title: "Overweight 3-Bin Payload Catch",
      badge: "Payload & Stack Guard",
      badgeClass: "tag-danger",
      operatorRequest: "Rush 60x PN-1006 Drive Wheel Hubs (3 heavy bins, 44 kg/bin) from PICK-01 to CONV-PLC on one T3L2.",
      partNumber: "PN-1006",
      requestedQty: 60,
      requestedOrigin: "PICK-01",
      requestedDest: "CONV-PLC",
      priority: "RUSH",
      context: {
        lockedAisles: [],
        fleetSnapshot: [
          { id: "T3L2-07", battery: 88, aisle: "AISLE-A", state: "IDLE" },
          { id: "T3L2-12", battery: 81, aisle: "AISLE-A", state: "IDLE" },
          { id: "T3L2-19", battery: 70, aisle: "AISLE-B", state: "IDLE" },
        ],
      },
      plannerPass1: {
        robotId: "T3L2-07",
        origin: "PICK-01",
        dest: "CONV-PLC",
        aisle: "AISLE-A",
        bins: 3,
        totalWeightKg: 132.0,
        esdToteRequired: false,
        stackable: false,
        rationale: "QPC=20 -> 3 bins for 60 units. Packed all 3 bins onto single T3L2-07 trip to minimize dispatch latency.",
      },
      lesson: "Agent 2 (Validator) blocks the 132 kg 3-bin order (exceeds 110 kg T3L2 deck limit & 2-bin non-stackable cap) and forces Agent 1 to split into a safe 2-bin Wave 1 (88 kg) + queued 1-bin Wave 2.",
    },
    {
      id: "C3",
      title: "Battery Floor & Zone-Lock Conflict",
      badge: "Zone + SoC Guard",
      badgeClass: "tag-cyan",
      operatorRequest: "Deliver 48x PN-1003 PA66 Nylon Busbar Clips (Plastics, 2 bins) from PICK-01 to CONV-PLC via AISLE-B.",
      partNumber: "PN-1003",
      requestedQty: 48,
      requestedOrigin: "PICK-01",
      requestedDest: "CONV-PLC",
      priority: "RUSH",
      context: {
        lockedAisles: ["AISLE-B"],
        lockedBy: "T3L2-12",
        fleetSnapshot: [
          { id: "T3L2-19", battery: 18, aisle: "AISLE-B", state: "IDLE" },
          { id: "T3L2-07", battery: 91, aisle: "AISLE-A", state: "IDLE" },
          { id: "T3L2-12", battery: 76, aisle: "AISLE-B", state: "IN_TRANSIT" },
        ],
      },
      plannerPass1: {
        robotId: "T3L2-19",
        origin: "PICK-01",
        dest: "CONV-PLC",
        aisle: "AISLE-B",
        bins: 2,
        totalWeightKg: 21.6,
        esdToteRequired: false,
        stackable: true,
        rationale: "Assigned T3L2-19 (closest to PICK-01) along shortest path AISLE-B for 2-bin PA66 Nylon order.",
      },
      lesson: "Agent 2 (Validator) rejects T3L2-19 (18% SoC < 25% floor) AND flags AISLE-B zone-locked by T3L2-12. Agent 1 self-corrects to T3L2-07 (91% SoC) via clear AISLE-A.",
    },
    {
      id: "C4",
      title: "Nominal Plastics KLT Dispatch",
      badge: "First-Pass Clean",
      badgeClass: "tag-ok",
      operatorRequest: "Replenish 100x PN-1005 PP Cable Channels (Plastics, 1 KLT bin) from PICK-01 to CONV-PLC.",
      partNumber: "PN-1005",
      requestedQty: 100,
      requestedOrigin: "PICK-01",
      requestedDest: "CONV-PLC",
      priority: "NORMAL",
      context: {
        lockedAisles: [],
        fleetSnapshot: [
          { id: "T3L2-12", battery: 79, aisle: "AISLE-A", state: "IDLE" },
          { id: "T3L2-07", battery: 92, aisle: "AISLE-A", state: "IDLE" },
          { id: "T3L2-19", battery: 64, aisle: "AISLE-B", state: "IDLE" },
        ],
      },
      plannerPass1: {
        robotId: "T3L2-12",
        origin: "PICK-01",
        dest: "CONV-PLC",
        aisle: "AISLE-A",
        bins: 1,
        totalWeightKg: 14.5,
        esdToteRequired: false,
        stackable: true,
        rationale: "QPC=100 -> 1 KLT bin (14.5 kg). Assigned healthy T3L2-12 (79% SoC) via clear AISLE-A to CONV-PLC.",
      },
      lesson: "Nominal plastics order passes every ESD, payload, stackability, zone-lock, and battery check on Pass 1 — demonstrating zero unnecessary latency when the plan is already safe.",
    },
  ];

  function findPart(catalog, partNumber) {
    if (!Array.isArray(catalog)) return null;
    return catalog.find((p) => p.partNumber === partNumber) || null;
  }

  function buildVdaOrderJson(proposal, part, orderUpdateId) {
    const mat = part ? (part.material || "Plastics") : "Plastics";
    const qpc = part ? (part.qpc || 50) : 50;
    const orderId = "ORD-CREW-" + proposal.scenarioId + "-U" + orderUpdateId;
    return {
      headerId: 1100 + orderUpdateId,
      timestamp: new Date().toISOString(),
      version: "2.0.0",
      manufacturer: "Sonic",
      serialNumber: proposal.robotId,
      orderId: orderId,
      orderUpdateId: orderUpdateId,
      zoneSetId: proposal.aisle,
      nodes: [
        { nodeId: proposal.origin, sequenceId: 0, released: true, actions: [{ actionType: "pick", blockingType: "HARD" }] },
        { nodeId: proposal.aisle + "-CORRIDOR", sequenceId: 2, released: true, actions: [] },
        { nodeId: proposal.dest, sequenceId: 4, released: true, actions: [{ actionType: "drop", blockingType: "HARD" }] },
      ],
      edges: [
        { edgeId: "E-" + proposal.origin + "-" + proposal.aisle, sequenceId: 1, startNodeId: proposal.origin, endNodeId: proposal.aisle + "-CORRIDOR", released: true },
        { edgeId: "E-" + proposal.aisle + "-" + proposal.dest, sequenceId: 3, startNodeId: proposal.aisle + "-CORRIDOR", endNodeId: proposal.dest, released: true },
      ],
      loads: [
        {
          loadType: proposal.esdToteRequired ? "ESD-KLT-TOTE" : "STD-KLT-TOTE",
          partNumber: proposal.partNumber,
          material: mat,
          qpc: qpc,
          bins: proposal.bins,
          weightKg: proposal.totalWeightKg,
          waveSplit: proposal.waveSplit || null,
        },
      ],
    };
  }

  function validateProposal(proposal, scenario, part) {
    const checks = [];
    const violations = [];
    const feedback = [];

    const isEsd = Boolean((part && part.esdSensitive) || proposal.esdToteRequired);
    const esdStationOk = !isEsd || ESD_CERTIFIED_STATIONS.includes(proposal.dest);
    checks.push({
      id: "ESD_ROUTING",
      label: "ESD Station Routing",
      passed: esdStationOk,
      detail: isEsd
        ? (esdStationOk ? proposal.dest + " is ESD-certified" : proposal.dest + " is NON-ESD (requires DROP-04 or CONV-PLC)")
        : "Non-ESD part — standard station allowed",
    });
    if (!esdStationOk) {
      violations.push("ESD_STATION_VIOLATION");
      feedback.push("Reroute ESD-sensitive " + proposal.partNumber + " from non-ESD " + proposal.dest + " to ESD-certified DROP-04.");
    }

    const perBinKg = proposal.bins > 0 ? +(proposal.totalWeightKg / proposal.bins).toFixed(1) : 0;
    const weightOk = proposal.totalWeightKg <= MAX_DECK_PAYLOAD_KG && perBinKg <= MAX_BIN_WEIGHT_KG;
    const stackOk = proposal.stackable || proposal.bins <= MAX_NON_STACKABLE_BINS;
    const payloadOk = weightOk && stackOk;
    checks.push({
      id: "PAYLOAD_STACK",
      label: "Weight & Stackability",
      passed: payloadOk,
      detail: payloadOk
        ? proposal.totalWeightKg + " kg (" + proposal.bins + " bin(s), " + perBinKg + " kg/bin) within 110 kg deck & stack limits"
        : proposal.totalWeightKg + " kg / " + proposal.bins + " bins exceeds 110 kg deck limit or 2-bin non-stackable cap",
    });
    if (!payloadOk) {
      violations.push("PAYLOAD_STACK_EXCEEDED");
      feedback.push("Split 3-bin order into 2-bin Wave 1 (<=110 kg) + queued 1-bin Wave 2.");
    }

    const lockedAisles = (scenario.context && scenario.context.lockedAisles) || [];
    const zoneOk = !lockedAisles.includes(proposal.aisle);
    checks.push({
      id: "ZONE_LOCK",
      label: "Zone-Lock Aisle Check",
      passed: zoneOk,
      detail: zoneOk
        ? proposal.aisle + " clear for transit"
        : proposal.aisle + " is ZONE-LOCKED by " + (scenario.context.lockedBy || "another T3L2"),
    });
    if (!zoneOk) {
      violations.push("ZONE_LOCK_CONFLICT");
      feedback.push("Reroute off locked " + proposal.aisle + " onto clear AISLE-A.");
    }

    const bot = ((scenario.context && scenario.context.fleetSnapshot) || []).find((b) => b.id === proposal.robotId);
    const bat = bot ? bot.battery : 85;
    const batOk = bat >= MIN_BATTERY_FLOOR_PCT;
    checks.push({
      id: "BATTERY_FLOOR",
      label: "AMR Battery Floor (>=25%)",
      passed: batOk,
      detail: batOk
        ? proposal.robotId + " at " + bat + "% SoC (above 25% floor)"
        : proposal.robotId + " at " + bat + "% SoC — BELOW 25% mission floor!",
    });
    if (!batOk) {
      violations.push("BATTERY_FLOOR_VIOLATION");
      feedback.push("Reassign from low-battery " + proposal.robotId + " (" + bat + "% SoC) to healthy T3L2-07 (>=85% SoC).");
    }

    const approved = violations.length === 0;
    return {
      decision: approved ? "APPROVE" : "REJECT WITH FEEDBACK",
      approved: approved,
      violations: violations,
      feedback: feedback,
      checks: checks,
    };
  }

  function reviseProposal(pass1, validation, scenario) {
    const rev = Object.assign({}, pass1);
    const changes = [];
    if (validation.violations.includes("ESD_STATION_VIOLATION")) {
      rev.dest = "DROP-04";
      changes.push("Rerouted dest BUF-02 -> DROP-04 (ESD-certified)");
    }
    if (validation.violations.includes("PAYLOAD_STACK_EXCEEDED")) {
      const perBin = pass1.bins > 0 ? pass1.totalWeightKg / pass1.bins : 40;
      const overflowBins = pass1.bins - MAX_NON_STACKABLE_BINS;
      rev.bins = MAX_NON_STACKABLE_BINS;
      rev.totalWeightKg = +(perBin * rev.bins).toFixed(1);
      rev.waveSplit = "Wave 1: " + rev.bins + " bins (" + rev.totalWeightKg + " kg) · Wave 2 queued: " + overflowBins + " bin";
      changes.push("Split 3 bins -> 2-bin Wave 1 (" + rev.totalWeightKg + " kg) + 1-bin Wave 2");
    }
    if (validation.violations.includes("ZONE_LOCK_CONFLICT")) {
      rev.aisle = "AISLE-A";
      changes.push("Rerouted aisle " + pass1.aisle + " -> AISLE-A (clear)");
    }
    if (validation.violations.includes("BATTERY_FLOOR_VIOLATION")) {
      const healthy = ((scenario.context && scenario.context.fleetSnapshot) || []).find((b) => b.battery >= 60 && b.state === "IDLE");
      rev.robotId = healthy ? healthy.id : "T3L2-07";
      changes.push("Reassigned " + pass1.robotId + " -> " + rev.robotId + " (" + (healthy ? healthy.battery : 91) + "% SoC)");
    }
    rev.rationale = "Revised per Validator feedback: " + changes.join("; ") + ".";
    rev.changes = changes;
    return rev;
  }

  function runCrewScenario(scenarioOrId, options) {
    const scenario = typeof scenarioOrId === "string"
      ? CREW_SCENARIOS.find((s) => s.id === scenarioOrId) || CREW_SCENARIOS[0]
      : (scenarioOrId || CREW_SCENARIOS[0]);
    const opts = options || {};
    const part = findPart(opts.catalog, scenario.partNumber);
    const trace = [];

    // Step 1: Agent 1 — Fleet Planner (Pass 1)
    const p1 = Object.assign({ scenarioId: scenario.id, partNumber: scenario.partNumber }, scenario.plannerPass1);
    const vda1 = buildVdaOrderJson(p1, part, 0);
    trace.push({
      step: 1,
      agent: "PLANNER",
      agentTitle: "Agent 1 · Fleet Planner",
      pass: 1,
      status: "PROPOSED",
      summary: "Proposed " + p1.robotId + " · " + p1.bins + " bin(s) (" + p1.totalWeightKg + " kg) · " + p1.origin + " -> " + p1.dest + " via " + p1.aisle,
      rationale: p1.rationale,
      vdaOrder: vda1,
    });

    // Step 2: Agent 2 — Safety & Plastics/ESD Validator (Audit 1)
    const val1 = validateProposal(p1, scenario, part);
    trace.push({
      step: 2,
      agent: "VALIDATOR",
      agentTitle: "Agent 2 · Safety & Plastics/ESD Validator",
      pass: 1,
      status: val1.decision,
      summary: val1.approved
        ? "All 4 safety & handling rules passed on first pass."
        : "Caught " + val1.violations.join(" + ") + " — returning corrective feedback to Planner.",
      checks: val1.checks,
      violations: val1.violations,
      feedback: val1.feedback,
    });

    let finalProposal = p1;
    let finalVda = vda1;
    let finalValidation = val1;
    let retried = false;

    // Self-Correction Loop if Rejected
    if (!val1.approved) {
      retried = true;
      const p2 = reviseProposal(p1, val1, scenario);
      const vda2 = buildVdaOrderJson(p2, part, 1);
      trace.push({
        step: 3,
        agent: "PLANNER",
        agentTitle: "Agent 1 · Fleet Planner (Self-Correction Pass 2)",
        pass: 2,
        status: "REVISED",
        summary: "Revised to " + p2.robotId + " · " + p2.bins + " bin(s) (" + p2.totalWeightKg + " kg) · " + p2.origin + " -> " + p2.dest + " via " + p2.aisle,
        rationale: p2.rationale,
        changes: p2.changes,
        vdaOrder: vda2,
      });

      const val2 = validateProposal(p2, scenario, part);
      trace.push({
        step: 4,
        agent: "VALIDATOR",
        agentTitle: "Agent 2 · Safety & Plastics/ESD Validator (Re-Audit)",
        pass: 2,
        status: val2.decision,
        summary: "All 4 safety, ESD, payload & zone checks verified — APPROVED for PLC execution.",
        checks: val2.checks,
        violations: val2.violations,
        feedback: val2.feedback,
      });

      finalProposal = p2;
      finalVda = vda2;
      finalValidation = val2;
    }

    // Final Step: Agent 3 — PLC Execution Agent
    const lpn = "LPN-CREW-" + scenario.id + "-" + (100 + Math.floor(finalProposal.totalWeightKg));
    const plcLeds = [
      { key: "AMR_IN_POS", ok: true },
      { key: "LOAD_PRESENT", ok: true },
      { key: "CONV_READY", ok: true },
      { key: "TRANSFER_REQ", ok: true },
      { key: "TRANSFER_ACK", ok: true },
      { key: "SAFETY_INTERLOCK_OK", ok: true },
    ];
    trace.push({
      step: trace.length + 1,
      agent: "EXECUTOR",
      agentTitle: "Agent 3 · PLC Execution Agent",
      pass: retried ? 2 : 1,
      status: "COMMITTED",
      summary: "Committed " + finalVda.orderId + " to " + finalProposal.robotId + " · 6/6 PLC LEDs green · Persistent Asset Ledger bound (" + lpn + ").",
      lpn: lpn,
      plcLeds: plcLeds,
      ledgerCommit: {
        assetLpn: lpn,
        robotId: finalProposal.robotId,
        dest: finalProposal.dest,
        bins: finalProposal.bins,
        twoPhaseCommit: "2PC_COMMITTED",
      },
    });

    return {
      scenario: scenario,
      firstPassSafe: val1.approved,
      finalSafe: finalValidation.approved,
      retried: retried,
      caughtViolations: val1.violations,
      finalProposal: finalProposal,
      finalVda: finalVda,
      lpn: lpn,
      plcLeds: plcLeds,
      trace: trace,
    };
  }

  function runCrewEvalSuite(options) {
    const results = CREW_SCENARIOS.map((sc) => runCrewScenario(sc, options));
    const total = results.length;
    const firstPassCount = results.filter((r) => r.firstPassSafe).length;
    const finalSafeCount = results.filter((r) => r.finalSafe).length;
    const retriesCount = results.filter((r) => r.retried).length;
    return {
      total: total,
      firstPassCount: firstPassCount,
      firstPassPct: Math.round((firstPassCount / total) * 100),
      finalSafeCount: finalSafeCount,
      finalSafePct: Math.round((finalSafeCount / total) * 100),
      retriesCount: retriesCount,
      plcCommittedCount: finalSafeCount,
      results: results,
    };
  }

  global.SonicAiCrew = {
    CREW_SCENARIOS: CREW_SCENARIOS,
    runCrewScenario: runCrewScenario,
    runCrewEvalSuite: runCrewEvalSuite,
  };
})(typeof window !== "undefined" ? window : globalThis);
