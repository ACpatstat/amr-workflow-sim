(() => {
  "use strict";

  let counts = {};

  function ensure(nodeId) {
    if (!counts[nodeId]) {
      counts[nodeId] = { dwellTicks: 0, contentionHits: 0, faultHits: 0 };
    }
    return counts[nodeId];
  }

  function recordDwell(nodeId, weight) {
    if (!nodeId) return;
    ensure(nodeId).dwellTicks += (weight || 1);
  }

  function recordContention(nodeId) {
    if (!nodeId) return;
    ensure(nodeId).contentionHits += 1;
  }

  function recordFault(nodeId) {
    if (!nodeId) return;
    ensure(nodeId).faultHits += 1;
  }

  function scoreOf(c) {
    return c.dwellTicks + c.contentionHits * 4 + c.faultHits * 8;
  }

  function getNodeHeatList(nodesMap) {
    const entries = [];
    let maxScore = 0;
    let totalScore = 0;
    for (const [nodeId, c] of Object.entries(counts)) {
      const node = nodesMap && nodesMap[nodeId];
      const sc = scoreOf(c);
      if (!node || sc <= 0) continue;
      if (sc > maxScore) maxScore = sc;
      totalScore += sc;
      entries.push({
        nodeId: nodeId,
        x: node.x,
        y: node.y,
        label: node.label || nodeId,
        score: sc,
        dwellTicks: c.dwellTicks,
        contentionHits: c.contentionHits,
        faultHits: c.faultHits,
      });
    }
    entries.sort((a, b) => b.score - a.score);
    return entries.map((e) =>
      Object.assign({}, e, {
        normIntensity: maxScore > 0 ? e.score / maxScore : 0,
        sharePct: totalScore > 0 ? Math.round((e.score / totalScore) * 100) : 0,
      })
    );
  }

  function getTopBottleneck(nodesMap, stationsMap) {
    const list = getNodeHeatList(nodesMap);
    if (list.length === 0) return null;
    const top = list[0];
    let displayLabel = top.label;
    if (stationsMap) {
      for (const st of Object.values(stationsMap)) {
        if (st.nodeId === top.nodeId) {
          displayLabel = st.id;
          break;
        }
      }
    }
    return Object.assign({}, top, { displayLabel: displayLabel });
  }

  function colorForIntensity(t) {
    if (t >= 0.72) return { fill: "#f43f5e", stroke: "#fda4af" }; // crimson
    if (t >= 0.38) return { fill: "#f59e0b", stroke: "#fcd34d" }; // amber
    return { fill: "#22d3ee", stroke: "#a5f3fc" }; // cyan
  }

  function renderOverlaySvg(svgLayerEl, nodesMap, enabled) {
    if (!svgLayerEl) return;
    if (!enabled) {
      svgLayerEl.innerHTML = "";
      return;
    }
    const list = getNodeHeatList(nodesMap);
    if (list.length === 0) {
      svgLayerEl.innerHTML = "";
      return;
    }
    svgLayerEl.innerHTML = list
      .map((item) => {
        const col = colorForIntensity(item.normIntensity);
        const rOuter = 20 + item.normIntensity * 26;
        const rInner = 10 + item.normIntensity * 12;
        const op = (0.14 + item.normIntensity * 0.28).toFixed(2);
        return (
          '<g class="heat-node" transform="translate(' + item.x + ',' + item.y + ')" pointer-events="none">' +
            '<circle r="' + rOuter.toFixed(1) + '" fill="' + col.fill + '" fill-opacity="' + op + '" />' +
            '<circle r="' + rInner.toFixed(1) + '" fill="' + col.fill + '" fill-opacity="' + Math.min(0.6, Number(op) + 0.16).toFixed(2) + '" stroke="' + col.stroke + '" stroke-width="1" stroke-opacity="0.7" />' +
            (item.sharePct >= 6
              ? '<text x="0" y="3" text-anchor="middle" fill="#f8fafc" font-family="monospace" font-size="8.5" font-weight="700">' + item.sharePct + '%</text>'
              : "") +
          '</g>'
        );
      })
      .join("");
  }

  function clear() {
    counts = {};
  }

  const api = {
    recordDwell: recordDwell,
    recordContention: recordContention,
    recordFault: recordFault,
    getNodeHeatList: getNodeHeatList,
    getTopBottleneck: getTopBottleneck,
    renderOverlaySvg: renderOverlaySvg,
    clear: clear,
  };

  if (typeof window !== "undefined") window.AMRHeatmap = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
