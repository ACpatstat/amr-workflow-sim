# AMR Fleet & Load-Handoff Workflow Simulator (v2)

**Live Demo:** https://acpatstat.github.io/amr-workflow-sim/

An interactive, dark-mode **multi-AMR SCADA/HMI simulator** demonstrating why Autonomous Mobile Robots lose asset/load state across factory workflows — and how **Persistent Vehicle Asset-Ledgers, VDA 5050 Zone Reservations, and RFID/Barcode Auto-Verification** solve it.

## What's New in v2

- **Multi-AMR Fleet (3 Robots) + Traffic Zones & Battery:**
  - Live 3-robot fleet (`AMR-07`, `AMR-12`, `AMR-19`) with distinct colors, live battery drain, automatic Charge Bay routing when low, and clickable robot inspection.
  - Shared intersection zones (`ZONE-A`, `ZONE-B`) rendered live on the SVG floor (green = free, amber = reserved, red = contention). Compare Mode A contention vs. Mode B deterministic VDA 5050 zone yielding.
- **Hardware Sensor Stack Toggle:**
  - Switch between **Photo-Eye Only** (boolean `occupied` — creates Ghost Loads after faults or mission boundaries) and **Photo-Eye + RFID/Barcode** (automatic LPN verification & reconciliation).
- **Custom Mission Dispatcher & Live Queue:**
  - Dispatch custom jobs with Origin, Destination, auto-generated LPN/Asset ID, Priority (`NORMAL` / `RUSH`), and Target Robot (`Auto-Assign Nearest Idle` or specific AMR).
- **Shift KPI Strip + WMS Reconciliation Queue:**
  - Live KPIs: **Missions Completed**, **Ghost Loads**, **Auto-Reconciled**, **Data Integrity %**, **Avg Handoff (ms)**, and **Fleet Utilization %**.
  - Interactive **WMS Exception Queue** with one-click **"Handheld Scan & Reconcile"** to resolve Ghost Loads back into the WMS ledger.
- **Exportable VDA 5050 Incident Report:**
  - **Export Incident JSON** (downloads KPIs, fleet snapshot, exceptions, and the last 25 VDA 5050 telemetry packets) and **Copy Shift Summary**.

## Running Locally

Zero build step or dependencies required — open `index.html` in any modern browser or serve with:

```bash
python3 -m http.server 8000
```
