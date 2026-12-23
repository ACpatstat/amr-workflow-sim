# AMR Fleet & Load-Handoff Workflow Simulator (v3)

**Live Demo:** https://acpatstat.github.io/amr-workflow-sim/

An interactive, zero-dependency dark-mode **multi-AMR SCADA/HMI simulator** demonstrating why Autonomous Mobile Robots lose asset/load state across factory workflows — and how **Persistent Vehicle Asset-Ledgers, VDA 5050 Zone Reservations, Dynamic A* Rerouting, Two-Phase Commit (2PC) Conveyor PLC Interlocks, and RFID/Barcode Auto-Verification** solve it.

## What's New in v3

- **Dynamic A* Pathfinding & Clickable Floor Obstacles (`pathfinding.js`):**
  - 18-node connected 3-row factory aisle graph with a dedicated mid-bypass detour lane.
  - Planned A* path polylines rendered per active AMR; click any aisle node on the SVG floor or use **Drop Forklift Blockage** / **Clear Obstacles** to watch live detouring and `PATH_BLOCKED` VDA 5050 telemetry errors.
- **Conveyor PLC I/O Handshake Monitor (`CONV-PLC`) + PLC Timeout Fault:**
  - Six illuminated 24V/PROFINET discrete I/O LEDs (`AMR_IN_POSITION`, `LOAD_PRESENT_DECK`, `CONV_READY_TO_RCV`, `TRANSFER_REQ`, `TRANSFER_ACK`, `SAFETY_INTERLOCK_OK`) animated during `CONV-PLC` roller handoffs.
  - **PLC Handshake Timeout** fault compares Mode A (orphaned Ghost Load) against Mode B atomic 2PC `PENDING_COMMIT` hold until interlock recovery.
- **AI Fleet Copilot & Natural-Language Command Bar (`ai-copilot.js`):**
  - Real-time shift root-cause diagnostics with 1-click **Apply Recommended Fix**.
  - Natural-language command bar with clickable chips (`dispatch rush LPN-904 from PICK-01 to DROP-04`, `fault estop AMR-07`, `fault plc`, `block aisle`, `reconcile all`, `switch to vda5050`, `stress test`).
- **Live SVG Telemetry Charts (`charts.js`):**
  - Real-time **Data Integrity %** chart (with `M-A` / `M-B` mode-switch markers) and **Completed Missions vs. Ghost Loads** chart.
- **Playback Speed Controls, +6 Stress Test & 4-Stage Guided Demo Walkthrough:**
  - `Pause / Resume`, speed buttons (`0.5x`, `1x`, `2x`, `4x`), `+6 Stress Test`, and a 1-click 4-stage interactive **Demo Walkthrough** (`Next Step`, `Auto-Play`, `Exit`).

## Architecture & Modules

- `index.html` / `styles.css` — Responsive industrial dark-mode SCADA/HMI layout (desktop + mobile)
- `pathfinding.js` — 18-node A* shortest-path router with dynamic obstacle avoidance
- `ai-copilot.js` — Client-side shift diagnostic engine & natural-language fleet command parser
- `charts.js` — Zero-dependency live SVG telemetry charts
- `app.js` — Multi-AMR simulation loop, VDA 5050 packet generator, zone locks, PLC handshake state machine, and WMS reconciliation queue

## Running Locally

Zero build step or dependencies required — open `index.html` in any modern browser or serve with:

```bash
python3 -m http.server 8000
```
