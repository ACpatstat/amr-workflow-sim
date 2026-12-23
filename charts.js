(() => {
  "use strict";

  function renderIntegrityChart(svgEl, samples, modeSwitches) {
    if (!svgEl) return;
    const W = 360;
    const H = 110;
    const padL = 28;
    const padR = 10;
    const padT = 10;
    const padB = 18;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;

    const pts = samples.length ? samples : [100];
    const maxIdx = Math.max(1, pts.length - 1);

    const coords = pts.map((val, i) => {
      const x = padL + (i / maxIdx) * innerW;
      const y = padT + innerH - (Math.max(0, Math.min(100, val)) / 100) * innerH;
      return { x: x, y: y, val: val };
    });

    const lineD = coords.map((c, i) => (i === 0 ? "M " : "L ") + c.x.toFixed(1) + " " + c.y.toFixed(1)).join(" ");
    const areaD = lineD + " L " + coords[coords.length - 1].x.toFixed(1) + " " + (padT + innerH) + " L " + coords[0].x.toFixed(1) + " " + (padT + innerH) + " Z";

    const markers = (modeSwitches || [])
      .filter((m) => m.index >= 0 && m.index < pts.length)
      .map((m) => {
        const mx = padL + (m.index / maxIdx) * innerW;
        const col = m.mode === "persistent" ? "#10b981" : "#f43f5e";
        const lbl = m.mode === "persistent" ? "M-B" : "M-A";
        return '<line x1="' + mx.toFixed(1) + '" y1="' + padT + '" x2="' + mx.toFixed(1) + '" y2="' + (padT + innerH) + '" stroke="' + col + '" stroke-width="1.2" stroke-dasharray="3 2" />' +
          '<text x="' + (mx + 2).toFixed(1) + '" y="' + (padT + 9) + '" fill="' + col + '" font-size="8" font-family="monospace">' + lbl + '</text>';
      })
      .join("");

    const last = coords[coords.length - 1];
    const strokeCol = last.val >= 90 ? "#10b981" : last.val >= 65 ? "#f59e0b" : "#f43f5e";

    svgEl.innerHTML =
      '<rect width="' + W + '" height="' + H + '" fill="#0a1019" rx="6" />' +
      '<line x1="' + padL + '" y1="' + padT + '" x2="' + (W - padR) + '" y2="' + padT + '" stroke="#1c2a40" stroke-dasharray="3 3" />' +
      '<line x1="' + padL + '" y1="' + (padT + innerH / 2) + '" x2="' + (W - padR) + '" y2="' + (padT + innerH / 2) + '" stroke="#1c2a40" stroke-dasharray="3 3" />' +
      '<line x1="' + padL + '" y1="' + (padT + innerH) + '" x2="' + (W - padR) + '" y2="' + (padT + innerH) + '" stroke="#243550" />' +
      '<text x="4" y="' + (padT + 4) + '" fill="#64748b" font-size="8.5" font-family="monospace">100</text>' +
      '<text x="8" y="' + (padT + innerH / 2 + 3) + '" fill="#64748b" font-size="8.5" font-family="monospace">50</text>' +
      '<text x="14" y="' + (padT + innerH + 3) + '" fill="#64748b" font-size="8.5" font-family="monospace">0</text>' +
      markers +
      '<path d="' + areaD + '" fill="' + strokeCol + '" fill-opacity="0.14" />' +
      '<path d="' + lineD + '" fill="none" stroke="' + strokeCol + '" stroke-width="2" />' +
      '<circle cx="' + last.x.toFixed(1) + '" cy="' + last.y.toFixed(1) + '" r="3.2" fill="' + strokeCol + '" />';
  }

  function renderThroughputChart(svgEl, completedSeries, ghostSeries) {
    if (!svgEl) return;
    const W = 360;
    const H = 110;
    const padL = 28;
    const padR = 10;
    const padT = 10;
    const padB = 18;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;

    const cArr = completedSeries.length ? completedSeries : [0];
    const gArr = ghostSeries.length ? ghostSeries : [0];
    const len = Math.max(cArr.length, gArr.length);
    const maxVal = Math.max(4, Math.max.apply(null, cArr.concat(gArr)));
    const maxIdx = Math.max(1, len - 1);

    const buildLine = (arr) =>
      arr
        .map((v, i) => {
          const x = padL + (i / maxIdx) * innerW;
          const y = padT + innerH - (v / maxVal) * innerH;
          return (i === 0 ? "M " : "L ") + x.toFixed(1) + " " + y.toFixed(1);
        })
        .join(" ");

    svgEl.innerHTML =
      '<rect width="' + W + '" height="' + H + '" fill="#0a1019" rx="6" />' +
      '<line x1="' + padL + '" y1="' + padT + '" x2="' + (W - padR) + '" y2="' + padT + '" stroke="#1c2a40" stroke-dasharray="3 3" />' +
      '<line x1="' + padL + '" y1="' + (padT + innerH) + '" x2="' + (W - padR) + '" y2="' + (padT + innerH) + '" stroke="#243550" />' +
      '<text x="4" y="' + (padT + 4) + '" fill="#64748b" font-size="8.5" font-family="monospace">' + maxVal + '</text>' +
      '<text x="14" y="' + (padT + innerH + 3) + '" fill="#64748b" font-size="8.5" font-family="monospace">0</text>' +
      '<path d="' + buildLine(cArr) + '" fill="none" stroke="#10b981" stroke-width="2" />' +
      '<path d="' + buildLine(gArr) + '" fill="none" stroke="#f43f5e" stroke-width="2" stroke-dasharray="4 2" />';
  }

  const api = {
    renderIntegrityChart: renderIntegrityChart,
    renderThroughputChart: renderThroughputChart,
  };

  if (typeof window !== "undefined") window.AMRCharts = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
