// Sonic T3L2 AMR Fleet Simulator v10.0 — 12-Part Manufacturing Catalog + Custom Part Creator + QPC -> 1..3 Bin Engine + Material & Handling Variables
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
    { value: "esdSensitive == true", label: "esdSensitive is True (1)", kind: "flag", key: "esdSensitive" },
    { value: "fragile == true", label: "fragile is True (1)", kind: "flag", key: "fragile" },
    { value: "stackable == true", label: "stackable is True (1)", kind: "flag", key: "stackable" },
    { value: "recyclable == true", label: "recyclable is True (1)", kind: "flag", key: "recyclable" },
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


  const CUSTOM_PARTS_STORAGE_KEY = "sonic_t3l2_custom_parts_v10";
  const CONTAINER_TARE_DEFAULTS = {
    "Plastic KLT Tote": 1.4,
    "ESD Bin": 1.6,
    "Steel Wire Basket": 4.0,
    "Divider Tray": 0.9,
    "Corrugated Carton": 0.7,
  };

  function suggestNextPartNumber(catalog) {
    const nums = (catalog || [])
      .map((p) => {
        const m = String(p.partNumber || "").match(/^PN-(\d+)$/i);
        return m ? Number(m[1]) : 0;
      })
      .filter((n) => n > 0);
    const next = Math.max(1012, nums.length ? Math.max.apply(null, nums) : 1012) + 1;
    return "PN-" + next;
  }

  function createCustomPart(input, existingCatalog) {
    const raw = input || {};
    const pn = String(raw.partNumber || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 20);
    if (!pn) return { ok: false, error: "Part # is required (e.g. PN-1013)." };
    if (existingCatalog && findPart(existingCatalog, pn)) {
      return { ok: false, error: "Part # " + pn + " already exists in the catalog." };
    }
    const name = String(raw.name || "").trim().slice(0, 60);
    if (!name) return { ok: false, error: "Part Name is required." };
    const orderQty = toPosInt(raw.orderQty, 0);
    const qpc = toPosInt(raw.qpc, 0);
    if (orderQty < 1 || qpc < 1) return { ok: false, error: "Order Qty and QPC must be at least 1." };
    const materialGroup = MATERIAL_GROUPS.indexOf(raw.materialGroup) >= 0 ? raw.materialGroup : "Plastics";
    const containerType = CONTAINER_TYPES.indexOf(raw.containerType) >= 0 ? raw.containerType : "Plastic KLT Tote";
    const materialSpec = String(raw.materialSpec || "").trim().slice(0, 40) || materialGroup;
    const unitWeightKg = toPosNum(raw.unitWeightKg, 0.1);
    const tareWeightKg = raw.tareWeightKg != null && raw.tareWeightKg !== ""
      ? toPosNum(raw.tareWeightKg, CONTAINER_TARE_DEFAULTS[containerType] || 1.4)
      : (CONTAINER_TARE_DEFAULTS[containerType] || 1.4);
    const maxBinWeightKg = toPosNum(raw.maxBinWeightKg, 25) || 25;
    const part = {
      partNumber: pn,
      name: name,
      category: String(raw.category || "Custom").trim().slice(0, 24) || "Custom",
      orderQty: orderQty,
      qpc: qpc,
      pickStation: String(raw.pickStation || "PICK-01"),
      dropStation: String(raw.dropStation || "DROP-04"),
      materialGroup: materialGroup,
      materialSpec: materialSpec,
      containerType: containerType,
      unitWeightKg: unitWeightKg,
      tareWeightKg: tareWeightKg,
      maxBinWeightKg: maxBinWeightKg,
      esdSensitive: Boolean(raw.esdSensitive),
      fragile: Boolean(raw.fragile),
      stackable: raw.stackable !== undefined ? Boolean(raw.stackable) : true,
      recyclable: raw.recyclable !== undefined ? Boolean(raw.recyclable) : materialGroup === "Plastics" || materialGroup === "Metals",
      isCustom: true,
    };
    const plan = computeBinPlan(part.orderQty, part.qpc, part);
    if (plan.exceedsMaxBins) {
      return {
        ok: false,
        error: "Order Qty " + orderQty + " / QPC " + qpc + " needs " + plan.binsRequired + " bins (max " + MAX_BINS + "). Lower Qty or raise QPC.",
        plan: plan,
      };
    }
    return { ok: true, part: part, plan: plan };
  }

  function mergeCustomParts(defaultCatalog, customParts) {
    const out = (defaultCatalog || getDefaultCatalog()).map((p) => Object.assign({}, p));
    const seen = new Set(out.map((p) => p.partNumber));
    (Array.isArray(customParts) ? customParts : []).forEach((cp) => {
      if (!cp || !cp.partNumber || seen.has(cp.partNumber)) return;
      const res = createCustomPart(cp);
      if (res.ok) {
        seen.add(res.part.partNumber);
        out.push(res.part);
      }
    });
    return out;
  }

  const api = {
    CUSTOM_PARTS_STORAGE_KEY: CUSTOM_PARTS_STORAGE_KEY,
    CONTAINER_TARE_DEFAULTS: CONTAINER_TARE_DEFAULTS,
    suggestNextPartNumber: suggestNextPartNumber,
    createCustomPart: createCustomPart,
    mergeCustomParts: mergeCustomParts,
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
