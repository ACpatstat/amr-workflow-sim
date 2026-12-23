# Sonic T3L2 AMR Fleet & Load-Handoff Workflow Simulator (v5)

**Live Demo:** https://acpatstat.github.io/amr-workflow-sim/

An interactive, zero-dependency dark-mode **Sonic T3L2 multi-AMR SCADA/HMI simulator** demonstrating why Autonomous Mobile Robots lose asset/load state across factory workflows — and how **Persistent Vehicle Asset-Ledgers, VDA 5050 Zone Reservations, Dynamic A* Rerouting, Two-Phase Commit (2PC) Conveyor PLC Interlocks, and RFID/Barcode Auto-Verification** solve it.

## What's New in v5

- **Sonic T3L2 Hardware & Top-Module Customizer (`T3L2 Config`):**
  - Live-switch Top Modules (**Lift-Deck**, **Powered Roller Conveyor**, **Tugger / Cart Hitch**) with dynamic SVG chassis rendering.
  - Scale active fleet size between **3, 4, or 5 units** (`T3L2-07`, `T3L2-12`, `T3L2-19`, `T3L2-24`, `T3L2-31`) and tune **Max Speed (0.8–2.2 m/s)**, **Max Payload (300–1500 kg)**, **LiDAR Protective Field (0.8–2.5 m)**, and **Battery Drain Rate (0.5x–2.0x)** — immediately reflected in physics, SVG safety arcs, and the live VDA 5050 Factsheet.
- **Toggleable Floor Traffic & Bottleneck Heatmap Overlay (`heatmap.js`):**
  - Tracks per-node dwell ticks, zone contention hits, and fault/ghost-load incidents across the 18-node graph.
  - Renders glowing cyan → amber → crimson SVG heat circles with intensity percentages and a live **Top Bottleneck** readout pill.
- **Automated A/B Benchmark Runner & Executive Scorecard (`benchmark.js`):**
  - Deterministic side-by-side 12-mission wave with identical injected faults (E-Stop, Wi-Fi Drop, CONV-PLC Handshake Timeout, Forklift Blockage) comparing **Mode A (Stateless + Photo-Eye)** vs. **Mode B (VDA 5050 + RFID)**.
  - Reports Missions Completed, Ghost Loads, Auto-Reconciled Loads, Data Integrity %, Orphaned PLC Transfers, Avg Recovery Time, and Estimated Manual Intervention Minutes Saved per 12-hr Shift, with **Copy Markdown Report** and **Download Benchmark JSON**.
- **ISA-18.2 Andon Alarm Board & MTTR Tracker (`andon.js`):**
  - Topbar **Stack Light** indicator (Green / Amber / Flashing Red), ISA-18.2 severity pills (`CRITICAL`, `WARNING`, `INFO`), per-alarm **Ack** + **Ack All**, and live **MTTR (Mean Time To Recover)** tracking.

## Architecture & Modules

- `index.html` / `styles.css` — Responsive industrial dark-mode SCADA/HMI layout (desktop + iPhone)
- `pathfinding.js` — 18-node A* shortest-path router with dynamic obstacle avoidance & live Floor Layout Editor
- `heatmap.js` — Per-node dwell, contention & fault bottleneck heatmap overlay
- `benchmark.js` — Deterministic 12-mission Mode A vs. Mode B executive scorecard engine
- `andon.js` — ISA-18.2 alarm manager, stack light state machine & MTTR calculator
- `timeline.js` — Shift snapshot ring buffer & incident replay engine
- `broker.js` — VDA 5050 v2.0.0 MQTT topic simulator, Sonic T3L2 factsheet generator & optional WebSocket bridge
- `ai-copilot.js` — Client-side shift diagnostic engine & natural-language fleet command parser
- `charts.js` — Zero-dependency live SVG telemetry charts
- `app.js` — Multi-AMR simulation loop, zone locks, Conveyor PLC handshake state machine & WMS reconciliation queue

## Running Locally

Zero build step or dependencies required — open `index.html` in any modern browser or serve with:

```bash
python3 -m http.server 8000
```
