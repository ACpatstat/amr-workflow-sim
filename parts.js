// Sonic T3L2 AMR Fleet Simulator v8.0 — 12-Part Manufacturing Catalog + QPC -> 1..3 Bin Engine
(function () {
  "use strict";

  const MAX_BINS = 3;

  // Default floor stations: PICK-01, BUF-02, CONV-PLC, DROP-04 (parts fall back if a custom station is removed).
  const DEFAULT_PARTS = [
    { partNumber: "PN-1001", name: "M8 Flange Bolts",          category: "Fasteners",    orderQty: 40,  qpc: 50,  pickStation: "PICK-01", dropStation: "DROP-04",  weightKgPerBin: 6.5 },
    { partNumber: "PN-1002", name: "Lidar Mounting Brackets",  category: "Machined",     orderQty: 100, qpc: 100, pickStation: "PICK-01", dropStation: "DROP-04",  weightKgPerBin: 22 },
    { partNumber: "PN-1003", name: "HV Busbar Clips",          category: "Electrical",   orderQty: 18,  qpc: 24,  pickStation: "PICK-01", dropStation: "CONV-PLC", weightKgPerBin: 4.8 },
    { partNumber: "PN-1004", name: "Servo Drive Harnesses",    category: "Electrical",   orderQty: 12,  qpc: 12,  pickStation: "PICK-01", dropStation: "DROP-04",  weightKgPerBin: 9.6 },
    { partNumber: "PN-1005", name: "Proximity Photo-Eyes",     category: "Sensors",      orderQty: 150, qpc: 100, pickStation: "PICK-01", dropStation: "DROP-04",  weightKgPerBin: 7.5 },
    { partNumber: "PN-1006", name: "Drive Wheel Hubs",         category: "Drivetrain",   orderQty: 36,  qpc: 20,  pickStation: "PICK-01", dropStation: "DROP-04",  weightKgPerBin: 48 },
    { partNumber: "PN-1007", name: "Pneumatic Lift Seals",     category: "Pneumatics",   orderQty: 75,  qpc: 40,  pickStation: "PICK-01", dropStation: "CONV-PLC", weightKgPerBin: 3.2 },
    { partNumber: "PN-1008", name: "Safety E-Stop Relays",     category: "Safety",       orderQty: 48,  qpc: 30,  pickStation: "PICK-01", dropStation: "DROP-04",  weightKgPerBin: 5.4 },
    { partNumber: "PN-1009", name: "Battery Cell Modules",     category: "Energy",       orderQty: 250, qpc: 100, pickStation: "PICK-01", dropStation: "DROP-04",  weightKgPerBin: 85 },
    { partNumber: "PN-1010", name: "Conveyor Roller Bearings", category: "Drivetrain",   orderQty: 60,  qpc: 24,  pickStation: "PICK-01", dropStation: "CONV-PLC", weightKgPerBin: 14 },
    { partNumber: "PN-1011", name: "PLC I/O Terminal Blocks",  category: "Controls",     orderQty: 11,  qpc: 4,   pickStation: "PICK-01", dropStation: "DROP-04",  weightKgPerBin: 1.2 },
    { partNumber: "PN-1012", name: "Thermal Interface Pads",   category: "Thermal",      orderQty: 90,  qpc: 32,  pickStation: "PICK-01", dropStation: "DROP-04",  weightKgPerBin: 2.6 },
  ];

  function toPosInt(v, fallback) {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n >= 1 ? n : fallback;
  }

  // Pure: split an order into bins of at most qpc pieces each.
  function computeBinPlan(orderQty, qpc) {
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
    return {
      orderQty: qty,
      qpc: per,
      binsRequired: binsRequired,
      binQuantities: binQuantities,
      utilizationPct: utilizationPct,
      exceedsMaxBins: binsRequired > MAX_BINS,
      maxBins: MAX_BINS,
    };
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

  // Generates binsRequired individual bin loads (clamped to MAX_BINS for dispatch).
  function createBinMissionsForPart(part) {
    const plan = computeBinPlan(part.orderQty, part.qpc);
    const n = Math.min(plan.binsRequired, MAX_BINS);
    const out = [];
    for (let i = 0; i < n; i++) {
      out.push({
        lpn: binLpn(part.partNumber, i + 1, n),
        partNumber: part.partNumber,
        partName: part.name,
        category: part.category,
        orderQty: plan.orderQty,
        qpc: plan.qpc,
        binIndex: i + 1,
        totalBins: n,
        binQty: plan.binQuantities[i],
        binLabel: binLabel(i + 1, n),
        shortLabel: part.partNumber + " B" + (i + 1) + "/" + n,
        pickStation: part.pickStation || "PICK-01",
        dropStation: part.dropStation || "DROP-04",
        weightKg: Math.round(((part.weightKgPerBin || 0) * plan.binQuantities[i] / plan.qpc) * 10) / 10,
      });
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
    const summary = { parts: catalog.length, totalBins: 0, oneBin: 0, twoBin: 0, threeBin: 0, overMax: 0, delivered: 0, pending: 0, totalPcs: 0, deliveredPcs: 0 };
    catalog.forEach((p) => {
      const plan = computeBinPlan(p.orderQty, p.qpc);
      const n = Math.min(plan.binsRequired, MAX_BINS);
      summary.totalBins += n;
      summary.totalPcs += plan.orderQty;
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

  const api = {
    MAX_BINS: MAX_BINS,
    DEFAULT_PARTS: DEFAULT_PARTS,
    computeBinPlan: computeBinPlan,
    getDefaultCatalog: getDefaultCatalog,
    findPart: findPart,
    binLabel: binLabel,
    binLpn: binLpn,
    createBinMissionsForPart: createBinMissionsForPart,
    partProgress: partProgress,
    summarizeCatalog: summarizeCatalog,
  };

  if (typeof window !== "undefined") window.AMRParts = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
