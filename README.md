# AMR Fleet & Load-Handoff Workflow Simulator

**Live Demo:** https://acpatstat.github.io/amr-workflow-sim/

An interactive, dark-mode industrial HMI & telemetry simulator demonstrating **why Autonomous Mobile Robots (AMRs) lose asset/load state across factory workflows** — and how a **Persistent Vehicle Asset-Ledger + VDA 5050 Atomic Handoffs** solve it.

## What You Can Simulate

- **2D Factory Floor HMI:** Interactive vector floor grid featuring Pick Station (`STN-PICK-01`), Buffer Rack (`STN-BUF-02`), Conveyor PLC Interlock (`STN-CONV-03`), Outbound Drop Station (`STN-DROP-04`), and Charging Dock (`STN-CHG-05`) with live AMR kinematics, lidar safety field, and physical payload badges.
- **Architecture Toggle (Compare Side-by-Side):**
  - **Mode A — Stateless / Mission-Scoped:** Demonstrates how mission-boundary transitions, fault/abort resets, and presence-only photo-eyes wipe `loadId` while a physical pallet remains on the robot ("Ghost Load").
  - **Mode B — Persistent Asset-Ledger + VDA 5050:** Binds Asset ID (`PALLET-4821`) to the vehicle's persistent ledger, enforces atomic two-phase handoff ACKs (`pick_confirmed`, `in_transit`, `drop_confirmed`), and runs a mandatory reconciliation gate on manual recovery.
- **3-Way Source-of-Truth Monitor:** Live comparison of **Physical Deck Sensor**, **Fleet Manager State**, and **WMS Inventory Ledger**.
- **Fault Injection & Recovery:** Inject `E-Stop`, `Obstacle`, `Wi-Fi Drop`, or `Mission Abort` at any point and test `Manual Recovery`.
- **Live VDA 5050 Telemetry Inspector & Event Log:** Real-time JSON state packets and filterable reconciliation logs.
- **Built-in Engineering Notes Drawer:** Concise architectural breakdown of the 5 root causes of dropped AMR loads and the production fix.

## Running Locally

Zero build step or dependencies required — open `index.html` directly in any modern browser, or serve with:

```bash
python3 -m http.server 8000
```
