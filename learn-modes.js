(() => {
  "use strict";

  const KEY = "sonic_t3l2_learn_mode_v12";
  const MODES = ["beginner", "casual", "advanced"];

  const SECTIONS = [
    {
      id: "floor",
      title: "1. Fleet floor",
      beginner: [
        "The fleet floor is the map of the factory. It sits beside the Workflow Lab so you can watch the robot while you build.",
        "A robot is a machine that drives itself and carries a load. Pick one robot, read its card, and watch where the software says the load is.",
        "A load ID is the name of one cart or pallet, such as LPN-401. LPN means license plate number.",
      ],
      casual: [
        "Use the floor to watch missions, robot mode, and load location. Open a lab when you want one guided fault. Many different faults are possible.",
      ],
      advanced: [
        "Mode A is mission-scoped and can drop loadId at a boundary. Mode B keeps a persistent ledger. Compare both before you trust a single screen.",
        "VDA 5050 state is the robot report. operatingMode, paused, loads[], and positionInitialized are separate fields.",
      ],
    },
    {
      id: "workflow",
      title: "2. Workflow Lab",
      beginner: [
        "A workflow is a list of steps the robot follows. A Behavior Tree is one way to write that list.",
        "Step 1: open Workflow Lab. Step 2: read the brief. Step 3: tap Step Next and watch the blackboard and the factory floor beside the lab.",
        "The blackboard is the robot's memory for this run. If a value stays empty, the next step may fail.",
      ],
      casual: [
        "Build or repair the tree, then step it. Use a hint only after you have watched one full run.",
      ],
      advanced: [
        "SEQUENCE stops on the first FAILURE. FALLBACK tries the next child after a FAILURE. RETRY repeats a child.",
        "A condition node reads blackboard fields. An action node writes them. Order matters.",
      ],
    },
    {
      id: "recovery",
      title: "3. Manual move recovery",
      beginner: [
        "This lab is one recovery exercise. It starts when someone pushes a robot, or moves a cart, during a job.",
        "A lost or mismatched load record is one possible bug. Other labs cover blocked paths, PLC timeouts, and wrong routes.",
        "Pause holds a job so it can continue. Cancel deletes the job. Those are different choices.",
        "Before you release the robot, the fleet record, the WMS record, and the cart scan must name the same place.",
      ],
      casual: [
        "Run one case, recover the records, then use the debug view to find the first disagreement.",
      ],
      advanced: [
        "Entering MANUAL clears an unpaused order in VDA 5050. This lab keeps a paused order held so you can practice resume.",
        "loads[] is omitted when the load state is unknown. An empty loads[] means the robot is unloaded.",
      ],
    },
    {
      id: "logic",
      title: "4. Boolean logic, AND, and IF",
      beginner: [
        "Boolean logic uses only two values: True (1) and False (0). True (1) means yes or on. False (0) means no or off.",
        "Python writes True/False with a capital letter, True equals 1 and False equals 0, and AND/OR/NOT are written and, or, not.",
        "AND means every input must be True (1). If any input is False (0), the AND result is False (0).",
        "OR means at least one input must be True (1). The OR result is False (0) only when every input is False (0).",
        "NOT flips the value. not True (1) = False (0). not False (0) = True (1).",
        "IF asks a question. IF the question is True (1), do the yes path. IF the question is False (0), do the no path.",
        "Worked example: IF the load is on the deck AND the robot is in automatic mode, the check can pass. If either value is False (0), the check fails.",
      ],
      casual: [
        "AND needs every input at True (1). OR needs one input at True (1). IF sends the workflow down the yes path or the no path.",
        "When a check fails, find the first input that is False (0). That is usually the useful clue.",
      ],
      advanced: [
        "A mixed check such as HAS_LOAD AND ID match AND automatic mode fails when any term is False (0), even if the load is physically present.",
        "IF is a branch. AND and OR are the tests inside that branch. Keep load questions and robot-ready questions in separate checks when you can.",
        "Short-circuit thinking: in an AND, stop at the first False (0). In an OR, stop at the first True (1).",
      ],
    },
    {
      id: "dispatch",
      title: "5. AI Dispatcher",
      beginner: [
        "The dispatcher is software that chooses a robot and a station for a job.",
        "A guardrail is a rule that can stop an unsafe choice before the robot moves.",
      ],
      casual: [
        "Run one scenario and read the trace from prompt to dispatch.",
      ],
      advanced: [
        "Compare a loose tool schema with a strict schema. The validator can reject a plan and ask for a retry.",
      ],
    },
    {
      id: "parts",
      title: "6. Parts and QPC",
      beginner: [
        "QPC means quantity per container. It tells you how many pieces fit in one bin.",
        "Bins required = order quantity divided by QPC, rounded up.",
      ],
      casual: [
        "Change order quantity or QPC and watch the bin count change.",
      ],
      advanced: [
        "Each bin gets its own LPN. A 3-bin order is three loads, not one load with a bigger label.",
      ],
    },
  ];

  let mode = "beginner";
  let loadOn = 1;
  let autoOn = 1;
  let root = null;

  function bit(v) {
    return v ? 1 : 0;
  }

  function andBit(a, b) {
    return a === 1 && b === 1 ? 1 : 0;
  }

  function orBit(a, b) {
    return a === 1 || b === 1 ? 1 : 0;
  }

  function notBit(a) {
    return a === 1 ? 0 : 1;
  }

  function save() {
    try { localStorage.setItem(KEY, mode); } catch (_) {}
  }

  function load() {
    try {
      const saved = localStorage.getItem(KEY);
      if (MODES.indexOf(saved) >= 0) mode = saved;
    } catch (_) {}
  }

  function copyFor(section) {
    if (mode === "advanced") return section.advanced;
    if (mode === "casual") return section.casual;
    return section.beginner;
  }

  function renderLogicLab() {
    const a = bit(loadOn);
    const b = bit(autoOn);
    const both = andBit(a, b);
    const either = orBit(a, b);
    const flipped = notBit(a);
    const ifText = both === 1
      ? "IF result is True (1), so the yes path runs."
      : "IF result is False (0), so the no path runs. Look at which input is False (0).";
    return (
      '<div class="logic-play" id="logic-play">' +
        "<h4>Try AND and IF</h4>" +
        '<p>Set each switch to on or off. On = True (1). Off = False (0). Then read the results.</p>' +
        '<p>Python writes True/False with a capital letter, True equals 1 and False equals 0, and AND/OR/NOT are written and, or, not.</p>' +
        '<div class="logic-switches">' +
          '<button type="button" class="btn btn-sm" data-logic="load">Load on deck: ' + (a ? "on" : "off") + " (" + (window.PyLabels ? window.PyLabels.boolText(a) : a) + ")</button>" +
          '<button type="button" class="btn btn-sm" data-logic="auto">Robot in automatic mode: ' + (b ? "on" : "off") + " (" + (window.PyLabels ? window.PyLabels.boolText(b) : b) + ")</button>" +
        "</div>" +
        '<ol class="logic-results">' +
          "<li>Load on deck = " + (window.PyLabels ? window.PyLabels.boolHtml(a) : a) + "</li>" +
          "<li>Automatic mode = " + (window.PyLabels ? window.PyLabels.boolHtml(b) : b) + "</li>" +
          "<li>Load AND automatic = " + (window.PyLabels ? window.PyLabels.boolHtml(both) : both) + ". AND is True only when both inputs are True.</li>" +
          "<li>Load OR automatic = " + (window.PyLabels ? window.PyLabels.boolHtml(either) : either) + ". OR is True when at least one input is True.</li>" +
          "<li>NOT load = " + (window.PyLabels ? window.PyLabels.boolHtml(flipped) : flipped) + ". NOT flips True to False and False to True.</li>" +
          "<li>IF (load AND automatic) THEN yes path ELSE no path. " + ifText + "</li>" +
        "</ol>" +
        (mode === "beginner"
          ? "<p>Numbered steps: 1. Read the two inputs. 2. Compute AND. 3. Use that True (1) or False (0) as the IF question.</p>"
          : "") +
        (mode === "advanced"
          ? "<p>Truth table for AND: True (1) and True (1) = True (1). True (1) and False (0) = False (0). False (0) and True (1) = False (0). False (0) and False (0) = False (0). IF does not compute a new logic value by itself. It chooses a path from True (1) or False (0).</p>"
          : "") +
      "</div>"
    );
  }

  function render() {
    if (!root) return;
    document.body.classList.remove("mode-beginner", "mode-casual", "mode-advanced");
    document.body.classList.add("mode-" + mode);
    const buttons = MODES.map((m) =>
      '<button type="button" class="learn-mode-btn' + (m === mode ? " active" : "") + '" data-learn-mode="' + m + '">' +
        (m === "beginner" ? "Beginner" : m === "casual" ? "Casual" : "Advanced") +
      "</button>"
    ).join("");
    const sections = SECTIONS.map((section) => {
      const lines = copyFor(section).map((line, i) => "<li>" + line + "</li>").join("");
      return (
        '<article class="learn-section" id="learn-' + section.id + '">' +
          "<h3>" + section.title + "</h3>" +
          "<ol>" + lines + "</ol>" +
          (section.id === "logic" ? renderLogicLab() : "") +
        "</article>"
      );
    }).join("");
    root.innerHTML =
      '<div class="learn-head">' +
        "<div><strong>Learning mode</strong><p>Beginner explains each term. Casual is shorter. Advanced adds the field names and the logic rules.</p></div>" +
        '<div class="learn-mode-switch" role="group" aria-label="Learning mode">' + buttons + "</div>" +
      "</div>" +
      '<div class="learn-sections">' + sections + "</div>";
  }

  function onClick(e) {
    const modeBtn = e.target.closest("[data-learn-mode]");
    if (modeBtn) {
      mode = modeBtn.getAttribute("data-learn-mode");
      save();
      render();
      return;
    }
    const logicBtn = e.target.closest("[data-logic]");
    if (!logicBtn) return;
    if (logicBtn.getAttribute("data-logic") === "load") loadOn = loadOn ? 0 : 1;
    if (logicBtn.getAttribute("data-logic") === "auto") autoOn = autoOn ? 0 : 1;
    render();
  }

  function mount() {
    root = document.getElementById("learn-modes-root");
    if (!root) return;
    load();
    root.addEventListener("click", onClick);
    render();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();

  window.AMRLearnModes = { render: render, getMode: () => mode };
})();
