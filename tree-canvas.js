(() => {
  "use strict";

  const NODE_W = 188;
  const NODE_H = 104;
  const PAD = 8;
  let autoId = 0;

  function visibleKids(node, collapsed) {
    if (!node || (collapsed && collapsed[node.id])) return [];
    return Array.isArray(node.children) ? node.children : [];
  }

  function portPoint(item, port) {
    if (port === "in") return { x: item.x + 18, y: item.y };
    if (port === "fail") return { x: item.x + item.w * 0.72, y: item.y + item.h };
    return { x: item.x + item.w * 0.28, y: item.y + item.h };
  }

  function rectsHit(ax, ay, bx, by, card) {
    const left = Math.min(ax, bx);
    const right = Math.max(ax, bx);
    const top = Math.min(ay, by);
    const bottom = Math.max(ay, by);
    const pad = 6;
    return left < card.x + card.w + pad && right > card.x - pad && top < card.y + card.h + pad && bottom > card.y - pad;
  }

  function insetCard(card, inset) {
    const pad = inset == null ? 0.8 : inset;
    return { x: card.x + pad, y: card.y + pad, w: Math.max(1, card.w - pad * 2), h: Math.max(1, card.h - pad * 2) };
  }

  function segmentEntersCard(a, b, card) {
    return segmentHitsRect(a, b, insetCard(card));
  }

  function pathHitsCards(points, nodes) {
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      for (let n = 0; n < nodes.length; n++) {
        if (segmentEntersCard(a, b, nodes[n])) return true;
      }
    }
    return false;
  }

  function borderToward(card, toward) {
    const cx = card.x + card.w / 2;
    const cy = card.y + card.h / 2;
    const dx = toward.x - cx;
    const dy = toward.y - cy;
    if (dx === 0 && dy === 0) return { x: cx, y: card.y };
    const sx = dx === 0 ? Infinity : (card.w / 2) / Math.abs(dx);
    const sy = dy === 0 ? Infinity : (card.h / 2) / Math.abs(dy);
    const scale = Math.min(sx, sy);
    return { x: cx + dx * scale, y: cy + dy * scale };
  }

  function polyPath(points) {
    return points.map((p, i) => (i ? "L " : "M ") + p.x.toFixed(1) + " " + p.y.toFixed(1)).join(" ");
  }

  function curveInto(points) {
    if (points.length < 2) return polyPath(points);
    const end = points[points.length - 1];
    const prev = points[points.length - 2];
    const head = points.slice(0, -1);
    const cx = prev.x;
    const cy = end.y;
    return polyPath(head) + " Q " + cx.toFixed(1) + " " + cy.toFixed(1) + " " + end.x.toFixed(1) + " " + end.y.toFixed(1);
  }

  function workflowTrunkX(from, port, nodes, edges) {
    const fail = port === "fail";
    const siblings = (edges || [])
      .filter((edge) => edge.fromId === from.id)
      .map((edge) => (nodes || []).find((node) => node.id === edge.toId))
      .filter(Boolean);
    const left = siblings.length ? Math.min.apply(null, siblings.map((node) => node.x)) : from.x;
    return left - (fail ? 42 : 26);
  }

  const CARD_PAD = 10;
  let activeObstaclePad = CARD_PAD;
  let lastWebZoom = 1;

  function webObstaclePad(zoom) {
    const scale = zoom > 0 ? zoom : 1;
    return Math.max(CARD_PAD, Math.ceil(6 / scale) + 2);
  }

  function obstacleRects(card) {
    const pad = activeObstaclePad;
    return [
      { id: card.id, x: card.x - pad, y: card.y - pad, w: card.w + pad * 2, h: card.h + pad * 2 },
      { id: card.id, x: card.x + card.w / 2 - 8, y: card.y - 12, w: 16, h: 14 },
      { id: card.id, x: card.x + card.w / 2 - 8, y: card.y + card.h - 2, w: 16, h: 14 },
      { id: card.id, x: card.x + card.w * 0.78 - 8, y: card.y + card.h - 2, w: 16, h: 14 },
    ];
  }

  function pathHitsObstacles(points, nodes) {
    const boxes = [];
    (nodes || []).forEach((card) => {
      obstacleRects(card).forEach((box) => boxes.push(box));
    });
    for (let i = 0; i < (points || []).length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const left = Math.min(a.x, b.x);
      const right = Math.max(a.x, b.x);
      const top = Math.min(a.y, b.y);
      const bottom = Math.max(a.y, b.y);
      for (let n = 0; n < boxes.length; n++) {
        const box = boxes[n];
        if (right < box.x || left > box.x + box.w || bottom < box.y || top > box.y + box.h) continue;
        if (segmentHitsRect(a, b, box)) return true;
      }
    }
    return false;
  }

  function rowBand(nodes, y, pick) {
    const row = (nodes || []).filter((card) => Math.abs(card.y - y) < 10);
    if (!row.length) return pick === "bottom" ? y : y;
    if (pick === "bottom") return Math.max.apply(null, row.map((card) => card.y + card.h));
    return Math.min.apply(null, row.map((card) => card.y));
  }

  function workflowTreePath(from, to, nodes) {
    const start = { x: from.x + from.w / 2, y: from.y + from.h };
    const end = { x: to.x + to.w / 2, y: to.y };
    const list = nodes || [from, to];
    const others = list.filter((card) => card.id !== from.id && card.id !== to.id);
    const clear = (pts) => !pathHitsObstacles(pts, others);
    if (clear([start, end])) {
      return "M " + start.x.toFixed(1) + " " + start.y.toFixed(1) + " L " + end.x.toFixed(1) + " " + end.y.toFixed(1);
    }
    const parentBottom = rowBand(list, from.y, "bottom");
    let nextTop = Infinity;
    list.forEach((card) => {
      if (card.y >= parentBottom - 1) nextTop = Math.min(nextTop, card.y);
    });
    const gapBelow = Number.isFinite(nextTop) ? (parentBottom + nextTop) / 2 : parentBottom + 18;
    const childTop = rowBand(list, to.y, "top");
    let prevBottom = -Infinity;
    list.forEach((card) => {
      if (card.y + card.h <= childTop + 1) prevBottom = Math.max(prevBottom, card.y + card.h);
    });
    const gapAbove = Number.isFinite(prevBottom) ? (prevBottom + childTop) / 2 : childTop - 18;
    const leftLane = Math.min.apply(null, list.map((card) => card.x)) - 28;
    const rightLane = Math.max.apply(null, list.map((card) => card.x + card.w)) + 28;
    const gutters = [leftLane, rightLane, start.x, end.x, (start.x + end.x) / 2];
    list.forEach((card) => {
      gutters.push(card.x - 18);
      gutters.push(card.x + card.w + 18);
    });
    const candidates = [
      [start, { x: start.x, y: gapBelow }, { x: end.x, y: gapBelow }, { x: end.x, y: end.y }],
      [start, { x: start.x, y: gapAbove }, { x: end.x, y: gapAbove }, end],
    ];
    gutters.forEach((gx) => {
      candidates.push([
        start,
        { x: start.x, y: gapBelow },
        { x: gx, y: gapBelow },
        { x: gx, y: gapAbove },
        { x: end.x, y: gapAbove },
        end,
      ]);
    });
    for (let i = 0; i < candidates.length; i++) {
      if (clear(candidates[i])) return polyPath(candidates[i]);
    }
    return polyPath([
      start,
      { x: start.x, y: gapBelow },
      { x: leftLane, y: gapBelow },
      { x: leftLane, y: gapAbove },
      { x: end.x, y: gapAbove },
      end,
    ]);
  }

  function edgeStyle(parentNode, childIndex, childStatus) {
    const label = failPathLabel(parentNode, childIndex);
    const fail = Boolean(label) || childStatus === "FAILURE";
    return { stroke: fail ? "#f43f5e" : "#10b981", dash: fail, label: label };
  }

  function failPathLabel(parentNode, childIndex) {
    if (!parentNode) return "";
    if (parentNode.type === "IF" && childIndex === 2) return "Else";
    if (parentNode.type === "FALLBACK" && childIndex > 0) return "FAIL";
    return "";
  }

  function cardWidthFor(node, catalog, order) {
    const def = (catalog && catalog[node.type]) || {};
    const title = String(def.label || node.type || "");
    const icon = String(def.icon || "");
    const text = icon + "  " + title;
    const badge = order ? (String(order).length > 1 ? 40 : 24) : 0;
    const need = 22 + badge + Math.ceil(text.length * 7.4) + 12;
    return Math.max(168, Math.min(220, need));
  }

  function titleLines(title, width, order) {
    const avail = width - (order ? 50 : 26);
    const maxChars = Math.max(8, Math.floor(avail / 9.2));
    if (title.length <= maxChars) return [title];
    let split = title.lastIndexOf("_", maxChars);
    if (split < 4) split = maxChars;
    return [title.slice(0, split), title.slice(split).replace(/^_/, "")];
  }

  function cardHeightFor(node, catalog, width, order) {
    const def = (catalog && catalog[node.type]) || {};
    const title = String(def.icon || "") + "  " + String(def.label || node.type || "");
    return titleLines(title, width, order).length > 1 ? 118 : NODE_H;
  }

  function renderedCardRect(item) {
    const extraRight = item.node && Array.isArray(item.node.children) ? 108 : 8;
    return {
      x: item.x - 2,
      y: item.y - 8,
      w: item.w + extraRight,
      h: item.h + 16,
    };
  }

  function outwardFrom(card, attach, dist) {
    const cx = card.x + card.w / 2;
    const cy = card.y + card.h / 2;
    const dx = attach.x - cx;
    const dy = attach.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    return { x: attach.x + (dx / len) * dist, y: attach.y + (dy / len) * dist };
  }

  function routeAround(from, to, nodes, prefer) {
    const fromCenter = { x: from.x + from.w / 2, y: from.y + from.h / 2 };
    const toCenter = { x: to.x + to.w / 2, y: to.y + to.h / 2 };
    const start = prefer === "bracket-down"
      ? { x: from.x + from.w / 2, y: from.y + from.h }
      : prefer === "bracket"
        ? { x: from.x + from.w, y: from.y + from.h / 2 }
        : borderToward(from, toCenter);
    const end = prefer === "bracket-down"
      ? { x: to.x + to.w / 2, y: to.y }
      : prefer === "bracket"
        ? { x: to.x, y: to.y + to.h / 2 }
        : borderToward(to, fromCenter);
    const midX = (start.x + end.x) / 2;
    const midY = (start.y + end.y) / 2;
    const gapX = Math.min(to.x - 18, Math.max(from.x + from.w + 18, midX));
    const gapY = Math.min(to.y - 16, Math.max(from.y + from.h + 16, midY));
    const list = nodes || [];
    const blockers = list.filter((node) => node.id !== from.id && node.id !== to.id);
    const leftGutter = Math.min.apply(null, list.map((node) => node.x)) - 22;
    const rightGutter = Math.max.apply(null, list.map((node) => node.x + node.w)) + 22;
    const topGutter = Math.min.apply(null, list.map((node) => node.y)) - 22;
    const botGutter = Math.max.apply(null, list.map((node) => node.y + node.h)) + 22;
    const exitFrom = outwardFrom(from, start, 14);
    const exitTo = outwardFrom(to, end, 14);
    const candidates = prefer === "bracket-down"
      ? [
          [start, exitFrom, { x: leftGutter, y: exitFrom.y }, { x: leftGutter, y: exitTo.y }, exitTo, end],
          [start, exitFrom, { x: rightGutter, y: exitFrom.y }, { x: rightGutter, y: exitTo.y }, exitTo, end],
          [start, { x: start.x, y: gapY }, { x: end.x, y: gapY }, end],
        ]
      : prefer === "bracket"
        ? [
            [start, { x: gapX, y: start.y }, { x: gapX, y: end.y }, end],
            [start, exitFrom, { x: exitFrom.x, y: exitTo.y }, exitTo, end],
            [start, { x: start.x + 24, y: start.y }, { x: start.x + 24, y: Math.min(start.y, end.y) - 28 }, { x: end.x - 24, y: Math.min(start.y, end.y) - 28 }, { x: end.x - 24, y: end.y }, end],
          ]
        : [
            [start, end],
            [start, exitFrom, exitTo, end],
            [start, { x: start.x, y: midY }, { x: end.x, y: midY }, end],
            [start, { x: midX, y: start.y }, { x: midX, y: end.y }, end],
            [start, exitFrom, { x: leftGutter, y: exitFrom.y }, { x: leftGutter, y: exitTo.y }, exitTo, end],
            [start, exitFrom, { x: rightGutter, y: exitFrom.y }, { x: rightGutter, y: exitTo.y }, exitTo, end],
            [start, exitFrom, { x: exitFrom.x, y: topGutter }, { x: exitTo.x, y: topGutter }, exitTo, end],
            [start, exitFrom, { x: exitFrom.x, y: botGutter }, { x: exitTo.x, y: botGutter }, exitTo, end],
          ];
    for (let x = leftGutter; x <= rightGutter; x += 28) {
      candidates.push([start, exitFrom, { x: x, y: exitFrom.y }, { x: x, y: exitTo.y }, exitTo, end]);
      candidates.push([start, exitFrom, { x: exitFrom.x, y: topGutter }, { x: x, y: topGutter }, { x: x, y: exitTo.y }, exitTo, end]);
      candidates.push([start, exitFrom, { x: exitFrom.x, y: botGutter }, { x: x, y: botGutter }, { x: x, y: exitTo.y }, exitTo, end]);
    }
    for (let i = 0; i < candidates.length; i++) {
      if (!pathHitsObstacles(candidates[i], blockers)) return polyPath(candidates[i]);
    }
    const below = Math.max.apply(null, list.map((node) => node.y + node.h)) + 28;
    function clearVertical(preferred, y0, y1) {
      for (let step = 0; step < 120; step++) {
        const offsets = step === 0 ? [0] : [step * 10, -step * 10];
        for (let o = 0; o < offsets.length; o++) {
          const x = preferred + offsets[o];
          const blocked = pathHitsObstacles([{ x: x, y: y0 }, { x: x, y: y1 }], blockers);
          if (!blocked) return x;
        }
      }
      return preferred;
    }
    const laneFrom = clearVertical(exitFrom.x, Math.min(exitFrom.y, below), Math.max(exitFrom.y, below));
    const laneTo = clearVertical(exitTo.x, Math.min(exitTo.y, below), Math.max(exitTo.y, below));
    const fallback = [
      start,
      exitFrom,
      { x: laneFrom, y: exitFrom.y },
      { x: laneFrom, y: below },
      { x: laneTo, y: below },
      { x: laneTo, y: exitTo.y },
      exitTo,
      end,
    ];
    if (!pathHitsObstacles(fallback, blockers)) return polyPath(fallback);
    const upFrom = clearVertical(exitFrom.x, Math.min(exitFrom.y, topGutter), Math.max(exitFrom.y, topGutter));
    const upTo = clearVertical(exitTo.x, Math.min(exitTo.y, topGutter), Math.max(exitTo.y, topGutter));
    const downFrom = clearVertical(exitFrom.x, Math.min(exitFrom.y, botGutter), Math.max(exitFrom.y, botGutter));
    const downTo = clearVertical(exitTo.x, Math.min(exitTo.y, botGutter), Math.max(exitTo.y, botGutter));
    const around = [
      [start, exitFrom, { x: upFrom, y: exitFrom.y }, { x: upFrom, y: topGutter }, { x: upTo, y: topGutter }, { x: upTo, y: exitTo.y }, exitTo, end],
      [start, exitFrom, { x: downFrom, y: exitFrom.y }, { x: downFrom, y: botGutter }, { x: downTo, y: botGutter }, { x: downTo, y: exitTo.y }, exitTo, end],
      [start, exitFrom, { x: upFrom, y: exitFrom.y }, { x: upFrom, y: topGutter }, { x: leftGutter, y: topGutter }, { x: leftGutter, y: botGutter }, { x: downTo, y: botGutter }, { x: downTo, y: exitTo.y }, exitTo, end],
      [start, exitFrom, { x: upFrom, y: exitFrom.y }, { x: upFrom, y: topGutter }, { x: rightGutter, y: topGutter }, { x: rightGutter, y: botGutter }, { x: downTo, y: botGutter }, { x: downTo, y: exitTo.y }, exitTo, end],
    ];
    for (let i = 0; i < around.length; i++) {
      if (!pathHitsObstacles(around[i], blockers)) return polyPath(around[i]);
    }
    const grid = gridRoute(from, to, list);
    if (grid) return grid;
    return polyPath(around[0]);
  }

  function gridRoute(from, to, nodes) {
    const step = 16;
    const pad = 12;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    (nodes || []).forEach((card) => {
      minX = Math.min(minX, card.x - pad);
      minY = Math.min(minY, card.y - pad);
      maxX = Math.max(maxX, card.x + card.w + pad);
      maxY = Math.max(maxY, card.y + card.h + pad);
    });
    minX -= 24;
    minY -= 24;
    maxX += 24;
    maxY += 24;
    const cols = Math.max(2, Math.ceil((maxX - minX) / step));
    const rows = Math.max(2, Math.ceil((maxY - minY) / step));
    const blockedGrid = new Uint8Array(cols * rows);
    for (let iy = 0; iy < rows; iy++) {
      for (let ix = 0; ix < cols; ix++) {
        const x = minX + ix * step;
        const y = minY + iy * step;
        const hit = (nodes || []).some((card) => {
          if (card.id === from.id || card.id === to.id) return false;
          return x >= card.x - pad && x <= card.x + card.w + pad && y >= card.y - pad && y <= card.y + card.h + pad;
        });
        blockedGrid[iy * cols + ix] = hit ? 1 : 0;
      }
    }
    function blocked(ix, iy) {
      return blockedGrid[iy * cols + ix] === 1;
    }
    function nearest(px, py) {
      let best = null;
      let bestD = Infinity;
      for (let iy = 0; iy < rows; iy++) {
        for (let ix = 0; ix < cols; ix++) {
          if (blocked(ix, iy)) continue;
          const x = minX + ix * step;
          const y = minY + iy * step;
          const d = Math.hypot(x - px, y - py);
          if (d < bestD) {
            bestD = d;
            best = { ix: ix, iy: iy };
          }
        }
      }
      return best;
    }
    const start = borderToward(from, { x: to.x + to.w / 2, y: to.y + to.h / 2 });
    const end = borderToward(to, { x: from.x + from.w / 2, y: from.y + from.h / 2 });
    const s = nearest(start.x, start.y);
    const t = nearest(end.x, end.y);
    if (!s || !t) return "";
    const key = (ix, iy) => ix + "," + iy;
    const prev = {};
    const queue = [s];
    const seen = { [key(s.ix, s.iy)]: true };
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    let found = false;
    while (queue.length) {
      const cur = queue.shift();
      if (cur.ix === t.ix && cur.iy === t.iy) {
        found = true;
        break;
      }
      for (let i = 0; i < dirs.length; i++) {
        const nx = cur.ix + dirs[i][0];
        const ny = cur.iy + dirs[i][1];
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || blocked(nx, ny)) continue;
        const id = key(nx, ny);
        if (seen[id]) continue;
        seen[id] = true;
        prev[id] = cur;
        queue.push({ ix: nx, iy: ny });
      }
    }
    if (!found) return "";
    const cells = [];
    let cur = t;
    while (cur) {
      cells.push(cur);
      if (cur.ix === s.ix && cur.iy === s.iy) break;
      cur = prev[key(cur.ix, cur.iy)];
    }
    cells.reverse();
    const points = [start];
    cells.forEach((cell) => points.push({ x: minX + cell.ix * step, y: minY + cell.iy * step }));
    points.push(end);
    const simple = [points[0]];
    for (let i = 1; i < points.length - 1; i++) {
      const a = simple[simple.length - 1];
      const b = points[i];
      const c = points[i + 1];
      const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      if (Math.abs(cross) > 0.1) simple.push(b);
    }
    simple.push(points[points.length - 1]);
    if (pathHitsObstacles(simple, (nodes || []).filter((card) => card.id !== from.id && card.id !== to.id))) return "";
    return polyPath(simple);
  }

  function edgeHitsOthers(edge, byId, nodes) {
    const from = byId[edge.fromId];
    const to = byId[edge.toId];
    if (!from || !to) return [];
    const samples = pathSamples(edge.d);
    return (nodes || []).filter((card) => {
      if (card.id === from.id || card.id === to.id) return false;
      for (let s = 0; s < samples.length - 1; s++) {
        if (pathHitsObstacles([samples[s], samples[s + 1]], [card])) return true;
      }
      return false;
    });
  }

  function clearWebEdges(nodes, edges, byId) {
    for (let pass = 0; pass < 16; pass++) {
      edges.forEach((edge) => {
        const from = byId[edge.fromId];
        const to = byId[edge.toId];
        if (!from || !to) return;
        const others = nodes.filter((card) => card.id !== from.id && card.id !== to.id);
        if (edge.d && !pathHitsObstacles(pathSamples(edge.d), others)) return;
        edge.d = edgePath(from, to, "success", "web", nodes, edges, "right");
        if (pathHitsObstacles(pathSamples(edge.d), others)) edge.d = routeAround(from, to, nodes, "web");
      });
      let moved = false;
      edges.forEach((edge) => {
        const hits = edgeHitsOthers(edge, byId, nodes);
        if (!hits.length) return;
        const from = byId[edge.fromId];
        const to = byId[edge.toId];
        const dx = (to.x + to.w / 2) - (from.x + from.w / 2);
        const dy = (to.y + to.h / 2) - (from.y + from.h / 2);
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        hits.forEach((card) => {
          if (card.locked) return;
          const side = hashId(card.id + ":" + pass) >= 0.5 ? 1 : -1;
          card.x += nx * 42 * side;
          card.y += ny * 42 * side;
          moved = true;
        });
      });
      if (!moved) {
        const stuck = edges.some((edge) => edgeHitsOthers(edge, byId, nodes).length);
        if (!stuck) break;
        nodes.forEach((card, index) => {
          if (card.locked || card.isRoot) return;
          card.x += (hashId(card.id + ":x" + pass) - 0.5) * 80;
          card.y += (hashId(card.id + ":y" + pass) - 0.5) * 80;
        });
      }
      separateCards(nodes, {}, 28);
      let minX = Infinity;
      let minY = Infinity;
      nodes.forEach((item) => {
        minX = Math.min(minX, item.x);
        minY = Math.min(minY, item.y);
      });
      const shiftX = minX < PAD ? PAD - minX : 0;
      const shiftY = minY < PAD ? PAD - minY : 0;
      if (shiftX || shiftY) {
        nodes.forEach((item) => {
          item.x += shiftX;
          item.y += shiftY;
        });
      }
    }
  }

  function edgePath(from, to, port, mode, nodes, edges, orient, zoom) {
    const layoutMode = mode || "workflow";
    const previousPad = activeObstaclePad;
    if (layoutMode === "web") activeObstaclePad = webObstaclePad(zoom || lastWebZoom);
    let path = "";
    if (layoutMode === "bracket") path = routeAround(from, to, nodes, orient === "down" ? "bracket-down" : "bracket");
    else if (layoutMode === "web") path = webCurvePath(from, to, nodes);
    else path = workflowTreePath(from, to, nodes);
    activeObstaclePad = previousPad;
    return path;
  }

  function boxesOverlap(a, b) {
    return a.x < b.x + b.w + 2 && a.x + a.w + 2 > b.x && a.y < b.y + b.h + 2 && a.y + a.h + 2 > b.y;
  }

  function collectTree(root, collapsed, nodes, edges, byId) {
    function walk(node, depth, isRoot) {
      const item = {
        id: node.id,
        node: node,
        x: PAD,
        y: PAD,
        w: NODE_W,
        h: NODE_H,
        depth: depth,
        isRoot: isRoot,
      };
      nodes.push(item);
      byId[node.id] = item;
      visibleKids(node, collapsed).forEach((child, i) => {
        edges.push({ fromId: node.id, toId: child.id, index: i });
        walk(child, depth + 1, false);
        if ((node.type === "SEQUENCE" || node.type === "AND") && byId[child.id]) byId[child.id].order = i + 1;
        if (node.type === "IF" && byId[child.id]) byId[child.id].badge = i === 0 ? "If" : i === 1 ? "Then" : "Else";
      });
    }
    function assignMissingIds(node, seen, used, path) {
      if (!node || seen.has(node)) return;
      seen.add(node);
      if (!node.id || used.has(node.id)) {
        let id = node.id || ("n_" + path);
        let suffix = 2;
        const base = id;
        while (used.has(id)) {
          id = base + "_" + suffix;
          suffix += 1;
        }
        node.id = id;
      }
      used.add(node.id);
      if (Array.isArray(node.children)) {
        node.children.forEach((child, index) => assignMissingIds(child, seen, used, path + "_" + index));
      }
    }
    assignMissingIds(root, new Set(), new Set(), "0");
    walk(root, 0, true);
  }

  const SIBLING_GAP = 24;
  const ROW_GAP = 56;

  function placeWorkflow(root, collapsed, byId) {
    const depthOf = {};
    const depthH = {};
    function markDepth(node, depth) {
      depthOf[node.id] = depth;
      depthH[depth] = Math.max(depthH[depth] || 0, byId[node.id].h);
      visibleKids(node, collapsed).forEach((child) => markDepth(child, depth + 1));
    }
    markDepth(root, 0);
    const rowY = { 0: PAD };
    Object.keys(depthH).map(Number).sort((a, b) => a - b).forEach((depth) => {
      if (depth === 0) return;
      rowY[depth] = rowY[depth - 1] + depthH[depth - 1] + ROW_GAP;
    });
    function shiftX(id, dx) {
      byId[id].x += dx;
      visibleKids(byId[id].node, collapsed).forEach((child) => shiftX(child.id, dx));
    }
    function contourOf(id) {
      const left = {};
      const right = {};
      function walk(nodeId) {
        const card = byId[nodeId];
        const depth = depthOf[nodeId];
        left[depth] = left[depth] == null ? card.x : Math.min(left[depth], card.x);
        right[depth] = right[depth] == null ? card.x + card.w : Math.max(right[depth], card.x + card.w);
        visibleKids(card.node, collapsed).forEach((child) => walk(child.id));
      }
      walk(id);
      return { left: left, right: right };
    }
    function layout(node) {
      const item = byId[node.id];
      const kids = visibleKids(node, collapsed);
      item.y = rowY[depthOf[node.id]];
      item.x = 0;
      if (!kids.length) return;
      kids.forEach(layout);
      let cursorContour = null;
      kids.forEach((child, index) => {
        if (index === 0) {
          cursorContour = contourOf(child.id);
          return;
        }
        const next = contourOf(child.id);
        let shift = 0;
        Object.keys(next.left).forEach((depth) => {
          if (cursorContour.right[depth] == null) return;
          shift = Math.max(shift, cursorContour.right[depth] + SIBLING_GAP - next.left[depth]);
        });
        if (shift) shiftX(child.id, shift);
        const placed = contourOf(child.id);
        Object.keys(placed.left).forEach((depth) => {
          cursorContour.left[depth] = cursorContour.left[depth] == null ? placed.left[depth] : Math.min(cursorContour.left[depth], placed.left[depth]);
          cursorContour.right[depth] = cursorContour.right[depth] == null ? placed.right[depth] : Math.max(cursorContour.right[depth], placed.right[depth]);
        });
      });
      const first = byId[kids[0].id];
      const last = byId[kids[kids.length - 1].id];
      item.x = (first.x + first.w / 2 + last.x + last.w / 2) / 2 - item.w / 2;
    }
    layout(root);
    let minX = Infinity;
    (function walk(node) {
      minX = Math.min(minX, byId[node.id].x);
      visibleKids(node, collapsed).forEach(walk);
    })(root);
    const dx = PAD - minX;
    if (dx) shiftX(root.id, dx);
  }

  function placeBracketDown(root, collapsed, byId) {
    const rowGap = 36;
    const indent = 28;
    function place(node, x, cursorY) {
      const kids = visibleKids(node, collapsed);
      const item = byId[node.id];
      item.x = x;
      item.y = cursorY;
      let nextY = cursorY + item.h + rowGap;
      kids.forEach((child) => {
        nextY = place(child, x + indent, nextY);
      });
      return nextY;
    }
    place(root, PAD, PAD);
  }

  function placeBracket(root, collapsed, byId) {
    const colGap = 56;
    const rowGap = 24;
    const maxW = {};
    function measure(node, depth) {
      const item = byId[node.id];
      maxW[depth] = Math.max(maxW[depth] || 0, item.w);
      visibleKids(node, collapsed).forEach((child) => measure(child, depth + 1));
    }
    measure(root, 0);
    const colX = { 0: PAD };
    Object.keys(maxW).map(Number).sort((a, b) => a - b).forEach((depth) => {
      if (depth === 0) return;
      colX[depth] = colX[depth - 1] + maxW[depth - 1] + colGap;
    });
    function subtreeHeight(node) {
      const item = byId[node.id];
      const kids = visibleKids(node, collapsed);
      if (!kids.length) return item.h;
      let height = 0;
      kids.forEach((child, index) => {
        height += subtreeHeight(child);
        if (index) height += rowGap;
      });
      return Math.max(item.h, height);
    }
    function place(node, depth, top) {
      const item = byId[node.id];
      const kids = visibleKids(node, collapsed);
      const height = subtreeHeight(node);
      item.x = colX[depth];
      item.y = top + (height - item.h) / 2;
      if (!kids.length) return;
      let kidsHeight = 0;
      kids.forEach((child, index) => {
        kidsHeight += subtreeHeight(child);
        if (index) kidsHeight += rowGap;
      });
      let cursor = top + (height - kidsHeight) / 2;
      kids.forEach((child) => {
        const childHeight = subtreeHeight(child);
        place(child, depth + 1, cursor);
        cursor += childHeight + rowGap;
      });
      const first = byId[kids[0].id];
      const last = byId[kids[kids.length - 1].id];
      const mid = (first.y + first.h / 2 + last.y + last.h / 2) / 2;
      item.y = mid - item.h / 2;
    }
    place(root, 0, PAD);
  }

  function settleWeb(nodes, edges, pinned, steps) {
    const pin = pinned || {};
    const count = Math.max(1, steps || 1);
    for (let step = 0; step < count; step++) {
      const fx = {};
      const fy = {};
      nodes.forEach((n) => { fx[n.id] = 0; fy[n.id] = 0; });
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          let dx = (a.x + a.w / 2) - (b.x + b.w / 2);
          let dy = (a.y + a.h / 2) - (b.y + b.h / 2);
          let dist = Math.hypot(dx, dy);
          if (dist < 1) {
            dx = (i % 2 === 0 ? 1 : -1) * 0.8;
            dy = (j % 2 === 0 ? 1 : -1) * 0.8;
            dist = Math.hypot(dx, dy);
          }
          const minDist = Math.hypot(NODE_W, NODE_H) * 0.72;
          const force = dist < minDist ? (minDist - dist) * 0.18 : 4200 / (dist * dist);
          const ux = dx / dist;
          const uy = dy / dist;
          fx[a.id] += ux * force;
          fy[a.id] += uy * force;
          fx[b.id] -= ux * force;
          fy[b.id] -= uy * force;
        }
      }
      edges.forEach((edge) => {
        const a = nodes.find((n) => n.id === edge.fromId);
        const b = nodes.find((n) => n.id === edge.toId);
        if (!a || !b) return;
        const dx = (b.x + b.w / 2) - (a.x + a.w / 2);
        const dy = (b.y + b.h / 2) - (a.y + a.h / 2);
        const dist = Math.max(1, Math.hypot(dx, dy));
        const rest = 280;
        const pull = (dist - rest) * 0.045;
        const ux = dx / dist;
        const uy = dy / dist;
        fx[a.id] += ux * pull;
        fy[a.id] += uy * pull;
        fx[b.id] -= ux * pull;
        fy[b.id] -= uy * pull;
      });
      nodes.forEach((n) => {
        if (pin[n.id]) return;
        n.x = n.x + Math.max(-18, Math.min(18, fx[n.id]));
        n.y = n.y + Math.max(-18, Math.min(18, fy[n.id]));
      });
    }
  }

  function hashId(id) {
    let hash = 2166136261;
    String(id || "").split("").forEach((ch) => {
      hash ^= ch.charCodeAt(0);
      hash = Math.imul(hash, 16777619);
    });
    return (hash >>> 0) / 4294967296;
  }

  function separateCards(nodes, pinned, gap) {
    const pin = pinned || {};
    for (let pass = 0; pass < 40; pass++) {
      let moved = false;
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          const ca = collisionBox(a);
          const cb = collisionBox(b);
          const overlapX = Math.min(ca.x + ca.w + gap, cb.x + cb.w + gap) - Math.max(ca.x, cb.x);
          const overlapY = Math.min(ca.y + ca.h + gap, cb.y + cb.h + gap) - Math.max(ca.y, cb.y);
          if (overlapX <= 0 || overlapY <= 0) continue;
          const pushX = overlapX / 2 + 0.5;
          const pushY = overlapY / 2 + 0.5;
          const dirX = (a.x + a.w / 2) <= (b.x + b.w / 2) ? -1 : 1;
          const dirY = (a.y + a.h / 2) <= (b.y + b.h / 2) ? -1 : 1;
          if (overlapX < overlapY) {
            if (!pin[a.id]) a.x += dirX * pushX;
            if (!pin[b.id]) b.x -= dirX * pushX;
          } else {
            if (!pin[a.id]) a.y += dirY * pushY;
            if (!pin[b.id]) b.y -= dirY * pushY;
          }
          moved = true;
        }
      }
      if (!moved) break;
    }
  }

  function collisionBox(item) {
    return { x: item.x - 6, y: item.y - 12, w: item.w + 12, h: item.h + 22 };
  }

  function placeWeb(root, collapsed, nodes, edges, byId, seed) {
    const salt = String(seed || 1);
    const kidsOf = {};
    edges.forEach((edge) => {
      if (!kidsOf[edge.fromId]) kidsOf[edge.fromId] = [];
      kidsOf[edge.fromId].push(edge.toId);
    });
    const cx = 720;
    const cy = 520;
    const rootItem = byId[root.id];
    rootItem.x = cx - rootItem.w / 2;
    rootItem.y = cy - rootItem.h / 2;
    function seedKids(id, angle) {
      const kids = kidsOf[id] || [];
      const parent = byId[id];
      kids.forEach((childId, index) => {
        const item = byId[childId];
        const jitter = (hashId(salt + ":" + childId) - 0.5) * 0.9;
        const spread = kids.length === 1 ? 0 : (index - (kids.length - 1) / 2) * 0.72;
        const childAngle = angle + spread + jitter;
        const dist = 250 + hashId(salt + ":" + childId + ":d") * 46;
        item.x = parent.x + parent.w / 2 + Math.cos(childAngle) * dist - item.w / 2;
        item.y = parent.y + parent.h / 2 + Math.sin(childAngle) * dist - item.h / 2;
        seedKids(childId, childAngle);
      });
    }
    seedKids(root.id, -Math.PI / 2 + (hashId(salt + ":" + root.id) - 0.5) * 0.4);
    settleWeb(nodes, edges, { [root.id]: true }, 160);
    separateCards(nodes, {}, 28);
    settleWeb(nodes, edges, { [root.id]: true }, 40);
    separateCards(nodes, {}, 28);
    let minX = Infinity;
    let minY = Infinity;
    nodes.forEach((item) => {
      minX = Math.min(minX, item.x);
      minY = Math.min(minY, item.y);
    });
    nodes.forEach((item) => {
      item.x += PAD - minX;
      item.y += PAD - minY;
    });
  }

  function webCurvePath(from, to, nodes) {
    const start = borderToward(from, { x: to.x + to.w / 2, y: to.y + to.h / 2 });
    const end = borderToward(to, { x: from.x + from.w / 2, y: from.y + from.h / 2 });
    const mx = (start.x + end.x) / 2;
    const my = (start.y + end.y) / 2;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const bend = 28 + (hashId(from.id + ">" + to.id) - 0.5) * 36;
    const others = (nodes || []).filter((card) => card.id !== from.id && card.id !== to.id);
    for (let step = 0; step < 16; step++) {
      const side = step % 2 === 0 ? 1 : -1;
      const mag = bend + Math.floor(step / 2) * 22;
      const cx = mx + nx * mag * side;
      const cy = my + ny * mag * side;
      const d = "M " + start.x.toFixed(1) + " " + start.y.toFixed(1) + " Q " + cx.toFixed(1) + " " + cy.toFixed(1) + " " + end.x.toFixed(1) + " " + end.y.toFixed(1);
      if (!pathHitsObstacles(pathSamples(d), others)) return d;
    }
    return routeAround(from, to, nodes, "web");
  }

  function curveCardHits(nodes, edges, byId) {
    const hits = [];
    edges.forEach((edge) => {
      const from = byId[edge.fromId];
      const to = byId[edge.toId];
      if (!from || !to) return;
      const samples = pathSamples(edge.d);
      for (let s = 0; s < samples.length - 1; s++) {
        nodes.forEach((card) => {
          if (card.id === from.id || card.id === to.id) return;
          const padded = { x: card.x - 6, y: card.y - 6, w: card.w + 12, h: card.h + 12 };
          if (segmentHitsRect(samples[s], samples[s + 1], padded)) hits.push(edge.fromId + " -> " + edge.toId + " hits " + card.id);
        });
      }
    });
    return hits;
  }

  function domWireHits(svg, pad) {
    if (!svg || !svg.querySelectorAll) return [];
    const padding = pad == null ? 6 : pad;
    const cards = [];
    svg.querySelectorAll(".vc-node").forEach((group) => {
      const rect = group.querySelector("rect");
      if (!rect) return;
      const box = rect.getBoundingClientRect();
      cards.push({
        id: group.getAttribute("data-nid"),
        x: box.left - padding,
        y: box.top - padding,
        w: box.width + padding * 2,
        h: box.height + padding * 2,
      });
    });
    const hits = [];
    svg.querySelectorAll(".vc-wire").forEach((path) => {
      const fromId = path.getAttribute("data-from");
      const toId = path.getAttribute("data-to");
      const matrix = path.getScreenCTM();
      if (!matrix) return;
      const length = path.getTotalLength();
      const toScreen = (point) => ({
        x: matrix.a * point.x + matrix.c * point.y + matrix.e,
        y: matrix.b * point.x + matrix.d * point.y + matrix.f,
      });
      let prev = toScreen(path.getPointAtLength(0));
      for (let dist = 4; dist <= length + 4; dist += 4) {
        const point = toScreen(path.getPointAtLength(Math.min(dist, length)));
        cards.forEach((card) => {
          if (!card.id || card.id === fromId || card.id === toId) return;
          if (segmentHitsRect(prev, point, card)) {
            hits.push({ fromId: fromId, toId: toId, cardId: card.id, text: fromId + " -> " + toId + " hits " + card.id });
          }
        });
        prev = point;
        if (dist >= length) break;
      }
    });
    const seen = {};
    return hits.filter((hit) => {
      if (seen[hit.text]) return false;
      seen[hit.text] = true;
      return true;
    });
  }

  function guardWebEdges(nodes, edges, byId, seed) {
    for (let attempt = 0; attempt < 8; attempt++) {
      edges.forEach((edge) => {
        const from = byId[edge.fromId];
        const to = byId[edge.toId];
        if (!from || !to) return;
        edge.d = edgePath(from, to, "success", "web", nodes, edges, "right");
        const others = nodes.filter((card) => card.id !== from.id && card.id !== to.id);
        if (pathHitsObstacles(pathSamples(edge.d), others)) edge.d = routeAround(from, to, nodes, "web");
      });
      const hits = curveCardHits(nodes, edges, byId);
      if (!hits.length) return hits;
      clearWebEdges(nodes, edges, byId);
      nodes.forEach((card, index) => {
        if (card.locked || card.isRoot) return;
        card.x += (hashId(String(seed || 1) + ":guard:" + attempt + ":" + card.id) - 0.5) * (24 + index % 5);
        card.y += (hashId(String(seed || 1) + ":guardy:" + attempt + ":" + card.id) - 0.5) * 18;
      });
      separateCards(nodes, {}, 28);
    }
    edges.forEach((edge) => {
      const from = byId[edge.fromId];
      const to = byId[edge.toId];
      if (from && to) edge.d = routeAround(from, to, nodes, "web");
    });
    return curveCardHits(nodes, edges, byId);
  }

  function computeLayout(root, collapsed, saved, mode, opts) {
    if (!root) return { width: 480, height: 280, nodes: [], edges: [], mode: mode || "workflow" };
    const layoutMode = mode === "bracket" || mode === "workflow" ? mode : "web";
    const orient = opts && opts.orient === "down" ? "down" : "right";
    const previousPad = activeObstaclePad;
    if (layoutMode === "web") lastWebZoom = (opts && opts.zoom) || 1;
    activeObstaclePad = layoutMode === "web" ? webObstaclePad(lastWebZoom) : CARD_PAD;
    const nodes = [];
    const edges = [];
    const byId = {};
    collectTree(root, collapsed, nodes, edges, byId);
    const catalog = (opts && opts.catalog) || {};
    nodes.forEach((item) => {
      const mark = item.badge || item.order;
      item.w = cardWidthFor(item.node, catalog, mark);
      item.h = cardHeightFor(item.node, catalog, item.w, mark);
    });
    if (layoutMode === "bracket" && orient === "down") placeBracketDown(root, collapsed, byId);
    else if (layoutMode === "bracket") placeBracket(root, collapsed, byId);
    else if (layoutMode === "workflow") placeWorkflow(root, collapsed, byId);
    else placeWeb(root, collapsed, nodes, edges, byId, opts && opts.seed);

    const locked = saved || {};
    function applySaved(node, dx, dy) {
      const item = byId[node.id];
      if (!item) return;
      const pos = locked[item.id];
      let nextDx = dx;
      let nextDy = dy;
      if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
        nextDx = pos.x - item.x;
        nextDy = pos.y - item.y;
        item.x = pos.x;
        item.y = pos.y;
        item.locked = true;
      } else if (dx || dy) {
        item.x += dx;
        item.y += dy;
      }
      visibleKids(node, collapsed).forEach((child) => applySaved(child, nextDx, nextDy));
    }
    applySaved(root, 0, 0);

    function shiftSubtree(id, dx, dy, seen) {
      const item = byId[id];
      if (!item || item.locked || seen.has(item)) return;
      seen.add(item);
      item.x += dx;
      item.y += dy;
      edges.forEach((edge) => {
        if (edge.fromId === id) shiftSubtree(edge.toId, dx, dy, seen);
      });
    }

    for (let pass = 0; pass < 48; pass++) {
      let moved = false;
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          if (!boxesOverlap(a, b)) continue;
          const pushX = (a.x + a.w + 22) - b.x;
          const pushY = (a.y + a.h + 22) - b.y;
          if (!b.locked) {
            if (pushX < pushY) shiftSubtree(b.id, Math.max(12, pushX), 0, new Set());
            else shiftSubtree(b.id, 0, Math.max(12, pushY), new Set());
            moved = true;
          } else if (!a.locked) {
            shiftSubtree(a.id, a.x > PAD ? -16 : 0, 16, new Set());
            if (a.x < PAD) a.x = PAD;
            moved = true;
          }
        }
      }
      if (!moved) break;
    }

    let minX = Infinity;
    let minY = Infinity;
    nodes.forEach((item) => {
      minX = Math.min(minX, item.x);
      minY = Math.min(minY, item.y);
    });
    const gutter = PAD;
    const anyLocked = nodes.some((item) => item.locked);
    const shiftX = !anyLocked && minX < gutter ? gutter - minX : 0;
    const shiftY = minY < PAD ? PAD - minY : 0;
    if (shiftX || shiftY) {
      nodes.forEach((item) => {
        item.x += shiftX;
        item.y += shiftY;
      });
    }

    let maxX = 320;
    let maxY = 220;
    nodes.forEach((item) => {
      const box = renderedCardRect(item);
      maxX = Math.max(maxX, box.x + box.w + PAD);
      maxY = Math.max(maxY, box.y + box.h + PAD);
    });

    if (layoutMode === "web") {
      clearWebEdges(nodes, edges, byId);
      nodes.forEach((item) => {
        const box = renderedCardRect(item);
        maxX = Math.max(maxX, box.x + box.w + PAD);
        maxY = Math.max(maxY, box.y + box.h + PAD);
      });
    }

    edges.forEach((edge) => {
      const from = byId[edge.fromId];
      const to = byId[edge.toId];
      edge.d = edgePath(from, to, "success", layoutMode, nodes, edges, orient, opts && opts.zoom);
      if (layoutMode === "web") {
        const others = nodes.filter((card) => card.id !== from.id && card.id !== to.id);
        if (pathHitsObstacles(pathSamples(edge.d), others)) edge.d = routeAround(from, to, nodes, "web");
      }
      pathSamples(edge.d).forEach((point) => {
        maxX = Math.max(maxX, point.x + PAD);
        maxY = Math.max(maxY, point.y + PAD);
      });
    });

    if (layoutMode === "web") {
      guardWebEdges(nodes, edges, byId, opts && opts.seed);
      maxX = 320;
      maxY = 220;
      nodes.forEach((item) => {
        const box = renderedCardRect(item);
        maxX = Math.max(maxX, box.x + box.w + PAD);
        maxY = Math.max(maxY, box.y + box.h + PAD);
      });
      edges.forEach((edge) => {
        pathSamples(edge.d).forEach((point) => {
          maxX = Math.max(maxX, point.x + PAD);
          maxY = Math.max(maxY, point.y + PAD);
        });
      });
    }

    activeObstaclePad = previousPad;
    return {
      width: Math.round(maxX),
      height: Math.round(maxY),
      nodes: nodes,
      edges: edges,
      byId: byId,
      mode: layoutMode,
      orient: orient,
    };
  }

  function accentForNode(node, catalog) {
    if (node.type === "CLEAR_LOAD_LOCAL") return { bar: "#f43f5e", bg: "#1b1019", text: "#fda4af" };
    const def = catalog[node.type] || {};
    if (def.category === "control" || def.category === "logic") return { bar: "#a78bfa", bg: "#15162b", text: "#ddd6fe" };
    if (def.category === "plant") return { bar: "#38bdf8", bg: "#0c1a24", text: "#bae6fd" };
    if (def.category === "navigation") return { bar: "#22d3ee", bg: "#0f1c29", text: "#a5f3fc" };
    if (def.category === "plc") return { bar: "#f59e0b", bg: "#1d1810", text: "#fde68a" };
    if (def.category === "condition") return { bar: "#f472b6", bg: "#21101c", text: "#fbcfe8" };
    return { bar: "#10b981", bg: "#0e1e1c", text: "#a7f3d0" };
  }

  function statusPill(st) {
    if (st === "SUCCESS") return { text: "Complete", fill: "#065f46", stroke: "#34d399", color: "#d1fae5" };
    if (st === "RUNNING") return { text: "Running", fill: "#164e63", stroke: "#22d3ee", color: "#cffafe" };
    if (st === "FAILURE") return { text: "Failed", fill: "#1f2937", stroke: "#6b7280", color: "#e5e7eb" };
    if (st === "CANCELLED") return { text: "Cancelled", fill: "#1f2937", stroke: "#6b7280", color: "#e5e7eb" };
    return { text: "Idle", fill: "#1e293b", stroke: "#475569", color: "#cbd5e1" };
  }

  function escapeXml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderSvg(svgEl, layout, opts) {
    if (!svgEl || !layout) return;
    const o = opts || {};
    const previousPad = activeObstaclePad;
    if ((layout.mode || o.layoutMode) === "web") {
      lastWebZoom = o.zoom || lastWebZoom || 1;
      activeObstaclePad = webObstaclePad(lastWebZoom);
    }
    const catalog = o.catalog || {};
    const statuses = o.statuses || {};
    const selectedNodeId = o.selectedNodeId || null;
    const selectedParentId = o.selectedParentId || null;
    const activeNodeId = o.activeNodeId || null;
    const zoom = o.zoom || 1;
    const collapsed = o.collapsed || {};
    const byId = layout.byId || {};
    layout.nodes.forEach((item) => { byId[item.id] = item; });

    svgEl.setAttribute("viewBox", "0 0 " + layout.width + " " + layout.height);
    svgEl.style.width = Math.round(layout.width * zoom) + "px";
    svgEl.style.height = Math.round(layout.height * zoom) + "px";
    svgEl.style.maxWidth = "none";
    svgEl.style.background = "transparent";

    const defs =
      '<defs>' +
        '<marker id="arrow-idle" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">' +
          '<path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />' +
        '</marker>' +
        '<marker id="arrow-ok" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">' +
          '<path d="M 0 1 L 10 5 L 0 9 z" fill="#10b981" />' +
        '</marker>' +
        '<marker id="arrow-fail" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">' +
          '<path d="M 0 1 L 10 5 L 0 9 z" fill="#f43f5e" />' +
        '</marker>' +
      '</defs>';

    const edgeHtml = layout.edges
      .map((e) => {
        const childSt = statuses[e.toId] || "IDLE";
        const from = byId[e.fromId];
        const to = byId[e.toId];
        const parentNode = from && from.node;
        const failLabel = failPathLabel(parentNode, e.index);
        const port = failLabel || childSt === "FAILURE" ? "fail" : "success";
        const d = from && to ? edgePath(from, to, port, layout.mode || o.layoutMode || "web", layout.nodes, layout.edges, layout.orient, o.zoom) : e.d;
        const taken = childSt === "SUCCESS" || childSt === "FAILURE" || childSt === "RUNNING" || e.toId === activeNodeId;
        const modeName = layout.mode || o.layoutMode || "web";
        const stroke = port === "fail"
          ? "#f43f5e"
          : childSt === "SUCCESS" ? "#10b981" : childSt === "FAILURE" ? "#f43f5e" : childSt === "RUNNING" ? "#22d3ee" : "#34d399";
        const marker = port === "fail" || childSt === "FAILURE" ? "url(#arrow-fail)" : "url(#arrow-ok)";
        const dash = port === "fail" ? ' stroke-dasharray="6 4"' : "";
        let label = "";
        if (failLabel && from && to) {
          const lx = (from.x + from.w / 2 + to.x + to.w / 2) / 2;
          const ly = (from.y + from.h + to.y) / 2;
          label = '<text class="vc-edge-label" x="' + lx.toFixed(1) + '" y="' + (ly - 4).toFixed(1) + '" text-anchor="middle" fill="#fda4af" font-size="11" font-weight="700">' + failLabel + "</text>";
        }
        return (
          '<path class="vc-wire" data-from="' + e.fromId + '" data-to="' + e.toId + '" data-port="' + port + '" d="' + d + '" fill="none" stroke="' + stroke + '" stroke-width="' + (taken ? "2.6" : "2") + '"' + dash + ' marker-end="' + marker + '" />' + label
        );
      })
      .join("");

    const failTrunkHtml = "";

    const nodeHtml = layout.nodes
      .map((item) => {
        const n = item.node;
        const def = catalog[n.type] || { icon: "•", label: n.type, isControl: false };
        const acc = accentForNode(n, catalog);
        const st = statuses[n.id] || "IDLE";
        const pill = statusPill(st);
        const isSelected = n.id === selectedNodeId;
        const isTargetParent = def.isControl && n.id === selectedParentId;
        const title = def.label || n.type;
        const kind = item.isRoot ? "root" : def.isControl ? "branch" : "leaf";
        const borderCol = isSelected ? "#22d3ee" : isTargetParent ? "#a78bfa" : kind === "root" ? "#22d3ee" : kind === "branch" ? "#a78bfa" : "#334155";
        const radius = kind === "leaf" ? 18 : kind === "root" ? 16 : 8;
        return (
          '<g class="vc-node vc-node-' + kind + '" data-nid="' + n.id + '" data-isctrl="' + (def.isControl ? "1" : "0") + '" transform="translate(' + item.x.toFixed(1) + ',' + item.y.toFixed(1) + ')">' +
            '<circle class="vc-port vc-port-in" cx="' + (item.w / 2) + '" cy="0" r="5" fill="#0f172a" stroke="#94a3b8" stroke-width="1.6" />' +
            '<rect width="' + item.w + '" height="' + item.h + '" rx="' + radius + '" fill="' + acc.bg + '" stroke="' + borderCol + '" stroke-width="' + (isSelected || kind === "root" ? "2.4" : "1.5") + '" />' +
            '<rect x="0" y="0" width="6" height="' + item.h + '" rx="3" fill="' + (kind === "root" ? "#22d3ee" : kind === "branch" ? "#a78bfa" : acc.bar) + '" />' +
            ((item.badge || item.order)
              ? (item.badge
                ? '<g class="vc-order vc-if-badge"><rect x="8" y="10" width="' + (item.badge === "Then" || item.badge === "Else" ? 40 : 28) + '" height="20" rx="10" fill="#0f172a" stroke="#67e8f9" /><text x="' + (item.badge === "Then" || item.badge === "Else" ? 28 : 22) + '" y="24" text-anchor="middle" fill="#e0f2fe" font-size="12" font-weight="700">' + item.badge + "</text></g>"
                : '<g class="vc-order"><circle cx="24" cy="24" r="14" fill="#0f172a" stroke="#67e8f9" stroke-width="2" /><text x="24" y="29" text-anchor="middle" fill="#e0f2fe" font-size="16" font-weight="700">' + item.order + "</text></g>")
              : "") +
            titleLines((def.icon || "") + "  " + title, item.w, item.badge || item.order).map((line, lineIndex) =>
              '<text x="' + ((item.badge || item.order) ? 42 : 16) + '" y="' + (lineIndex ? 58 : 42) + '" fill="#f8fafc" font-size="14" font-weight="700">' + escapeXml(line) + "</text>"
            ).join("") +
            '<text x="16" y="' + (titleLines((def.icon || "") + "  " + title, item.w, item.badge || item.order).length > 1 ? 74 : 60) + '" fill="#94a3b8" font-size="11" font-weight="600">' + escapeXml(n.type) + (item.isRoot ? " · ROOT" : kind === "branch" ? " · BRANCH" : "") + '</text>' +
            (def.isControl
              ? '<text class="vc-expand" x="' + (item.w - 48) + '" y="' + (item.h - 28) + '" fill="#e6edf7" font-size="16" font-weight="700">' + (collapsed[n.id] ? "+" : "−") + "</text>"
              : "") +
            '<g class="vc-bug" data-bug="' + n.id + '" role="button" aria-label="Debug">' +
              '<title>Debug</title>' +
              '<circle cx="' + (item.w - 20) + '" cy="' + (item.h - 36) + '" r="10" fill="' + (n.breakpoint ? "#7f1d1d" : "#0f172a") + '" stroke="#94a3b8" />' +
              '<g transform="translate(' + (item.w - 27) + ',' + (item.h - 43) + ')" fill="none" stroke="#e2e8f0" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" pointer-events="none">' +
                '<ellipse cx="7" cy="8.4" rx="2.6" ry="3.5" />' +
                '<circle cx="7" cy="4.3" r="1.5" />' +
                '<path d="M5.8 3.2 L4.6 1.8 M8.2 3.2 L9.4 1.8" />' +
                '<path d="M4.4 6.6 L2.2 5.4 M9.6 6.6 L11.8 5.4" />' +
                '<path d="M4.3 8.4 H1.8 M9.7 8.4 H12.2" />' +
                '<path d="M4.5 10.4 L2.3 12.1 M9.5 10.4 L11.7 12.1" />' +
              '</g>' +
            '</g>' +
            '<g class="vc-pill">' +
              '<rect x="' + (item.w - 92) + '" y="8" width="84" height="22" rx="11" fill="' + pill.fill + '" stroke="' + pill.stroke + '" />' +
              '<text x="' + (item.w - 50) + '" y="23" text-anchor="middle" fill="' + pill.color + '" font-size="12" font-weight="700">' + pill.text + '</text>' +
            '</g>' +
            '<circle class="vc-port vc-port-success" cx="' + (item.w / 2) + '" cy="' + item.h + '" r="5" fill="#052e1c" stroke="#10b981" stroke-width="1.6" />' +
            '<text x="' + (item.w * 0.28) + '" y="' + (item.h - 10) + '" text-anchor="middle" fill="#6ee7b7" font-size="11" font-weight="700">SUCCESS</text>' +
            '<circle class="vc-port vc-port-fail" cx="' + (item.w * 0.78) + '" cy="' + item.h + '" r="5" fill="#3f1219" stroke="#f43f5e" stroke-width="1.6" />' +
            '<text x="' + (item.w * 0.72) + '" y="' + (item.h - 10) + '" text-anchor="middle" fill="#fda4af" font-size="11" font-weight="700">FAIL</text>' +
            (isTargetParent
              ? '<text x="' + (item.w / 2) + '" y="' + (item.h + 16) + '" text-anchor="middle" fill="#a5f3fc" font-size="12" font-weight="700">Add child here</text>'
              : "") +
          '</g>'
        );
      })
      .join("");

    svgEl.innerHTML = defs + edgeHtml + failTrunkHtml + nodeHtml;
    activeObstaclePad = previousPad;
  }

  function buildTutorialHtml(catalog) {
    const groups = [
      { key: "logic", title: "AND, OR, and IF" },
      { key: "plant", title: "Plant workflow" },
      { key: "control", title: "Control Flow Nodes" },
      { key: "navigation", title: "Navigation Nodes" },
      { key: "load", title: "Load & Sensor Nodes" },
      { key: "plc", title: "Conveyor PLC Handshake Nodes" },
      { key: "condition", title: "Condition / Variable Check Nodes" },
    ];

    const refCards = groups
      .map((g) => {
        const items = Object.values(catalog || {}).filter((n) => n.category === g.key);
        return (
          '<div class="tut-ref-group">' +
            '<h5>' + g.title + '</h5>' +
            '<div class="tut-ref-grid">' +
              items
                .map(
                  (n) =>
                    '<div class="tut-ref-card">' +
                      '<div class="tut-ref-name mono">' + escapeXml(n.icon + " " + n.label) + '</div>' +
                      '<div class="tut-ref-desc">' + escapeXml(n.desc) + '</div>' +
                      '<div class="tut-ref-rw mono"><span><strong>Reads:</strong> ' + escapeXml(n.reads || "—") + '</span><span><strong>Writes:</strong> ' + escapeXml(n.writes || "—") + '</span></div>' +
                    '</div>'
                )
                .join("") +
            '</div>' +
          '</div>'
        );
      })
      .join("");

    return (
      '<div class="tut-grid">' +
        '<div class="tut-card">' +
          '<h4>1. Behavior Tree Basics (How Ticks Flow)</h4>' +
          '<p>A Behavior Tree executes from <strong>top to bottom</strong>, and children run <strong>left to right</strong>. Every node returns either <code>SUCCESS</code> or <code>FAILURE</code>:</p>' +
          '<ul>' +
            '<li><strong>SEQUENCE (→):</strong> Runs every child in order. If <em>any</em> child fails, the sequence stops immediately.</li>' +
            '<li><strong>FALLBACK (?):</strong> Backup branch! Tries child 1; only if child 1 fails does it try child 2. Succeeds as soon as one child passes.</li>' +
            '<li><strong>RETRY (↻):</strong> Repeats its child up to <em>N</em> times until it succeeds.</li>' +
          '</ul>' +
          '<div class="tut-mini-example mono">' +
            '<span>Example (Coffee Bot):</span> SEQUENCE → [ CHECK_MUG → FALLBACK( BREW_ESPRESSO, USE_BACKUP_POD ) → POUR ]' +
          '</div>' +
        '</div>' +

        '<div class="tut-card">' +
          '<h4>2. The Blackboard (Robot Memory)</h4>' +
          '<p>Think of the <strong>Blackboard</strong> as the robot&apos;s live scratchpad. One possible bug is a load-record mismatch, when the <em>Physical Deck</em>, <em>Fleet Memory</em>, and <em>WMS Ledger</em> disagree:</p>' +
          '<table class="tut-table mono">' +
            '<tr><th>Key</th><th>What It Tracks</th></tr>' +
            '<tr><td>robotPos</td><td>Current station on the factory floor</td></tr>' +
            '<tr><td>deckOccupied</td><td>Physical photo-eye sensor (True (1) = pallet on deck)</td></tr>' +
            '<tr><td>scannedLpn</td><td>Pallet barcode/RFID tag read by the scanner</td></tr>' +
            '<tr><td>boundLoadId</td><td>Load ID stored in the robot&apos;s Fleet Controller</td></tr>' +
            '<tr><td>wmsLedgerLoadId</td><td>Load ID recorded in the warehouse WMS database</td></tr>' +
            '<tr><td>plcReady / plcAck</td><td>24V/PROFINET handshake signals from CONV-PLC</td></tr>' +
            '<tr><td>materialGroup</td><td>Part material category (Plastics, Metals, Electronics, etc.)</td></tr>' +
            '<tr><td>esdSensitive</td><td>Static-safe handling flag for sensitive electronic assemblies</td></tr>' +
          '</table>' +
        '</div>' +

        '<div class="tut-card">' +
          '<h4>4. The 5-Step AMR Debugging Method</h4>' +
          '<ol class="tut-steps">' +
            '<li><strong>Run &amp; spot the first red node:</strong> Always start at the earliest node that turns <code>FAILURE</code>.</li>' +
            '<li><strong>Inspect the Blackboard right before the crash:</strong> Look for unexpected <code>null</code> or <code>false</code> values.</li>' +
            '<li><strong>Identify which layer is out of sync:</strong> Physical deck vs. Fleet memory vs. WMS ledger vs. Conveyor PLC?</li>' +
            '<li><strong>Drop a Breakpoint (●) &amp; Step Next:</strong> Pause right before the failing node so you can see the exact state entering it.</li>' +
            '<li><strong>Change one thing &amp; re-run:</strong> Add, reorder, or remove one block at a time and verify the Checklist.</li>' +
          '</ol>' +
        '</div>' +

        '<div class="tut-card">' +
          '<h4>5. No-Spoilers Lab Briefings (Symptoms &amp; Goals)</h4>' +
          '<ul class="tut-briefings">' +
            '<li><strong>Level 1 (Missing load bind):</strong> <em>Symptom:</em> Drop rejected at outbound station. <em>Goal:</em> Bind the load record and deliver the pallet. This is one possible bug.</li>' +
            '<li><strong>Level 2 (Wrong Order):</strong> <em>Symptom:</em> Workflow fails early and memory clears unexpectedly. <em>Goal:</em> Clean up ordering and deliver to DROP-04 intact.</li>' +
            '<li><strong>Level 3 (Fault Recovery):</strong> <em>Symptom:</em> Mid-transit Wi-Fi glitch erases local memory. <em>Goal:</em> Restore digital asset identity before dropping.</li>' +
            '<li><strong>Level 4 (PLC Handshake):</strong> <em>Symptom:</em> Conveyor rejects release with handshake error. <em>Goal:</em> Complete full electrical interlock handshake cleanly.</li>' +
            '<li><strong>Level 5 (Sandbox):</strong> <em>Symptom:</em> Blank canvas! <em>Goal:</em> Design a complete pick-to-drop or PLC workflow from scratch.</li>' +
            '<li><strong>Level 6 (Material Routing):</strong> <em>Symptom:</em> Every part drops at DROP-04 regardless of material. <em>Goal:</em> Branch by material so Plastics route to BUF-02 and Metals route to DROP-04.</li>' +
            '<li><strong>Level 7 (ESD Handling):</strong> <em>Symptom:</em> Static-sensitive part drops without ESD verification or digital binding. <em>Goal:</em> Verify ESD handling and complete a clean, tracked delivery.</li>' +
            '<li><strong>Level 8 (Multi-Bin QPC):</strong> <em>Symptom:</em> 3-bin Plastics order fails at CONV-PLC without material verification or interlock steps. <em>Goal:</em> Confirm material and complete the full conveyor handoff cleanly.</li>' +
          '</ul>' +
        '</div>' +
      '</div>' +
      '<div class="tut-card tut-ref-wrap">' +
        '<h4>3. Node Reference Cards (Reads &amp; Writes)</h4>' +
        refCards +
      '</div>'
    );
  }

  function pathSamples(d) {
    const tokens = String(d || "").match(/[MLQ]|-?\d+(?:\.\d+)?/g) || [];
    const points = [];
    let i = 0;
    let cx = 0;
    let cy = 0;
    while (i < tokens.length) {
      const cmd = tokens[i++];
      if (cmd === "M" || cmd === "L") {
        cx = Number(tokens[i++]);
        cy = Number(tokens[i++]);
        points.push({ x: cx, y: cy });
      } else if (cmd === "Q") {
        const x1 = Number(tokens[i++]);
        const y1 = Number(tokens[i++]);
        const x2 = Number(tokens[i++]);
        const y2 = Number(tokens[i++]);
        for (let s = 1; s <= 48; s++) {
          const t = s / 48;
          const u = 1 - t;
          points.push({
            x: u * u * cx + 2 * u * t * x1 + t * t * x2,
            y: u * u * cy + 2 * u * t * y1 + t * t * y2,
          });
        }
        cx = x2;
        cy = y2;
      }
    }
    return points;
  }

  function segmentHitsRect(a, b, card) {
    const left = card.x;
    const right = card.x + card.w;
    const top = card.y;
    const bottom = card.y + card.h;
    const inside = (p) => p.x > left && p.x < right && p.y > top && p.y < bottom;
    if (inside(a) || inside(b)) return true;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    let t0 = 0;
    let t1 = 1;
    const clip = (p, q) => {
      if (p === 0) return q >= 0;
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
      return true;
    };
    if (!clip(-dx, a.x - left)) return false;
    if (!clip(dx, right - a.x)) return false;
    if (!clip(-dy, a.y - top)) return false;
    if (!clip(dy, bottom - a.y)) return false;
    return t0 < t1 && t1 > 0 && t0 < 1;
  }

  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function checkLayout(layout) {
    const errors = [];
    const nodes = (layout && layout.nodes) || [];
    const edges = (layout && layout.edges) || [];
    const byId = (layout && layout.byId) || {};
    nodes.forEach((item) => { byId[item.id] = item; });
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        if (rectsOverlap(nodes[i], nodes[j])) errors.push("overlap " + nodes[i].id + " " + nodes[j].id);
      }
    }
    const downward = layout && (layout.mode === "workflow" || (layout.mode === "bracket" && layout.orient === "down"));
    edges.forEach((edge) => {
      const parent = byId[edge.fromId];
      const child = byId[edge.toId];
      if (!parent || !child) {
        errors.push("missing edge end " + edge.fromId);
        return;
      }
      if (downward && !(child.y > parent.y)) {
        errors.push("child not below parent " + parent.id + " -> " + child.id);
      }
      const samples = pathSamples(edge.d);
      for (let s = 0; s < samples.length - 1; s++) {
        const a = samples[s];
        const b = samples[s + 1];
        nodes.forEach((card) => {
          if (card.id === edge.fromId || card.id === edge.toId) return;
          if (pathHitsObstacles([a, b], [card])) {
            errors.push("edge through card " + edge.fromId + " -> " + edge.toId + " hits " + card.id);
          }
        });
      }
    });
    return errors;
  }

  function canvasSizeForWidth(width) {
    if (width <= 390) return { w: 322, h: 504 };
    if (width <= 430) return { w: 346, h: 700 };
    if (width <= 1440) return { w: 511, h: 678 };
    return { w: 536, h: 860 };
  }

  function usableView(viewW, viewH, inset) {
    const pad = inset || {};
    return {
      w: Math.max(80, viewW - (pad.w || 0)),
      h: Math.max(80, viewH - (pad.h || 0)),
    };
  }

  function fitZoom(layout, viewW, viewH, inset) {
    const view = usableView(viewW, viewH, inset);
    const width = Math.max(1, (layout && layout.width) || 1);
    const height = Math.max(1, (layout && layout.height) || 1);
    const fit = Math.min(view.w / width, view.h / height);
    return Math.min(1, fit);
  }

  function contentBounds(layout, viewW, viewH, zoom) {
    const z = zoom || 1;
    const nodes = (layout && layout.nodes) || [];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    nodes.forEach((item) => {
      minX = Math.min(minX, item.x);
      minY = Math.min(minY, item.y);
      maxX = Math.max(maxX, item.x + item.w);
      maxY = Math.max(maxY, item.y + item.h);
    });
    if (!Number.isFinite(minX)) {
      minX = 0;
      minY = 0;
      maxX = 320;
      maxY = 220;
    }
    const padX = Math.max(viewW || 320, 320);
    const padY = Math.max(viewH || 320, 320);
    return {
      minX: minX,
      minY: minY,
      maxX: maxX,
      maxY: maxY,
      padX: padX,
      padY: padY,
      width: Math.ceil((maxX - minX) * z + padX * 2),
      height: Math.ceil((maxY - minY) * z + padY * 2),
      offsetX: padX - minX * z,
      offsetY: padY - minY * z,
    };
  }

  function gridPattern(zoom, panX, panY) {
    const spacing = 22 * (zoom || 1);
    const mod = (value) => {
      const span = spacing || 1;
      return ((-value % span) + span) % span;
    };
    return {
      spacing: spacing,
      offsetX: mod(panX || 0),
      offsetY: mod(panY || 0),
      coversViewport: true,
    };
  }

  function readabilityFloor(phone) {
    if (phone) return 0.5;
    return 0.6;
  }

  function treeOrigin(layout) {
    const nodes = (layout && layout.nodes) || [];
    let minX = Infinity;
    let minY = Infinity;
    nodes.forEach((item) => {
      minX = Math.min(minX, item.x);
      minY = Math.min(minY, item.y);
    });
    if (!Number.isFinite(minX)) minX = 0;
    if (!Number.isFinite(minY)) minY = 0;
    return { x: minX, y: minY };
  }

  function autoFitPolicy(layout, viewW, viewH, phone, inset) {
    const fit = fitZoom(layout, viewW, viewH, inset);
    const floor = readabilityFloor(phone);
    const fitAll = fit + 1e-6 >= floor;
    const zoom = Math.max(floor, fitAll ? fit : floor);
    const root = layout && layout.nodes && layout.nodes[0];
    const origin = treeOrigin(layout);
    const pad = 24;
    let scrollLeft = Math.max(0, origin.x * zoom - pad);
    let scrollTop = Math.max(0, origin.y * zoom - pad);
    if (root && !fitAll) {
      scrollLeft = Math.max(0, (root.x + root.w / 2) * zoom - viewW / 2);
      scrollTop = Math.max(0, (root.y + root.h / 2) * zoom - viewH / 2);
    } else if (fitAll) {
      scrollLeft = 0;
      scrollTop = 0;
    }
    return { zoom: zoom, fitAll: fitAll, scrollLeft: scrollLeft, scrollTop: scrollTop, floor: floor };
  }

  function cardClearOfInset(item, viewW, viewH, zoom, scrollLeft, scrollTop, inset) {
    if (!item) return false;
    if (cardsInsideView({ nodes: [item] }, viewW, viewH, zoom, scrollLeft, scrollTop).length) return false;
    if (!inset || (!inset.w && !inset.h)) return true;
    const box = renderedCardRect(item);
    const left = box.x * zoom - (scrollLeft || 0);
    const top = box.y * zoom - (scrollTop || 0);
    const right = left + box.w * zoom;
    const bottom = top + box.h * zoom;
    const insetLeft = viewW - (inset.w || 0);
    const insetTop = viewH - (inset.h || 0);
    return !(left < viewW && right > insetLeft && top < viewH && bottom > insetTop);
  }

  function firstChildNode(layout) {
    const root = layout && layout.nodes && layout.nodes[0];
    if (!root) return null;
    const edge = ((layout && layout.edges) || []).find((item) => item.fromId === root.id);
    if (!edge) return null;
    return ((layout && layout.nodes) || []).find((item) => item.id === edge.toId) || null;
  }

  function cardsInsideView(layout, viewW, viewH, zoom, scrollLeft, scrollTop) {
    const scale = zoom == null ? fitZoom(layout, viewW, viewH) : zoom;
    const left0 = scrollLeft || 0;
    const top0 = scrollTop || 0;
    const errors = [];
    ((layout && layout.nodes) || []).forEach((item) => {
      const box = renderedCardRect(item);
      if (box.x * scale - left0 < -0.5 || box.y * scale - top0 < -0.5) errors.push(item.id + " clipped before origin");
      if ((box.x + box.w) * scale - left0 > viewW + 0.5) errors.push(item.id + " clipped on the right");
      if ((box.y + box.h) * scale - top0 > viewH + 0.5) errors.push(item.id + " clipped on the bottom");
    });
    return errors;
  }

  function rootFullyVisible(layout, viewW, viewH, zoom, scrollLeft, scrollTop) {
    const root = layout && layout.nodes && layout.nodes[0];
    if (!root) return false;
    return cardsInsideView({ nodes: [root] }, viewW, viewH, zoom, scrollLeft, scrollTop).length === 0;
  }

  function reproTree(WF) {
    const tree = WF.createBlankTree();
    const and = WF.addChildNode(tree, tree.id, "AND");
    WF.addChildNode(tree, and.id, "HAS_LOAD");
    const or = WF.addChildNode(tree, and.id, "OR");
    WF.addChildNode(tree, or.id, "ID_MATCH");
    const iff = WF.addChildNode(tree, tree.id, "IF");
    WF.addChildNode(tree, iff.id, "LOAD_AT_LINESIDE");
    WF.addChildNode(tree, iff.id, "UPDATE_PICK");
    return tree;
  }

  function selfCheck() {
    const WF = require("./workflows.js");
    const cases = WF.LABS.map((lab) => ({ name: lab.id, tree: lab.buildStarterTree() }));
    cases.push({ name: "repro", tree: reproTree(WF) });
    const TP = require("./tree-python.js");
    cases.push({ name: "lab9-reference", tree: TP.referenceLab9() });
    cases.push({ name: "lab9-plant", tree: TP.referenceLab9() });
    const modes = [
      { mode: "workflow", orient: "right" },
      { mode: "web", orient: "right" },
      { mode: "bracket", orient: "right" },
      { mode: "bracket", orient: "down" },
    ];
    const failures = [];
    cases.forEach((item) => {
      modes.forEach((spec) => {
        const layout = computeLayout(item.tree, {}, {}, spec.mode, { orient: spec.orient, catalog: WF.NODE_CATALOG });
        const errors = checkLayout(layout);
        if (errors.length) failures.push(item.name + " " + spec.mode + "/" + spec.orient + ": " + errors.slice(0, 4).join("; "));
      });
    });
    const idless = { type: "SEQUENCE", children: [{ type: "START" }, { type: "AND", children: [{ type: "HAS_LOAD" }, { type: "ID_MATCH" }] }] };
    try {
      const layout = computeLayout(idless, {}, {}, "workflow", { catalog: WF.NODE_CATALOG });
      const errors = checkLayout(layout);
      if (!idless.id || !idless.children[0].id || !idless.children[1].children[0].id) errors.push("id-less node was not given an id");
      if (errors.length) failures.push("idless: " + errors.slice(0, 4).join("; "));
    } catch (err) {
      failures.push("idless: " + err.message);
    }
    function idsOf(node, out) {
      if (!node) return out;
      out.push(node.id);
      (node.children || []).forEach((child) => idsOf(child, out));
      return out;
    }
    const mixed = { id: "n_0_0", type: "SEQUENCE", children: [{ type: "START" }] };
    const mixedOnce = WF.cloneTree(mixed);
    const mixedTwice = WF.cloneTree(mixed);
    const mixedIds = idsOf(mixedOnce, []);
    if (new Set(mixedIds).size !== mixedIds.length) failures.push("clone ids are not unique");
    if (idsOf(mixedTwice, []).join(",") !== mixedIds.join(",")) failures.push("clone ids changed on re-import");
    const bare = { type: "SEQUENCE", children: [{ type: "START" }, { type: "TRACK_LOAD" }] };
    const bareOnce = idsOf(WF.cloneTree(bare), []).join(",");
    const bareTwice = idsOf(WF.cloneTree(bare), []).join(",");
    if (bareOnce !== bareTwice) failures.push("id-less clone ids changed on re-import");
    const leadTree = WF.cloneTree({ id: "n_2", type: "SEQUENCE", children: [{ type: "START" }] });
    const leadAdded = WF.addChildNode(leadTree, leadTree.id, "TRACK_LOAD");
    const leadIds = idsOf(leadTree, []);
    if (!leadAdded || new Set(leadIds).size !== leadIds.length) failures.push("palette add after n_2 import reused an id");
    if (leadIds.join(",") === "n_2,n_0_0,n_2") failures.push("palette add after n_2 import reused an id");
    const marker = WF.makeNode("START");
    const nextSeq = Number(String(marker.id).replace(/^n_/, "")) + 1;
    const collideTree = WF.cloneTree({ id: "n_" + nextSeq, type: "SEQUENCE", children: [{ type: "START" }] });
    const collideAdded = WF.addChildNode(collideTree, collideTree.id, "TRACK_LOAD");
    const collideIds = idsOf(collideTree, []);
    if (!collideAdded || new Set(collideIds).size !== collideIds.length) failures.push("palette add reused an id already in the tree");
    function paintDup(node) {
      node.id = "dup";
      (node.children || []).forEach(paintDup);
    }
    const level1 = WF.cloneTree(WF.LABS[0].buildStarterTree());
    paintDup(level1);
    const dupOnce = WF.cloneTree(level1);
    const dupTwice = WF.cloneTree(level1);
    const dupIds = idsOf(dupOnce, []);
    if (dupIds.length < 5) failures.push("level 1 duplicate import lost nodes");
    if (new Set(dupIds).size !== dupIds.length) failures.push("duplicate import ids survived");
    if (idsOf(dupTwice, []).join(",") !== dupIds.join(",")) failures.push("duplicate import ids changed on re-import");
    const dupLayout = computeLayout(dupOnce, {}, {}, "workflow", { catalog: WF.NODE_CATALOG });
    if (checkLayout(dupLayout).length) failures.push("duplicate import layout stacked cards");
    const mixedDup = WF.cloneTree({ id: "n_13", type: "SEQUENCE", children: [{ id: "n_13", type: "START" }] });
    const mixedDupIds = idsOf(mixedDup, []);
    if (new Set(mixedDupIds).size !== mixedDupIds.length) failures.push("mixed duplicate ids survived");
    if (mixedDupIds[0] !== "n_13") failures.push("first duplicate id was not kept");
    const mixedDupAgain = idsOf(WF.cloneTree({ id: "n_13", type: "SEQUENCE", children: [{ id: "n_13", type: "START" }] }), []);
    if (mixedDupAgain.join(",") !== mixedDupIds.join(",")) failures.push("mixed duplicate ids changed on re-import");
    const fitCases = cases.concat([{ name: "lab9-nested", tree: TP.referenceLab9() }]);
    const fitModes = [
      { mode: "workflow", orient: "right" },
      { mode: "web", orient: "right" },
      { mode: "bracket", orient: "right" },
    ];
    [390, 430, 1440, 1920].forEach((width) => {
      const view = canvasSizeForWidth(width);
      const phone = width <= 900;
      fitCases.forEach((item) => {
        fitModes.forEach((spec) => {
          const orient = phone && spec.mode === "bracket" ? "down" : spec.orient;
          const layout = computeLayout(item.tree, {}, {}, spec.mode, { orient: orient, catalog: WF.NODE_CATALOG });
          const inset = phone ? { w: 0, h: 0 } : { w: 160, h: 108 };
          const fitPolicy = autoFitPolicy(layout, view.w, view.h, phone, inset);
          const fitViewZoom = fitPolicy.zoom;
          if (fitViewZoom + 1e-6 < fitPolicy.floor) {
            failures.push("Fit View " + item.name + " " + spec.mode + " @" + width + " zoom " + fitViewZoom + " below floor");
          }
          const fitClipped = cardsInsideView(layout, view.w, view.h, fitViewZoom, fitPolicy.scrollLeft, fitPolicy.scrollTop);
          if (fitPolicy.fitAll && fitClipped.length) failures.push("Fit View " + item.name + " " + spec.mode + " @" + width + ": " + fitClipped.slice(0, 3).join("; "));
          const auto = autoFitPolicy(layout, view.w, view.h, phone, inset);
          if (auto.zoom + 1e-6 < auto.floor) {
            failures.push("auto-fit " + item.name + " " + spec.mode + " @" + width + " zoom " + auto.zoom);
          }
          if (!rootFullyVisible(layout, view.w, view.h, auto.zoom, auto.scrollLeft, auto.scrollTop)) {
            failures.push("auto-fit root hidden " + item.name + " " + spec.mode + " @" + width);
          }
          const first = firstChildNode(layout);
          if (auto.fitAll && first && !cardClearOfInset(first, view.w, view.h, auto.zoom, auto.scrollLeft, auto.scrollTop, { w: 0, h: 0 })) {
            failures.push("auto-fit first child hidden " + item.name + " " + spec.mode + " @" + width);
          }
        });
      });
    });
    const root = WF.makeNode("SEQUENCE", {}, [
      WF.makeNode("OR", {}, []),
      WF.makeNode("HAS_LOAD"),
    ]);
    const orId = root.children[0].id;
    const leafId = root.children[1].id;
    if (!WF.reparentNode(root, leafId, orId)) failures.push("reparent onto composite failed");
    if (root.children.length !== 1 || root.children[0].children[0].id !== leafId) failures.push("reparent did not keep the subtree");
    const leafTarget = WF.makeNode("SEQUENCE", {}, [WF.makeNode("HAS_LOAD"), WF.makeNode("TRACK_LOAD")]);
    if (WF.reparentNode(leafTarget, leafTarget.children[1].id, leafTarget.children[0].id)) failures.push("reparent onto a leaf succeeded");
    const cycle = WF.makeNode("SEQUENCE", {}, [WF.makeNode("OR", {}, [WF.makeNode("AND", {}, [])])]);
    if (WF.reparentNode(cycle, cycle.children[0].id, cycle.children[0].children[0].id)) failures.push("reparent cycle succeeded");
    if (cycle.children[0].children[0].type !== "AND") failures.push("cycle reject did not preserve the subtree");
    const appSrc = require("fs").readFileSync(require("path").join(__dirname, "app.js"), "utf8");
    if (appSrc.indexOf("id === movingId") === -1 || appSrc.indexOf("subtreeIds(WF.findNode(sim.wfLab.tree, movingId)") !== -1) {
      failures.push("drop hit-test still skips the dragged subtree");
    }
    if (appSrc.indexOf("drop-invalid") === -1 || appSrc.indexOf("Can't move a card into its own subtree.") === -1) {
      failures.push("cycle drop does not highlight or explain the rejection");
    }
    if (appSrc.indexOf("item.x = origX") === -1 || appSrc.indexOf("item.y = origY") === -1) {
      failures.push("cycle drop does not snap the card back");
    }
    if (appSrc.indexOf("new AbortController()") === -1 || appSrc.indexOf("pointercancel") === -1 || appSrc.indexOf("lostpointercapture") === -1) {
      failures.push("minimap drag does not abort on cancel");
    }
    function branch(type, depth) {
      const node = WF.makeNode(type, {}, []);
      if (!Array.isArray(node.children)) node.children = [];
      if (depth <= 0) return node;
      for (let i = 0; i < 3; i++) node.children.push(branch(i === 1 ? "MOVE_TO" : "SEQUENCE", depth - 1));
      return node;
    }
    const tidy = computeLayout(branch("SEQUENCE", 2), {}, {}, "workflow", { catalog: WF.NODE_CATALOG });
    const tidyErrors = checkLayout(tidy);
    if (tidyErrors.length) failures.push("tidy 3-level: " + tidyErrors.slice(0, 4).join("; "));
    tidy.nodes.forEach((parent) => {
      const kids = tidy.edges.filter((edge) => edge.fromId === parent.id).map((edge) => tidy.byId[edge.toId]).filter(Boolean);
      if (!kids.length) return;
      function descBounds(id) {
        const card = tidy.byId[id];
        let left = card.x;
        let right = card.x + card.w;
        tidy.edges.filter((edge) => edge.fromId === id).forEach((edge) => {
          const bounds = descBounds(edge.toId);
          left = Math.min(left, bounds.left);
          right = Math.max(right, bounds.right);
        });
        return { left: left, right: right };
      }
      const centers = kids.map((child) => child.x + child.w / 2);
      const mid = (Math.min.apply(null, centers) + Math.max.apply(null, centers)) / 2;
      if (Math.abs(parent.x + parent.w / 2 - mid) > 2) failures.push("parent not centered " + parent.id);
      kids.forEach((child) => {
        if (child.y < parent.y + parent.h + 56 - 0.5) failures.push("row gap under " + parent.id);
      });
      for (let i = 1; i < kids.length; i++) {
        if (Math.abs(kids[i].y - kids[i - 1].y) > 1) continue;
        if (kids[i].x < kids[i - 1].x + kids[i - 1].w + 24 - 0.5) failures.push("sibling gap under " + parent.id);
      }
    });
    const bracket = computeLayout(branch("SEQUENCE", 2), {}, {}, "bracket", { orient: "right", catalog: WF.NODE_CATALOG });
    if (checkLayout(bracket).length) failures.push("bracket tidy overlaps");
    const bounds = contentBounds(tidy, 800, 600, 1);
    tidy.nodes.forEach((item) => {
      const left = bounds.offsetX + item.x;
      const top = bounds.offsetY + item.y;
      if (left < bounds.padX - 0.5 || top < bounds.padY - 0.5) failures.push("bounds missing padding before " + item.id);
      if (left + item.w > bounds.width - bounds.padX + 0.5 || top + item.h > bounds.height - bounds.padY + 0.5) {
        failures.push("bounds missing padding after " + item.id);
      }
    });
    if (bounds.padX < 800 || bounds.padY < 600) failures.push("content padding is smaller than the viewport");
    [[1, 0, 0], [0.6, 140, 90], [1.2, -40, 220]].forEach((sample) => {
      const grid = gridPattern(sample[0], sample[1], sample[2]);
      if (!(grid.spacing > 0) || !grid.coversViewport) failures.push("grid does not cover the viewport");
      if (Math.abs(grid.spacing - 22 * sample[0]) > 0.01) failures.push("grid spacing did not follow zoom");
    });
    const floored = autoFitPolicy(tidy, 511, 678, false, { w: 160, h: 108 });
    if (floored.zoom + 1e-6 < floored.floor) failures.push("desktop fit dropped below its floor");
    const phoneFit = autoFitPolicy(tidy, 322, 504, true, { w: 0, h: 0 });
    if (phoneFit.zoom + 1e-6 < 0.5) failures.push("phone fit dropped below 50%");
    const sixKids = [];
    for (let i = 0; i < 6; i++) sixKids.push(WF.makeNode("SEQUENCE", {}, [WF.makeNode("MOVE_TO"), WF.makeNode("HAS_LOAD")]));
    const sixWide = computeLayout(WF.makeNode("SEQUENCE", {}, sixKids), {}, {}, "workflow", { catalog: WF.NODE_CATALOG, viewW: 511 });
    const sixFit = autoFitPolicy(sixWide, 511, 678, false, { w: 160, h: 108 });
    if (sixFit.zoom + 1e-6 < 0.6) failures.push("wide workflow fit dropped below 60%");
    if (readabilityFloor(false) !== 0.6 || readabilityFloor(true) !== 0.5) failures.push("fit floor is not 60% desktop and 50% phone");
    tidy.edges.forEach((edge) => {
      const parent = tidy.byId[edge.fromId];
      const child = tidy.byId[edge.toId];
      const expect = "M " + (parent.x + parent.w / 2).toFixed(1) + " " + (parent.y + parent.h).toFixed(1) + " L " + (child.x + child.w / 2).toFixed(1) + " " + child.y.toFixed(1);
      if (edge.d !== expect) failures.push("workflow edge is not a straight center line " + edge.fromId);
    });
    const webTree = branch("SEQUENCE", 2);
    const webA = computeLayout(webTree, {}, {}, "web", { catalog: WF.NODE_CATALOG });
    const webB = computeLayout(webTree, {}, {}, "web", { catalog: WF.NODE_CATALOG });
    if (checkLayout(webA).length) failures.push("spider web overlaps or crosses cards: " + checkLayout(webA).slice(0, 3).join("; "));
    for (let i = 0; i < webA.nodes.length; i++) {
      for (let j = i + 1; j < webA.nodes.length; j++) {
        const a = webA.nodes[i];
        const b = webA.nodes[j];
        const gapX = Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w));
        const gapY = Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h));
        if (gapX < 16 && gapY < 16 && !(gapX === 0 && gapY === 0)) {
          // separated on at least one axis by 16, or not overlapping
        }
        const separated = a.x + a.w + 16 <= b.x || b.x + b.w + 16 <= a.x || a.y + a.h + 16 <= b.y || b.y + b.h + 16 <= a.y;
        if (!separated) failures.push("spider gap under 16px " + a.id + " " + b.id);
      }
    }
    const posA = webA.nodes.map((item) => item.id + ":" + item.x.toFixed(2) + "," + item.y.toFixed(2)).join("|");
    const posB = webB.nodes.map((item) => item.id + ":" + item.x.toFixed(2) + "," + item.y.toFixed(2)).join("|");
    if (posA !== posB) failures.push("spider layout is not deterministic");
    if (appSrc.indexOf('return "web";') === -1) failures.push("default layout is not spider web when the pref is unset");
    webA.nodes.forEach((a, i) => {
      webA.nodes.slice(i + 1).forEach((b) => {
        const ca = collisionBox(a);
        const cb = collisionBox(b);
        if (ca.x < cb.x + cb.w && ca.x + ca.w > cb.x && ca.y < cb.y + cb.h && ca.y + ca.h > cb.y) {
          failures.push("spider collision box overlap " + a.id + " " + b.id);
        }
      });
    });
    const webSeed2 = computeLayout(webTree, {}, {}, "web", { catalog: WF.NODE_CATALOG, seed: 2 });
    const webSeed2b = computeLayout(webTree, {}, {}, "web", { catalog: WF.NODE_CATALOG, seed: 2 });
    const pos2 = webSeed2.nodes.map((item) => item.x.toFixed(2) + "," + item.y.toFixed(2)).join("|");
    const pos2b = webSeed2b.nodes.map((item) => item.x.toFixed(2) + "," + item.y.toFixed(2)).join("|");
    if (pos2 !== pos2b) failures.push("shake seed is not deterministic");
    if (pos2 === posA) failures.push("shake seed did not change the web");
    const seqEdge = edgeStyle({ type: "SEQUENCE" }, 0, "IDLE");
    const elseEdge = edgeStyle({ type: "IF" }, 2, "IDLE");
    const failEdge = edgeStyle({ type: "FALLBACK" }, 1, "IDLE");
    if (seqEdge.dash || seqEdge.stroke !== "#10b981") failures.push("normal edge is not solid green");
    if (!elseEdge.dash || elseEdge.label !== "Else" || !failEdge.dash || failEdge.label !== "FAIL") failures.push("fail edge style does not match the edge type");
    const wide = WF.makeNode("SEQUENCE", {}, []);
    if (!Array.isArray(wide.children)) wide.children = [];
    for (let i = 0; i < 6; i++) wide.children.push(WF.makeNode("MOVE_TO"));
    const wrapped = computeLayout(wide, {}, {}, "workflow", { catalog: WF.NODE_CATALOG, viewW: 520 });
    const wrapYs = wrapped.nodes.filter((item) => !item.isRoot).map((item) => Math.round(item.y));
    if (new Set(wrapYs).size !== 1) failures.push("workflow siblings wrapped onto more than one row");
    function workflowEdgeHits(layout) {
      const hits = [];
      layout.edges.forEach((edge) => {
        const samples = pathSamples(edge.d);
        for (let s = 0; s < samples.length - 1; s++) {
          layout.nodes.forEach((card) => {
            if (card.id === edge.fromId || card.id === edge.toId) return;
            if (segmentEntersCard(samples[s], samples[s + 1], card)) hits.push(edge.fromId + " hits " + card.id);
          });
        }
      });
      return hits;
    }
    const wrappedHits = workflowEdgeHits(wrapped);
    if (wrappedHits.length) failures.push("wrapped workflow edge crosses a card: " + wrappedHits[0]);
    const nest = WF.makeNode("SEQUENCE", {}, []);
    if (!Array.isArray(nest.children)) nest.children = [];
    for (let i = 0; i < 6; i++) {
      const child = WF.makeNode("SEQUENCE", {}, []);
      if (!Array.isArray(child.children)) child.children = [];
      child.children.push(WF.makeNode("MOVE_TO"));
      nest.children.push(child);
    }
    const nestedWrap = computeLayout(nest, {}, {}, "workflow", { catalog: WF.NODE_CATALOG, viewW: 520 });
    const nestedHits = workflowEdgeHits(nestedWrap);
    if (nestedHits.length) failures.push("nested wrapped edge crosses a card: " + nestedHits[0]);
    const lab2 = WF.LABS.find((lab) => lab.id === "lab2");
    if (lab2) {
      const lab2Layout = computeLayout(lab2.buildStarterTree(), {}, {}, "workflow", { catalog: WF.NODE_CATALOG, viewW: 520 });
      const lab2Hits = workflowEdgeHits(lab2Layout);
      if (lab2Hits.length) failures.push("lab2 workflow edge crosses a card: " + lab2Hits[0]);
    }
    function stressTree(target, salt) {
      const root = WF.makeNode("SEQUENCE", {}, []);
      let count = 1;
      let n = 0;
      while (count < target) {
        const parent = WF.makeNode("SEQUENCE", {}, []);
        root.children.push(parent);
        count += 1;
        const leaves = 2 + ((salt + n) % 4);
        for (let i = 0; i < leaves && count < target; i++) {
          parent.children.push(WF.makeNode(i % 2 ? "HAS_LOAD" : "MOVE_TO"));
          count += 1;
        }
        n += 1;
      }
      return root;
    }
    [40, 56].forEach((size) => {
      const seeds = [];
      for (let seed = 1; seed <= 40; seed++) seeds.push(seed);
      seeds.forEach((seed) => {
        const tree = stressTree(size, seed);
        const webStress = computeLayout(tree, {}, {}, "web", { catalog: WF.NODE_CATALOG, seed: seed });
        const webHits = checkLayout(webStress);
        if (webHits.length) failures.push(size + "-node spider seed " + seed + ": " + webHits[0]);
        const flowStress = computeLayout(tree, {}, {}, "workflow", { catalog: WF.NODE_CATALOG, viewW: 640, seed: seed });
        const flowHits = checkLayout(flowStress);
        if (flowHits.length) failures.push(size + "-node workflow seed " + seed + ": " + flowHits[0]);
        const depthY = {};
        flowStress.nodes.forEach((node) => {
          if (depthY[node.depth] == null) depthY[node.depth] = Math.round(node.y);
          else if (depthY[node.depth] !== Math.round(node.y)) failures.push(size + "-node workflow seed " + seed + " mixed y at depth " + node.depth);
        });
        flowStress.nodes.forEach((parent) => {
          const kids = flowStress.edges.filter((edge) => edge.fromId === parent.id).map((edge) => flowStress.byId[edge.toId]);
          if (!kids.length) return;
          const mid = (kids[0].x + kids[0].w / 2 + kids[kids.length - 1].x + kids[kids.length - 1].w / 2) / 2;
          if (Math.abs(parent.x + parent.w / 2 - mid) > 2) failures.push(size + "-node workflow seed " + seed + " parent off-center " + parent.id);
        });
        const flowCardHits = renderedCardHits(flowStress);
        if (flowCardHits.length) failures.push(size + "-node workflow seed " + seed + " edge hits card: " + flowCardHits[0]);
      });
    });
    const wrapKids = [];
    for (let i = 0; i < 8; i++) wrapKids.push(WF.makeNode("SEQUENCE", {}, [WF.makeNode("MOVE_TO"), WF.makeNode("HAS_LOAD")]));
    const wrappedEight = computeLayout(WF.makeNode("SEQUENCE", {}, wrapKids), {}, {}, "workflow", { catalog: WF.NODE_CATALOG, viewW: 640 });
    const wrapRoot = wrappedEight.nodes[0];
    const wrapKidsPlaced = wrappedEight.edges.filter((edge) => edge.fromId === wrapRoot.id).map((edge) => wrappedEight.byId[edge.toId]);
    let wrapLeft = Infinity;
    let wrapRight = -Infinity;
    wrappedEight.nodes.forEach((card) => {
      if (card.id === wrapRoot.id) return;
      wrapLeft = Math.min(wrapLeft, card.x);
      wrapRight = Math.max(wrapRight, card.x + card.w);
    });
    const wrapCenters = wrapKidsPlaced.map((child) => child.x + child.w / 2);
    const wrapMid = (Math.min.apply(null, wrapCenters) + Math.max.apply(null, wrapCenters)) / 2;
    if (Math.abs(wrapRoot.x + wrapRoot.w / 2 - wrapMid) > 2) failures.push("wrapped 8-child parent is off-center");
    if (checkLayout(wrappedEight).length) failures.push("wrapped 8-child workflow edge hits a card");
    function qaTree() {
      const wide = [];
      for (let i = 0; i < 8; i++) {
        if (i % 2 === 0) {
          wide.push(WF.makeNode("SEQUENCE", {}, [
            WF.makeNode("MOVE_TO"),
            WF.makeNode("HAS_LOAD"),
            WF.makeNode("SEQUENCE", {}, [WF.makeNode("MOVE_TO"), WF.makeNode("HAS_LOAD")]),
          ]));
        } else {
          wide.push(WF.makeNode("FALLBACK", {}, [WF.makeNode("MOVE_TO"), WF.makeNode("HAS_LOAD")]));
        }
      }
      const deep = WF.makeNode("SEQUENCE", {}, [
        WF.makeNode("SEQUENCE", {}, [
          WF.makeNode("SEQUENCE", {}, [WF.makeNode("MOVE_TO"), WF.makeNode("HAS_LOAD")]),
          WF.makeNode("MOVE_TO"),
        ]),
        WF.makeNode("SEQUENCE", {}, wide),
      ]);
      let count = 0;
      (function walk(node) {
        count += 1;
        (node.children || []).forEach(walk);
      })(deep);
      while (count < 56) {
        deep.children.push(WF.makeNode("MOVE_TO"));
        count += 1;
      }
      return deep;
    }
    function spanCenter(layout, id) {
      const card = layout.byId[id];
      let left = card.x;
      let right = card.x + card.w;
      layout.edges.filter((edge) => edge.fromId === id).forEach((edge) => {
        const bounds = spanCenter(layout, edge.toId);
        left = Math.min(left, bounds.left);
        right = Math.max(right, bounds.right);
      });
      return { left: left, right: right };
    }
    function renderedCardHits(layout) {
      const hits = [];
      layout.edges.forEach((edge) => {
        const from = layout.byId[edge.fromId];
        const to = layout.byId[edge.toId];
        if (!from || !to) return;
        const d = edgePath(from, to, "success", layout.mode || "web", layout.nodes, layout.edges, layout.orient);
        const samples = pathSamples(d);
        for (let s = 0; s < samples.length - 1; s++) {
          layout.nodes.forEach((card) => {
            if (card.id === from.id || card.id === to.id) return;
            const padded = { x: card.x - 8, y: card.y - 8, w: card.w + 16, h: card.h + 16 };
            if (segmentHitsRect(samples[s], samples[s + 1], padded)) hits.push(edge.fromId + " -> " + edge.toId + " hits " + card.id);
          });
        }
      });
      return hits;
    }
    const fixturePath = typeof require === "function" ? require("path").join(__dirname, "tests", "fixtures", "qa-large-56.json") : "";
    const qa = fixturePath && require("fs").existsSync(fixturePath) ? JSON.parse(require("fs").readFileSync(fixturePath, "utf8")) : qaTree();
    const qaFlow = computeLayout(qa, {}, {}, "workflow", { catalog: WF.NODE_CATALOG, viewW: 640 });
    qaFlow.nodes.forEach((parent) => {
      const kids = qaFlow.edges.filter((edge) => edge.fromId === parent.id).map((edge) => qaFlow.byId[edge.toId]);
      if (!kids.length) return;
      const centers = kids.map((child) => child.x + child.w / 2);
      const mid = (Math.min.apply(null, centers) + Math.max.apply(null, centers)) / 2;
      const off = Math.abs(parent.x + parent.w / 2 - mid);
      if (off > 2) failures.push("qa parent off-center " + parent.id + " by " + off.toFixed(1));
      const rows = {};
      kids.forEach((child) => {
        const key = String(Math.round(child.y));
        rows[key] = (rows[key] || 0) + 1;
      });
      const rowYs = Object.keys(rows).map(Number).sort((a, b) => a - b);
      if (rowYs.length !== 1) failures.push("qa siblings do not share one row under " + parent.id);
      kids.forEach((child) => {
        const same = kids.filter((other) => Math.abs(other.y - child.y) <= 1);
        if (same.length < 1) failures.push("qa sibling row missing " + child.id);
      });
    });
    if (checkLayout(qaFlow).length) failures.push("qa workflow layout: " + checkLayout(qaFlow)[0]);
    const qaHits = renderedCardHits(qaFlow);
    if (qaHits.length) failures.push("qa workflow edge hits padded card: " + qaHits[0]);
    const depthYs = {};
    qaFlow.nodes.forEach((node) => {
      const key = String(node.depth);
      if (depthYs[key] == null) depthYs[key] = Math.round(node.y);
      else if (depthYs[key] !== Math.round(node.y)) failures.push("qa depth " + key + " has mixed y");
    });
    const chain = [];
    let chainId = qaFlow.nodes[0].id;
    const rootKids = qaFlow.edges.filter((edge) => edge.fromId === chainId);
    chainId = rootKids[2] ? rootKids[2].toId : chainId;
    while (qaFlow.byId[chainId]) {
      chain.push(qaFlow.byId[chainId]);
      const kids = qaFlow.edges.filter((edge) => edge.fromId === chainId).map((edge) => edge.toId);
      const next = kids.find((id) => qaFlow.edges.some((edge) => edge.fromId === id));
      if (!next) break;
      chainId = next;
    }
    for (let i = 1; i < chain.length; i++) {
      const step = Math.abs(chain[i].x - chain[i - 1].x);
      const limit = (chain[i - 1].w + SIBLING_GAP) / 2 + 2;
      if (step > limit) failures.push("qa chain step " + step.toFixed(1) + " exceeds " + limit.toFixed(1));
    }
    console.log("qa fixture workflow width before 6728 after " + qaFlow.width);
    console.log("qa fixture chain step " + (chain.length > 1 ? Math.abs(chain[1].x - chain[0].x).toFixed(1) : "0"));
    let shakeSeed = 1;
    for (let press = 1; press <= 30; press++) {
      shakeSeed += 1;
      const web = computeLayout(qa, {}, {}, "web", { catalog: WF.NODE_CATALOG, seed: shakeSeed });
      const hits = curveCardHits(web.nodes, web.edges, web.byId);
      if (hits.length) failures.push("shake press " + press + " seed " + shakeSeed + " edge hits card: " + hits[0]);
    }
    console.log("shake guard 30 presses ok");
    WF.LABS.forEach((lab) => {
      const tree = lab.buildStarterTree();
      const web = computeLayout(tree, {}, {}, "web", { catalog: WF.NODE_CATALOG, seed: 3 });
      const hits = renderedCardHits(web);
      if (hits.length) failures.push(lab.id + " spider edge hits padded card: " + hits[0]);
    });
    const Jobs = typeof require === "function" ? require("./jobs.js") : null;
    if (Jobs && Jobs.JOBS) {
      Jobs.JOBS.forEach((job) => {
        const tree = WF.makeNode("SEQUENCE", {}, (job.nodes || []).map((type) => WF.makeNode(type)).concat([WF.makeNode("MOVE_TO", { station: "DROP-04" })]));
        const web = computeLayout(tree, {}, {}, "web", { catalog: WF.NODE_CATALOG, seed: job.number });
        const hits = renderedCardHits(web);
        if (hits.length) failures.push(job.id + " spider edge hits padded card: " + hits[0]);
        const flow = computeLayout(tree, {}, {}, "workflow", { catalog: WF.NODE_CATALOG });
        const depthY = {};
        flow.nodes.forEach((node) => {
          if (depthY[node.depth] == null) depthY[node.depth] = Math.round(node.y);
          else if (depthY[node.depth] !== Math.round(node.y)) failures.push(job.id + " workflow depth " + node.depth + " has mixed y");
        });
        flow.nodes.forEach((parent) => {
          const kids = flow.edges.filter((edge) => edge.fromId === parent.id).map((edge) => flow.byId[edge.toId]);
          if (kids.length < 1) return;
          const mid = (kids[0].x + kids[0].w / 2 + kids[kids.length - 1].x + kids[kids.length - 1].w / 2) / 2;
          if (Math.abs(parent.x + parent.w / 2 - mid) > 2) failures.push(job.id + " workflow parent off-center " + parent.id);
        });
        if (checkLayout(flow).length) failures.push(job.id + " workflow layout: " + checkLayout(flow)[0]);
        const flowHits = renderedCardHits(flow);
        if (flowHits.length) failures.push(job.id + " workflow edge hits card: " + flowHits[0]);
      });
    }
    if (failures.length) {
      failures.forEach((line) => console.error(line));
      throw new Error("layout invariant check failed");
    }
    return true;
  }

  const api = {
    NODE_W: NODE_W,
    NODE_H: NODE_H,
    computeLayout: computeLayout,
    checkLayout: checkLayout,
    fitZoom: fitZoom,
    autoFitPolicy: autoFitPolicy,
    contentBounds: contentBounds,
    gridPattern: gridPattern,
    readabilityFloor: readabilityFloor,
    edgeStyle: edgeStyle,
    collisionBox: collisionBox,
    cardsInsideView: cardsInsideView,
    rootFullyVisible: rootFullyVisible,
    selfCheck: selfCheck,
    renderSvg: renderSvg,
    edgePath: edgePath,
    settleWeb: settleWeb,
    domWireHits: domWireHits,
    buildTutorialHtml: buildTutorialHtml,
  };

  if (typeof window !== "undefined") window.AMRTreeCanvas = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
    if (require.main === module) {
      selfCheck();
      console.log("tree layout self-check ok");
    }
  }
})();
