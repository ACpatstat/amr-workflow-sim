(() => {
  "use strict";

  const MAX_SNAPSHOTS = 150;
  let snapshots = [];
  let seqCounter = 1;

  function cloneRobot(r) {
    return {
      id: r.id,
      color: r.color,
      dock: r.dock,
      x: Number(r.x.toFixed(1)),
      y: Number(r.y.toFixed(1)),
      angle: Number(r.angle.toFixed(1)),
      battery: Math.round(r.battery),
      charging: r.charging,
      state: r.state,
      missionId: r.mission ? r.mission.id : null,
      destKey: r.destKey,
      waypoints: (r.waypoints || []).map((w) => ({ x: w.x, y: w.y })),
      pathBlocked: Boolean(r.pathBlocked),
      physicalLoad: r.physicalLoad,
      fleetLoadId: r.fleetLoadId,
      persistentLedgerId: r.persistentLedgerId,
      wmsLocation: r.wmsLocation,
      desync: Boolean(r.desync),
      fault: r.fault,
      acks: Object.assign({}, r.acks),
      heldZones: Array.from(r.heldZones || []),
    };
  }

  function capture(state, meta) {
    const info = meta || {};
    const snap = {
      seq: seqCounter++,
      time: info.time || new Date().toTimeString().slice(0, 8),
      eventType: info.eventType || "TICK",
      severity: info.severity || "tick", // error | warn | info | ok | tick
      label: info.label || "Periodic telemetry tick",
      mode: state.mode,
      sensor: state.sensor,
      blockedNodes: Array.from(state.blockedNodes || []),
      plc: Object.assign({}, state.plc),
      zones: {
        "ZONE-A": Object.assign({}, state.zones["ZONE-A"]),
        "ZONE-B": Object.assign({}, state.zones["ZONE-B"]),
      },
      kpis: {
        completed: state.kpis.completed,
        ghosts: state.kpis.ghosts,
        reconciled: state.kpis.reconciled,
        integrityPct: state.integrityPct,
      },
      robots: (state.robots || []).map(cloneRobot),
      openExceptions: (state.exceptions || []).filter((e) => !e.resolved).length,
    };

    snapshots.push(snap);
    if (snapshots.length > MAX_SNAPSHOTS) {
      snapshots.shift();
    }
    return snap;
  }

  function getAll() {
    return snapshots;
  }

  function getAt(index) {
    if (index < 0 || index >= snapshots.length) return null;
    return snapshots[index];
  }

  function isIncident(s) {
    return s && s.eventType !== "TICK";
  }

  function findPrevIncident(fromIndex) {
    const start = Math.min(fromIndex - 1, snapshots.length - 1);
    for (let i = start; i >= 0; i--) {
      if (isIncident(snapshots[i])) return i;
    }
    return snapshots.length > 0 ? 0 : -1;
  }

  function findNextIncident(fromIndex) {
    for (let i = Math.max(0, fromIndex + 1); i < snapshots.length; i++) {
      if (isIncident(snapshots[i])) return i;
    }
    return snapshots.length - 1;
  }

  function reset() {
    snapshots = [];
    seqCounter = 1;
  }

  const api = {
    MAX_SNAPSHOTS: MAX_SNAPSHOTS,
    capture: capture,
    getAll: getAll,
    getAt: getAt,
    findPrevIncident: findPrevIncident,
    findNextIncident: findNextIncident,
    reset: reset,
  };

  if (typeof window !== "undefined") window.AMRTimeline = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
