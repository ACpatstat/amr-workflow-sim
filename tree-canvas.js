(() => {
  "use strict";

  const NODE_W = 248;
  const NODE_H = 132;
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

  function workflowTrunkPath(from, to, port, nodes, edges) {
    const fail = port === "fail";
    const trunkX = workflowTrunkX(from, port, nodes, edges);
    const start = portPoint(from, fail ? "fail" : "success");
    const end = portPoint(to, "in");
    const dropY = from.y + from.h + 8;
    const joinY = Math.max(dropY + 2, to.y - 2);
    return curveInto([
      start,
      { x: start.x, y: dropY },
      { x: trunkX, y: dropY },
      { x: trunkX, y: joinY },
      { x: to.x - 6, y: joinY },
      end,
    ]);
  }

  function cardWidthFor(node, catalog, order) {
    const def = (catalog && catalog[node.type]) || {};
    const title = String(def.label || node.type || "");
    const icon = String(def.icon || "");
    const text = icon + "  " + title;
    const badge = order ? (String(order).length > 1 ? 40 : 24) : 0;
    const need = 28 + badge + Math.ceil(text.length * 9.4) + 16;
    return Math.max(248, Math.min(320, need));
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
    return titleLines(title, width, order).length > 1 ? 148 : NODE_H;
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
    const leftGutter = Math.min.apply(null, list.map((node) => node.x)) - 22;
    const rightGutter = Math.max.apply(null, list.map((node) => node.x + node.w)) + 22;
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
          ];
    for (let i = 0; i < candidates.length; i++) {
      if (!pathHitsCards(candidates[i], list)) return polyPath(candidates[i]);
    }
    const below = Math.max.apply(null, list.map((node) => node.y + node.h)) + 28;
    function clearVertical(preferred, y0, y1) {
      for (let step = 0; step < 120; step++) {
        const offsets = step === 0 ? [0] : [step * 10, -step * 10];
        for (let o = 0; o < offsets.length; o++) {
          const x = preferred + offsets[o];
          const blocked = list.some((card) => segmentEntersCard({ x: x, y: y0 }, { x: x, y: y1 }, card));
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
    return polyPath(fallback);
  }

  function edgePath(from, to, port, mode, nodes, edges, orient) {
    const layoutMode = mode || "workflow";
    if (layoutMode === "bracket") return routeAround(from, to, nodes, orient === "down" ? "bracket-down" : "bracket");
    if (layoutMode === "web") return routeAround(from, to, nodes, "web");
    return workflowTrunkPath(from, to, port, nodes, edges);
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

  function placeWorkflow(root, collapsed, byId) {
    function subtreeBottom(node) {
      const item = byId[node.id];
      let bottom = item.y + item.h;
      visibleKids(node, collapsed).forEach((child) => {
        bottom = Math.max(bottom, subtreeBottom(child));
      });
      return bottom;
    }
    function place(node, x, y) {
      const item = byId[node.id];
      item.x = x;
      item.y = y;
      let nextY = y + item.h + 20;
      visibleKids(node, collapsed).forEach((child, i) => {
        place(child, x + 112 + i * 18, nextY);
        nextY = subtreeBottom(child) + 12;
      });
    }
    place(root, PAD, PAD);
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
    const colGap = 78;
    const rowGap = 28;
    function place(node, depth, cursorY) {
      const kids = visibleKids(node, collapsed);
      const item = byId[node.id];
      item.x = PAD + depth * (320 + colGap);
      if (!kids.length) {
        item.y = cursorY;
        return cursorY + item.h + rowGap;
      }
      let nextY = cursorY;
      const childYs = [];
      kids.forEach((child) => {
        nextY = place(child, depth + 1, nextY);
        childYs.push(byId[child.id].y);
      });
      item.y = (childYs[0] + childYs[childYs.length - 1]) / 2;
      return nextY;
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
        n.x = Math.max(8, n.x + Math.max(-18, Math.min(18, fx[n.id])));
        n.y = Math.max(8, n.y + Math.max(-18, Math.min(18, fy[n.id])));
      });
    }
  }

  function placeWeb(root, collapsed, nodes, edges, byId) {
    const cx = 520;
    const cy = 360;
    byId[root.id].x = cx - byId[root.id].w / 2;
    byId[root.id].y = cy - byId[root.id].h / 2;
    const kidsOf = {};
    edges.forEach((edge) => {
      if (!kidsOf[edge.fromId]) kidsOf[edge.fromId] = [];
      kidsOf[edge.fromId].push(edge.toId);
    });
    function seed(id, angle, depth) {
      const kids = kidsOf[id] || [];
      const spread = Math.PI * 1.35;
      kids.forEach((childId, i) => {
        const t = kids.length === 1 ? 0.5 : i / (kids.length - 1);
        const childAngle = angle - spread / 2 + spread * t + depth * 0.35;
        const radius = 250 + depth * 40;
        const item = byId[childId];
        item.x = cx + Math.cos(childAngle) * radius * (depth + 1) - item.w / 2;
        item.y = cy + Math.sin(childAngle) * radius * (depth + 1) - item.h / 2;
        seed(childId, childAngle, depth + 1);
      });
    }
    seed(root.id, -Math.PI / 2, 0);
    settleWeb(nodes, edges, {}, 90);
    let minX = Infinity;
    let minY = Infinity;
    nodes.forEach((item) => {
      minX = Math.min(minX, item.x);
      minY = Math.min(minY, item.y);
    });
    const dx = PAD - minX;
    const dy = PAD - minY;
    nodes.forEach((item) => {
      item.x += dx;
      item.y += dy;
    });
  }

  function computeLayout(root, collapsed, saved, mode, opts) {
    if (!root) return { width: 480, height: 280, nodes: [], edges: [], mode: mode || "workflow" };
    const layoutMode = mode === "web" || mode === "bracket" ? mode : "workflow";
    const orient = opts && opts.orient === "down" ? "down" : "right";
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
    else if (layoutMode === "web") placeWeb(root, collapsed, nodes, edges, byId);
    else placeWorkflow(root, collapsed, byId);

    const locked = saved || {};
    nodes.forEach((item) => {
      const pos = locked[item.id];
      if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
        item.x = pos.x;
        item.y = pos.y;
        item.locked = true;
      }
    });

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
    if (layoutMode === "workflow") {
      edges.forEach((edge) => {
        const from = byId[edge.fromId];
        if (!from) return;
        minX = Math.min(minX, workflowTrunkX(from, "success", nodes, edges), workflowTrunkX(from, "fail", nodes, edges));
      });
    }
    const gutter = layoutMode === "workflow" || (layoutMode === "bracket" && orient === "down") ? 40 : PAD;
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

    edges.forEach((edge) => {
      const from = byId[edge.fromId];
      const to = byId[edge.toId];
      edge.d = edgePath(from, to, "success", layoutMode, nodes, edges, orient);
      pathSamples(edge.d).forEach((point) => {
        maxX = Math.max(maxX, point.x + PAD);
        maxY = Math.max(maxY, point.y + PAD);
      });
    });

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

    const defs =
      '<defs>' +
        '<pattern id="vc-dots" width="22" height="22" patternUnits="userSpaceOnUse">' +
          '<circle cx="2" cy="2" r="1.15" fill="#24344c" />' +
        '</pattern>' +
        '<marker id="arrow-idle" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">' +
          '<path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />' +
        '</marker>' +
        '<marker id="arrow-ok" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">' +
          '<path d="M 0 1 L 10 5 L 0 9 z" fill="#10b981" />' +
        '</marker>' +
        '<marker id="arrow-fail" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">' +
          '<path d="M 0 1 L 10 5 L 0 9 z" fill="#f43f5e" />' +
        '</marker>' +
      '</defs>' +
      '<rect class="vc-canvas-bg" width="' + layout.width + '" height="' + layout.height + '" fill="#0c1420" />' +
      '<rect class="vc-canvas-bg" width="' + layout.width + '" height="' + layout.height + '" fill="url(#vc-dots)" />';

    const edgeHtml = layout.edges
      .map((e) => {
        const childSt = statuses[e.toId] || "IDLE";
        const from = byId[e.fromId];
        const to = byId[e.toId];
        const port = childSt === "FAILURE" ? "fail" : "success";
        const d = from && to ? edgePath(from, to, port, layout.mode || o.layoutMode || "workflow", layout.nodes, layout.edges, layout.orient) : e.d;
        const taken = childSt === "SUCCESS" || childSt === "FAILURE" || childSt === "RUNNING" || e.toId === activeNodeId;
        const workflow = (layout.mode || o.layoutMode || "workflow") === "workflow";
        const stroke = port === "fail" && workflow
          ? "#f43f5e"
          : childSt === "SUCCESS" ? "#10b981" : childSt === "FAILURE" ? "#f43f5e" : childSt === "RUNNING" ? "#22d3ee" : (workflow ? "#34d399" : "#64748b");
        const marker = childSt === "SUCCESS" ? "url(#arrow-ok)" : childSt === "FAILURE" || (workflow && port === "fail") ? "url(#arrow-fail)" : "url(#arrow-idle)";
        const dash = workflow && port === "fail" ? ' stroke-dasharray="6 4"' : "";
        return (
          '<path class="vc-wire" data-from="' + e.fromId + '" data-to="' + e.toId + '" data-port="' + port + '" d="' + d + '" fill="none" stroke="' + stroke + '" stroke-width="' + (taken ? "2.6" : "2") + '"' + dash + ' marker-end="' + marker + '" />'
        );
      })
      .join("");

    const failTrunkHtml = (layout.mode || o.layoutMode) === "workflow"
      ? layout.nodes.map((item) => {
          const kids = layout.edges.filter((edge) => edge.fromId === item.id);
          if (!kids.length) return "";
          const trunkX = workflowTrunkX(item, "fail", layout.nodes, layout.edges);
          const start = portPoint(item, "fail");
          const last = byId[kids[kids.length - 1].toId];
          const endY = last ? last.y - 18 : start.y + 24;
          const d = "M " + start.x.toFixed(1) + " " + start.y.toFixed(1) +
            " L " + start.x.toFixed(1) + " " + (item.y + item.h + 16).toFixed(1) +
            " L " + trunkX.toFixed(1) + " " + (item.y + item.h + 16).toFixed(1) +
            " L " + trunkX.toFixed(1) + " " + endY.toFixed(1);
          return '<path class="vc-fail-trunk" d="' + d + '" fill="none" stroke="#f43f5e" stroke-width="1.8" stroke-dasharray="6 4" />';
        }).join("")
      : "";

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
        const borderCol = isSelected ? "#22d3ee" : isTargetParent ? "#a78bfa" : "#334155";
        return (
          '<g class="vc-node" data-nid="' + n.id + '" data-isctrl="' + (def.isControl ? "1" : "0") + '" transform="translate(' + item.x.toFixed(1) + ',' + item.y.toFixed(1) + ')">' +
            '<circle class="vc-port vc-port-in" cx="18" cy="0" r="6" fill="#0f172a" stroke="#94a3b8" stroke-width="1.6" />' +
            '<rect width="' + item.w + '" height="' + item.h + '" rx="12" fill="' + acc.bg + '" stroke="' + borderCol + '" stroke-width="' + (isSelected ? "2.4" : "1.5") + '" />' +
            '<rect x="0" y="0" width="6" height="' + item.h + '" rx="3" fill="' + acc.bar + '" />' +
            ((item.badge || item.order)
              ? (item.badge
                ? '<g class="vc-order vc-if-badge"><rect x="8" y="10" width="' + (item.badge === "Then" || item.badge === "Else" ? 40 : 28) + '" height="20" rx="10" fill="#0f172a" stroke="#67e8f9" /><text x="' + (item.badge === "Then" || item.badge === "Else" ? 28 : 22) + '" y="24" text-anchor="middle" fill="#e0f2fe" font-size="12" font-weight="700">' + item.badge + "</text></g>"
                : '<g class="vc-order"><circle cx="22" cy="22" r="11" fill="#0f172a" stroke="#67e8f9" /><text x="22" y="26" text-anchor="middle" fill="#e0f2fe" font-size="12" font-weight="700">' + item.order + "</text></g>")
              : "") +
            titleLines((def.icon || "") + "  " + title, item.w, item.badge || item.order).map((line, lineIndex) =>
              '<text x="' + ((item.badge || item.order) ? 42 : 18) + '" y="' + (lineIndex ? 68 : 50) + '" fill="#f8fafc" font-size="16" font-weight="700">' + escapeXml(line) + "</text>"
            ).join("") +
            (titleLines((def.icon || "") + "  " + title, item.w, item.badge || item.order).length > 1 ? "" : "") +
            '<text x="18" y="' + (titleLines((def.icon || "") + "  " + title, item.w, item.badge || item.order).length > 1 ? 86 : 70) + '" fill="#94a3b8" font-size="12" font-weight="600">' + escapeXml(n.type) + (item.isRoot ? " · ROOT" : "") + '</text>' +
            (def.isControl
              ? '<text class="vc-expand" x="' + (item.w - 52) + '" y="96" fill="#e6edf7" font-size="16" font-weight="700">' + (collapsed[n.id] ? "+" : "−") + "</text>"
              : "") +
            '<g class="vc-bug" data-bug="' + n.id + '" role="button" aria-label="Debug">' +
              '<title>Debug</title>' +
              '<circle cx="' + (item.w - 22) + '" cy="90" r="11" fill="' + (n.breakpoint ? "#7f1d1d" : "#0f172a") + '" stroke="#94a3b8" />' +
              '<g transform="translate(' + (item.w - 29) + ',83)" fill="none" stroke="#e2e8f0" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" pointer-events="none">' +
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
            '<circle class="vc-port vc-port-success" cx="' + (item.w * 0.28) + '" cy="' + item.h + '" r="6" fill="#052e1c" stroke="#10b981" stroke-width="1.6" />' +
            '<text x="' + (item.w * 0.28) + '" y="' + (item.h - 12) + '" text-anchor="middle" fill="#6ee7b7" font-size="12" font-weight="700">SUCCESS</text>' +
            '<circle class="vc-port vc-port-fail" cx="' + (item.w * 0.72) + '" cy="' + item.h + '" r="6" fill="#3f1219" stroke="#f43f5e" stroke-width="1.6" />' +
            '<text x="' + (item.w * 0.72) + '" y="' + (item.h - 12) + '" text-anchor="middle" fill="#fda4af" font-size="12" font-weight="700">FAIL</text>' +
            (isTargetParent
              ? '<text x="' + (item.w + 10) + '" y="28" text-anchor="start" fill="#a5f3fc" font-size="12" font-weight="700">Add child here</text>'
              : "") +
          '</g>'
        );
      })
      .join("");

    svgEl.innerHTML = defs + edgeHtml + failTrunkHtml + nodeHtml;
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
        for (let s = 1; s <= 8; s++) {
          const t = s / 8;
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
          if (segmentEntersCard(a, b, card)) {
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

  function readabilityFloor(phone) {
    return phone ? 0.5 : 0.6;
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
    const zoom = fitAll ? fit : floor;
    const origin = treeOrigin(layout);
    const pad = 24;
    const scrollLeft = Math.max(0, origin.x * zoom - pad);
    const scrollTop = Math.max(0, origin.y * zoom - pad);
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
          const fitViewZoom = fitZoom(layout, view.w, view.h, inset);
          const fitClipped = cardsInsideView(layout, view.w, view.h, fitViewZoom, 0, 0);
          if (fitClipped.length) failures.push("Fit View " + item.name + " " + spec.mode + " @" + width + ": " + fitClipped.slice(0, 3).join("; "));
          const auto = autoFitPolicy(layout, view.w, view.h, phone, inset);
          const autoClipped = cardsInsideView(layout, view.w, view.h, auto.zoom, auto.scrollLeft, auto.scrollTop);
          if (!(auto.zoom + 1e-6 >= auto.floor || autoClipped.length === 0)) {
            failures.push("auto-fit " + item.name + " " + spec.mode + " @" + width + " zoom " + auto.zoom);
          }
          if (!rootFullyVisible(layout, view.w, view.h, auto.zoom, auto.scrollLeft, auto.scrollTop)) {
            failures.push("auto-fit root hidden " + item.name + " " + spec.mode + " @" + width);
          }
          const first = firstChildNode(layout);
          if (first && !cardClearOfInset(first, view.w, view.h, auto.zoom, auto.scrollLeft, auto.scrollTop, { w: 0, h: 0 })) {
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
    cardsInsideView: cardsInsideView,
    rootFullyVisible: rootFullyVisible,
    selfCheck: selfCheck,
    renderSvg: renderSvg,
    edgePath: edgePath,
    settleWeb: settleWeb,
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
