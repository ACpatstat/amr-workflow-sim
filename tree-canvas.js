(() => {
  "use strict";

  const NODE_W = 156;
  const NODE_H = 64;
  const H_GAP = 24;
  const V_GAP = 54;
  const PAD_X = 32;
  const PAD_Y = 26;

  function visibleKids(node, collapsed) {
    if (!node || (collapsed && collapsed[node.id])) return [];
    return Array.isArray(node.children) ? node.children : [];
  }

  function measureSubtreeWidth(node, collapsed) {
    if (!node) return NODE_W;
    const kids = visibleKids(node, collapsed);
    if (kids.length === 0) return NODE_W;
    let total = 0;
    for (let i = 0; i < kids.length; i++) {
      total += measureSubtreeWidth(kids[i], collapsed);
      if (i > 0) total += H_GAP;
    }
    return Math.max(NODE_W, total);
  }

  function computeLayout(root, collapsed) {
    if (!root) return { width: 320, height: 160, nodes: [], edges: [] };
    const totalW = measureSubtreeWidth(root, collapsed);
    const nodes = [];
    const edges = [];
    let maxY = PAD_Y + NODE_H;

    function place(node, leftX, depth, isRoot) {
      const subW = measureSubtreeWidth(node, collapsed);
      const cx = leftX + subW / 2;
      const cy = PAD_Y + depth * (NODE_H + V_GAP) + NODE_H / 2;
      if (cy + NODE_H / 2 > maxY) maxY = cy + NODE_H / 2;

      nodes.push({
        id: node.id,
        node: node,
        x: Number(cx.toFixed(1)),
        y: Number(cy.toFixed(1)),
        w: NODE_W,
        h: NODE_H,
        depth: depth,
        isRoot: isRoot,
      });

      const kids = visibleKids(node, collapsed);
      if (kids.length > 0) {
        let kidsTotalW = 0;
        const kidWidths = kids.map((k) => {
          const w = measureSubtreeWidth(k, collapsed);
          kidsTotalW += w;
          return w;
        });
        kidsTotalW += H_GAP * (kids.length - 1);

        let curX = cx - kidsTotalW / 2;
        for (let i = 0; i < kids.length; i++) {
          const child = kids[i];
          const childW = kidWidths[i];
          const childCx = curX + childW / 2;
          const childCy = PAD_Y + (depth + 1) * (NODE_H + V_GAP) + NODE_H / 2;

          const x1 = cx;
          const y1 = cy + NODE_H / 2;
          const x2 = childCx;
          const y2 = childCy - NODE_H / 2;
          const midY = (y1 + y2) / 2;
          const d =
            "M " + x1.toFixed(1) + " " + y1.toFixed(1) +
            " C " + x1.toFixed(1) + " " + midY.toFixed(1) +
            ", " + x2.toFixed(1) + " " + midY.toFixed(1) +
            ", " + x2.toFixed(1) + " " + y2.toFixed(1);

          edges.push({
            fromId: node.id,
            toId: child.id,
            d: d,
          });

          place(child, curX, depth + 1, false);
          curX += childW + H_GAP;
        }
      }
    }

    place(root, PAD_X, 0, true);

    return {
      width: Math.max(360, Math.round(totalW + PAD_X * 2)),
      height: Math.max(180, Math.round(maxY + PAD_Y + 18)),
      nodes: nodes,
      edges: edges,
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

  function shortLabelFor(type) {
    const map = {
      CHECK_DECK_SENSOR: "CHECK_DECK",
      BIND_LOAD_TO_LEDGER: "BIND_LEDGER",
      SEND_TRANSFER_REQ: "TRANSFER_REQ",
      WAIT_TRANSFER_ACK: "WAIT_ACK",
      RELEASE_LOAD_ON_ACK: "RELEASE_ON_ACK",
      CLEAR_LOAD_LOCAL: "CLEAR_LOCAL",
      WAIT_PLC_READY: "PLC_READY",
      CHARGE_IF_LOW: "CHARGE_LOW",
      CHECK_PART_VAR: "CHECK_PART_VAR",
      LOAD_AT_LINESIDE: "Lineside?",
      LOAD_ON_ROBOT: "On Robot?",
      IN_AUTOMATIC: "Automatic?",
      NOT_GROUP: "No group?",
      LOAD_AT_TOPHATT: "Tophatt?",
      TOPHATT_VACANT: "Vacant?",
      UPDATE_DELIVER: "Deliver",
      ROBOT_READY: "Ready?",
      TRACK_LOAD: "Track Load",
    };
    return map[type] || type;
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

    svgEl.setAttribute("viewBox", "0 0 " + layout.width + " " + layout.height);
    svgEl.style.width = Math.round(layout.width * zoom) + "px";
    svgEl.style.height = Math.round(layout.height * zoom) + "px";

    const defs =
      '<defs>' +
        '<pattern id="vc-dots" width="20" height="20" patternUnits="userSpaceOnUse">' +
          '<circle cx="2" cy="2" r="1" fill="#1e2d45" />' +
        '</pattern>' +
        '<marker id="arrow-idle" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
          '<path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />' +
        '</marker>' +
        '<marker id="arrow-run" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
          '<path d="M 0 1 L 10 5 L 0 9 z" fill="#22d3ee" />' +
        '</marker>' +
        '<marker id="arrow-ok" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
          '<path d="M 0 1 L 10 5 L 0 9 z" fill="#10b981" />' +
        '</marker>' +
        '<marker id="arrow-fail" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
          '<path d="M 0 1 L 10 5 L 0 9 z" fill="#f43f5e" />' +
        '</marker>' +
      '</defs>' +
      '<rect width="' + layout.width + '" height="' + layout.height + '" fill="#080e17" rx="8" />' +
      '<rect width="' + layout.width + '" height="' + layout.height + '" fill="url(#vc-dots)" rx="8" />';

    const edgeHtml = layout.edges
      .map((e) => {
        const childSt = statuses[e.toId] || "IDLE";
        const isActive = e.toId === activeNodeId || childSt === "RUNNING";
        const stroke = isActive ? "#22d3ee" : childSt === "SUCCESS" ? "#10b981" : childSt === "FAILURE" ? "#f43f5e" : "#334a6e";
        const marker = isActive ? "url(#arrow-run)" : childSt === "SUCCESS" ? "url(#arrow-ok)" : childSt === "FAILURE" ? "url(#arrow-fail)" : "url(#arrow-idle)";
        const cls = isActive ? "vc-wire vc-wire-active" : "vc-wire";
        return (
          '<g>' +
            '<path class="' + cls + '" d="' + e.d + '" fill="none" stroke="' + stroke + '" stroke-width="' + (isActive ? "2.6" : "2") + '" marker-end="' + marker + '" />' +
            (isActive
              ? '<circle r="4.2" fill="#67e8f9">' +
                  '<animateMotion dur="0.75s" repeatCount="indefinite" path="' + e.d + '" />' +
                '</circle>'
              : "") +
          '</g>'
        );
      })
      .join("");

    const nodeHtml = layout.nodes
      .map((item) => {
        const n = item.node;
        const def = catalog[n.type] || { icon: "•", isControl: false };
        const acc = accentForNode(n, catalog);
        const st = statuses[n.id] || "IDLE";
        const isSelected = n.id === selectedNodeId;
        const isTargetParent = def.isControl && n.id === selectedParentId;

        const left = item.x - item.w / 2;
        const top = item.y - item.h / 2;
        const borderCol =
          st === "FAILURE" ? "#f43f5e" :
          st === "SUCCESS" ? "#10b981" :
          st === "RUNNING" ? "#22d3ee" :
          isSelected ? "#22d3ee" :
          isTargetParent ? "#a78bfa" : "#263856";

        const stColor =
          st === "FAILURE" ? "#fda4af" :
          st === "SUCCESS" ? "#6ee7b7" :
          st === "RUNNING" ? "#67e8f9" : "#94a3b8";

        const paramTxt =
          n.type === "MOVE_TO" ? (n.params && n.params.station ? n.params.station : "PICK-01") :
          n.type === "RETRY" ? ((n.params && n.params.attempts ? n.params.attempts : 2) + "x") :
          n.type === "CHECK_PART_VAR" ? (n.params && n.params.check ? n.params.check : "material == Plastics") :
          (item.isRoot ? "ROOT" : "");

        return (
          '<g class="vc-node" data-nid="' + n.id + '" data-isctrl="' + (def.isControl ? "1" : "0") + '" transform="translate(' + left.toFixed(1) + ',' + top.toFixed(1) + ')" style="cursor:pointer;">' +
            (def.isControl
              ? '<text class="vc-expand" x="' + (item.w - 18) + '" y="24" fill="#e6edf7" font-size="12" font-weight="700">' + (collapsed[n.id] ? "+" : "−") + "</text>"
              : "") +
            (isSelected
              ? '<rect x="-4" y="-4" width="' + (item.w + 8) + '" height="' + (item.h + 8) + '" rx="12" fill="none" stroke="#22d3ee" stroke-width="2" stroke-dasharray="5 3" />'
              : "") +
            '<rect width="' + item.w + '" height="' + item.h + '" rx="9" fill="' + acc.bg + '" stroke="' + borderCol + '" stroke-width="' + (isSelected || st !== "IDLE" ? "2.2" : "1.4") + '" />' +
            '<rect x="1" y="1" width="' + (item.w - 2) + '" height="5" rx="4" fill="' + acc.bar + '" />' +
            // Breakpoint indicator dot
            (n.breakpoint
              ? '<circle cx="' + (item.w - 12) + '" cy="16" r="5" fill="#f43f5e" stroke="#fecdd3" stroke-width="1.2" />'
              : "") +
            // Icon + Short Label
            '<text x="10" y="25" fill="#f8fafc" font-family="monospace" font-size="11" font-weight="700">' + escapeXml((def.icon || "") + " " + shortLabelFor(n.type)) + '</text>' +
            // Param pill + Status text
            (paramTxt
              ? '<rect x="10" y="34" width="66" height="19" rx="4" fill="#0a1019" stroke="#2c4060" />' +
                '<text x="43" y="47" text-anchor="middle" fill="' + acc.text + '" font-family="monospace" font-size="9.5" font-weight="700">' + escapeXml(paramTxt) + '</text>'
              : "") +
            '<text x="' + (item.w - 10) + '" y="47" text-anchor="end" fill="' + stColor + '" font-family="monospace" font-size="9.5" font-weight="700">' + st + '</text>' +
            (isTargetParent
              ? '<rect x="' + (item.w / 2 - 44) + '" y="' + (item.h - 6) + '" width="88" height="15" rx="7" fill="#0e2a38" stroke="#22d3ee" stroke-width="1" />' +
                '<text x="' + (item.w / 2) + '" y="' + (item.h + 4.5) + '" text-anchor="middle" fill="#a5f3fc" font-family="monospace" font-size="8" font-weight="700">+ Add child here</text>'
              : "") +
          '</g>'
        );
      })
      .join("");

    svgEl.innerHTML = defs + edgeHtml + nodeHtml;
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

  const api = {
    NODE_W: NODE_W,
    NODE_H: NODE_H,
    computeLayout: computeLayout,
    renderSvg: renderSvg,
    buildTutorialHtml: buildTutorialHtml,
  };

  if (typeof window !== "undefined") window.AMRTreeCanvas = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
