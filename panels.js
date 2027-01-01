(() => {
  "use strict";

  const mobile = () => window.matchMedia("(max-width: 390px)").matches;

  const PANELS = [
    { id: "wf-brief", title: "Level card", tag: "LAB", open: true },
    { id: "wf-tree", title: "Visual Tree", tag: "TREE", open: true },
    { id: "wf-palette", title: "Palette", tag: "STEPS", openDesktop: true, openMobile: false },
    { id: "wf-blackboard", title: "Blackboard", tag: "MEMORY", open: false },
    { id: "wf-trace", title: "Debugger trace", tag: "TRACE", open: false },
    { id: "floor", title: "Floor HMI", tag: "FLOOR-01", openDesktop: true, openMobile: false },
    { id: "timeline", title: "Timeline Replay", tag: "TIMELINE", open: false },
    { id: "state-cards", title: "State Cards", tag: "LEDGER", open: false },
    { id: "fleet", title: "Fleet", tag: "FLEET", open: false },
    { id: "andon", title: "Andon board", tag: "ANDON", open: false },
    { id: "plc", title: "Conveyor PLC", tag: "PLC", open: false },
    { id: "faults", title: "Fault injection", tag: "FAULT", open: false },
    { id: "dispatcher", title: "Mission dispatcher", tag: "WMS", open: false },
    { id: "copilot", title: "AI Copilot", tag: "COPILOT", open: false },
    { id: "broker", title: "VDA broker", tag: "MQTT", open: false },
    { id: "charts", title: "Shift analytics", tag: "CHARTS", open: false },
    { id: "recon", title: "WMS exceptions", tag: "RECON", open: false },
    { id: "json", title: "State JSON", tag: "JSON", open: false },
    { id: "log", title: "Telemetry log", tag: "LOG", open: false },
  ];

  const FOCUS = { "wf-tree": true, "wf-palette": true, floor: true };
  let focusSnapshot = null;

  function storageKey(id) {
    if (id === "wf-palette") return "amrsim.panel.palette";
    return "amrsim.panel." + id;
  }

  function levelStarted() {
    try { return localStorage.getItem("amrsim.levelStarted") === "1"; } catch (_) { return false; }
  }

  function defaultOpen(panel) {
    if (panel.id === "wf-brief" && levelStarted()) return false;
    if (panel.openDesktop != null) return mobile() ? panel.openMobile : panel.openDesktop;
    return Boolean(panel.open);
  }

  function readOpen(panel) {
    try {
      const saved = localStorage.getItem(storageKey(panel.id));
      if (saved === "1") return true;
      if (saved === "0") return false;
    } catch (_) {}
    return defaultOpen(panel);
  }

  function writeOpen(id, open) {
    try { localStorage.setItem(storageKey(id), open ? "1" : "0"); } catch (_) {}
  }

  function panelEl(id) {
    return document.querySelector('[data-panel="' + id + '"]');
  }

  function setOpen(id, open, persist) {
    const root = panelEl(id);
    if (!root) return;
    root.classList.toggle("is-collapsed", !open);
    root.setAttribute("data-open", open ? "1" : "0");
    const btn = root.querySelector(":scope > .panel-toggle");
    const body = root.querySelector(":scope > .panel-body");
    if (btn) {
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      btn.setAttribute("data-panel-toggle", id);
    }
    if (body) body.hidden = !open;
    if (id === "state-cards") {
      const line = document.getElementById("ledger-line");
      if (line) line.hidden = true;
      const summary = document.getElementById("ledger-summary");
      if (summary) summary.hidden = open;
    }
    if (persist !== false) writeOpen(id, open);
    root.dispatchEvent(new CustomEvent("amr-panel-toggle", { bubbles: true, detail: { id: id, open: open } }));
  }

  function isOpen(id) {
    const root = panelEl(id);
    return Boolean(root && !root.classList.contains("is-collapsed"));
  }

  function mountPanel(panel) {
    const root = panelEl(panel.id);
    if (!root || root.dataset.panelReady === "1") return;
    const body = document.createElement("div");
    body.className = "panel-body";
    body.id = "panel-body-" + panel.id;
    while (root.firstChild) body.appendChild(root.firstChild);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "panel-toggle";
    btn.setAttribute("data-panel-toggle", panel.id);
    btn.setAttribute("aria-controls", body.id);
    btn.innerHTML =
      '<span class="panel-chevron" aria-hidden="true"></span>' +
      '<span class="panel-toggle-title">' + panel.title + "</span>" +
      (panel.id === "state-cards" ? '<span class="panel-summary" id="ledger-summary"></span>' : "") +
      '<span class="panel-badge" hidden>0</span>' +
      '<span class="panel-actions"></span>';
    const actions = root.getAttribute("data-panel-actions");
    if (actions) {
      const slot = document.querySelector(actions);
      if (slot) btn.querySelector(".panel-actions").appendChild(slot);
    }
    btn.addEventListener("click", (e) => {
      if (e.target.closest(".panel-actions")) return;
      setOpen(panel.id, !isOpen(panel.id), true);
    });
    root.insertBefore(btn, root.firstChild);
    root.appendChild(body);
    root.dataset.panelReady = "1";
    setOpen(panel.id, readOpen(panel), false);
    if (panel.id === "state-cards") {
      const line = document.getElementById("ledger-line");
      const summary = document.getElementById("ledger-summary");
      if (line && summary && line.textContent) summary.textContent = line.textContent;
    }
  }

  function setBadge(id, count, alarm) {
    const root = panelEl(id);
    if (!root) return;
    const badge = root.querySelector(":scope > .panel-toggle .panel-badge");
    if (!badge) return;
    if (typeof count === "string" && count.indexOf("/") !== -1) {
      badge.hidden = false;
      badge.textContent = count;
      badge.classList.toggle("is-alarm", Boolean(alarm));
      return;
    }
    const n = Number(count) || 0;
    badge.hidden = n <= 0;
    badge.textContent = String(n);
    badge.classList.toggle("is-alarm", Boolean(alarm) && n > 0);
  }

  function collapseAll() {
    PANELS.forEach((p) => setOpen(p.id, false, true));
  }

  function expandAll() {
    PANELS.forEach((p) => setOpen(p.id, true, true));
  }

  function snapshotOpen() {
    const snap = {};
    PANELS.forEach((p) => { snap[p.id] = isOpen(p.id); });
    return snap;
  }

  function focusMode(on) {
    const next = Boolean(on);
    const btn = document.getElementById("btn-focus-mode");
    if (next) {
      if (!focusSnapshot) focusSnapshot = snapshotOpen();
      document.body.classList.add("focus-mode");
      PANELS.forEach((p) => setOpen(p.id, Boolean(FOCUS[p.id]), false));
    } else {
      document.body.classList.remove("focus-mode");
      if (focusSnapshot) {
        PANELS.forEach((p) => setOpen(p.id, Boolean(focusSnapshot[p.id]), true));
        focusSnapshot = null;
      }
    }
    if (btn) {
      btn.classList.toggle("active", next);
      btn.setAttribute("aria-pressed", next ? "true" : "false");
    }
    const exitBtn = document.getElementById("btn-exit-focus");
    if (exitBtn) exitBtn.hidden = !next;
  }

  function open(id) {
    setOpen(id, true, true);
  }

  function refreshBadges() {
    const goals = document.querySelectorAll("#wf-goal-list .wf-goal-item");
    const done = document.querySelectorAll("#wf-goal-list .wf-goal-item.done").length;
    if (goals.length) setBadge("wf-brief", done + "/" + goals.length, false);
    const changed = document.querySelectorAll("#wf-blackboard .bb-changed").length;
    setBadge("wf-blackboard", changed, false);
    const robots = document.querySelectorAll("#fleet-cards .fleet-card, #fleet-cards > *").length;
    setBadge("fleet", robots, false);
    const andonText = (document.getElementById("andon-active-count") || {}).textContent || "0";
    const alarms = parseInt(andonText, 10) || 0;
    setBadge("andon", alarms, true);
    if (alarms > 0 && !isOpen("andon") && !document.body.classList.contains("focus-mode")) open("andon");
  }

  function mount() {
    PANELS.forEach(mountPanel);
    const collapseBtn = document.getElementById("btn-collapse-all");
    const expandBtn = document.getElementById("btn-expand-all");
    const focusBtn = document.getElementById("btn-focus-mode");
    if (collapseBtn) collapseBtn.addEventListener("click", collapseAll);
    if (expandBtn) expandBtn.addEventListener("click", expandAll);
    if (focusBtn) focusBtn.addEventListener("click", () => focusMode(!document.body.classList.contains("focus-mode")));
    const exitBtn = document.getElementById("btn-exit-focus");
    if (exitBtn) exitBtn.addEventListener("click", () => focusMode(false));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && document.body.classList.contains("focus-mode")) focusMode(false);
    });
    refreshBadges();
  }

  window.AMRPanels = { open: open, setOpen: setOpen, isOpen: isOpen, collapseAll: collapseAll, expandAll: expandAll, focusMode: focusMode, refreshBadges: refreshBadges, setBadge: setBadge };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
