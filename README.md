## What's New in v12.1.0

- Restores the v11.2.3-style single-page layout with Workflow Lab and factory floor together at the top.
- Keeps every panel open and visible, with no collapsible-panel, Collapse all, Focus mode, or hidden More-tab controls.
- Preserves the 12 Jobs, latched faults, Workflow Lab levels, workflow builder, Spider web / Workflow / Bracket views, Python view, True (1) / False (0) labels, and browser saved workflows.
- Restores normal vertical scrolling on iPhone-sized screens.

## What's New in v12.0.1
- The canvas is a pannable dotted workspace. The grid follows pan and zoom, scrollbars reach past the last card, and Fit View stays at a readable size.
- Spider web is the default layout: a force-directed web with curved edges. Workflow is a tidy top-down tree with straight diagonal arrows. Bracket stays left-to-right.

## What's New in v12.0.0

Straight simulator and jobs. The main screen is the workflow builder beside the Floor HMI. Jobs unlock in order, and a fault stays latched until the tree changes and the fault is reset.

## What's New in v11.2.6
- The Visual Tree is a draggable web of readable node cards, with curved SUCCESS and FAIL lines, pan, zoom, and Re-layout.
- The page uses the full window on wide screens. The web canvas and Floor HMI map are larger, and robot icons and labels are easier to read.
- Parked robots sit farther apart in the charge bays so their ID labels and CHARGING tags stay readable.
- The Visual Tree Layout control switches Workflow, Spider web, and Bracket. Workflow is the default cascade. The choice is saved and restored.

## What's New in v11.2.5
- User-facing logic values show Python `True (1)` and `False (0)`. Missing values show `None`. Raw JSON exports still use true, false, and null.
- Agents in this repo follow `.cursor/rules/python-logic-style.mdc`: True/False first, then 1/0, with `and` / `or` / `not` in code.
- The Workflow Lab has a Python tab that turns the nodes you placed into commented Python, with Copy and Download .py.

## What's New in v11.2.4
- The page is tighter: one header row, one lab tab row, and collapsible panels so the tree and floor stay in view.
- The palette sits left of the tree on a wide screen. The blackboard is a compact grid and stays closed until the first step.
- Idle shifts show a one-line KPI summary. The full KPI strip opens when a fault is active.

## What's New in v11.2.3
- The simulator is a workflow lab with many possible faults. A lost or mismatched load record is one of those faults, not the main story.
- The first screen leads with the Workflow Lab and the factory floor. Open faults count blocked paths, PLC timeouts, and load-record mismatches together.
- The Manual Move Lab is still available as one recovery exercise.

## What's New in v11.2.2
- The Workflow Lab and the live factory floor sit together at the top. On a wide screen they sit side by side. On a phone they stack, lab first, then the floor.
- Running a workflow still drives T3L2-07 on the floor, so you can build a tree and watch the robot and loads react.
- Learning modes stay available in a collapsed panel under the floor.

## What's New in v11.2.1
- The Workflow Lab opens first. Click a node to expand it, drag palette nodes onto the tree, and build with AND, OR, and IF.
- Level 9 is the plant workflow from the pictures: Start, Track Load, Load on Robot?, Robot Ready?, and the Tophatt steps.
- Learning modes stay available in a collapsed panel under the floor.

## What's New in v11.2
- **Learning modes:** Beginner, Casual, and Advanced. Each mode explains the same sections at a different depth.
- **Boolean logic:** a sectioned lesson on 1/0, AND, OR, NOT, and IF, with on/off switches you can try.
- Includes the v11.1.2 Lost Load Recovery polish: 1/0 status questions, a VDA true/false legend, Supervisor confirm on escalate, Case G idle pause, one next-step line, and no-spoiler fix choices.

## What's New in v11.1.2
- Lost Load Recovery polish: 1/0 status questions, a VDA true/false legend, Supervisor confirm on escalate, and Case G no longer pauses an idle robot.
- One next-step line, the goal checklist at the top, and a collapsed How to debug panel.
- Fix choices stay hidden until the learner marks the first 0 and the cancel source.

## What's New in v11.1.1
- Pause/recover keeps a paused mission held and resumable after a manual move. The workflow suspends instead of cancelling, and records do not roll back to lineside.
- REC holds the load as on robot, unconfirmed. Cart scan waits until `positionInitialized` is 1, then the confirmed scan reconciles WMS.
- Case F starts with fleet and WMS still showing the load on the robot.
- Learner-facing logic labels use True (1) and False (0). The VDA JSON snapshot still prints true, false, and null.

## What's New in v11.1
- **Manual Move → Lost Load Recovery lab:** beginner recovery workflow after an operator pushes, jogs, or e-stops a T3L2 that is on a mission or carrying a load. Cases A–G, decisions D1–D5, VDA 5050 2.1.0 state, three-way ledger reconciliation, and a fleet-vs-WMS debug view.
- **Plant workflow diagnosis (doc v1.1):** node tree with Complete vs SUCCESS/FAIL, live Load on Robot? constraint values, cancel-source debug question, snapshot vs wait-and-retry, fault toggles, fix-it re-run, and unconfirmed-load recovery.
- Visible app version is **v11.1**.

