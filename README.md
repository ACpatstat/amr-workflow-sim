# Sonic T3L2 AMR Fleet & Load-Handoff Workflow Simulator (v4)

**Live Demo:** https://acpatstat.github.io/amr-workflow-sim/

An interactive, zero-dependency dark-mode **Sonic T3L2 multi-AMR SCADA/HMI simulator** demonstrating why Autonomous Mobile Robots lose asset/load state across factory workflows — and how **Persistent Vehicle Asset-Ledgers, VDA 5050 Zone Reservations, Dynamic A* Rerouting, Two-Phase Commit (2PC) Conveyor PLC Interlocks, and RFID/Barcode Auto-Verification** solve it.

## What's New in v4

- **Sonic T3L2 AMR Fleet Upgrade (`T3L2-07`, `T3L2-12`, `T3L2-19`):**
  - Top-down contoured **Sonic T3L2** industrial lift-deck AMR chassis with dual front/rear LiDAR safety scan arcs, load-lock deck indicators, RGB status lightbars, and `T3L2` stencil.
  - Interactive **VDA 5050 v2.0.0 Factsheet** viewer & **Download Factsheet JSON** button (`manufacturer: "Sonic"`, `seriesName: "T3L2"`, clearly labeled simulated default kinematics since no public datasheet exists).
  - AI Fleet Copilot accepts both `T3L2-07` and legacy `AMR-07` aliases.
- **Interactive Floor Layout Editor (`pathfinding.js`):**
  - Toggle **Layout Editor** on the floor toolbar to relocate any station live across the 18-node A* grid or click **+ Add Station** (`PICK`, `BUFFER`, `DROP`, `CHARGE`).
  - Newly placed stations immediately populate the Mission Dispatcher dropdowns and recompute active A* routes; persist or reset layouts via `localStorage`.
- **Shift Timeline Scrubber & Incident Replay (`timeline.js`):**
  - Automatically captures up to 150 shift snapshots on key events (Ghost Loads, PLC Timeouts, Forklift Blockages, Mode/Sensor switches, Reconciliations, Completed Missions) plus periodic ticks.
  - Scrub the timeline bar or jump with **Prev / Next Incident** to replay historical floor states, 3-way Physical/Fleet/WMS sync cards, PLC LEDs, and VDA 5050 packets, then click **Return to Live**.
- **VDA 5050 MQTT / WebSocket Broker Bridge (`broker.js`):**
  - Streams live VDA 5050 v2.0.0 topics (`uagv/v2/Sonic/T3L2-07/order`, `state`, `factsheet`, `connection`) with QoS/retain pills, `msg/s` rate, and topic filtering.
  - Includes an optional **Live WebSocket Bridge (`wss://...`)** input with graceful error handling.

## Architecture & Modules

- `index.html` / `styles.css` — Responsive industrial dark-mode SCADA/HMI layout (desktop + iPhone)
- `pathfinding.js` — 18-node A* shortest-path router with dynamic obstacle avoidance & live station layout manager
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
