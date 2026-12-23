(() => {
  "use strict";

  const MAX_ALARMS = 60;
  let alarms = [];
  let alarmCounter = 1;
  let recoveryDurationsSec = [];

  function raiseAlarm(opts) {
    const o = opts || {};
    const nowMs = o.nowMs !== undefined ? o.nowMs : Date.now();
    const sev = o.severity || "INFO";
    const isAutoResolved = sev === "INFO";

    // Avoid duplicate identical active alarm for same robot + code
    if (!isAutoResolved) {
      const dup = alarms.find((a) => !a.resolved && a.robotId === (o.robotId || "FLEET") && a.code === (o.code || "ALARM"));
      if (dup) return dup;
    }

    const alarm = {
      id: "ALM-" + String(alarmCounter++).padStart(3, "0"),
      time: new Date(nowMs).toTimeString().slice(0, 8),
      createdAtMs: nowMs,
      robotId: o.robotId || "FLEET",
      code: o.code || "EVENT",
      severity: sev, // CRITICAL | WARNING | INFO
      message: o.message || "",
      acked: isAutoResolved,
      resolved: isAutoResolved,
      resolvedAtMs: isAutoResolved ? nowMs : null,
    };

    alarms.unshift(alarm);
    if (alarms.length > MAX_ALARMS) alarms.pop();
    return alarm;
  }

  function ackAlarm(id) {
    const a = alarms.find((x) => x.id === id);
    if (a) a.acked = true;
    return a || null;
  }

  function ackAll() {
    let count = 0;
    alarms.forEach((a) => {
      if (!a.acked) {
        a.acked = true;
        count += 1;
      }
    });
    return count;
  }

  function markResolved(a, nowMs) {
    if (a.resolved) return;
    a.resolved = true;
    a.acked = true;
    a.resolvedAtMs = nowMs;
    const durSec = Math.max(0.5, (nowMs - a.createdAtMs) / 1000);
    recoveryDurationsSec.push(durSec);
    if (recoveryDurationsSec.length > 50) recoveryDurationsSec.shift();
  }

  function resolveAlarmsForRobot(robotId, nowMs) {
    const ts = nowMs !== undefined ? nowMs : Date.now();
    let count = 0;
    alarms.forEach((a) => {
      if (!a.resolved && a.robotId === robotId) {
        markResolved(a, ts);
        count += 1;
      }
    });
    return count;
  }

  function resolveByCode(code, nowMs) {
    const ts = nowMs !== undefined ? nowMs : Date.now();
    let count = 0;
    alarms.forEach((a) => {
      if (!a.resolved && a.code === code) {
        markResolved(a, ts);
        count += 1;
      }
    });
    return count;
  }

  function getStackLightState() {
    const active = alarms.filter((a) => !a.resolved);
    if (active.some((a) => a.severity === "CRITICAL" && !a.acked)) return "RED_FLASH";
    if (active.some((a) => a.severity === "CRITICAL")) return "RED";
    if (active.some((a) => a.severity === "WARNING")) return "AMBER";
    return "GREEN";
  }

  function getStats() {
    const active = alarms.filter((a) => !a.resolved);
    const unacked = active.filter((a) => !a.acked);
    const mttrSec = recoveryDurationsSec.length
      ? Number((recoveryDurationsSec.reduce((s, v) => s + v, 0) / recoveryDurationsSec.length).toFixed(1))
      : 0;
    return {
      activeCount: active.length,
      unackedCount: unacked.length,
      criticalCount: active.filter((a) => a.severity === "CRITICAL").length,
      warningCount: active.filter((a) => a.severity === "WARNING").length,
      mttrSec: mttrSec,
      resolvedCount: recoveryDurationsSec.length,
      stackLight: getStackLightState(),
    };
  }

  function getAlarms() {
    return alarms;
  }

  function reset() {
    alarms = [];
    alarmCounter = 1;
    recoveryDurationsSec = [];
  }

  const api = {
    raiseAlarm: raiseAlarm,
    ackAlarm: ackAlarm,
    ackAll: ackAll,
    resolveAlarmsForRobot: resolveAlarmsForRobot,
    resolveByCode: resolveByCode,
    getStackLightState: getStackLightState,
    getStats: getStats,
    getAlarms: getAlarms,
    reset: reset,
  };

  if (typeof window !== "undefined") window.AMRAndon = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
