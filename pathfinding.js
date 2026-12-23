(() => {
  "use strict";

  // 18-node connected 3-row factory aisle graph (x, y in SVG 920x460 coordinates)
  const NODES = {
    // Top aisle (y = 170)
    "PICK-01":  { id: "PICK-01",  x: 125, y: 170, station: true,  blockable: false, label: "PICK-01" },
    "N_ZA":     { id: "N_ZA",     x: 262, y: 170, station: false, blockable: true,  label: "ZONE-A" },
    "BUF-02":   { id: "BUF-02",   x: 375, y: 170, station: true,  blockable: false, label: "BUF-02" },
    "N_MIDN":   { id: "N_MIDN",   x: 460, y: 170, station: false, blockable: true,  label: "AISLE-N" },
    "CONV-PLC": { id: "CONV-PLC", x: 545, y: 170, station: true,  blockable: false, label: "CONV-PLC" },
    "N_ZB":     { id: "N_ZB",     x: 658, y: 170, station: false, blockable: true,  label: "ZONE-B" },
    "DROP-04":  { id: "DROP-04",  x: 795, y: 170, station: true,  blockable: false, label: "DROP-04" },

    // Mid bypass aisle (y = 270) — allows clean A* detours around top-aisle blockages!
    "N_WM":     { id: "N_WM",     x: 125, y: 270, station: false, blockable: true,  label: "WEST-M" },
    "N_BM":     { id: "N_BM",     x: 375, y: 270, station: false, blockable: true,  label: "BUF-M" },
    "N_MM":     { id: "N_MM",     x: 460, y: 270, station: false, blockable: true,  label: "CENTER-M" },
    "N_CM":     { id: "N_CM",     x: 545, y: 270, station: false, blockable: true,  label: "CONV-M" },
    "N_EM":     { id: "N_EM",     x: 795, y: 270, station: false, blockable: true,  label: "EAST-M" },

    // South charge bay aisle (y = 370)
    "BAY-1":    { id: "BAY-1",    x: 125, y: 370, station: true,  blockable: false, label: "BAY-1" },
    "BAY-2":    { id: "BAY-2",    x: 215, y: 370, station: true,  blockable: false, label: "BAY-2" },
    "BAY-3":    { id: "BAY-3",    x: 305, y: 370, station: true,  blockable: false, label: "BAY-3" },
    "N_BS":     { id: "N_BS",     x: 375, y: 370, station: false, blockable: true,  label: "SOUTH-W" },
    "N_MS":     { id: "N_MS",     x: 460, y: 370, station: false, blockable: true,  label: "SOUTH-C" },
    "N_ES":     { id: "N_ES",     x: 795, y: 370, station: false, blockable: true,  label: "SOUTH-E" },
  };

  const EDGES = [
    // Top aisle horizontal
    ["PICK-01", "N_ZA"], ["N_ZA", "BUF-02"], ["BUF-02", "N_MIDN"],
    ["N_MIDN", "CONV-PLC"], ["CONV-PLC", "N_ZB"], ["N_ZB", "DROP-04"],
    // Mid bypass horizontal
    ["N_WM", "N_BM"], ["N_BM", "N_MM"], ["N_MM", "N_CM"], ["N_CM", "N_EM"],
    // South aisle horizontal
    ["BAY-1", "BAY-2"], ["BAY-2", "BAY-3"], ["BAY-3", "N_BS"], ["N_BS", "N_MS"], ["N_MS", "N_ES"],
    // Vertical connectors
    ["PICK-01", "N_WM"], ["N_WM", "BAY-1"],
    ["BUF-02", "N_BM"], ["N_BM", "N_BS"],
    ["N_MIDN", "N_MM"], ["N_MM", "N_MS"],
    ["CONV-PLC", "N_CM"],
    ["DROP-04", "N_EM"], ["N_EM", "N_ES"],
  ];

  const ADJ = {};
  Object.keys(NODES).forEach((id) => { ADJ[id] = []; });
  EDGES.forEach((pair) => {
    const a = NODES[pair[0]];
    const b = NODES[pair[1]];
    const w = Math.hypot(a.x - b.x, a.y - b.y);
    ADJ[a.id].push({ to: b.id, cost: w });
    ADJ[b.id].push({ to: a.id, cost: w });
  });

  function nearestNodeId(x, y, blockedSet) {
    let bestId = null;
    let bestDist = Infinity;
    for (const id of Object.keys(NODES)) {
      if (blockedSet && blockedSet.has(id)) continue;
      const n = NODES[id];
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < bestDist) {
        bestDist = d;
        bestId = id;
      }
    }
    return bestId || "PICK-01";
  }

  function findPathAStar(startId, goalId, blockedSet) {
    const blocked = blockedSet || new Set();
    if (!NODES[startId] || !NODES[goalId]) return null;
    if (startId === goalId) return [NODES[goalId]];
    if (blocked.has(goalId)) return null;

    const open = new Set([startId]);
    const cameFrom = {};
    const gScore = {};
    const fScore = {};
    Object.keys(NODES).forEach((id) => {
      gScore[id] = Infinity;
      fScore[id] = Infinity;
    });

    const goal = NODES[goalId];
    gScore[startId] = 0;
    fScore[startId] = Math.hypot(NODES[startId].x - goal.x, NODES[startId].y - goal.y);

    while (open.size > 0) {
      let current = null;
      let lowest = Infinity;
      for (const id of open) {
        if (fScore[id] < lowest) {
          lowest = fScore[id];
          current = id;
        }
      }
      if (!current) break;
      if (current === goalId) {
        const path = [];
        let cur = current;
        while (cur) {
          path.unshift(NODES[cur]);
          cur = cameFrom[cur];
        }
        return path;
      }

      open.delete(current);
      for (const edge of ADJ[current]) {
        if (blocked.has(edge.to) && edge.to !== goalId) continue;
        const tentativeG = gScore[current] + edge.cost;
        if (tentativeG < gScore[edge.to]) {
          cameFrom[edge.to] = current;
          gScore[edge.to] = tentativeG;
          const nb = NODES[edge.to];
          fScore[edge.to] = tentativeG + Math.hypot(nb.x - goal.x, nb.y - goal.y);
          open.add(edge.to);
        }
      }
    }
    return null;
  }

  function findPathFromCoords(x, y, goalId, blockedSet) {
    const startId = nearestNodeId(x, y, blockedSet);
    return findPathAStar(startId, goalId, blockedSet);
  }

  const api = {
    NODES: NODES,
    EDGES: EDGES,
    nearestNodeId: nearestNodeId,
    findPathAStar: findPathAStar,
    findPathFromCoords: findPathFromCoords,
  };

  if (typeof window !== "undefined") window.AMRPathfinding = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