## What's New in v8.0
- **12-Part Manufacturing Catalog + QPC Bin Engine (`parts.js`):** 12 industrial parts with distinct order quantities. `binsRequired = ceil(Order Qty / QPC)` yields 4 parts with 1 bin, 4 with 2 bins and 4 with 3 bins (24 bins total). Each bin gets its own LPN such as `LPN-1009-B2OF3`.
- **Parts & QPC (12) panel:** KPI pills, editable Order Qty / QPC steppers that recalculate bins and per-bin fill live, per-part delivery progress, Dispatch Part, Dispatch 12-Part Wave, and Reset Defaults.
- **Integration:** Part + bin labels on the 2D floor and fleet cards, part fields in VDA 5050 `loads[]`, the 3-Way Monitor and the WMS Reconciliation Queue, a Part dropdown in the Mission Dispatcher, and a Part Load Selector in the Workflow Lab Blackboard.

## What's New in v7.0
- **Visual Node-and-Wire Flowchart Canvas (tree-canvas.js):** Default view inside the Workflow Lab (with an instant **Visual Tree | List View** switcher synced to the same tree model). Auto-lays out non-overlapping (x, y) node boxes and smooth Bezier SVG wires with arrowheads, animated traveling signal pulses during **Step Next** / **Run Tree**, tap-to-select parent/node editing, a **Selected Node Inspector Bar** (station/retry param dropdown, move left/right, Breakpoint toggle, Delete, Blackboard Reads/Writes), and **Fit View / Zoom - / Zoom +** with touch scrolling for iPhone and desktop.
- **Spoiler-Free Beginner Tutorial Guide (Tutorial Guide):** 5-section collapsible guide covering Behavior Tree Basics (with an unrelated Coffee Bot example), Blackboard Memory table, Node Reference Cards (Reads/Writes), 5-Step AMR Debugging Method, and No-Spoilers Lab Briefings — plus Socratic **Need a Hint?** nudges with zero leaked answer sequences.

# Sonic T3L2 AMR Fleet & Load-Handoff Workflow Simulator (v6)

**Live Demo:** https://acpatstat.github.io/amr-workflow-sim/

An interactive, zero-dependency dark-mode **Sonic T3L2 multi-AMR SCADA/HMI simulator** and **Beginner Behavior Tree Workflow Debug Lab**. Build a workflow, watch the factory floor, and debug many possible faults. A lost or mismatched load record is one possible bug.

## What's New in v6 — Workflow Tree Builder & Beginner Debug Lab

- **Visual Behavior Tree Builder (`workflows.js`):**
  - Tap-friendly tree editor (works smoothly on iPhone & desktop — no fragile drag-and-drop) with **Control Nodes** (`SEQUENCE`, `FALLBACK`, `RETRY`) and **12 Action/Condition Nodes** (`MOVE_TO`, `LIFT_UP`, `LIFT_DOWN`, `CHECK_DECK_SENSOR`, `SCAN_LPN_RFID`, `BIND_LOAD_TO_LEDGER`, `CLEAR_LOAD_LOCAL`, `WAIT_PLC_READY`, `SEND_TRANSFER_REQ`, `WAIT_TRANSFER_ACK`, `RELEASE_LOAD_ON_ACK`, `CHARGE_IF_LOW`).
  - Tap any node's **Breakpoint dot (`●`)**, **Move Up (`↑`)**, **Move Down (`↓`)**, **Edit Param**, or **Delete (`✕`)**, or start from scratch with **Blank Tree**, **Save Custom Tree**, and **Export / Import JSON**.
- **Step-by-Step Debugger & Live Blackboard:**
  - **▶ Run Tree**, **⏭ Step Next**, **⏸ Pause**, and **↺ Reset Run** drive **`T3L2-07` live on the 2D SVG factory floor**, toggle **CONV-PLC LEDs**, and stream **VDA 5050 MQTT packets** while updating the live Blackboard (`robotPos`, `deckOccupied`, `scannedLpn`, `boundLoadId`, `wmsLedgerLoadId`, `plcReady / plcAck`).
- **5 Progressive Beginner Debug Labs (with Auto-Pass Verification & Hints):**
  1. **Level 1: Missing load bind** — Fix a 4-node workflow that drops pallets with `boundLoadId = null`. This is one possible bug.
  2. **Level 2: Wrong Order (Backwards Lift & Early Wipe)** — Remove `CLEAR_LOAD_LOCAL` and fix `LIFT_DOWN` running before `MOVE_TO DROP-04`.
  3. **Level 3: Fault Recovery with a Fallback Branch** — Recover `boundLoadId` after a simulated mid-transit Wi-Fi glitch.
  4. **Level 4: Conveyor PLC Handshake Bug** — Insert the 3-step electrical handshake (`WAIT_PLC_READY` → `SEND_TRANSFER_REQ` → `WAIT_TRANSFER_ACK`) before `RELEASE_LOAD_ON_ACK`.
  5. **Level 5: Sandbox** — Start with a blank `SEQUENCE` root and build a complete workflow from scratch!

## Previous Features (v1–v5) Included

- **Sonic T3L2 Hardware & Top-Module Customizer** (`Lift-Deck`, `Powered Roller Conveyor`, `Tugger / Cart Hitch`, 3–5 live units, speed/payload/LiDAR/battery tuning, live VDA 5050 Factsheet)
- **Interactive Floor Layout Editor** (relocate or add stations live across the 18-node A* grid)
- **Traffic & Bottleneck Heatmap Overlay** (`heatmap.js`) + **Automated 12-Mission A/B Benchmark Scorecard** (`benchmark.js`)
- **ISA-18.2 Andon Alarm Board & MTTR Tracker** (`andon.js`) + **Shift Timeline Incident Replay** (`timeline.js`) + **VDA 5050 MQTT/WebSocket Broker Bridge** (`broker.js`)

## Running Locally

Zero build step or dependencies required — open `index.html` in any modern browser or serve with:

```bash
python3 -m http.server 8000
```
