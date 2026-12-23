(() => {
  "use strict";

  // 18-node connected 3-row factory aisle graph (x, y in SVG 920x460 coordinates)
  const NODES = {
    // Top aisle (y = 170)
    "N_P1":   { id: "N_P1",   x: 125, y: 170, blockable: false, label: "NW-1" },
    "N_ZA":   { id: "N_ZA",   x: 262, y: 170, blockable: true,  label: "ZONE-A" },
    "N_B2":   { id: "N_B2",   x: 375, y: 170, blockable: true,  label: "NORTH-W" },
    "N_MIDN": { id: "N_MIDN", x: 460, y: 170, blockable: true,  label: "AISLE-N" },
    "N_C1":   { id: "N_C1",   x: 545, y: 170, blockable: true,  label: "NORTH-E" },
    "N_ZB":   { id: "N_ZB",   x: 658, y: 170, blockable: true,  label: "ZONE-B" },
    "N_D4":   { id: "N_D4",   x: 795, y: 170, blockable: false, label: "NE-4" },

    // Mid bypass aisle (y = 270) — allows clean A* detours and station placement
    "N_WM":   { id: "N_WM",   x: 125, y: 270, blockable: true,  label: "WEST-M" },
    "N_BM":   { id: "N_BM",   x: 375, y: 270, blockable: true,  label: "BUF-M" },
    "N_MM":   { id: "N_MM",   x: 460, y: 270, blockable: true,  label: "CENTER-M" },
    "N_CM":   { id: "N_CM",   x: 545, y: 270, blockable: true,  label: "CONV-M" },
    "N_EM":   { id: "N_EM",   x: 795, y: 270, blockable: true,  label: "EAST-M" },

    // South charge bay aisle (y = 370)
    "N_BAY1": { id: "N_BAY1", x: 125, y: 370, blockable: false, label: "BAY-1" },
    "N_BAY2": { id: "N_BAY2", x: 215, y: 370, blockable: false, label: "BAY-2" },
    "N_BAY3": { id: "N_BAY3", x: 305, y: 370, blockable: false, label: "BAY-3" },
    "N_BS":   { id: "N_BS",   x: 375, y: 370, blockable: true,  label: "SOUTH-W" },
    "N_MS":   { id: "N_MS",   x: 460, y: 370, blockable: true,  label: "SOUTH-C" },
    "N_ES":   { id: "N_ES",   x: 795, y: 370, blockable: true,  label: "SOUTH-E" },
  };

  const EDGES = [
    // Top aisle horizontal
    ["N_P1", "N_ZA"], ["N_ZA", "N_B2"], ["N_B2", "N_MIDN"],
    ["N_MIDN", "N_C1"], ["N_C1", "N_ZB"], ["N_ZB", "N_D4"],
    // Mid bypass horizontal
    ["N_WM", "N_BM"], ["N_BM", "N_MM"], ["N_MM", "N_CM"], ["N_CM", "N_EM"],
    // South aisle horizontal
    ["N_BAY1", "N_BAY2"], ["N_BAY2", "N_BAY3"], ["N_BAY3", "N_BS"], ["N_BS", "N_MS"], ["N_MS", "N_ES"],
    // Vertical connectors
    ["N_P1", "N_WM"], ["N_WM", "N_BAY1"],
    ["N_B2", "N_BM"], ["N_BM", "N_BS"],
    ["N_MIDN", "N_MM"], ["N_MM", "N_MS"],
    ["N_C1", "N_CM"],
    ["N_D4", "N_EM"], ["N_EM", "N_ES"],
  ];

  const DEFAULT_STATIONS = [
    { id: "PICK-01",  nodeId: "N_P1",   type: "PICK",   label: "Pick Station",  sub: "STAGED READY", isDefault: true },
    { id: "BUF-02",   nodeId: "N_B2",   type: "BUFFER", label: "Buffer Rack",   sub: "HANDOFF HUB",  isDefault: true },
    { id: "CONV-PLC", nodeId: "N_C1",   type: "PLC",    label: "Conveyor PLC",  sub: "INTERLOCK OK", isDefault: true },
    { id: "DROP-04",  nodeId: "N_D4",   type: "DROP",   label: "Drop Station",  sub: "WMS RECEIPT",  isDefault: true },
    { id: "BAY-1",    nodeId: "N_BAY1", type: "CHARGE", label: "Charge Bay 1",  sub: "T3L2-07",      isDefault: true },
    { id: "BAY-2",    nodeId: "N_BAY2", type: "CHARGE", label: "Charge Bay 2",  sub: "T3L2-12",      isDefault: true },
    { id: "BAY-3",    nodeId: "N_BAY3", type: "CHARGE", label: "Charge Bay 3",  sub: "T3L2-19",      isDefault: true },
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

  let stations = {};

  function buildStationEntry(def) {
    const node = NODES[def.nodeId];
    return {
      id: def.id,
      nodeId: def.nodeId,
      x: node.x,
      y: node.y,
      type: def.type,
      label: def.label,
      sub: def.sub || def.type,
      isDefault: Boolean(def.isDefault),
    };
  }

  function resetDefaultLayout() {
    stations = {};
    DEFAULT_STATIONS.forEach((def) => {
      stations[def.id] = buildStationEntry(def);
    });
    return getStations();
  }

  function getStations() {
    const copy = {};
    Object.keys(stations).forEach((k) => {
      copy[k] = Object.assign({}, stations[k]);
    });
    return copy;
  }

  function getStationByNodeId(nodeId) {
    for (const st of Object.values(stations)) {
      if (st.nodeId === nodeId) return st;
    }
    return null;
  }

  function isNodeStation(nodeId) {
    return Boolean(getStationByNodeId(nodeId));
  }

  function resolveNodeId(idOrStation) {
    if (NODES[idOrStation]) return idOrStation;
    if (stations[idOrStation]) return stations[idOrStation].nodeId;
    return null;
  }

  function moveStation(stationId, targetNodeId) {
    const st = stations[stationId];
    if (!st) return { ok: false, error: "Unknown station: " + stationId };
    const targetNode = NODES[targetNodeId];
    if (!targetNode) return { ok: false, error: "Unknown grid node: " + targetNodeId };
    const occupant = getStationByNodeId(targetNodeId);
    if (occupant && occupant.id !== stationId) {
      return { ok: false, error: "Node " + targetNode.label + " is already occupied by " + occupant.id };
    }
    st.nodeId = targetNodeId;
    st.x = targetNode.x;
    st.y = targetNode.y;
    return { ok: true, station: Object.assign({}, st) };
  }

  function nextStationId(type) {
    const prefixMap = { PICK: "PICK", BUFFER: "BUF", DROP: "DROP", CHARGE: "CHARGE", PLC: "CONV" };
    const prefix = prefixMap[type] || "STN";
    let num = type === "PICK" ? 2 : type === "BUFFER" ? 3 : type === "DROP" ? 5 : 2;
    while (stations[prefix + "-" + String(num).padStart(2, "0")]) {
      num += 1;
    }
    return prefix + "-" + String(num).padStart(2, "0");
  }

  function addStation(type, targetNodeId) {
    const targetNode = NODES[targetNodeId];
    if (!targetNode) return { ok: false, error: "Unknown grid node: " + targetNodeId };
    const occupant = getStationByNodeId(targetNodeId);
    if (occupant) {
      return { ok: false, error: "Node " + targetNode.label + " is already occupied by " + occupant.id };
    }
    const id = nextStationId(type);
    const labelMap = {
      PICK: "Custom Pick",
      BUFFER: "Custom Buffer",
      DROP: "Custom Drop",
      CHARGE: "Aux Charge Dock",
    };
    const subMap = {
      PICK: "STAGED READY",
      BUFFER: "HANDOFF HUB",
      DROP: "WMS RECEIPT",
      CHARGE: "48V FAST DOCK",
    };
    const st = buildStationEntry({
      id: id,
      nodeId: targetNodeId,
      type: type,
      label: labelMap[type] || "Custom Station",
      sub: subMap[type] || "CUSTOM",
      isDefault: false,
    });
    stations[id] = st;
    return { ok: true, station: Object.assign({}, st) };
  }

  function serializeLayout() {
    return Object.values(stations).map((s) => ({
      id: s.id,
      nodeId: s.nodeId,
      type: s.type,
      label: s.label,
      sub: s.sub,
      isDefault: s.isDefault,
    }));
  }

  function loadLayout(list) {
    if (!Array.isArray(list) || list.length === 0) return false;
    const next = {};
    for (const item of list) {
      if (!item || !item.id || !NODES[item.nodeId]) continue;
      next[item.id] = buildStationEntry(item);
    }
    if (!next["PICK-01"] || !next["DROP-04"]) return false;
    stations = next;
    return true;
  }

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
    return bestId || "N_P1";
  }

  function findPathAStar(startRef, goalRef, blockedSet) {
    const startId = resolveNodeId(startRef);
    const goalId = resolveNodeId(goalRef);
    const blocked = blockedSet || new Set();
    if (!startId || !goalId || !NODES[startId] || !NODES[goalId]) return null;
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

  function findPathFromCoords(x, y, goalRef, blockedSet) {
    const startId = nearestNodeId(x, y, blockedSet);
    return findPathAStar(startId, goalRef, blockedSet);
  }

  resetDefaultLayout();

  const api = {
    NODES: NODES,
    EDGES: EDGES,
    getStations: getStations,
    getStationByNodeId: getStationByNodeId,
    isNodeStation: isNodeStation,
    resolveNodeId: resolveNodeId,
    moveStation: moveStation,
    addStation: addStation,
    serializeLayout: serializeLayout,
    loadLayout: loadLayout,
    resetDefaultLayout: resetDefaultLayout,
    nearestNodeId: nearestNodeId,
    findPathAStar: findPathAStar,
    findPathFromCoords: findPathFromCoords,
  };

  if (typeof window !== "undefined") window.AMRPathfinding = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
