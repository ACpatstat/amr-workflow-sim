// Sonic T3L2 AMR Fleet Simulator v8.1 — 12-Part Manufacturing Catalog + QPC -> 1..3 Bin Engine + Material & Handling Variables
(function () {
  "use strict";

  const MAX_BINS = 3;

  const MATERIAL_GROUPS = ["Plastics", "Metals", "Electronics", "Elastomers", "Thermal"];
  const CONTAINER_TYPES = ["Plastic KLT Tote", "ESD Bin", "Steel Wire Basket", "Divider Tray", "Corrugated Carton"];

  // Default floor stations: PICK-01, BUF-02, CONV-PLC, DROP-04 (parts fall back if a custom station is removed).
  // v8.1: 4 of 12 parts are Plastics (PN-1001, PN-1003, PN-1005, PN-1011). Quantities/QPCs are unchanged from v8.0.
  const DEFAULT_PARTS = [
    { partNumber: "PN-1001", name: "ABS Sensor Housings",      category: "Sensors",    orderQty: 40,  qpc: 50,  pickStation: "PICK-01", dropStation: "DROP-04",
      materialGroup: "Plastics",    materialSpec: "ABS",                 containerType: "Plastic KLT Tote", unitWeightKg: 0.085, tareWeightKg: 1.4, maxBinWeightKg: 15,
      esdSensitive: false, fragile: false, stackable: true,  recyclable: true },
    { partNumber: "PN-1002", name: "Lidar Mounting Brackets",  category: "Machined",   orderQty: 100, qpc: 100, pickStation: "PICK-01", dropStation: "DROP-04",
      materialGroup: "Metals",      materialSpec: "6061 Aluminum",       containerType: "Steel Wire Basket", unitWeightKg: 0.18, tareWeightKg: 4.0, maxBinWeightKg: 30,
      esdSensitive: false, fragile: false, stackable: true,  recyclable: true },
    { partNumber: "PN-1003", name: "PA66 Nylon Busbar Clips",  category: "Electrical", orderQty: 18,  qpc: 24,  pickStation: "PICK-01", dropStation: "CONV-PLC",
      materialGroup: "Plastics",    materialSpec: "PA66 Nylon",          containerType: "Plastic KLT Tote", unitWeightKg: 0.022, tareWeightKg: 1.4, maxBinWeightKg: 15,
      esdSensitive: false, fragile: false, stackable: true,  recyclable: true },
    { partNumber: "PN-1004", name: "Servo Drive Harnesses",    category: "Electrical", orderQty: 12,  qpc: 12,  pickStation: "PICK-01", dropStation: "DROP-04",
      materialGroup: "Electronics", materialSpec: "Copper / PVC Cable",  containerType: "ESD Bin", unitWeightKg: 0.65, tareWeightKg: 1.8, maxBinWeightKg: 20,
      esdSensitive: true,  fragile: false, stackable: true,  recyclable: false },
    { partNumber: "PN-1005", name: "PP Cable Channels",        category: "Routing",    orderQty: 150, qpc: 100, pickStation: "PICK-01", dropStation: "DROP-04",
      materialGroup: "Plastics",    materialSpec: "Polypropylene (PP)",  containerType: "Plastic KLT Tote", unitWeightKg: 0.045, tareWeightKg: 1.6, maxBinWeightKg: 15,
      esdSensitive: false, fragile: false, stackable: true,  recyclable: true },
    { partNumber: "PN-1006", name: "Drive Wheel Hubs",         category: "Drivetrain", orderQty: 36,  qpc: 20,  pickStation: "PICK-01", dropStation: "DROP-04",
      materialGroup: "Metals",      materialSpec: "Ductile Cast Iron",   containerType: "Steel Wire Basket", unitWeightKg: 2.15, tareWeightKg: 5.0, maxBinWeightKg: 60,
      esdSensitive: false, fragile: false, stackable: false, recyclable: true },
    { partNumber: "PN-1007", name: "Pneumatic Lift Seals",     category: "Pneumatics", orderQty: 75,  qpc: 40,  pickStation: "PICK-01", dropStation: "CONV-PLC",
      materialGroup: "Elastomers",  materialSpec: "EPDM Rubber",         containerType: "Divider Tray", unitWeightKg: 0.06, tareWeightKg: 0.8, maxBinWeightKg: 10,
      esdSensitive: false, fragile: false, stackable: true,  recyclable: false },
    { partNumber: "PN-1008", name: "Safety E-Stop Relays",     category: "Safety",     orderQty: 48,  qpc: 30,  pickStation: "PICK-01", dropStation: "DROP-04",
      materialGroup: "Electronics", materialSpec: "FR-4 PCB",            containerType: "ESD Bin", unitWeightKg: 0.14, tareWeightKg: 1.2, maxBinWeightKg: 15,
      esdSensitive: true,  fragile: true,  stackable: true,  recyclable: false },
    { partNumber: "PN-1009", name: "Battery Cell Modules",     category: "Energy",     orderQty: 250, qpc: 100, pickStation: "PICK-01", dropStation: "DROP-04",
      materialGroup: "Electronics", materialSpec: "Li-ion 21700 Module", containerType: "Steel Wire Basket", unitWeightKg: 0.79, tareWeightKg: 6.0, maxBinWeightKg: 100,
      esdSensitive: true,  fragile: true,  stackable: false, recyclable: true },
    { partNumber: "PN-1010", name: "Conveyor Roller Bearings", category: "Drivetrain", orderQty: 60,  qpc: 24,  pickStation: "PICK-01", dropStation: "CONV-PLC",
      materialGroup: "Metals",      materialSpec: "52100 Bearing Steel", containerType: "Steel Wire Basket", unitWeightKg: 0.52, tareWeightKg: 1.5, maxBinWeightKg: 25,
      esdSensitive: false, fragile: false, stackable: true,  recyclable: true },
    { partNumber: "PN-1011", name: "PC Trim Bezels",           category: "Trim",       orderQty: 11,  qpc: 4,   pickStation: "PICK-01", dropStation: "DROP-04",
      materialGroup: "Plastics",    materialSpec: "Polycarbonate (PC)",  containerType: "Divider Tray", unitWeightKg: 0.16, tareWeightKg: 0.6, maxBinWeightKg: 10,
      esdSensitive: false, fragile: true,  stackable: true,  recyclable: true },
    { partNumber: "PN-1012", name: "Thermal Interface Pads",   category: "Thermal",    orderQty: 90,  qpc: 32,  pickStation: "PICK-01", dropStation: "DROP-04",
      materialGroup: "Thermal",     materialSpec: "Silicone Pad",        containerType: "Corrugated Carton", unitWeightKg: 0.03, tareWeightKg: 0.5, maxBinWeightKg: 8,
      esdSensitive: false, fragile: true,  stackable: false, recyclable: false },
  ];

  const HANDLING_FLAGS = ["esdSensitive", "fragile", "stackable", "recyclable"];

  function toPosInt(v, fallback) {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n >= 1 ? n : fallback;
  }

  function toPosNum(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  }

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  // v8.1: bin gross weight = pieces in bin * unit weight + empty container tare.
  function computeBinWeightKg(binQty, unitWeightKg, tareWeightKg) {
    return round2((Number(binQty) || 0) * toPosNum(unitWeightKg, 0) + toPosNum(tareWeightKg, 0));
  }

  // Pure: split an order into bins of at most qpc pieces each.
  // v8.1: optional 3rd arg = part (material variables) -> adds binWeightsKg, binWeightKg (fullest bin), maxBinWeightKg.
  function computeBinPlan(orderQty, qpc, part) {
    const qty = toPosInt(orderQty, 1);
    const per = toPosInt(qpc, 1);
    const binsRequired = Math.max(1, Math.ceil(qty / per));
    const binQuantities = [];
    let remaining = qty;
    for (let i = 0; i < binsRequired; i++) {
      const take = Math.min(per, remaining);
      binQuantities.push(take);
      remaining -= take;
    }
    const utilizationPct = Math.round((qty / (binsRequired * per)) * 1000) / 10;
    const out = {
      orderQty: qty,
      qpc: per,
      binsRequired: binsRequired,
      binQuantities: binQuantities,
      utilizationPct: utilizationPct,
      exceedsMaxBins: binsRequired > MAX_BINS,
      maxBins: MAX_BINS,
    };
    if (part && typeof part === "object") {
      const unit = toPosNum(part.unitWeightKg, 0);
      const tare = toPosNum(part.tareWeightKg, 0);
      out.binWeightsKg = binQuantities.map((q) => computeBinWeightKg(q, unit, tare));
      out.binWeightKg = computeBinWeightKg(Math.min(per, qty), unit, tare);
      out.fullBinWeightKg = computeBinWeightKg(per, unit, tare);
      out.maxBinWeightKg = toPosNum(part.maxBinWeightKg, 0) || null;
      out.overweightBins = out.maxBinWeightKg ? out.binWeightsKg.filter((w) => w > out.maxBinWeightKg).length : 0;
      out.unitWeightKg = unit;
      out.tareWeightKg = tare;
    }
    return out;
  }

  function getDefaultCatalog() {
    return DEFAULT_PARTS.map((p) => Object.assign({}, p));
  }

  function findPart(catalog, partNumber) {
    return (catalog || []).find((p) => p.partNumber === partNumber) || null;
  }

  function binLabel(binIndex, totalBins) {
    return "Bin " + binIndex + "/" + totalBins;
  }

  function binLpn(partNumber, binIndex, totalBins) {
    const num = String(partNumber || "").replace(/[^0-9]/g, "") || "0000";
    return "LPN-" + num + "-B" + binIndex + "OF" + totalBins;
  }

  function materialVars(part) {
    const p = part || {};
    return {
      materialGroup: p.materialGroup || "Metals",
      materialSpec: p.materialSpec || "",
      containerType: p.containerType || "Plastic KLT Tote",
      unitWeightKg: toPosNum(p.unitWeightKg, 0),
      tareWeightKg: toPosNum(p.tareWeightKg, 0),
      esdSensitive: Boolean(p.esdSensitive),
      fragile: Boolean(p.fragile),
      stackable: Boolean(p.stackable),
      recyclable: Boolean(p.recyclable),
    };
  }

  function handlingFlagsLabel(part) {
    const p = part || {};
    const on = [];
    if (p.esdSensitive) on.push("ESD");
    if (p.fragile) on.push("Fragile");
    if (p.stackable) on.push("Stackable");
    if (p.recyclable) on.push("Recyclable");
    return on.length ? on.join(" / ") : "None";
  }

  // Generates binsRequired individual bin loads (clamped to MAX_BINS for dispatch).
  function createBinMissionsForPart(part) {
    const plan = computeBinPlan(part.orderQty, part.qpc, part);
    const n = Math.min(plan.binsRequired, MAX_BINS);
    const mv = materialVars(part);
    const out = [];
    for (let i = 0; i < n; i++) {
      const binQty = plan.binQuantities[i];
      const binWeightKg = computeBinWeightKg(binQty, mv.unitWeightKg, mv.tareWeightKg);
      out.push(Object.assign({
        lpn: binLpn(part.partNumber, i + 1, n),
        partNumber: part.partNumber,
        partName: part.name,
        category: part.category,
        orderQty: plan.orderQty,
        qpc: plan.qpc,
        binIndex: i + 1,
        totalBins: n,
        binQty: binQty,
        binLabel: binLabel(i + 1, n),
        shortLabel: part.partNumber + " B" + (i + 1) + "/" + n,
        pickStation: part.pickStation || "PICK-01",
        dropStation: part.dropStation || "DROP-04",
        weightKg: binWeightKg,
        binWeightKg: binWeightKg,
        maxBinWeightKg: plan.maxBinWeightKg,
      }, mv));
    }
    return out;
  }

  function partProgress(part, binMissions) {
    const bins = binMissions || [];
    const delivered = bins.filter((b) => b.status === "DELIVERED").length;
    const failed = bins.filter((b) => b.status === "GHOST" || b.status === "FAULTED").length;
    const pending = bins.filter((b) => b.status !== "DELIVERED").length;
    const pcsDelivered = bins.filter((b) => b.status === "DELIVERED").reduce((s, b) => s + (b.binQty || 0), 0);
    return { totalBins: bins.length, delivered: delivered, pending: pending, failed: failed, pcsDelivered: pcsDelivered, orderQty: Number(part.orderQty) };
  }

  function summarizeCatalog(catalog, progressByPart) {
    const summary = { parts: catalog.length, totalBins: 0, oneBin: 0, twoBin: 0, threeBin: 0, overMax: 0, delivered: 0, pending: 0, totalPcs: 0, deliveredPcs: 0, byMaterial: {} };
    MATERIAL_GROUPS.forEach((g) => { summary.byMaterial[g] = 0; });
    catalog.forEach((p) => {
      const plan = computeBinPlan(p.orderQty, p.qpc);
      const n = Math.min(plan.binsRequired, MAX_BINS);
      summary.totalBins += n;
      summary.totalPcs += plan.orderQty;
      if (p.materialGroup) summary.byMaterial[p.materialGroup] = (summary.byMaterial[p.materialGroup] || 0) + 1;
      if (plan.exceedsMaxBins) summary.overMax += 1;
      if (n === 1) summary.oneBin += 1;
      else if (n === 2) summary.twoBin += 1;
      else if (n === 3) summary.threeBin += 1;
      const prog = progressByPart && progressByPart[p.partNumber];
      if (prog && prog.length) {
        const d = prog.filter((b) => b.status === "DELIVERED").length;
        summary.delivered += d;
        summary.pending += prog.length - d;
        summary.deliveredPcs += prog.filter((b) => b.status === "DELIVERED").reduce((s, b) => s + (b.binQty || 0), 0);
      } else {
        summary.pending += n;
      }
    });
    return summary;
  }

  // v8.1: evaluate a Workflow Lab CHECK_PART_VAR condition against a part (or blackboard snapshot).
  // Returns { ok: boolean, actual: string, msg: string }.
  const PART_VAR_CHECKS = [
    { value: "material == Plastics", label: "material == Plastics", kind: "material", expect: "Plastics" },
    { value: "material == Metals", label: "material == Metals", kind: "material", expect: "Metals" },
    { value: "material == Electronics", label: "material == Electronics", kind: "material", expect: "Electronics" },
    { value: "material == Elastomers", label: "material == Elastomers", kind: "material", expect: "Elastomers" },
    { value: "material == Thermal", label: "material == Thermal", kind: "material", expect: "Thermal" },
    { value: "esdSensitive == true", label: "esdSensitive == true", kind: "flag", key: "esdSensitive" },
    { value: "fragile == true", label: "fragile == true", kind: "flag", key: "fragile" },
    { value: "stackable == true", label: "stackable == true", kind: "flag", key: "stackable" },
    { value: "recyclable == true", label: "recyclable == true", kind: "flag", key: "recyclable" },
  ];

  function evaluatePartVarCheck(check, part) {
    const def = PART_VAR_CHECKS.find((c) => c.value === check) || PART_VAR_CHECKS[0];
    if (!part || !part.materialGroup) {
      return { ok: false, actual: "no part", check: def.value, msg: "CHECK_PART_VAR (" + def.value + "): no part with material variables on the Blackboard — pick a part in the Part Load Selector." };
    }
    let ok, actual;
    if (def.kind === "material") {
      actual = "materialGroup = " + part.materialGroup + (part.materialSpec ? " (" + part.materialSpec + ")" : "");
      ok = String(part.materialGroup) === def.expect;
    } else {
      actual = def.key + " = " + Boolean(part[def.key]);
      ok = Boolean(part[def.key]) === true;
    }
    const who = part.partNumber ? part.partNumber + (part.partName ? " " + part.partName : "") : "active part";
    return {
      ok: ok,
      actual: actual,
      check: def.value,
      msg: "CHECK_PART_VAR (" + def.value + ") on " + who + ": " + actual + " -> " + (ok ? "MATCH, SUCCESS." : "NO MATCH, FAILURE."),
    };
  }

  const api = {
    MAX_BINS: MAX_BINS,
    MATERIAL_GROUPS: MATERIAL_GROUPS,
    CONTAINER_TYPES: CONTAINER_TYPES,
    HANDLING_FLAGS: HANDLING_FLAGS,
    PART_VAR_CHECKS: PART_VAR_CHECKS,
    DEFAULT_PARTS: DEFAULT_PARTS,
    computeBinPlan: computeBinPlan,
    computeBinWeightKg: computeBinWeightKg,
    getDefaultCatalog: getDefaultCatalog,
    findPart: findPart,
    binLabel: binLabel,
    binLpn: binLpn,
    materialVars: materialVars,
    handlingFlagsLabel: handlingFlagsLabel,
    evaluatePartVarCheck: evaluatePartVarCheck,
    createBinMissionsForPart: createBinMissionsForPart,
    partProgress: partProgress,
    summarizeCatalog: summarizeCatalog,
  };

  if (typeof window !== "undefined") window.AMRParts = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
