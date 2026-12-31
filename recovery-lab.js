(() => {
  "use strict";

  // Sonic T3L2 AMR Fleet Simulator v11.1
  // Lab: Manual Move → Lost Load Recovery
  // Follows the signed-off workflow (10 steps, decisions D1–D5) and VDA 5050 2.1.0.

  const LOAD_ID = "LPN-401";
  const CART_ID = "CART-401";
  const ROBOT_ID = "T3L2-07";
  const LINESIDE = "PICK-01";
  const DROP = "DROP-04";
  const BUFFER = "BUF-02";
  const MAP_ID = "FLOOR-01";
  const CLOCK_START = "14:02:00";

  const GLOSSARY = {
    AMR: "AMR means Autonomous Mobile Robot: a robot that drives itself and carries carts or loads.",
    mission: "A mission (also called a job or an order) is the work the fleet software assigned to the robot, such as pick a load at PICK-01 and drop it at DROP-04.",
    fleet: "The fleet manager (fleet screen) is the software that assigns missions, shows robot mode, and keeps its own copy of where each load is.",
    WMS: "WMS means Warehouse Management System. It is the official plant record of where each load is. The fleet manager and the WMS keep two separate copies.",
    LPN: "LPN means License Plate Number. It is the unique load ID printed or tagged on a cart or pallet, such as LPN-401.",
    VDA: "VDA 5050 is a standard message format that robots and fleet software use to talk to each other. Version 2.1.0 is the version this lab follows.",
    operatingMode: "operatingMode is the VDA 5050 field that says who is in control of the robot. Allowed values are AUTOMATIC, SEMIAUTOMATIC, MANUAL, SERVICE, and TEACHIN.",
    paused: "paused is a VDA 5050 true/false field. When paused is true (shown here as 1), the robot stops moving and the order stays on the robot so it can be resumed later.",
    startPause: "startPause is the VDA 5050 instant action that sets paused to true (1). stopPause sets paused to false (0) and lets the same order continue.",
    cancelOrder: "cancelOrder is the VDA 5050 instant action that deletes the current order. Scheduled and running actions then report actionStatus FAILED.",
    actionStatus: "actionStatus is the VDA 5050 field that says how far an action has gone. Allowed values are WAITING, INITIALIZING, RUNNING, PAUSED, FINISHED, and FAILED.",
    MANUAL: "MANUAL means a person is driving or pushing the robot. VDA 5050 says that when a robot enters or leaves MANUAL, it immediately clears all orders.",
    eStop: "e-stop means emergency stop. It is the safety stop. On VDA 5050 the safetyState.eStop field is NONE when no e-stop is active, and MANUAL when a person must acknowledge the stop at the robot.",
    lineside: "Lineside is the pickup spot next to the production line. In this lab that spot is PICK-01. After a cancel, the software often puts the load record back here.",
    payload: "The payload sensor is the robot's on/off detector for 'is a load sitting on my deck right now?' On means a load is present. Off means the deck is empty.",
    cartScan: "A cart ID scan reads the label on the cart (RFID or QR). RFID is a radio tag. QR is a square barcode. The scan proves which cart is where.",
    localizationScore: "localizationScore is a number from 0 to 1 that estimates how sure the robot is about its map position. 0 means unknown. 1 means fully known. VDA 5050 says this value is only for logging and visualization, so this lab never uses it to decide whether the robot may be released.",
    positionInitialized: "positionInitialized is a required VDA 5050 true/false field on agvPosition. 1 means the robot's map position has been initialized. 0 means it has not. This lab blocks release until positionInitialized is 1.",
    initPosition: "initPosition is the VDA 5050 instant action that resets the robot's pose. Its parameters are x, y, theta, mapId, and lastNodeId. Its actionStatus goes INITIALIZING, then FINISHED or FAILED.",
    loads: "loads[] is the VDA 5050 list of loads the robot is carrying. If the robot cannot tell whether it has a load, the whole loads field is omitted. An empty list [] means the robot is unloaded. Those two states are not the same.",
    loadIdEmpty: "Each load has loadId, loadType, and loadPosition. If the robot can identify loads but has not identified this one yet, loadId is an empty string.",
    errors: "errors[] is the VDA 5050 list of active problems. Each entry has errorType and errorLevel. errorLevel is WARNING or FATAL.",
    rollback: "A rollback means the software puts a record back to the last place it had confirmed, even if the real load has moved since then.",
    reconcile: "Reconcile means compare records until they say the same thing. In this lab the fleet record, the WMS record, and the sensor or cart scan must all agree on the load ID and its location.",
    relocalize: "Re-localize means tell the robot where it is again, usually at a known marker or painted spot on the floor.",
    correlation: "A correlation ID is a shared tag that lets you line up a fleet log line with a WMS log line for the same load and the same moment.",
    HAS_LOAD: "HAS_LOAD is a 1/0 robot property. 1 means the payload sensor says a load is on the deck. 0 means the deck is empty.",
    CARRIER_ID: "CARRIER_ID is the cart or carrier identity, such as CART-401. LOAD_ID is the load identity, such as LPN-401. Robot.LOAD_ID is the identity the robot currently thinks it is carrying.",
    IN_AUTO: "IN_AUTOMATIC_OP_MODE is a 1/0 robot property. 1 means the robot is in automatic operation. 0 means it is not, for example after a manual push or jog.",
    GROUP: "HAS_GROUP_ID TEST and HAS_GROUP_ID MAINTENANCE are 1/0 flags. 1 means the robot currently belongs to that group. The constraint uses NOT, so a 1 on either flag makes that part of the AND become 0.",
    ANDOR: "AND means every input must be 1 for the result to be 1. OR means at least one input must be 1. NOT flips 1 to 0 and 0 to 1.",
    Tophatt: "Tophatt is the drop station name used in this workflow. Lineside is the pickup spot. SUCCESS and FAIL are the two outputs of a decision node.",
  };

  const CASES = {
    A: {
      id: "A",
      title: "Push before pickup is confirmed",
      recoverHintPath: "pause",
      start: {
        robotFloor: LINESIDE,
        robotMap: LINESIDE,
        physicalLoad: LINESIDE,
        fleetLoad: LINESIDE,
        wmsLoad: LINESIDE,
        pickupConfirmed: false,
        dropStarted: false,
        dropConfirmed: false,
        payload: "off",
        positionInitialized: true,
        localizationScore: 0.91,
        pickStatus: "RUNNING",
        dropStatus: null,
        missionActive: true,
      },
      afterMove: {
        robotFloor: "AISLE-N",
        physicalLoad: LINESIDE,
        payload: "off",
        lost: false,
        localizationScore: 0.74,
      },
      brief:
        "T3L2-07 is at PICK-01. The pick action is still RUNNING, so pickup is not confirmed yet. The load LPN-401 is still sitting at lineside. An operator is about to push the robot.",
    },
    B: {
      id: "B",
      title: "Push after pickup is confirmed",
      recoverHintPath: "pause",
      start: {
        robotFloor: "AISLE-MID",
        robotMap: "AISLE-MID",
        physicalLoad: "ON_ROBOT",
        fleetLoad: "ON_ROBOT",
        wmsLoad: "ON_ROBOT",
        pickupConfirmed: true,
        dropStarted: false,
        dropConfirmed: false,
        payload: "on",
        positionInitialized: true,
        localizationScore: 0.88,
        pickStatus: "FINISHED",
        dropStatus: "WAITING",
        missionActive: true,
      },
      afterMove: {
        robotFloor: "AISLE-E",
        physicalLoad: "ON_ROBOT",
        payload: "on",
        lost: false,
        localizationScore: 0.71,
      },
      brief:
        "Pickup is confirmed. LPN-401 is on T3L2-07 and the robot is mid-route toward DROP-04. An operator is about to push the robot while it is carrying the load.",
    },
    C: {
      id: "C",
      title: "Mid-route with e-stop",
      recoverHintPath: "estop",
      start: {
        robotFloor: "AISLE-MID",
        robotMap: "AISLE-MID",
        physicalLoad: "ON_ROBOT",
        fleetLoad: "ON_ROBOT",
        wmsLoad: "ON_ROBOT",
        pickupConfirmed: true,
        dropStarted: false,
        dropConfirmed: false,
        payload: "on",
        positionInitialized: true,
        localizationScore: 0.86,
        pickStatus: "FINISHED",
        dropStatus: "WAITING",
        missionActive: true,
      },
      afterMove: {
        robotFloor: "AISLE-MID",
        physicalLoad: "ON_ROBOT",
        payload: "on",
        lost: false,
        localizationScore: 0.8,
      },
      brief:
        "T3L2-07 is mid-route with LPN-401 on the deck. A person steps into the aisle. This is a safety stop, not a planned jog.",
    },
    D: {
      id: "D",
      title: "Pushed off the map",
      recoverHintPath: "pause",
      start: {
        robotFloor: "AISLE-MID",
        robotMap: "AISLE-MID",
        physicalLoad: "ON_ROBOT",
        fleetLoad: "ON_ROBOT",
        wmsLoad: "ON_ROBOT",
        pickupConfirmed: true,
        dropStarted: false,
        dropConfirmed: false,
        payload: "on",
        positionInitialized: true,
        localizationScore: 0.84,
        pickStatus: "FINISHED",
        dropStatus: "WAITING",
        missionActive: true,
      },
      afterMove: {
        robotFloor: "OFF-MAP",
        physicalLoad: "ON_ROBOT",
        payload: "on",
        lost: true,
        localizationScore: 0.18,
        positionInitialized: false,
        robotMap: "UNKNOWN",
      },
      brief:
        "T3L2-07 is carrying LPN-401. An operator pushes it past the mapped aisle into an unmapped corner. The fleet map pin and the real floor position may no longer match.",
    },
    E: {
      id: "E",
      title: "Push before drop-off",
      recoverHintPath: "pause",
      start: {
        robotFloor: DROP,
        robotMap: DROP,
        physicalLoad: "ON_ROBOT",
        fleetLoad: "ON_ROBOT",
        wmsLoad: "ON_ROBOT",
        pickupConfirmed: true,
        dropStarted: false,
        dropConfirmed: false,
        payload: "on",
        positionInitialized: true,
        localizationScore: 0.93,
        pickStatus: "FINISHED",
        dropStatus: "WAITING",
        missionActive: true,
      },
      afterMove: {
        robotFloor: "AISLE-S",
        physicalLoad: "ON_ROBOT",
        payload: "on",
        lost: false,
        localizationScore: 0.77,
      },
      brief:
        "T3L2-07 has arrived at DROP-04. The drop action is still WAITING, so drop-off has not started. LPN-401 is still on the deck. An operator is about to push the robot away.",
    },
    F: {
      id: "F",
      title: "Drop-off done, confirmation pending",
      recoverHintPath: "pause",
      start: {
        robotFloor: DROP,
        robotMap: DROP,
        physicalLoad: DROP,
        fleetLoad: "ON_ROBOT",
        wmsLoad: "ON_ROBOT",
        pickupConfirmed: true,
        dropStarted: true,
        dropConfirmed: false,
        payload: "off",
        positionInitialized: true,
        localizationScore: 0.9,
        pickStatus: "FINISHED",
        dropStatus: "RUNNING",
        missionActive: true,
      },
      afterMove: {
        robotFloor: "AISLE-S",
        physicalLoad: DROP,
        payload: "off",
        lost: false,
        localizationScore: 0.79,
      },
      brief:
        "The deck is empty and LPN-401 is sitting at DROP-04, but the drop is not confirmed yet. Fleet and WMS still say the load is on the robot. An operator is about to push the empty robot.",
    },
    G: {
      id: "G",
      title: "Cart moved, robot left alone",
      recoverHintPath: "cart",
      start: {
        robotFloor: "BAY-1",
        robotMap: "BAY-1",
        physicalLoad: LINESIDE,
        fleetLoad: LINESIDE,
        wmsLoad: LINESIDE,
        pickupConfirmed: false,
        dropStarted: false,
        dropConfirmed: false,
        payload: "off",
        positionInitialized: true,
        localizationScore: 0.95,
        pickStatus: null,
        dropStatus: null,
        missionActive: false,
      },
      afterMove: {
        robotFloor: "BAY-1",
        physicalLoad: BUFFER,
        payload: "off",
        lost: false,
        localizationScore: 0.95,
      },
      brief:
        "T3L2-07 is idle at BAY-1 with no active mission. Someone moves cart CART-401 (load LPN-401) from PICK-01 to BUF-02 by hand. The robot itself is not pushed.",
    },
    W1: {
      id: "W1",
      title: "Plant workflow after a jog (automatic-mode drop)",
      recoverHintPath: "pause",
      plantFault: "auto",
      start: {
        robotFloor: "AISLE-MID",
        robotMap: "AISLE-MID",
        physicalLoad: "ON_ROBOT",
        fleetLoad: "ON_ROBOT",
        wmsLoad: "ON_ROBOT",
        pickupConfirmed: true,
        dropStarted: false,
        dropConfirmed: false,
        payload: "on",
        positionInitialized: true,
        localizationScore: 0.88,
        pickStatus: "FINISHED",
        dropStatus: "WAITING",
        missionActive: true,
      },
      afterMove: {
        robotFloor: "AISLE-E",
        physicalLoad: "ON_ROBOT",
        payload: "on",
        lost: false,
        localizationScore: 0.71,
      },
      brief:
        "Core plant workflow. T3L2-07 is carrying CART-401 / LPN-401. Watch the node tree: Start, Track Load, Load at Lineside?, Load on Robot?, Load at Tophatt?, Tophatt Vacant?, Track Load In Location. After a jog, read the Load on Robot? constraint with live 1/0 values.",
    },
    W2: {
      id: "W2",
      title: "Plant workflow after a jog (blank Robot.LOAD_ID)",
      recoverHintPath: "pause",
      plantFault: "blank_id",
      start: {
        robotFloor: "AISLE-MID",
        robotMap: "AISLE-MID",
        physicalLoad: "ON_ROBOT",
        fleetLoad: "ON_ROBOT",
        wmsLoad: "ON_ROBOT",
        pickupConfirmed: true,
        dropStarted: false,
        dropConfirmed: false,
        payload: "on",
        positionInitialized: true,
        localizationScore: 0.88,
        pickStatus: "FINISHED",
        dropStatus: "WAITING",
        missionActive: true,
      },
      afterMove: {
        robotFloor: "AISLE-E",
        physicalLoad: "ON_ROBOT",
        payload: "on",
        lost: false,
        localizationScore: 0.71,
      },
      brief:
        "Same plant workflow. After the jog, look at Robot.LOAD_ID and compare it with CARRIER_ID and LOAD_ID. HAS_LOAD may still be 1.",
    },
    W3: {
      id: "W3",
      title: "Plant workflow after a jog (MAINTENANCE group)",
      recoverHintPath: "pause",
      plantFault: "maint",
      start: {
        robotFloor: "AISLE-MID",
        robotMap: "AISLE-MID",
        physicalLoad: "ON_ROBOT",
        fleetLoad: "ON_ROBOT",
        wmsLoad: "ON_ROBOT",
        pickupConfirmed: true,
        dropStarted: false,
        dropConfirmed: false,
        payload: "on",
        positionInitialized: true,
        localizationScore: 0.88,
        pickStatus: "FINISHED",
        dropStatus: "WAITING",
        missionActive: true,
      },
      afterMove: {
        robotFloor: "AISLE-E",
        physicalLoad: "ON_ROBOT",
        payload: "on",
        lost: false,
        localizationScore: 0.71,
      },
      brief:
        "Same plant workflow. After the jog, look at HAS_GROUP_ID MAINTENANCE and HAS_GROUP_ID TEST. Ask what NOT does to a 1.",
    },
    W5: {
      id: "W5",
      title: "HAS_LOAD resets on relocalize, restart, or lift down",
      recoverHintPath: "pause",
      plantFault: "has_load_reset",
      start: {
        robotFloor: "AISLE-MID", robotMap: "AISLE-MID", physicalLoad: "ON_ROBOT", fleetLoad: "ON_ROBOT", wmsLoad: "ON_ROBOT",
        pickupConfirmed: true, dropStarted: false, dropConfirmed: false, payload: "on", positionInitialized: true, localizationScore: 0.88,
        pickStatus: "FINISHED", dropStatus: "WAITING", missionActive: true,
      },
      afterMove: { robotFloor: "AISLE-E", physicalLoad: "ON_ROBOT", payload: "on", lost: false, localizationScore: 0.7 },
      brief: "Watch HAS_LOAD after a relocalize, a restart, or a lift down. The physical load may still be on the deck.",
    },
    W6: {
      id: "W6",
      title: "Re-scan gives a different CARRIER_ID",
      recoverHintPath: "pause",
      plantFault: "carrier_rescan",
      start: {
        robotFloor: "AISLE-MID", robotMap: "AISLE-MID", physicalLoad: "ON_ROBOT", fleetLoad: "ON_ROBOT", wmsLoad: "ON_ROBOT",
        pickupConfirmed: true, dropStarted: false, dropConfirmed: false, payload: "on", positionInitialized: true, localizationScore: 0.88,
        pickStatus: "FINISHED", dropStatus: "WAITING", missionActive: true,
      },
      afterMove: { robotFloor: "AISLE-E", physicalLoad: "ON_ROBOT", payload: "on", lost: false, localizationScore: 0.7 },
      brief: "A re-scan reports a different CARRIER_ID. Compare Robot.LOAD_ID with both CARRIER_ID and the job LOAD_ID.",
    },
    W7: {
      id: "W7",
      title: "Job carrier or load ID is blank",
      recoverHintPath: "pause",
      plantFault: "blank_job_ids",
      start: {
        robotFloor: "AISLE-MID", robotMap: "AISLE-MID", physicalLoad: "ON_ROBOT", fleetLoad: "ON_ROBOT", wmsLoad: "ON_ROBOT",
        pickupConfirmed: true, dropStarted: false, dropConfirmed: false, payload: "on", positionInitialized: true, localizationScore: 0.88,
        pickStatus: "FINISHED", dropStatus: "WAITING", missionActive: true,
      },
      afterMove: { robotFloor: "AISLE-E", physicalLoad: "ON_ROBOT", payload: "on", lost: false, localizationScore: 0.7 },
      brief: "The job's carrier ID or load ID value is blank. Read both sides of each ID comparison.",
    },
    W8: {
      id: "W8",
      title: "Who or what cancelled the run",
      recoverHintPath: "pause",
      plantFault: "cancel_operator",
      start: {
        robotFloor: "AISLE-MID", robotMap: "AISLE-MID", physicalLoad: "ON_ROBOT", fleetLoad: "ON_ROBOT", wmsLoad: "ON_ROBOT",
        pickupConfirmed: true, dropStarted: false, dropConfirmed: false, payload: "on", positionInitialized: true, localizationScore: 0.88,
        pickStatus: "FINISHED", dropStatus: "WAITING", missionActive: true,
      },
      afterMove: { robotFloor: "AISLE-E", physicalLoad: "ON_ROBOT", payload: "on", lost: false, localizationScore: 0.7 },
      brief: "Downstream nodes show Cancelled. First ask who or what cancelled the run. Then read the RUN_CANCEL event in the timestamped log.",
    },
    W4: {
      id: "W4",
      title: "Plant workflow ID compare (LOAD_ID binding)",
      recoverHintPath: "pause",
      plantFault: "tautology",
      start: {
        robotFloor: "AISLE-MID",
        robotMap: "AISLE-MID",
        physicalLoad: "ON_ROBOT",
        fleetLoad: "ON_ROBOT",
        wmsLoad: "ON_ROBOT",
        pickupConfirmed: true,
        dropStarted: false,
        dropConfirmed: false,
        payload: "on",
        positionInitialized: true,
        localizationScore: 0.88,
        pickStatus: "FINISHED",
        dropStatus: "WAITING",
        missionActive: true,
      },
      afterMove: {
        robotFloor: "AISLE-E",
        physicalLoad: "ON_ROBOT",
        payload: "on",
        lost: false,
        localizationScore: 0.84,
      },
      brief:
        "The robot is carrying CART-401. Robot.LOAD_ID currently reads LPN-999. One OR branch compares Robot.LOAD_ID to LOAD_ID. Watch that comparison with live 1/0 values, then decide what LOAD_ID should mean.",
    },
    REC: {
      id: "REC",
      title: "Unconfirmed load recovery after a manual move",
      recoverHintPath: "pause",
      plantFault: "auto",
      start: {
        robotFloor: "AISLE-MID",
        robotMap: "AISLE-MID",
        physicalLoad: "ON_ROBOT",
        fleetLoad: "ON_ROBOT",
        wmsLoad: "ON_ROBOT",
        pickupConfirmed: true,
        dropStarted: false,
        dropConfirmed: false,
        payload: "on",
        positionInitialized: true,
        localizationScore: 0.88,
        pickStatus: "FINISHED",
        dropStatus: "WAITING",
        missionActive: true,
      },
      afterMove: {
        robotFloor: "AISLE-E",
        physicalLoad: "ON_ROBOT",
        payload: "on",
        lost: false,
        localizationScore: 0.7,
      },
      brief:
        "After a manual move, recover the load without guessing. Use the recovery panel under the plant workflow. Roll back to lineside only if the operator confirms the load is physically back there.",
    },
    FIX: {
      id: "FIX",
      title: "Fix the Load on Robot? tree, then re-run",
      recoverHintPath: "pause",
      plantFault: "auto",
      start: {
        robotFloor: "AISLE-MID",
        robotMap: "AISLE-MID",
        physicalLoad: "ON_ROBOT",
        fleetLoad: "ON_ROBOT",
        wmsLoad: "ON_ROBOT",
        pickupConfirmed: true,
        dropStarted: false,
        dropConfirmed: false,
        payload: "on",
        positionInitialized: true,
        localizationScore: 0.88,
        pickStatus: "FINISHED",
        dropStatus: "WAITING",
        missionActive: true,
      },
      afterMove: {
        robotFloor: "AISLE-E",
        physicalLoad: "ON_ROBOT",
        payload: "on",
        lost: false,
        localizationScore: 0.71,
      },
      brief:
        "Run the plant workflow once and watch Load on Robot? and the lineside fallback. Then edit the tree and re-run the same jog. The re-run is the proof.",
    },
  };

  const HINTS = {
    start: "Read the brief, then look at three things before you touch a control: is a mission active, is the payload sensor on or off, and do the fleet record and the WMS record name the same place for LPN-401?",
    d1: "Ask yourself: is this a planned move where you hope to keep the same job, a job that cannot continue, or a safety stop? What does startPause do to the paused field, and what does cancelOrder do to a RUNNING action?",
    d2: "Compare the map pin with the floor spot. Then look at positionInitialized. What does a 0 there mean? Remember that localizationScore is shown only as information.",
    d3: "The software records can be stale. Which two checks tell you where the cart really is: the payload sensor, the cart scan, or the old fleet row?",
    d4: "If the cart is close to its original spot and the job will continue, what would putting it back change? If someone moved it on purpose, which two systems must receive the new location?",
    d5: "Look at whether the order still exists. After cancelOrder, or after the robot entered MANUAL, is there still an order to resume? Never resume a cancelled mission from its old start point.",
    recon: "Line up the three columns by load ID LPN-401. Release stays blocked while any column names a different place, or while the load is unknown.",
    debug: "Start at the top of both logs. Find the first timestamp where the fleet location for LPN-401 and the WMS location for LPN-401 are not the same, or where one system moved the record and the other did not.",
    escalate: "If the payload sensor and the cart scan disagree, or a fixed record jumps back, which role is allowed to override a load record?",
    plant: "Open the constraint view. HAS_LOAD is one input of an AND. Which other input is 0 after the jog? If any AND input is 0, what happens to Load on Robot??",
    fix: "Tap Load on Robot? and read its conditions. Which conditions ask whether a load is on the robot, and which ask whether the robot is ready? Then look at the FAIL target.",
    tautology: "Look at both sides of Robot.LOAD_ID == LOAD_ID. If LOAD_ID resolves to the robot's own LOAD_ID, can that comparison ever be 0? What ID should the tracked load contribute?",
    recover: "VDA 5050 clears the order when the robot enters MANUAL. loads[] is a separate report and is not wiped by that clear. After a jog, should the load record jump back to lineside, or wait in an unconfirmed state until a scan?",
  };

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function addSeconds(hms, sec) {
    const parts = hms.split(":").map(Number);
    let total = parts[0] * 3600 + parts[1] * 60 + parts[2] + sec;
    const h = Math.floor(total / 3600) % 24;
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return pad2(h) + ":" + pad2(m) + ":" + pad2(s);
  }

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function locLabel(code) {
    if (code === "ON_ROBOT") return "on " + ROBOT_ID;
    if (code === "UNKNOWN") return "unknown";
    if (code === "OFF-MAP") return "off the map";
    return code;
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function createState(caseId) {
    const spec = CASES[caseId] || CASES.B;
    const s = clone(spec.start);
    return {
      caseId: spec.id,
      plantFault: spec.plantFault || "auto",
      plantRan: 0,
      plantJogged: 0,
      splitFix: 0,
      holdFix: 0,
      plantView: "tree",
      selectedNodeId: "onrobot",
      program: null,
      robotLoadId: spec.plantFault === "tautology" ? "LPN-999" : LOAD_ID,
      carrierId: CART_ID,
      loadId: LOAD_ID,
      trackedLoadId: LOAD_ID,
      idBinding: spec.plantFault === "tautology" ? "robot_self" : "tracked",
      tautologyFix: 0,
      blankJobIds: spec.plantFault === "blank_job_ids" ? 1 : 0,
      wipeLoadIdOnCancel: spec.plantFault === "blank_id" ? 1 : 0,
      hasLoadReset: spec.plantFault === "has_load_reset" ? 1 : 0,
      hasLoadResetReason: spec.plantFault === "has_load_reset" ? "relocalize" : "",
      rescanDifferentCarrier: spec.plantFault === "carrier_rescan" ? 1 : 0,
      pauseInsteadOfCancel: 0,
      waitRetryFix: 0,
      runCancelled: 0,
      cancelSource: spec.plantFault === "cancel_operator" ? "operator" : spec.plantFault === "cancel_timeout" ? "timeout" : "",
      cancelAnswer: null,
      cancelFound: 0,
      cancelFeedback: "",
      plantEval: null,
      loadConfirmState: "confirmed",
      recordedStep: "Load at Tophatt?",
      recoveryStep: 0,
      cartConfirmed: 0,
      resumeChoice: null,
      hasLoad: spec.start.payload === "on" ? 1 : 0,
      inAutomatic: 1,
      groupTest: 0,
      groupMaint: 0,
      plantNodes: {},
      plantRollback: 0,
      plantHold: 0,
      plantFixProved: 0,
      role: "operator",
      exception: "none",
      step: 1,
      phase: "brief",
      clock: CLOCK_START,
      tick: 0,
      explained: {},
      hintKey: "start",
      hintOpen: false,
      feedback: "",
      lastChoice: "",
      d1: null,
      d2: null,
      d3: null,
      d4: null,
      d5: null,
      paused: 0,
      operatingMode: "AUTOMATIC",
      eStop: "NONE",
      driving: spec.start.missionActive ? 1 : 0,
      orderPresent: spec.start.missionActive ? 1 : 0,
      orderClearedByManual: 0,
      missionState: spec.start.missionActive ? "RUNNING" : "NONE",
      pickStatus: spec.start.pickStatus,
      dropStatus: spec.start.dropStatus,
      cancelStatus: null,
      pauseStatus: null,
      initStatus: null,
      robotFloor: s.robotFloor,
      robotMap: s.robotMap,
      physicalLoad: s.physicalLoad,
      fleetLoad: s.fleetLoad,
      wmsLoad: s.wmsLoad,
      payload: s.payload,
      cartScan: "not scanned",
      cartScanLocation: null,
      loadUnknown: 0,
      positionInitialized: s.positionInitialized ? 1 : 0,
      localizationScore: s.localizationScore,
      pickupConfirmed: s.pickupConfirmed,
      dropConfirmed: s.dropConfirmed,
      released: 0,
      blocked: 1,
      relocalizeFails: 0,
      drivenToMarker: 0,
      sensorRead: 0,
      visualCheck: 0,
      fleetFixed: 0,
      wmsFixed: 0,
      wmsOverwrote: 0,
      debugPick: null,
      debugFound: 0,
      goals: {},
      fleetLog: [],
      wmsLog: [],
      audit: [],
      vdaNote: "",
    };
  }

  let state = createState("B");
  let root = null;

  function now() {
    return state.clock;
  }

  function advance(sec) {
    state.tick += sec;
    state.clock = addSeconds(CLOCK_START, state.tick);
  }

  function logFleet(text, loc) {
    state.fleetLog.push({
      t: now(),
      loadId: LOAD_ID,
      corr: "CORR-" + LOAD_ID,
      loc: loc == null ? state.fleetLoad : loc,
      text: text,
    });
  }

  function logWms(text, loc) {
    state.wmsLog.push({
      t: now(),
      loadId: LOAD_ID,
      corr: "CORR-" + LOAD_ID,
      loc: loc == null ? state.wmsLoad : loc,
      text: text,
    });
  }

  function audit(who, what) {
    state.audit.push({ t: now(), who: who, what: what });
  }

  function explainOnce(key) {
    if (state.explained[key]) return "";
    state.explained[key] = 1;
    return GLOSSARY[key] ? '<p class="rl-term">' + esc(GLOSSARY[key]) + "</p>" : "";
  }

  function seedLogs() {
    logFleet("Mission assigned to " + ROBOT_ID + ". Load record " + locLabel(state.fleetLoad) + ".", state.fleetLoad);
    logWms("WMS shows " + LOAD_ID + " at " + locLabel(state.wmsLoad) + ".", state.wmsLoad);
  }

  function sensorLocation() {
    if (state.loadUnknown) return "UNKNOWN";
    if (state.payload === "on") return "ON_ROBOT";
    if (state.cartScanLocation) return state.cartScanLocation;
    return state.physicalLoad;
  }

  function threeAgree() {
    if (state.loadUnknown) return false;
    const sensor = sensorLocation();
    return state.fleetLoad === state.wmsLoad && state.wmsLoad === sensor && sensor !== "UNKNOWN";
  }

  function alignLogs() {
    while (state.wmsLog.length < state.fleetLog.length) {
      const f = state.fleetLog[state.wmsLog.length];
      const prev = state.wmsLog.length ? state.wmsLog[state.wmsLog.length - 1].loc : state.wmsLoad;
      state.wmsLog.push({
        t: f.t,
        loadId: LOAD_ID,
        corr: "CORR-" + LOAD_ID,
        loc: prev,
        text: "WMS — no new transaction. Location unchanged.",
      });
    }
    while (state.fleetLog.length < state.wmsLog.length) {
      const w = state.wmsLog[state.fleetLog.length];
      const prev = state.fleetLog.length ? state.fleetLog[state.fleetLog.length - 1].loc : state.fleetLoad;
      state.fleetLog.push({
        t: w.t,
        loadId: LOAD_ID,
        corr: "CORR-" + LOAD_ID,
        loc: prev,
        text: "Fleet — no new event. Location unchanged.",
      });
    }
  }

  function firstDisagreementIndex() {
    alignLogs();
    const n = Math.max(state.fleetLog.length, state.wmsLog.length);
    for (let i = 0; i < n; i++) {
      const f = state.fleetLog[i];
      const w = state.wmsLog[i];
      if (!f || !w) return i;
      if (f.loc !== w.loc) return i;
    }
    return -1;
  }

  function markDisagree(reason) {
    if (state.fleetLog.length) state.fleetLog[state.fleetLog.length - 1].event = "disagree";
    if (state.wmsLog.length) state.wmsLog[state.wmsLog.length - 1].event = "disagree";
    state.firstDisagreeReason = reason;
  }

  function buildVdaState() {
    const errors = [];
    if (state.eStop !== "NONE") {
      errors.push({
        errorType: "E_STOP",
        errorLevel: "FATAL",
        errorDescription: "Emergency stop is active. A person must acknowledge it at the robot.",
      });
    }
    if (!state.positionInitialized) {
      errors.push({
        errorType: "LOCALIZATION_LOST",
        errorLevel: "WARNING",
        errorDescription: "Map position is not initialized.",
      });
    }
    if (state.loadUnknown) {
      errors.push({
        errorType: "LOAD_UNKNOWN",
        errorLevel: "WARNING",
        errorDescription: "Payload sensor and cart scan do not agree.",
      });
    }

    const pkt = {
      headerId: 1,
      timestamp: "2026-12-31T" + state.clock + ".000Z",
      version: "2.1.0",
      manufacturer: "Sonic",
      serialNumber: ROBOT_ID,
      orderId: state.orderPresent ? "ORD-" + state.caseId : "",
      paused: state.paused === 1,
      driving: state.driving === 1,
      operatingMode: state.operatingMode,
      agvPosition: {
        positionInitialized: state.positionInitialized === 1,
        localizationScore: state.localizationScore,
        x: state.robotMap === "UNKNOWN" ? 0 : 12.4,
        y: state.robotMap === "UNKNOWN" ? 0 : 8.1,
        theta: 0,
        mapId: MAP_ID,
        lastNodeId: state.robotMap === "UNKNOWN" ? "" : state.robotMap,
      },
      safetyState: { eStop: state.eStop, fieldViolation: false },
      actionStates: [],
      errors: errors,
    };

    if (state.pickStatus) {
      pkt.actionStates.push({ actionId: "act-pick", actionType: "pick", actionStatus: state.pickStatus });
    }
    if (state.dropStatus) {
      pkt.actionStates.push({ actionId: "act-drop", actionType: "drop", actionStatus: state.dropStatus });
    }
    if (state.pauseStatus) {
      pkt.actionStates.push({ actionId: "act-pause", actionType: "startPause", actionStatus: state.pauseStatus });
    }
    if (state.cancelStatus) {
      pkt.actionStates.push({ actionId: "act-cancel", actionType: "cancelOrder", actionStatus: state.cancelStatus });
    }
    if (state.initStatus) {
      pkt.actionStates.push({ actionId: "act-init", actionType: "initPosition", actionStatus: state.initStatus });
    }

    if (state.loadUnknown) {
      // Omit loads[] entirely: load state is unknown. Never send [] in this case.
    } else if (state.payload === "on") {
      const identified = state.cartScan === CART_ID || state.d3 === "on_robot" || state.sensorRead;
      pkt.loads = [
        {
          loadId: identified ? LOAD_ID : "",
          loadType: "CART",
          loadPosition: "LIFT_DECK_01",
        },
      ];
    } else {
      pkt.loads = [];
    }
    return pkt;
  }

  function applyCancelRollback() {
    const previousWms = state.wmsLoad;
    // The bug in the workflow: cancel makes the software act as if the job never happened
    // and puts the load back at the last confirmed lineside spot.
    // Fleet rolls back first. WMS still shows the previous location for one beat, then follows.
    state.fleetLoad = LINESIDE;
    logFleet("cancelOrder deleted the order. Load record rolled back to last confirmed spot " + LINESIDE + ".", LINESIDE);
    logWms("WMS has not applied the cancel yet. " + LOAD_ID + " still at " + locLabel(previousWms) + ".", previousWms);
    advance(1);
    state.wmsLoad = LINESIDE;
    logFleet("Fleet still shows " + LOAD_ID + " at " + LINESIDE + " after cancel rollback.", LINESIDE);
    logWms("WMS accepted the cancel rollback. " + LOAD_ID + " set back to " + LINESIDE + ".", LINESIDE);
  }

  function enterManual() {
    const leavingOrEntering = state.operatingMode !== "MANUAL";
    state.operatingMode = "MANUAL";
    if (leavingOrEntering && state.orderPresent) {
      state.orderPresent = 0;
      state.orderClearedByManual = 1;
      state.paused = 0;
      if (state.pickStatus === "RUNNING" || state.pickStatus === "WAITING" || state.pickStatus === "PAUSED") state.pickStatus = "FAILED";
      if (state.dropStatus === "RUNNING" || state.dropStatus === "WAITING" || state.dropStatus === "PAUSED") state.dropStatus = "FAILED";
      state.missionState = "CLEARED_BY_MANUAL";
      logFleet("Robot entered MANUAL. VDA 5050 cleared all orders immediately.", state.fleetLoad);
    }
  }

  function leaveManualToAuto() {
    if (state.operatingMode === "MANUAL") {
      state.operatingMode = "AUTOMATIC";
      // Leaving MANUAL also clears orders (already cleared on enter).
      state.orderPresent = 0;
      logFleet("Robot left MANUAL and returned toward AUTOMATIC. Orders stay cleared.", state.fleetLoad);
    }
  }

  function setFeedback(text) {
    state.feedback = text;
  }

  function startCase(caseId) {
    state = createState(caseId);
    seedLogs();
    state.phase = "d1";
    state.step = 1;
    state.hintKey = "d1";
    runPlantWorkflow();
    if (/^W|^FIX$|^REC$/.test(state.caseId)) {
      state.hintKey = state.caseId === "FIX" ? "fix" : state.caseId === "W4" ? "tautology" : state.caseId === "REC" ? "recover" : "plant";
      runPlantWorkflow();
      setFeedback("Core plant workflow is loaded. Read the node tree and the Load on Robot? constraint. Then inject a jog, or use the recovery panel.");
    } else {
      setFeedback("Scenario loaded. Step 1 is yours: decide how to stop the mission before anyone moves the robot or the cart.");
    }
    render();
  }

  function chooseD1(choice) {
    state.lastChoice = choice;
    state.d1 = choice;
    advance(2);
    audit(state.role, "D1 choice: " + choice);

    if (state.caseId === "G") {
      setFeedback(
        "T3L2-07 has no active mission, so pause and cancel do not change an order. Next, inject the cart move. The robot stays at BAY-1. Then check where the cart really is."
      );
      state.phase = "inject";
      state.step = 2;
      render();
      return;
    }

    if (choice === "pause") {
      state.pauseStatus = "FINISHED";
      state.paused = 1;
      state.driving = 0;
      state.missionState = "PAUSED";
      if (state.pickStatus === "RUNNING") state.pickStatus = "PAUSED";
      if (state.dropStatus === "RUNNING") state.dropStatus = "PAUSED";
      logFleet("startPause finished. paused=1. Order stays on the robot and is resumable. Load record was not rolled back.", state.fleetLoad);
      logWms("WMS received no cancel. " + LOAD_ID + " stays at " + locLabel(state.wmsLoad) + ".", state.wmsLoad);
      setFeedback(
        "startPause finished. paused is now 1. The order is still on the robot, so it can be resumed later. The load record did not jump. Next, inject the manual move and watch what happens when operatingMode changes."
      );
    } else if (choice === "cancel") {
      state.cancelStatus = "FINISHED";
      state.orderPresent = 0;
      state.paused = 0;
      state.driving = 0;
      state.missionState = "CANCELLED";
      if (state.pickStatus === "RUNNING" || state.pickStatus === "WAITING" || state.pickStatus === "PAUSED") state.pickStatus = "FAILED";
      if (state.dropStatus === "RUNNING" || state.dropStatus === "WAITING" || state.dropStatus === "PAUSED") state.dropStatus = "FAILED";
      logFleet("cancelOrder finished. Order deleted. Scheduled and running actions report FAILED.", state.fleetLoad);
      logWms("WMS has not applied the cancel yet. " + LOAD_ID + " still at " + locLabel(state.wmsLoad) + ".", state.wmsLoad);
      applyCancelRollback();
      setFeedback(
        "cancelOrder finished. The order is gone. Scheduled and running actions now report FAILED. Look at the fleet and WMS rows for " +
          LOAD_ID +
          ". Did the record stay where the load really is, or did it jump?"
      );
    } else if (choice === "estop") {
      state.eStop = "MANUAL";
      state.driving = 0;
      state.paused = 0;
      state.missionState = "ESTOP";
      logFleet("E-stop pressed. safetyState.eStop=MANUAL. Robot halted.", state.fleetLoad);
      setFeedback(
        "E-stop is a safety stop. safetyState.eStop is now MANUAL, which means a person must acknowledge it at the robot. The mission cannot keep driving. Continue to the move step, then recover position and load records."
      );
    } else if (choice === "nothing") {
      setFeedback(
        "No pause, no cancel, and no e-stop. If someone now pushes the robot, what will operatingMode become, and what does VDA 5050 say happens to orders at that moment?"
      );
    }
    state.phase = "inject";
    state.step = 2;
    state.hintKey = "d1";
    render();
  }

  function injectMove() {
    const spec = CASES[state.caseId];
    advance(3);
    audit(state.role, state.caseId === "G" ? "Cart moved by hand" : "Operator pushed or jogged the robot");

    if (state.caseId !== "G") {
      if (state.eStop === "NONE") enterManual();
      else {
        state.operatingMode = "MANUAL";
        if (state.orderPresent) {
          state.orderPresent = 0;
          state.orderClearedByManual = 1;
          if (state.pickStatus === "PAUSED" || state.pickStatus === "RUNNING") state.pickStatus = "FAILED";
          if (state.dropStatus === "PAUSED" || state.dropStatus === "RUNNING" || state.dropStatus === "WAITING") state.dropStatus = "FAILED";
        }
        state.missionState = "ESTOP";
        logFleet("After e-stop the robot is in a halted MANUAL-like recovery state. Orders are cleared.", state.fleetLoad);
      }
    }

    state.robotFloor = spec.afterMove.robotFloor;
    state.physicalLoad = spec.afterMove.physicalLoad;
    state.payload = spec.afterMove.payload;
    state.localizationScore = spec.afterMove.localizationScore;
    if (spec.afterMove.lost) {
      state.positionInitialized = 0;
      state.robotMap = spec.afterMove.robotMap || "UNKNOWN";
    } else if (state.caseId !== "G") {
      state.robotMap = spec.afterMove.robotFloor;
    }

    logFleet(
      (state.caseId === "G" ? "Cart moved. Robot stayed at " : "Robot now at floor spot ") +
        state.robotFloor +
        ". Payload sensor=" +
        state.payload +
        ". Map pin=" +
        state.robotMap +
        ".",
      state.fleetLoad
    );

    if (state.d1 === "pause") {
      logWms("WMS still shows " + LOAD_ID + " at " + locLabel(state.wmsLoad) + " after the push. No cancel was sent.", state.wmsLoad);
      // Timing collision from the debug checklist: an automatic retry restarts the job from lineside
      // and writes WMS back, while the fleet record still holds the pre-push location.
      if (state.pickupConfirmed && state.wmsLoad !== LINESIDE) {
        advance(1);
        state.wmsLoad = LINESIDE;
        logFleet("Fleet record was not rolled back on pause. " + LOAD_ID + " still " + locLabel(state.fleetLoad) + ".", state.fleetLoad);
        logWms("Stale WMS retry after MANUAL clear reset " + LOAD_ID + " to " + LINESIDE + ".", LINESIDE);
      }
    } else if (state.caseId === "G") {
      logWms("WMS still shows " + LOAD_ID + " at " + locLabel(state.wmsLoad) + " after the cart moved.", state.wmsLoad);
    }

    if (state.exception === "sensor_mismatch") {
      state.loadUnknown = 1;
    }

    state.step = 3;
    state.phase = "after_move";
    let msg = "Step 2–4 happened. ";
    if (state.caseId !== "G") {
      msg += "operatingMode is now " + state.operatingMode + ". ";
      if (state.orderClearedByManual) {
        msg += "Entering MANUAL cleared the order, even if you had paused first. paused is now " + state.paused + ". ";
      }
    }
    if (state.d1 === "cancel") {
      msg += "Because the mission was cancelled, the load record rolled back to " + LINESIDE + ". Compare that record with the payload sensor. ";
    } else if (state.d1 === "pause") {
      msg += "Because you paused, the load record did not roll back at pause time. After MANUAL cleared the order, do the records still match the floor? ";
    }
    msg += "Next decision: is the robot lost on the map?";
    applyPlantAfterJog();
    setFeedback(msg);
    state.hintKey = "d2";
    render();
  }

  function chooseD2(choice) {
    state.d2 = choice;
    advance(2);
    audit(state.role, "D2 choice: " + choice);
    const reallyLost = state.positionInitialized === 0 || state.robotMap !== state.robotFloor;
    if (choice === "lost") {
      if (reallyLost) {
        setFeedback("You flagged the robot lost. Map pin is " + state.robotMap + ", floor spot is " + state.robotFloor + ", positionInitialized=" + state.positionInitialized + ". Re-localize before the robot rejoins the fleet.");
        state.phase = "relocalize";
        state.step = 6;
      } else {
        setFeedback("You flagged the robot lost, but the map pin and the floor spot currently match and positionInitialized=" + state.positionInitialized + ". You may still re-localize, or go on to the load check. What evidence would prove the robot is lost?");
        state.phase = "relocalize";
        state.step = 6;
      }
    } else {
      if (reallyLost) {
        setFeedback("You marked the robot as not lost. Look again: map pin=" + state.robotMap + ", floor=" + state.robotFloor + ", positionInitialized=" + state.positionInitialized + ". Release will stay blocked while positionInitialized is 0. Do you want to change this decision?");
        state.phase = "d2_retry";
        state.step = 5;
      } else {
        setFeedback("Map pin and floor spot match, and positionInitialized=1. localizationScore is " + state.localizationScore.toFixed(2) + " and is information only. Continue to the load check.");
        state.phase = "d3";
        state.step = 7;
        state.hintKey = "d3";
      }
    }
    render();
  }

  function driveToMarker() {
    advance(4);
    state.drivenToMarker = 1;
    state.robotFloor = "MARKER-A";
    logFleet("Operator drove the robot by hand to known marker MARKER-A.", state.fleetLoad);
    audit(state.role, "Drove robot to MARKER-A");
    setFeedback("The robot is now at known marker MARKER-A. positionInitialized is still " + state.positionInitialized + ". Re-localize from this known spot.");
    render();
  }

  function runInitPosition() {
    advance(2);
    state.initStatus = "INITIALIZING";
    logFleet("initPosition started. actionStatus=INITIALIZING. Parameters: x, y, theta, mapId=" + MAP_ID + ", lastNodeId.", state.fleetLoad);
    render();

    const offMap = state.robotFloor === "OFF-MAP";
    const failForced = state.exception === "reloc_fail" && state.relocalizeFails < 2;
    advance(2);
    if (offMap || failForced) {
      state.initStatus = "FAILED";
      state.relocalizeFails += 1;
      state.positionInitialized = 0;
      logFleet("initPosition FAILED. Pose was not valid. positionInitialized stays 0.", state.fleetLoad);
      if (state.relocalizeFails >= 2) {
        setFeedback("Re-localize failed twice. The workflow says escalate to the shift lead. Drive the robot to a known marker and try again, or call the Supervisor.");
      } else {
        setFeedback("initPosition went INITIALIZING, then FAILED. The robot is not on a valid mapped pose. What should you do with the robot before you try initPosition again?");
      }
    } else {
      state.initStatus = "FINISHED";
      state.positionInitialized = 1;
      state.robotMap = state.robotFloor;
      state.localizationScore = Math.max(state.localizationScore, 0.82);
      logFleet("initPosition FINISHED. positionInitialized=1. Map pin now matches floor spot " + state.robotFloor + ". localizationScore=" + state.localizationScore.toFixed(2) + " (information only).", state.fleetLoad);
      audit(state.role, "Re-localized at " + state.robotFloor);
      setFeedback("initPosition FINISHED. positionInitialized is now 1. Release still depends on that 1, not on localizationScore. Next: find out where the load really is.");
      state.phase = "d3";
      state.step = 7;
      state.hintKey = "d3";
    }
    render();
  }

  function readSensor() {
    advance(1);
    state.sensorRead = 1;
    logFleet("Payload sensor read: " + state.payload + ".", state.fleetLoad);
    setFeedback("Payload sensor is " + state.payload + ". On means a load is on the deck. Off means the deck is empty. The sensor alone does not name the cart. What scan would prove which cart is here?");
    render();
  }

  function scanCart(where) {
    advance(1);
    if (state.exception === "sensor_mismatch") {
      state.cartScan = "CART-999";
      state.cartScanLocation = where;
      state.loadUnknown = 1;
      logFleet("Cart scan read CART-999 at " + where + ", which does not match expected " + CART_ID + ".", "UNKNOWN");
      setFeedback("The payload sensor and the cart scan do not agree. The workflow says treat the load as unknown and call the shift lead. Notice the VDA 5050 state: loads[] is omitted, not sent as an empty list.");
      state.phase = "escalate";
      state.hintKey = "escalate";
      render();
      return;
    }
    const real = state.physicalLoad === "ON_ROBOT" ? state.robotFloor : state.physicalLoad;
    if (where === real || (state.physicalLoad === "ON_ROBOT" && where === "ROBOT")) {
      state.cartScan = CART_ID;
      state.cartScanLocation = state.physicalLoad === "ON_ROBOT" ? "ON_ROBOT" : where;
      logFleet("Cart scan confirmed " + CART_ID + " / " + LOAD_ID + " at " + locLabel(state.cartScanLocation) + ".", state.fleetLoad);
      setFeedback("Scan found " + CART_ID + " at " + locLabel(state.cartScanLocation) + ". Trust the scan and a visual check over a stale software row. Where is the load really?");
    } else {
      state.cartScan = "no cart";
      state.cartScanLocation = null;
      logFleet("Cart scan at " + where + " found no " + CART_ID + ".", state.fleetLoad);
      setFeedback("No " + CART_ID + " at " + where + ". The cart is somewhere else. Where does the payload sensor say you should scan?");
    }
    render();
  }

  function visualCheck() {
    advance(1);
    state.visualCheck = 1;
    setFeedback("Visual check: the load is really at " + locLabel(state.physicalLoad) + ". Software rows may still say something else. Use this as your D3 answer only after sensor and scan agree.");
    render();
  }

  function chooseD3(choice) {
    state.d3 = choice;
    advance(1);
    audit(state.role, "D3 choice: " + choice);
    if (state.loadUnknown) {
      setFeedback("Load state is unknown. Do not guess a location. Escalate.");
      state.phase = "escalate";
      render();
      return;
    }
    const guess = choice === "on_robot" ? "ON_ROBOT" : choice === "lineside" ? LINESIDE : choice === "drop" ? DROP : choice === "buffer" ? BUFFER : "UNKNOWN";
    if (guess === state.physicalLoad) {
      setFeedback("That matches the sensor, scan, and visual check. Records may still disagree. Next: put the cart back, or record a manual drop at the real spot in both fleet and WMS.");
      state.phase = "d4";
      state.step = 8;
      state.hintKey = "d4";
    } else {
      setFeedback("That location does not match the payload sensor and cart scan. Trust those checks over the software. What did the scan actually find?");
    }
    render();
  }

  function chooseD4(choice) {
    state.d4 = choice;
    advance(2);
    audit(state.role, "D4 choice: " + choice);
    if (choice === "put_back") {
      const origin = state.caseId === "F" ? DROP : state.pickupConfirmed ? "ON_ROBOT" : LINESIDE;
      if (state.caseId === "G") {
        state.physicalLoad = LINESIDE;
        state.cartScanLocation = LINESIDE;
      } else if (state.physicalLoad === "ON_ROBOT") {
        // put robot/cart back near original mission spot
        if (state.caseId === "E" || state.caseId === "F") state.robotFloor = DROP;
        else if (state.pickupConfirmed) state.robotFloor = state.caseId === "A" ? LINESIDE : "AISLE-MID";
        else state.robotFloor = LINESIDE;
        state.robotMap = state.positionInitialized ? state.robotFloor : state.robotMap;
      } else if (state.physicalLoad === DROP) {
        state.physicalLoad = DROP;
      } else {
        state.physicalLoad = LINESIDE;
        state.payload = "off";
      }
      setFeedback("You chose to put the cart back toward its original spot. The physical load is now at " + locLabel(state.physicalLoad) + ". Putting it back does not by itself rewrite fleet or WMS. Do the three records already agree, or do you still need to write the real location?");
    } else if (choice === "manual_drop") {
      setFeedback("You chose to record a manual drop or move. Write the real location into the fleet manager and into the WMS. Both copies must change. An Operator can record a scanned move. Only a Supervisor can override a record with no scan.");
      state.phase = "record_drop";
      render();
      return;
    } else if (choice === "fleet_only") {
      state.fleetLoad = state.physicalLoad;
      state.fleetFixed = 1;
      logFleet("Operator updated fleet record only. " + LOAD_ID + " now " + locLabel(state.fleetLoad) + ".", state.fleetLoad);
      logWms("WMS was not updated. Still shows " + locLabel(state.wmsLoad) + ".", state.wmsLoad);
      markDisagree("Fleet was fixed but WMS was left behind.");
      setFeedback("Only the fleet record changed. WMS still says " + locLabel(state.wmsLoad) + ". The rail says record the move in both the fleet manager and the WMS.");
    }
    state.phase = "reconcile";
    state.step = 9;
    state.hintKey = "recon";
    render();
  }

  function recordManualDrop(target, system) {
    advance(1);
    const real = state.physicalLoad;
    if (system === "fleet" || system === "both") {
      state.fleetLoad = target;
      state.fleetFixed = 1;
      logFleet("Manual drop recorded in fleet: " + LOAD_ID + " at " + locLabel(target) + ".", target);
    }
    if (system === "wms" || system === "both") {
      state.wmsLoad = target;
      state.wmsFixed = 1;
      logWms("Manual move recorded in WMS: " + LOAD_ID + " at " + locLabel(target) + ".", target);
    }
    audit(state.role, "Manual drop " + system + " -> " + target);
    if (target !== real) {
      setFeedback("You wrote " + locLabel(target) + ", but the scan and visual check say the load is at " + locLabel(real) + ". Reconciliation will fail until the written location matches reality.");
    } else if (state.fleetLoad !== state.wmsLoad) {
      setFeedback("One system now has the real location, the other does not. Both copies must be written.");
    } else {
      setFeedback("Fleet and WMS now say " + locLabel(target) + ". Open the reconciliation view and check the sensor column too.");
    }

    if (state.exception === "wms_overwrite" && state.wmsFixed && !state.wmsOverwrote) {
      advance(2);
      state.wmsLoad = LINESIDE;
      state.wmsOverwrote = 1;
      logWms("Timing collision: a late WMS update overwrote " + LOAD_ID + " back to " + LINESIDE + ".", LINESIDE);
      markDisagree("WMS overwrote the fixed record. This is a timing collision.");
      setFeedback("WMS jumped back to " + LINESIDE + " after you fixed it. The workflow says stop and escalate. This is a timing collision.");
      state.phase = "escalate";
      state.hintKey = "escalate";
    } else {
      state.phase = "reconcile";
      state.step = 9;
      state.hintKey = "recon";
    }
    render();
  }

  function supervisorOverride(target) {
    if (state.role !== "supervisor") {
      setFeedback("Override refused. Only a Supervisor can override load records. Switch role if you are escalating, and log who and when.");
      render();
      return;
    }
    advance(1);
    state.fleetLoad = target;
    state.wmsLoad = target;
    state.loadUnknown = 0;
    logFleet("SUPERVISOR override: " + LOAD_ID + " set to " + locLabel(target) + ".", target);
    logWms("SUPERVISOR override: " + LOAD_ID + " set to " + locLabel(target) + ".", target);
    audit("supervisor", "Override load record to " + target);
    setFeedback("Supervisor override written to fleet and WMS, with who and when in the audit log. Re-check that the sensor column agrees before release.");
    state.phase = "reconcile";
    state.step = 9;
    render();
  }

  function tryRelease() {
    advance(1);
    if (state.positionInitialized !== 1) {
      state.blocked = 1;
      setFeedback("Release blocked. positionInitialized is 0. localizationScore is " + state.localizationScore.toFixed(2) + ", but that number is only for logging and visualization. Re-localize until positionInitialized is 1.");
      render();
      return;
    }
    if (!state.sensorRead || (state.cartScan !== CART_ID && !state.loadUnknown)) {
      state.blocked = 1;
      setFeedback("Release blocked. Read the payload sensor and scan cart " + CART_ID + " so the third column is a real check, not a guess.");
      render();
      return;
    }
    if (!state.visualCheck && !state.loadUnknown) {
      state.blocked = 1;
      setFeedback("Release blocked. Do a visual check as well. The workflow says trust the cart scan and a visual check over the software.");
      render();
      return;
    }
    if (!threeAgree()) {
      state.blocked = 1;
      setFeedback("Release blocked. Fleet says " + locLabel(state.fleetLoad) + ", WMS says " + locLabel(state.wmsLoad) + ", sensor/scan says " + locLabel(sensorLocation()) + ". All three must agree on " + LOAD_ID + ".");
      render();
      return;
    }
    if (state.loadUnknown) {
      state.blocked = 1;
      setFeedback("Release blocked. Load state is unknown, so VDA 5050 omits loads[]. Clear the unknown alert first.");
      render();
      return;
    }
    state.blocked = 0;
    state.released = 1;
    leaveManualToAuto();
    logFleet("Robot and load released. Records agree. positionInitialized=1.", state.fleetLoad);
    audit(state.role, "Released robot after reconciliation");
    setFeedback("All three records agree and positionInitialized=1. The robot is released. Last decision: resume, or dispatch a fresh mission?");
    state.phase = "d5";
    state.step = 10;
    state.hintKey = "d5";
    render();
  }

  function chooseD5(choice) {
    state.d5 = choice;
    advance(2);
    audit(state.role, "D5 choice: " + choice);
    const canResume = state.paused === 1 && state.orderPresent === 1 && state.d1 === "pause" && !state.orderClearedByManual && state.physicalLoad === (state.pickupConfirmed ? "ON_ROBOT" : LINESIDE);
    if (choice === "resume") {
      if (canResume) {
        state.paused = 0;
        state.pauseStatus = "FINISHED";
        state.missionState = "RUNNING";
        state.driving = 1;
        state.operatingMode = "AUTOMATIC";
        logFleet("stopPause finished. paused=0. Same order resumed.", state.fleetLoad);
        setFeedback("stopPause set paused to 0. The same order continued. That path is only open when the order still exists and nothing about the load changed.");
        state.phase = "done";
      } else {
        setFeedback("Resume did not start a valid mission. Look at orderPresent=" + state.orderPresent + ", paused=" + state.paused + ", and whether MANUAL cleared the order. If the order is gone, what kind of mission must you send instead?");
      }
    } else if (choice === "redispatch") {
      if (state.released !== 1) {
        setFeedback("A fresh mission cannot start while the robot or load is still blocked.");
      } else {
        state.orderPresent = 1;
        state.missionState = "RUNNING";
        state.operatingMode = "AUTOMATIC";
        state.driving = 1;
        state.paused = 0;
        const from = state.physicalLoad === "ON_ROBOT" ? state.robotFloor : state.physicalLoad;
        logFleet("Fresh mission dispatched from real load location " + locLabel(state.physicalLoad) + " / robot at " + from + ".", state.fleetLoad);
        logWms("WMS accepted the new mission for " + LOAD_ID + ".", state.wmsLoad);
        setFeedback("A fresh mission is running from where the load really is. The robot is in AUTOMATIC. If you have not yet used the debug view, line up the fleet log and the WMS log by load ID and find the first disagreement.");
        state.phase = "done";
      }
    }
    render();
  }

  function pickDebugRow(idx) {
    state.debugPick = idx;
    const first = firstDisagreementIndex();
    if (first < 0) {
      setFeedback("Walk the paired rows again. Do fleet and WMS name the same location for " + LOAD_ID + " on every row so far? If they never split, use the button under the logs.");
    } else if (idx === first) {
      state.debugFound = 1;
      setFeedback("That is the first paired row where the two systems, or the record versus the later truth, part ways. Write down that timestamp. Then ask which timing collision it looks like: a cancel beating a late confirmation, a rollback to lineside, or a stale overwrite.");
    } else if (idx < first) {
      setFeedback("At that earlier row, do fleet and WMS still name the same location for " + LOAD_ID + "? Keep walking downward until they first differ.");
    } else {
      setFeedback("The logs already disagree before that row. The bug is the first split, not a later echo of it.");
    }
    render();
  }

  function goalList() {
    return [
      { id: "g1", label: "1. Mission paused, cancelled, or e-stopped (or cart-only case started)", ok: state.d1 != null },
      { id: "g2", label: "2. Manual move or cart move injected and new mode or location observed", ok: state.phase !== "brief" && state.phase !== "d1" && state.fleetLog.length > 2 },
      { id: "g3", label: "3. Robot positionInitialized is 1 before release", ok: state.positionInitialized === 1 && (state.released === 1 || state.d2 != null) },
      { id: "g4", label: "4. Load checked with payload sensor and cart scan", ok: state.sensorRead === 1 && (state.cartScan === CART_ID || state.loadUnknown === 1) },
      { id: "g5", label: "5. Fleet, WMS, and sensor agree on " + LOAD_ID, ok: threeAgree() },
      { id: "g6", label: "6. Release stayed blocked until the three records agreed", ok: state.released === 1 },
      { id: "g7", label: "7. Mission resumed or a fresh mission dispatched", ok: state.phase === "done" },
      { id: "g8", label: "8. First fleet vs WMS disagreement found in the debug view", ok: state.debugFound === 1 },
      { id: "g9", label: "9. Cancel source identified from the run log", ok: state.cancelFound === 1 },
      { id: "g10", label: "10. Plant fix re-run proved", ok: state.plantFixProved === 1 },
    ];
  }

  function bit(v) {
    return v ? "1" : "0";
  }

  function renderStatus() {
    const vda = buildVdaState();
    const loadsText = Object.prototype.hasOwnProperty.call(vda, "loads")
      ? JSON.stringify(vda.loads)
      : "(omitted — load state unknown)";
    return (
      '<div class="rl-status-grid">' +
        '<div class="rl-stat"><span>operatingMode</span><strong class="mono">' + esc(state.operatingMode) + "</strong></div>" +
        '<div class="rl-stat"><span>paused</span><strong class="mono">' + state.paused + "</strong></div>" +
        '<div class="rl-stat"><span>eStop</span><strong class="mono">' + esc(state.eStop) + "</strong></div>" +
        '<div class="rl-stat"><span>order present</span><strong class="mono">' + state.orderPresent + "</strong></div>" +
        '<div class="rl-stat"><span>positionInitialized</span><strong class="mono">' + state.positionInitialized + "</strong></div>" +
        '<div class="rl-stat"><span>localizationScore (info only)</span><strong class="mono">' + Number(state.localizationScore).toFixed(2) + "</strong></div>" +
        '<div class="rl-stat"><span>payload sensor</span><strong class="mono">' + esc(state.payload) + "</strong></div>" +
        '<div class="rl-stat"><span>cart scan</span><strong class="mono">' + esc(state.cartScan) + "</strong></div>" +
        '<div class="rl-stat"><span>robot floor / map</span><strong class="mono">' + esc(state.robotFloor) + " / " + esc(state.robotMap) + "</strong></div>" +
        '<div class="rl-stat"><span>release blocked</span><strong class="mono">' + state.blocked + "</strong></div>" +
      "</div>" +
      '<details class="rl-vda"><summary>VDA 5050 2.1.0 state snapshot for ' + ROBOT_ID + "</summary>" +
        '<p class="small-muted">loads[]: ' + esc(loadsText) + "</p>" +
        "<pre class=\"rl-pre mono\">" + esc(JSON.stringify(vda, null, 2)) + "</pre>" +
      "</details>"
    );
  }

  function renderRecon() {
    const sensor = sensorLocation();
    const agree = threeAgree();
    return (
      '<div class="rl-recon" id="rl-recon-view">' +
        "<h4>Ledger reconciliation by load ID " + LOAD_ID + "</h4>" +
        '<p class="small-muted">Release stays blocked until the fleet record, the WMS record, and the sensor or cart scan all name the same place. Agreement flag: ' + bit(agree) + ". Blocked flag: " + state.blocked + ".</p>" +
        '<div class="rl-recon-grid">' +
          '<div class="rl-recon-card"><span>Fleet manager</span><strong class="mono">' + esc(LOAD_ID) + "</strong><div>" + esc(locLabel(state.fleetLoad)) + "</div></div>" +
          '<div class="rl-recon-card"><span>WMS / asset ledger</span><strong class="mono">' + esc(LOAD_ID) + "</strong><div>" + esc(locLabel(state.wmsLoad)) + "</div></div>" +
          '<div class="rl-recon-card"><span>Sensor / cart scan</span><strong class="mono">' + esc(LOAD_ID) + "</strong><div>payload " + esc(state.payload) + " · scan " + esc(state.cartScan) + " · " + esc(locLabel(sensor)) + "</div></div>" +
        "</div>" +
        '<div class="rl-actions">' +
          '<button type="button" class="btn btn-primary btn-sm" data-rl="release">Try release</button>' +
        "</div>" +
      "</div>"
    );
  }

  function renderDebug() {
    const first = firstDisagreementIndex();
    const rows = Math.max(state.fleetLog.length, state.wmsLog.length);
    let body = "";
    for (let i = 0; i < rows; i++) {
      const f = state.fleetLog[i] || { t: "—", text: "—", loc: "—" };
      const w = state.wmsLog[i] || { t: "—", text: "—", loc: "—" };
      const picked = state.debugPick === i ? " rl-debug-picked" : "";
      body +=
        '<button type="button" class="rl-debug-row' + picked + '" data-rl-debug="' + i + '">' +
          '<span class="mono">' + esc(f.t) + "</span>" +
          "<span><strong>Fleet</strong> " + esc(f.text) + ' <em class="mono">loc=' + esc(locLabel(f.loc)) + "</em></span>" +
          "<span><strong>WMS</strong> " + esc(w.text) + ' <em class="mono">loc=' + esc(locLabel(w.loc)) + "</em></span>" +
        "</button>";
    }
    return (
      '<div class="rl-debug" id="rl-debug-view">' +
        "<h4>Debug view: fleet mission log next to WMS transactions</h4>" +
        '<p class="small-muted">Both logs use load ID ' + LOAD_ID + " and correlation ID CORR-" + LOAD_ID + ". Clocks in this lab match. Tap the first row where the two systems disagree about where the load is. The lab will not mark that row in advance.</p>" +
        '<ol class="rl-debug-steps">' +
          "<li>Reproduce with one robot and one load. Write down the time of the push, the re-localize, and each operator action.</li>" +
          "<li>Read the fleet mission log and the robot state log for that window.</li>" +
          "<li>Read the WMS transaction log for the same load ID.</li>" +
          "<li>Line them up by time and by load or correlation ID. Check that the clocks agree.</li>" +
          "<li>Find the first moment the two disagree about where the load is.</li>" +
          "<li>Look for timing collisions: a cancel that beat a late confirmation, a retry from lineside, a stale overwrite after re-localize, or WMS resetting the load on its own.</li>" +
          "<li>Check settings: does MANUAL cancel or pause? Does recovery restart from the source? Is there a manual load-location override?</li>" +
          "<li>Re-run after the fix: load record, map position, and sensor must agree, or an alarm must block work.</li>" +
        "</ol>" +
        '<div class="rl-debug-head"><span>Time</span><span>Fleet log</span><span>WMS log</span></div>' +
        '<div class="rl-debug-list">' + (body || '<div class="empty-state">Start a scenario to fill the logs.</div>') + "</div>" +
        '<div class="rl-actions"><button type="button" class="btn btn-ghost btn-sm" data-rl="debug-none">Fleet and WMS never split</button></div>' +
        (state.debugFound ? '<p class="rl-feedback">Debug check recorded: done=1.</p>' : "") +
      "</div>"
    );
  }

  function renderFlow() {
    return (
      '<ol class="rl-flow">' +
        "<li>Manual push, jog, or e-stop starts the workflow.</li>" +
        "<li>Decision D1: if the move is planned, pause; if the job cannot continue, cancel; if it is a safety stop, e-stop.</li>" +
        "<li>If cancelled, the load record rolls back to lineside.</li>" +
        "<li>Decision D2: if the robot is lost, re-localize; otherwise check the load.</li>" +
        "<li>Check the load by payload sensor and cart scan (D3).</li>" +
        "<li>Put the cart back or record a manual drop in fleet and WMS (D4).</li>" +
        "<li>If fleet, WMS, and sensor do not agree, block the robot and load and escalate.</li>" +
        "<li>Decision D5: resume only a still-paused order; otherwise dispatch a fresh mission.</li>" +
      "</ol>"
    );
  }

  function renderActions() {
    const p = state.phase;
    let html = '<div class="rl-actions">';
    if (p === "brief" || p === "d1") {
      html += '<button type="button" class="btn btn-warn btn-sm" data-rl="d1-pause">Pause mission (startPause)</button>';
      html += '<button type="button" class="btn btn-danger btn-sm" data-rl="d1-cancel">Cancel / manual (cancelOrder)</button>';
      html += '<button type="button" class="btn btn-danger btn-sm" data-rl="d1-estop">E-stop</button>';
      html += '<button type="button" class="btn btn-ghost btn-sm" data-rl="d1-nothing">Do nothing yet</button>';
    }
    if (p === "inject") {
      html += '<button type="button" class="btn btn-primary btn-sm" data-rl="inject">' + (state.caseId === "G" ? "Inject cart move (robot stays)" : "Inject push / jog") + "</button>";
    }
    if (p === "after_move" || p === "d2_retry") {
      html += '<button type="button" class="btn btn-warn btn-sm" data-rl="d2-lost">Robot is lost</button>';
      html += '<button type="button" class="btn btn-secondary btn-sm" data-rl="d2-ok">Robot is not lost</button>';
    }
    if (p === "relocalize") {
      html += '<button type="button" class="btn btn-secondary btn-sm" data-rl="drive-marker">Drive robot to known marker</button>';
      html += '<button type="button" class="btn btn-primary btn-sm" data-rl="initpos">Re-localize (initPosition)</button>';
      html += '<button type="button" class="btn btn-ghost btn-sm" data-rl="skip-reloc">Skip to load check</button>';
    }
    if (p === "d3" || p === "after_move") {
      if (p === "d3") {
        html += '<button type="button" class="btn btn-secondary btn-sm" data-rl="read-sensor">Read payload sensor</button>';
        html += '<button type="button" class="btn btn-secondary btn-sm" data-rl="scan-robot">Scan cart at robot</button>';
        html += '<button type="button" class="btn btn-secondary btn-sm" data-rl="scan-lineside">Scan cart at PICK-01</button>';
        html += '<button type="button" class="btn btn-secondary btn-sm" data-rl="scan-drop">Scan cart at DROP-04</button>';
        html += '<button type="button" class="btn btn-secondary btn-sm" data-rl="scan-buf">Scan cart at BUF-02</button>';
        html += '<button type="button" class="btn btn-ghost btn-sm" data-rl="visual">Visual check</button>';
        html += '<button type="button" class="btn btn-warn btn-sm" data-rl="d3-robot">Load is on the robot</button>';
        html += '<button type="button" class="btn btn-warn btn-sm" data-rl="d3-lineside">Load is at PICK-01</button>';
        html += '<button type="button" class="btn btn-warn btn-sm" data-rl="d3-drop">Load is at DROP-04</button>';
        html += '<button type="button" class="btn btn-warn btn-sm" data-rl="d3-buf">Load is at BUF-02</button>';
      }
    }
    if (p === "d4") {
      html += '<button type="button" class="btn btn-secondary btn-sm" data-rl="d4-back">Put cart back</button>';
      html += '<button type="button" class="btn btn-primary btn-sm" data-rl="d4-drop">Record manual drop / move</button>';
      html += '<button type="button" class="btn btn-ghost btn-sm" data-rl="d4-fleet">Update fleet only</button>';
    }
    if (p === "record_drop") {
      const real = state.physicalLoad;
      html += '<button type="button" class="btn btn-primary btn-sm" data-rl="drop-both-real">Write real location to fleet and WMS</button>';
      html += '<button type="button" class="btn btn-ghost btn-sm" data-rl="drop-fleet-real">Write real location to fleet only</button>';
      html += '<button type="button" class="btn btn-ghost btn-sm" data-rl="drop-wms-real">Write real location to WMS only</button>';
      html += '<button type="button" class="btn btn-warn btn-sm" data-rl="drop-both-lineside">Write PICK-01 to both</button>';
      void real;
    }
    if (p === "reconcile" || p === "d4" || p === "record_drop") {
      html += '<button type="button" class="btn btn-primary btn-sm" data-rl="release">Try release</button>';
    }
    if (p === "d5") {
      html += '<button type="button" class="btn btn-secondary btn-sm" data-rl="d5-resume">Resume paused mission (stopPause)</button>';
      html += '<button type="button" class="btn btn-primary btn-sm" data-rl="d5-redispatch">Dispatch fresh mission</button>';
    }
    if (p === "escalate") {
      html += '<button type="button" class="btn btn-warn btn-sm" data-rl="to-supervisor">Escalate to Supervisor</button>';
      html += '<button type="button" class="btn btn-secondary btn-sm" data-rl="override-real">Supervisor override to real location</button>';
    }
    html += "</div>";
    return html;
  }

  function jobCarrierId() {
    return state.blankJobIds ? "" : state.carrierId;
  }

  function jobLoadId() {
    return state.blankJobIds ? "" : state.trackedLoadId;
  }

  function compareRhsLoadId() {
    if (state.idBinding === "robot_self") return state.robotLoadId;
    return jobLoadId();
  }

  function defaultProgram() {
    return {
      startId: "start",
      nodes: {
        start: { id: "start", name: "Start", kind: "start", success: "track", fail: "" },
        track: { id: "track", name: "Track Load", kind: "action", success: "lineside", fail: "hold" },
        lineside: {
          id: "lineside", name: "Load at Lineside?", kind: "decision", success: "inloc", fail: "onrobot",
          join: "AND",
          clauses: [{ prop: "FLEET_AT_LINESIDE", test: "eq", value: "1" }],
        },
        inloc: { id: "inloc", name: "Load In Location", kind: "action", success: "pickup", fail: "" },
        pickup: { id: "pickup", name: "Update - PICK", kind: "action", success: "deliver", fail: "" },
        deliver: { id: "deliver", name: "Update - Deliver", kind: "action", success: "load", fail: "" },
        load: { id: "load", name: "Load", kind: "action", success: "", fail: "" },
        onrobot: {
          id: "onrobot", name: "Load on Robot?", kind: "decision", success: "tophatt", fail: "inloc",
          join: "AND",
          clauses: [
            { prop: "HAS_LOAD", test: "eq", value: "1" },
            { prop: "Robot.LOAD_ID", test: "eq", value: "CARRIER_ID", group: "id" },
            { prop: "Robot.LOAD_ID", test: "eq", value: "LOAD_ID", group: "id" },
            { prop: "IN_AUTOMATIC_OP_MODE", test: "eq", value: "1" },
            { prop: "HAS_GROUP_ID_TEST", test: "eq", value: "0" },
            { prop: "HAS_GROUP_ID_MAINTENANCE", test: "eq", value: "0" },
          ],
        },
        tophatt: {
          id: "tophatt", name: "Load at Tophatt?", kind: "decision", success: "vacant", fail: "",
          join: "AND",
          clauses: [{ prop: "AT_TOPHATT", test: "eq", value: "1" }],
        },
        vacant: {
          id: "vacant", name: "Tophatt Vacant?", kind: "decision", success: "trackloc", fail: "",
          join: "AND",
          clauses: [{ prop: "TOPHATT_VACANT", test: "eq", value: "1" }],
        },
        trackloc: { id: "trackloc", name: "Track Load In Location", kind: "action", success: "", fail: "" },
        hold: { id: "hold", name: "Needs-confirmation hold", kind: "hold", success: "", fail: "" },
      },
    };
  }

  function ensureProgram() {
    if (!state.program) state.program = defaultProgram();
    if (!state.program.nodes[state.selectedNodeId]) state.selectedNodeId = "onrobot";
  }

  function propValue(prop) {
    if (prop === "HAS_LOAD") return state.hasLoad ? "1" : "0";
    if (prop === "Robot.LOAD_ID") return state.robotLoadId || "";
    if (prop === "CARRIER_ID") return jobCarrierId();
    if (prop === "LOAD_ID") return state.idBinding === "robot_self" ? (state.robotLoadId || "") : jobLoadId();
    if (prop === "IN_AUTOMATIC_OP_MODE") return state.inAutomatic ? "1" : "0";
    if (prop === "HAS_GROUP_ID_TEST") return state.groupTest ? "1" : "0";
    if (prop === "HAS_GROUP_ID_MAINTENANCE") return state.groupMaint ? "1" : "0";
    if (prop === "positionInitialized") return state.positionInitialized ? "1" : "0";
    if (prop === "FLEET_AT_LINESIDE") return state.fleetLoad === LINESIDE && state.payload !== "on" ? "1" : "0";
    if (prop === "AT_TOPHATT") return state.robotFloor === DROP ? "1" : "0";
    if (prop === "TOPHATT_VACANT") return "1";
    return "";
  }

  function clauseRight(cl) {
    if (cl.value === "CARRIER_ID" || cl.value === "LOAD_ID" || cl.value === "Robot.LOAD_ID") return propValue(cl.value);
    return String(cl.value);
  }

  function evalClause(cl) {
    if (cl.prop === "Robot.LOAD_ID" && cl.value === "LOAD_ID" && state.idBinding === "robot_self") return 1;
    const left = propValue(cl.prop);
    const right = clauseRight(cl);
    if (cl.test === "neq") return left !== right ? 1 : 0;
    if (cl.prop === "Robot.LOAD_ID" && (left === "" || right === "")) return 0;
    return left === right ? 1 : 0;
  }

  function evalNodeConstraint(node) {
    if (!node || !node.clauses || !node.clauses.length) return 1;
    const idClauses = node.clauses.filter((c) => c.group === "id");
    const other = node.clauses.filter((c) => c.group !== "id");
    const idOr = idClauses.length ? (idClauses.some((c) => evalClause(c) === 1) ? 1 : 0) : 1;
    const bits = other.map(evalClause);
    if (node.join === "OR") return bits.concat([idOr]).some((v) => v === 1) ? 1 : 0;
    return bits.every((v) => v === 1) && idOr === 1 ? 1 : 0;
  }

  function syncFlagsFromProgram() {
    ensureProgram();
    const ready = state.program.nodes.ready;
    const onrobot = state.program.nodes.onrobot;
    state.splitFix = ready ? 1 : 0;
    state.waitRetryFix = ready && ready.waitRetry ? 1 : 0;
    state.holdFix = onrobot && onrobot.fail === "hold" ? 1 : 0;
  }

  function programIsTaughtFix() {
    ensureProgram();
    const onrobot = state.program.nodes.onrobot;
    const ready = state.program.nodes.ready;
    if (!onrobot || !ready) return false;
    const loadOnly = onrobot.clauses.every((c) => c.prop === "HAS_LOAD" || c.group === "id");
    const readyHasInit = ready.clauses.some((c) => c.prop === "positionInitialized");
    return state.pauseInsteadOfCancel && loadOnly && ready.waitRetry && readyHasInit && onrobot.fail === "hold" && !state.plantRollback;
  }

  function evalPlantConstraint() {
    ensureProgram();
    syncFlagsFromProgram();
    const hasLoad = state.hasLoad ? 1 : 0;
    const eqCarrier = state.robotLoadId !== "" && jobCarrierId() !== "" && state.robotLoadId === jobCarrierId() ? 1 : 0;
    const rhs = compareRhsLoadId();
    const eqLoad = state.idBinding === "robot_self"
      ? 1
      : (state.robotLoadId !== "" && rhs !== "" && state.robotLoadId === rhs ? 1 : 0);
    const idOr = eqCarrier || eqLoad ? 1 : 0;
    const auto = state.inAutomatic ? 1 : 0;
    const notTest = state.groupTest ? 0 : 1;
    const notMaint = state.groupMaint ? 0 : 1;
    const readyWait = state.waitRetryFix
      ? (state.positionInitialized === 1 && auto === 1 && notTest === 1 && notMaint === 1 ? 1 : 0)
      : auto;
    const programmedLoad = evalNodeConstraint(state.program.nodes.onrobot);
    const programmedReady = state.program.nodes.ready ? evalNodeConstraint(state.program.nodes.ready) : 1;
    const loadCheck = programmedLoad;
    const mixed = programmedLoad;
    const leaves = [
      { id: "HAS_LOAD", label: "HAS_LOAD = true", value: hasLoad },
      { id: "ID_CARRIER", label: "Robot.LOAD_ID == CARRIER_ID", value: eqCarrier },
      { id: "ID_LOAD", label: "Robot.LOAD_ID == LOAD_ID", value: eqLoad },
      { id: "ID_OR", label: "ID match OR", value: idOr },
      { id: "AUTO", label: "IN_AUTOMATIC_OP_MODE = true", value: auto },
      { id: "NOT_TEST", label: "NOT HAS_GROUP_ID TEST", value: notTest },
      { id: "NOT_MAINT", label: "NOT HAS_GROUP_ID MAINTENANCE", value: notMaint },
    ];
    let firstZero = null;
    for (let i = 0; i < leaves.length; i++) {
      if (leaves[i].id === "ID_OR") continue;
      if (leaves[i].id === "ID_CARRIER" && idOr === 1) continue;
      if (leaves[i].id === "ID_LOAD" && idOr === 1) continue;
      if (leaves[i].value === 0) {
        firstZero = leaves[i].id;
        break;
      }
    }
    return {
      hasLoad: hasLoad,
      eqCarrier: eqCarrier,
      eqLoad: eqLoad,
      idOr: idOr,
      auto: auto,
      notTest: notTest,
      notMaint: notMaint,
      mixed: mixed,
      loadCheck: loadCheck,
      robotReady: state.splitFix ? (state.waitRetryFix ? (programmedReady && state.positionInitialized === 1 ? 1 : 0) : programmedReady) : mixed,
      leaves: leaves,
      firstZero: firstZero,
      snapshot: state.waitRetryFix ? 0 : 1,
    };
  }

  function nodeRec(name, ran, result, note) {
    return {
      name: name,
      status: ran ? "Complete" : (state.runCancelled ? "Cancelled" : "Waiting"),
      result: ran ? result : "—",
      note: note || "",
      time: now(),
    };
  }

  function runPlantWorkflow() {
    ensureProgram();
    syncFlagsFromProgram();
    const c = evalPlantConstraint();
    state.plantEval = c;
    const atLineside = state.fleetLoad === LINESIDE || state.physicalLoad === LINESIDE;
    const nodes = [];
    nodes.push(nodeRec("Start", 1, "SUCCESS", "Run started"));
    nodes.push(nodeRec("Track Load", 1, "SUCCESS", "Tracking " + LOAD_ID));
    const linesidePass = state.fleetLoad === LINESIDE && state.payload !== "on";
    nodes.push(nodeRec("Load at Lineside?", 1, linesidePass ? "SUCCESS" : "FAIL", "Fleet location " + locLabel(state.fleetLoad)));

    if (state.runCancelled && !state.pauseInsteadOfCancel) {
      nodes.push({ name: "Load on Robot?", status: "Cancelled", result: "—", note: "Run cancelled before this node finished", time: now() });
      nodes.push({ name: "Load at Tophatt?", status: "Cancelled", result: "—", note: "", time: now() });
      nodes.push({ name: "Tophatt Vacant?", status: "Cancelled", result: "—", note: "", time: now() });
      nodes.push({ name: "Track Load In Location", status: "Cancelled", result: "—", note: "", time: now() });
      nodes.push({ name: "Load In Location", status: "Cancelled", result: "—", note: "Last confirmed location kept: " + LINESIDE, time: now() });
      nodes.push({ name: "Update - PICK", status: "Cancelled", result: "—", note: "", time: now() });
      nodes.push({ name: "Update - Deliver", status: "Cancelled", result: "—", note: "", time: now() });
      nodes.push({ name: "Load", status: "Cancelled", result: "—", note: "", time: now() });
      state.plantNodes = nodes;
      state.plantRan = 1;
      return;
    }

    if (linesidePass) {
      nodes.push(nodeRec("Load In Location", 1, "SUCCESS", LINESIDE));
      nodes.push(nodeRec("Update - PICK", 1, "SUCCESS", ""));
      nodes.push({ name: "Load on Robot?", status: "Waiting", result: "—", note: "Lineside SUCCESS path", time: now() });
    } else {
      const loadResult = c.loadCheck ? "SUCCESS" : "FAIL";
      const evalNote = c.snapshot
        ? "Evaluated once as a snapshot. IN_AUTOMATIC_OP_MODE=" + c.auto
        : "Wait-and-retry gate";
      nodes.push(nodeRec("Load on Robot?", 1, loadResult, evalNote));
      if (state.splitFix) {
        let readyResult = "FAIL";
        let readyNote = "Snapshot of robot ready flags";
        if (state.waitRetryFix) {
          if (c.robotReady) {
            readyResult = "SUCCESS";
            readyNote = "Waited and retried until positionInitialized=1 and automatic mode";
          } else {
            readyResult = "WAITING";
            readyNote = "Waiting and retrying. positionInitialized=" + state.positionInitialized;
          }
        } else {
          readyResult = c.auto && c.notTest && c.notMaint ? "SUCCESS" : "FAIL";
        }
        nodes.push(nodeRec("Robot Ready?", 1, readyResult, readyNote));
      }
      if (loadResult === "SUCCESS" && (!state.splitFix || c.robotReady || (state.waitRetryFix && state.positionInitialized === 1 && state.inAutomatic))) {
        nodes.push(nodeRec("Load at Tophatt?", 1, "FAIL", "Not yet at Tophatt"));
        nodes.push({ name: "Tophatt Vacant?", status: "Waiting", result: "—", note: "", time: now() });
        nodes.push({ name: "Track Load In Location", status: "Waiting", result: "—", note: "Recorded step: " + state.recordedStep, time: now() });
        nodes.push({ name: "Load In Location", status: "Waiting", result: "—", note: "", time: now() });
      } else if (loadResult === "FAIL") {
        const failTarget = (state.program.nodes.onrobot && state.program.nodes.onrobot.fail) || "inloc";
        if (failTarget === "hold") {
          state.plantHold = 1;
          state.holdFix = 1;
          state.loadConfirmState = "on robot, unconfirmed";
          nodes.push({ name: "Needs-confirmation hold", status: "Complete", result: "HOLD", note: "Supervisor must clear. Load was not sent to lineside.", time: now() });
          nodes.push({ name: "Load at Tophatt?", status: "Waiting", result: "—", note: "Held", time: now() });
        } else {
          state.plantRollback = 1;
          state.fleetLoad = LINESIDE;
          state.wmsLoad = LINESIDE;
          nodes.push({ name: "Load at Tophatt?", status: "Cancelled", result: "—", note: "FAIL path to " + failTarget, time: now() });
          nodes.push({ name: "Tophatt Vacant?", status: "Cancelled", result: "—", note: "", time: now() });
          nodes.push({ name: "Track Load In Location", status: "Cancelled", result: "—", note: "", time: now() });
          nodes.push(nodeRec("Load In Location", 1, "SUCCESS", "Fallback to lineside"));
        }
      } else {
        nodes.push({ name: "Load at Tophatt?", status: "Waiting", result: "—", note: "Robot Ready? has not passed", time: now() });
      }
      nodes.push({ name: "Update - PICK", status: state.runCancelled ? "Cancelled" : "Waiting", result: "—", note: "", time: now() });
      nodes.push({ name: "Update - Deliver", status: "Waiting", result: "—", note: "", time: now() });
      nodes.push({ name: "Load", status: "Waiting", result: "—", note: "", time: now() });
    }
    state.plantNodes = nodes;
    state.plantRan = 1;
    void atLineside;
  }

  function applyPlantFaultNow() {
    const fault = state.plantFault;
    if (fault === "auto" || fault === "blank_id" || fault === "maint" || state.plantJogged) {
      if (state.operatingMode !== "AUTOMATIC") state.inAutomatic = 0;
    }
    if (fault === "blank_id" || state.wipeLoadIdOnCancel) state.robotLoadId = "";
    if (fault === "maint") state.groupMaint = 1;
    if (fault === "tautology") {
      state.robotLoadId = "LPN-999";
      state.idBinding = state.tautologyFix ? "tracked" : "robot_self";
    }
    if (fault === "has_load_reset" || state.hasLoadReset) state.hasLoad = 0;
    if (fault === "carrier_rescan" || state.rescanDifferentCarrier) state.carrierId = "CART-777";
    if (fault === "blank_job_ids" || state.blankJobIds) state.blankJobIds = 1;
    state.hasLoad = state.hasLoadReset ? 0 : (state.payload === "on" ? 1 : 0);
  }

  function applyPlantAfterJog() {
    state.plantJogged = 1;
    state.inAutomatic = state.operatingMode === "AUTOMATIC" ? 1 : 0;
    if (state.pauseInsteadOfCancel) {
      state.runCancelled = 0;
      state.cancelSource = "";
      state.missionState = "PAUSED";
      logFleet("RUN_PAUSE source=manual_move. Workflow suspended, not cancelled. Load stays " + locLabel(state.fleetLoad) + ".", state.fleetLoad);
      logWms("WMS kept last tracked location " + locLabel(state.wmsLoad) + " because the run was paused.", state.wmsLoad);
    } else {
      state.runCancelled = 1;
      if (state.plantFault === "cancel_operator") state.cancelSource = "operator";
      else if (state.plantFault === "cancel_timeout") state.cancelSource = "timeout";
      else state.cancelSource = state.cancelSource || "manual_move";
      advance(1);
      logFleet("RUN_CANCEL source=" + state.cancelSource + ". Downstream nodes Cancelled. Load tracking keeps last confirmed location " + LINESIDE + ".", LINESIDE);
      logWms("WMS kept last confirmed location " + LINESIDE + " after run cancel.", LINESIDE);
      state.fleetLoad = LINESIDE;
      state.wmsLoad = LINESIDE;
      if (state.wipeLoadIdOnCancel || state.plantFault === "blank_id") state.robotLoadId = "";
    }
    applyPlantFaultNow();
    if (state.holdFix || state.caseId === "REC") {
      state.loadConfirmState = "on robot, unconfirmed";
      if (state.pauseInsteadOfCancel || state.holdFix) {
        state.fleetLoad = "ON_ROBOT";
        state.wmsLoad = "ON_ROBOT";
      }
    }
    runPlantWorkflow();
  }

  const PROP_CHOICES = [
    { id: "HAS_LOAD", label: "HAS_LOAD (is a load on the deck? 1 = yes)" },
    { id: "Robot.LOAD_ID", label: "Robot.LOAD_ID (the ID the robot thinks it carries)" },
    { id: "CARRIER_ID", label: "CARRIER_ID (the cart ID on the job)" },
    { id: "LOAD_ID", label: "LOAD_ID (the load ID on the job)" },
    { id: "IN_AUTOMATIC_OP_MODE", label: "IN_AUTOMATIC_OP_MODE (1 = automatic)" },
    { id: "HAS_GROUP_ID_TEST", label: "TEST group (1 = robot is in TEST)" },
    { id: "HAS_GROUP_ID_MAINTENANCE", label: "MAINTENANCE group (1 = robot is in MAINTENANCE)" },
    { id: "positionInitialized", label: "positionInitialized (1 = map position is set)" },
    { id: "FLEET_AT_LINESIDE", label: "Fleet says the load is at lineside" },
  ];

  const VALUE_CHOICES = [
    { id: "1", label: "1 (yes / on)" },
    { id: "0", label: "0 (no / off)" },
    { id: "CARRIER_ID", label: "CARRIER_ID" },
    { id: "LOAD_ID", label: "LOAD_ID (job load ID)" },
    { id: "Robot.LOAD_ID", label: "Robot.LOAD_ID (robot's own ID)" },
  ];

  function nodeOptions(selected) {
    ensureProgram();
    const ids = Object.keys(state.program.nodes);
    return '<option value="">(none)</option>' + ids.map((id) => {
      const n = state.program.nodes[id];
      return '<option value="' + esc(id) + '"' + (id === selected ? " selected" : "") + ">" + esc(n.name) + "</option>";
    }).join("");
  }

  function renderProgrammer() {
    ensureProgram();
    const node = state.program.nodes[state.selectedNodeId];
    const runByName = {};
    (state.plantNodes || []).forEach((n) => { runByName[n.name] = n; });
    const order = ["start", "track", "lineside", "inloc", "pickup", "deliver", "load", "onrobot", "ready", "tophatt", "vacant", "trackloc", "hold"];
    const treeHtml = order.filter((id) => state.program.nodes[id]).map((id) => {
      const n = state.program.nodes[id];
      const run = runByName[n.name] || {};
      const sel = id === state.selectedNodeId ? " rl-node-selected" : "";
      return '<button type="button" class="rl-node rl-node-btn' + sel + '" data-rl-node="' + esc(id) + '">' +
        "<strong>" + esc(n.name) + "</strong>" +
        '<span class="mono">status=' + esc(run.status || "Waiting") + "</span>" +
        '<span class="mono">result=' + esc(run.result || "—") + "</span>" +
        '<small>SUCCESS → ' + esc((state.program.nodes[n.success] || {}).name || "none") +
          " · FAIL → " + esc((state.program.nodes[n.fail] || {}).name || "none") + "</small>" +
      "</button>";
    }).join("");

    let editor = '<p class="small-muted">Tap a node in the tree to open its program.</p>';
    if (node) {
      const clauses = node.clauses || [];
      editor =
        "<h5>You are programming: " + esc(node.name) + "</h5>" +
        '<p>A <strong>condition</strong> is one check. It is 1 when the check is true, and 0 when it is false. <strong>SUCCESS</strong> means the node answered yes. <strong>FAIL</strong> means it answered no. Those words are not the same as Complete, which only means the node ran.</p>' +
        '<label class="rl-role">If this node succeeds, go to <select data-rl-prog="success">' + nodeOptions(node.success) + "</select></label>" +
        '<label class="rl-role">If this node fails, go to <select data-rl-prog="fail">' + nodeOptions(node.fail) + "</select></label>";
      if (node.kind === "decision") {
        editor += '<label class="rl-role">This node passes when <select data-rl-prog="join">' +
          '<option value="AND"' + (node.join !== "OR" ? " selected" : "") + ">every condition is 1 (AND)</option>" +
          '<option value="OR"' + (node.join === "OR" ? " selected" : "") + ">at least one condition is 1 (OR)</option>" +
          "</select></label>";
        editor += clauses.map((cl, idx) =>
          '<div class="rl-clause">' +
            "<strong>Condition " + (idx + 1) + "</strong>" +
            '<select data-rl-clause="' + idx + '" data-rl-field="prop" aria-label="Condition ' + (idx + 1) + ' property">' +
              PROP_CHOICES.map((p) =>
                '<option value="' + p.id + '"' + (cl.prop === p.id ? " selected" : "") + ">" + esc(p.label) + "</option>"
              ).join("") +
            "</select>" +
            '<select data-rl-clause="' + idx + '" data-rl-field="test" aria-label="Condition ' + (idx + 1) + ' test">' +
              '<option value="eq"' + (cl.test !== "neq" ? " selected" : "") + ">equals</option>" +
              '<option value="neq"' + (cl.test === "neq" ? " selected" : "") + ">does not equal</option>" +
            "</select>" +
            '<select data-rl-clause="' + idx + '" data-rl-field="value" aria-label="Condition ' + (idx + 1) + ' value">' +
              VALUE_CHOICES.map((v) =>
                '<option value="' + v.id + '"' + (String(cl.value) === v.id ? " selected" : "") + ">" + esc(v.label) + "</option>"
              ).join("") +
            "</select>" +
            '<span class="mono">this condition is ' + evalClause(cl) + "</span>" +
            '<button type="button" class="btn btn-ghost btn-sm" data-rl="clause-del" data-idx="' + idx + '">Remove condition ' + (idx + 1) + "</button>" +
          "</div>"
        ).join("");
        editor += '<div class="rl-actions">' +
          '<button type="button" class="btn btn-secondary btn-sm" data-rl="clause-add">Add a condition</button>' +
          '<button type="button" class="btn btn-secondary btn-sm" data-rl="add-ready">Add a new decision node</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-rl="program-reset">Start the tree over</button>' +
        "</div>";
        if (node.id === "ready") {
          editor += '<label class="rl-role"><input type="checkbox" data-rl-prog="wait"' + (node.waitRetry ? " checked" : "") + " /> Keep checking this node until every condition is 1, instead of failing on the first look</label>";
        }
      } else {
        editor += '<p class="small-muted">This node does an action. You can still change where SUCCESS and FAIL go.</p>';
      }
    }
    return { treeHtml: treeHtml, editor: editor };
  }

  function renderPlant() {
    const c = state.plantEval || evalPlantConstraint();
    const programmed = renderProgrammer();
    const nodeHtml = programmed.treeHtml;
    const leafHtml = c.leaves.map((lf) => {
      const first = c.firstZero === lf.id ? " rl-first-zero" : "";
      return '<div class="rl-leaf' + first + '"><span>' + esc(lf.label) + '</span><strong class="mono">' + lf.value + "</strong>" +
        (c.firstZero === lf.id ? '<em>first 0</em>' : "") + "</div>";
    }).join("");
    const listHtml =
      '<pre class="rl-pre mono">AND\n' +
      "  HAS_LOAD = true                 → " + c.hasLoad + "\n" +
      "  AND\n" +
      "    OR\n" +
      "      Robot.LOAD_ID == CARRIER_ID → " + c.eqCarrier + "\n" +
      "      Robot.LOAD_ID == LOAD_ID    → " + c.eqLoad + "   (LOAD_ID binding: " + esc(state.idBinding) + ")\n" +
      "    IN_AUTOMATIC_OP_MODE = true   → " + c.auto + "\n" +
      "  AND\n" +
      "    NOT HAS_GROUP_ID TEST         → " + c.notTest + "\n" +
      "    NOT HAS_GROUP_ID MAINTENANCE  → " + c.notMaint + "\n" +
      "Load on Robot? mixed result       → " + c.mixed + "\n" +
      "Eval mode                         → " + (c.snapshot ? "snapshot (once)" : "wait-and-retry") +
      "</pre>";
    return (
      '<div class="rl-plant" id="rl-plant-view">' +
        "<h4>Plant workflow and Load on Robot? constraint</h4>" +
        '<div class="rl-howto">' +
          "<strong>How to program this tree</strong>" +
          "<ol>" +
            "<li>Tap <strong>Run plant workflow</strong> and read each node. Complete means it ran. SUCCESS or FAIL is the answer.</li>" +
            "<li>Tap a node. The program panel opens under the tree.</li>" +
            "<li>Read each condition. Change the property, the equals test, or the value. The 1 or 0 beside it is the live result.</li>" +
            "<li>Choose where SUCCESS goes and where FAIL goes.</li>" +
            "<li>If one node is asking two different questions, you can add a new decision node and give each node its own conditions.</li>" +
            "<li>Tap <strong>Re-run after edits</strong>. Compare the new node results with the first run.</li>" +
          "</ol>" +
        "</div>" +
        '<p class="small-muted">Complete means the node ran. SUCCESS or FAIL is a separate result. Cancelled can mean the whole run was cancelled. Logic uses 1/0.</p>' +
        explainOnce("HAS_LOAD") +
        explainOnce("CARRIER_ID") +
        explainOnce("IN_AUTO") +
        explainOnce("GROUP") +
        explainOnce("ANDOR") +
        explainOnce("Tophatt") +
        '<div class="rl-actions">' +
          '<button type="button" class="btn btn-secondary btn-sm" data-rl="plant-run">Run plant workflow</button>' +
          '<button type="button" class="btn btn-primary btn-sm" data-rl="plant-jog">Jog robot and re-run</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-rl="plant-view-tree">Tree view</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-rl="plant-view-list">List view</button>' +
        "</div>" +
        '<div class="rl-plant-grid">' +
          '<div><h5>Workflow tree · tap a node to program it</h5><div class="rl-node-list">' + nodeHtml + "</div></div>" +
          '<div><h5>Constraint ' + (state.plantView === "list" ? "list" : "tree") + "</h5>" +
            (state.plantView === "list" ? listHtml : '<div class="rl-leaf-list">' + leafHtml + "</div>") +
            '<p class="mono small-muted">Robot.LOAD_ID=' + esc(state.robotLoadId || "(blank)") +
              " · CARRIER_ID=" + esc(jobCarrierId() || "(blank)") +
              " · job LOAD_ID=" + esc(jobLoadId() || "(blank)") +
              " · HAS_LOAD=" + state.hasLoad +
              " · IN_AUTOMATIC_OP_MODE=" + state.inAutomatic +
              " · MAINTENANCE=" + state.groupMaint +
              " · positionInitialized=" + state.positionInitialized +
              " · load state=" + esc(state.loadConfirmState) +
            "</p>" +
          "</div>" +
        "</div>" +
        '<div class="rl-fix" id="rl-fix-view">' +
          "<h5>Program the selected node</h5>" +
          programmed.editor +
          '<label class="rl-role"><input type="checkbox" data-rl-fix="pause"' + (state.pauseInsteadOfCancel ? " checked" : "") + " /> Manual move pauses the workflow instead of cancelling it</label>" +
          '<button type="button" class="btn btn-primary btn-sm" data-rl="plant-rerun">Re-run after edits</button>' +
        "</div>" +
        '<div class="rl-faults">' +
          "<h5>Fault scenario toggles</h5>" +
          '<label class="rl-role">Scenario <select data-rl="plant-fault">' +
            '<option value="auto"' + (state.plantFault === "auto" ? " selected" : "") + ">Snapshot in MANUAL</option>" +
            '<option value="blank_id"' + (state.plantFault === "blank_id" ? " selected" : "") + ">Cancel wipes LOAD_ID</option>" +
            '<option value="maint"' + (state.plantFault === "maint" ? " selected" : "") + ">MAINTENANCE group</option>" +
            '<option value="tautology"' + (state.plantFault === "tautology" ? " selected" : "") + ">LOAD_ID self-compare variant</option>" +
            '<option value="has_load_reset"' + (state.plantFault === "has_load_reset" ? " selected" : "") + ">HAS_LOAD resets</option>" +
            '<option value="carrier_rescan"' + (state.plantFault === "carrier_rescan" ? " selected" : "") + ">Re-scan different CARRIER_ID</option>" +
            '<option value="blank_job_ids"' + (state.plantFault === "blank_job_ids" ? " selected" : "") + ">Job carrier or load ID blank</option>" +
            '<option value="cancel_operator"' + (state.plantFault === "cancel_operator" ? " selected" : "") + ">Operator cancelled the run</option>" +
            '<option value="cancel_timeout"' + (state.plantFault === "cancel_timeout" ? " selected" : "") + ">Timeout cancelled the run</option>" +
          "</select></label>" +
          '<label class="rl-role"><input type="checkbox" data-rl-fault="wipe"' + (state.wipeLoadIdOnCancel ? " checked" : "") + " /> Cancel wipes LOAD_ID</label>" +
          '<label class="rl-role">HAS_LOAD reset <select data-rl="hasload-reset">' +
            '<option value="">none</option>' +
            '<option value="relocalize"' + (state.hasLoadResetReason === "relocalize" ? " selected" : "") + ">on relocalize</option>" +
            '<option value="restart"' + (state.hasLoadResetReason === "restart" ? " selected" : "") + ">on restart</option>" +
            '<option value="liftdown"' + (state.hasLoadResetReason === "liftdown" ? " selected" : "") + ">on lift down</option>" +
          "</select></label>" +
        "</div>" +
        '<div class="rl-recover" id="rl-recover-view">' +
          "<h5>Unconfirmed-load recovery</h5>" +
          '<p class="small-muted">On a manual move, hold the load as on robot, unconfirmed. Re-localize, scan the cart, then resume the recorded step or skip it. Roll back to lineside only if the operator confirms the load is physically back there.</p>' +
          '<div class="rl-actions">' +
            '<button type="button" class="btn btn-secondary btn-sm" data-rl="rec-unconfirmed">Set load: on robot, unconfirmed</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" data-rl="rec-init">Re-localize (initPosition)</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" data-rl="rec-scan">Scan / confirm cart QR</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" data-rl="rec-resume">Resume from recorded step</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" data-rl="rec-skip">Skip the step</button>' +
            '<button type="button" class="btn btn-warn btn-sm" data-rl="rec-lineside">Confirm load is physically back at lineside</button>' +
            '<button type="button" class="btn btn-primary btn-sm" data-rl="rec-supervisor">Supervisor clear hold</button>' +
          "</div>" +
          '<p class="mono small-muted">recovery step=' + state.recoveryStep + " · cart confirmed=" + state.cartConfirmed + " · hold=" + state.plantHold + "</p>" +
        "</div>" +
      "</div>"
    );
  }

  function renderCancelQuestion() {
    return (
      '<div class="rl-cancelq" id="rl-cancel-question">' +
        "<h4>First debug question</h4>" +
        "<p>Who or what cancelled the run? A Cancelled node can mean the whole run stopped, not that Load on Robot? took its FAIL path.</p>" +
        '<div class="rl-actions">' +
          '<button type="button" class="btn btn-ghost btn-sm" data-rl-cancelq="manual_move">Manual move</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-rl-cancelq="operator">Operator</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-rl-cancelq="timeout">Timeout</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-rl-cancelq="not_cancelled">Run was not cancelled</button>' +
        "</div>" +
        (state.cancelAnswer ? '<p class="rl-feedback">' + esc(state.cancelFeedback || "") + "</p>" : "") +
      "</div>"
    );
  }

  function answerCancelQuestion(choice) {
    state.cancelAnswer = choice;
    const actual = state.runCancelled ? (state.cancelSource || "manual_move") : "not_cancelled";
    if (!state.plantJogged && !state.runCancelled) {
      state.cancelFeedback = "Look at the timestamped log. Is there a RUN_CANCEL event yet? If not, what is the run doing now?";
    } else if (choice === actual) {
      state.cancelFound = 1;
      state.cancelFeedback = "That matches the RUN_CANCEL or pause event in the log. Next, read whether load tracking kept the last confirmed location.";
    } else {
      state.cancelFeedback = "Read the RUN_CANCEL line in the fleet log. What source does it name?";
    }
    render();
  }

  function handlePlantAction(act) {
    if (act === "clause-add") {
      ensureProgram();
      const node = state.program.nodes[state.selectedNodeId];
      if (node && node.kind === "decision") {
        node.clauses = node.clauses || [];
        node.clauses.push({ prop: "HAS_LOAD", test: "eq", value: "1" });
      }
      render();
      return true;
    }
    if (act === "clause-del") {
      return true;
    }
    if (act === "add-ready") {
      ensureProgram();
      if (!state.program.nodes.ready) {
        const onrobot = state.program.nodes.onrobot;
        state.program.nodes.ready = {
          id: "ready", name: "Robot Ready?", kind: "decision",
          success: onrobot.success, fail: onrobot.fail,
          join: "AND", waitRetry: 0,
          clauses: [{ prop: "IN_AUTOMATIC_OP_MODE", test: "eq", value: "1" }],
        };
        onrobot.success = "ready";
        state.selectedNodeId = "ready";
      }
      setFeedback("A new decision node is on the tree. What question should this node ask, and what should Load on Robot? ask?");
      render();
      return true;
    }
    if (act === "program-reset") {
      state.program = defaultProgram();
      state.selectedNodeId = "onrobot";
      setFeedback("Tree program reset to the starting workflow.");
      render();
      return true;
    }
    if (act === "plant-run") {
      runPlantWorkflow();
      setFeedback("The plant workflow ran. Read status and result as two different fields.");
      render();
      return true;
    }
    if (act === "plant-jog") {
      if (state.operatingMode === "AUTOMATIC") {
        state.d1 = state.d1 || "nothing";
        enterManual();
      }
      applyPlantAfterJog();
      setFeedback("The robot was jogged. Read the constraint 1/0 values, the node status and result, and the RUN_CANCEL or RUN_PAUSE line in the log.");
      render();
      return true;
    }
    if (act === "plant-view-tree") { state.plantView = "tree"; render(); return true; }
    if (act === "plant-view-list") { state.plantView = "list"; render(); return true; }
    if (act === "plant-rerun") {
      applyPlantFaultNow();
      if (state.plantJogged) applyPlantAfterJog();
      else runPlantWorkflow();
      const proved = programIsTaughtFix();
      state.plantFixProved = proved ? 1 : 0;
      setFeedback(proved
        ? "Re-run finished. Check whether the load record stayed off lineside and whether Robot Ready? waited instead of failing a snapshot."
        : "Re-run finished. Compare this run with the first failed run. Which edit changed the load record, and which edit changed the ready check?");
      render();
      return true;
    }
    if (act === "rec-unconfirmed") {
      state.loadConfirmState = "on robot, unconfirmed";
      state.recoveryStep = 1;
      state.fleetLoad = "ON_ROBOT";
      logFleet("Load state set to on robot, unconfirmed. Record was not reverted to lineside.", "ON_ROBOT");
      setFeedback("Load state is now on robot, unconfirmed. What must happen to the robot pose before a scan can be trusted?");
      render();
      return true;
    }
    if (act === "rec-init") {
      state.initStatus = "INITIALIZING";
      state.recoveryStep = Math.max(state.recoveryStep, 2);
      runInitPosition();
      return true;
    }
    if (act === "rec-scan") {
      scanCart("ROBOT");
      if (state.cartScan === CART_ID) {
        state.cartConfirmed = 1;
        state.loadConfirmState = "on robot, confirmed";
        state.recoveryStep = 3;
        setFeedback("Cart scan confirmed. Choose whether to resume from the recorded step or skip the step.");
      }
      render();
      return true;
    }
    if (act === "rec-resume") {
      if (state.cartConfirmed && state.positionInitialized === 1) {
        state.resumeChoice = "resume";
        state.recoveryStep = 4;
        state.operatingMode = "AUTOMATIC";
        state.inAutomatic = 1;
        setFeedback("Resumed from recorded step " + state.recordedStep + ".");
      } else {
        setFeedback("Resume needs a confirmed cart scan and positionInitialized=1. Which of those is still 0?");
      }
      render();
      return true;
    }
    if (act === "rec-skip") {
      if (state.cartConfirmed && state.positionInitialized === 1) {
        state.resumeChoice = "skip";
        state.recoveryStep = 4;
        setFeedback("Skipped the recorded step. The load record still has to agree with the scan.");
      } else {
        setFeedback("Skip still needs a confirmed scan and positionInitialized=1.");
      }
      render();
      return true;
    }
    if (act === "rec-lineside") {
      if (state.physicalLoad === LINESIDE) {
        state.fleetLoad = LINESIDE;
        state.wmsLoad = LINESIDE;
        state.loadConfirmState = "lineside, confirmed";
        setFeedback("Operator confirmed the load is physically at lineside. Rollback is allowed only in that case.");
      } else {
        setFeedback("The load is not physically at lineside. A rollback now would put the record in the wrong place. Where is the load really?");
      }
      render();
      return true;
    }
    if (act === "rec-supervisor") {
      if (state.role !== "supervisor") {
        setFeedback("Hold clear refused. Only a Supervisor can clear a needs-confirmation hold.");
      } else if (state.cartConfirmed) {
        state.plantHold = 0;
        state.loadConfirmState = "on robot, confirmed";
        audit("supervisor", "Cleared needs-confirmation hold");
        setFeedback("Supervisor cleared the hold. Records still need to agree before release.");
      } else {
        setFeedback("Scan or confirm the cart before a Supervisor clears the hold.");
      }
      render();
      return true;
    }
    return false;
  }


  function render() {
    if (!root) return;
    const spec = CASES[state.caseId];
    const goals = goalList();
    const hint = HINTS[state.hintKey] || HINTS.start;
    root.innerHTML =
      '<div class="rl-head">' +
        '<div><span class="tag tag-cyan">v11.1 · RECOVERY LAB</span> <strong>Manual Move → Lost Load Recovery</strong></div>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-rl="close">Hide ×</button>' +
      "</div>" +
      '<p class="rl-lead">An ' + "AMR" + " is a robot that moves carts by itself. " + esc(GLOSSARY.AMR) + " This lab walks a lost-load recovery after a manual move. Terms are explained the first time they appear. Logic uses 1/0 or on/off.</p>" +
      '<div class="rl-toolbar">' +
        '<div class="rl-cases" role="tablist" aria-label="QA cases">' +
          Object.keys(CASES).map((id) => '<button type="button" class="rl-case' + (id === state.caseId ? " active" : "") + '" data-rl-case="' + id + '">Case ' + id + "</button>").join("") +
        "</div>" +
        '<label class="rl-role">Role <select data-rl="role"><option value="operator"' + (state.role === "operator" ? " selected" : "") + '>Operator</option><option value="supervisor"' + (state.role === "supervisor" ? " selected" : "") + ">Supervisor</option></select></label>" +
        '<label class="rl-role">Exception <select data-rl="exception">' +
          '<option value="none"' + (state.exception === "none" ? " selected" : "") + ">None</option>" +
          '<option value="sensor_mismatch"' + (state.exception === "sensor_mismatch" ? " selected" : "") + ">Sensor and scan disagree</option>" +
          '<option value="wms_overwrite"' + (state.exception === "wms_overwrite" ? " selected" : "") + ">WMS overwrites the fix</option>" +
          '<option value="reloc_fail"' + (state.exception === "reloc_fail" ? " selected" : "") + ">Re-localize keeps failing</option>" +
        "</select></label>" +
        '<button type="button" class="btn btn-secondary btn-sm" data-rl="reset">Reset case</button>' +
        '<button type="button" class="btn btn-warn btn-sm" data-rl="hint">Need a Hint?</button>' +
      "</div>" +
      (state.hintOpen ? '<div class="rl-hint">Hint: ' + esc(hint) + "</div>" : "") +
      '<div class="rl-brief">' +
        "<h3>Case " + esc(spec.id) + " · " + esc(spec.title) + "</h3>" +
        "<p>" + esc(spec.brief) + "</p>" +
        explainOnce("mission") +
        explainOnce("fleet") +
        explainOnce("WMS") +
        explainOnce("LPN") +
        explainOnce("VDA") +
        explainOnce("operatingMode") +
        explainOnce("payload") +
        explainOnce("positionInitialized") +
        explainOnce("localizationScore") +
      "</div>" +
      '<div class="rl-steps"><span>Current step: ' + state.step + " of 10</span><span>Phase: " + esc(state.phase) + "</span><span class=\"mono\">clock " + esc(state.clock) + "</span></div>" +
      renderStatus() +
      renderPlant() +
      renderCancelQuestion() +
      renderActions() +
      (state.feedback ? '<div class="rl-feedback" id="rl-feedback">' + esc(state.feedback) + "</div>" : "") +
      renderRecon() +
      renderDebug() +
      '<div class="rl-goals"><h4>Goal checklist</h4><ul>' +
        goals.map((g) => "<li>" + esc(g.label) + ' · done=' + bit(g.ok) + "</li>").join("") +
      "</ul></div>" +
      '<details class="rl-flow-wrap"><summary>Workflow steps and flow</summary>' +
        "<ol>" +
          "<li>If the move is planned, pause first. If it is an emergency, hit e-stop.</li>" +
          "<li>Operator pushes or jogs the robot; the robot switches to MANUAL, e-stop, or lost-position.</li>" +
          "<li>Fleet software cancels or holds the mission.</li>" +
          "<li>If cancelled, the load record jumps back to its last confirmed spot, usually lineside.</li>" +
          "<li>Check whether the robot is lost.</li>" +
          "<li>Re-localize at a known marker if needed. Release later depends on positionInitialized=1.</li>" +
          "<li>Find where the load really is: payload sensor, cart scan, visual check.</li>" +
          "<li>Put the cart back, or record a manual drop in both fleet and WMS.</li>" +
          "<li>Reconcile. Robot and load stay blocked until fleet, WMS, and sensor agree.</li>" +
          "<li>Resume a still-paused order, or dispatch a fresh mission from the real load location.</li>" +
        "</ol>" +
        renderFlow() +
        "<p>" + esc(GLOSSARY.startPause) + "</p>" +
        "<p>" + esc(GLOSSARY.cancelOrder) + "</p>" +
        "<p>" + esc(GLOSSARY.MANUAL) + "</p>" +
        "<p>" + esc(GLOSSARY.loads) + "</p>" +
        "<p>" + esc(GLOSSARY.initPosition) + "</p>" +
        "<p>" + esc(GLOSSARY.errors) + "</p>" +
        "<p>Only a Supervisor can override load records. Every manual-mode change and override is logged with who and when.</p>" +
        '<div class="rl-audit"><strong>Audit log</strong>' +
          (state.audit.length ? "<ul>" + state.audit.map((a) => "<li class=\"mono\">" + esc(a.t) + " · " + esc(a.who) + " · " + esc(a.what) + "</li>").join("") + "</ul>" : "<p class=\"small-muted\">No operator actions yet.</p>") +
        "</div>" +
      "</details>";
  }

  function onClick(e) {
    const caseBtn = e.target.closest("[data-rl-case]");
    if (caseBtn) {
      startCase(caseBtn.getAttribute("data-rl-case"));
      return;
    }
    const dbg = e.target.closest("[data-rl-debug]");
    if (dbg) {
      pickDebugRow(Number(dbg.getAttribute("data-rl-debug")));
      return;
    }
    const cancelQ = e.target.closest("[data-rl-cancelq]");
    if (cancelQ) {
      answerCancelQuestion(cancelQ.getAttribute("data-rl-cancelq"));
      return;
    }
    const nodeBtn = e.target.closest("[data-rl-node]");
    if (nodeBtn) {
      state.selectedNodeId = nodeBtn.getAttribute("data-rl-node");
      render();
      return;
    }
    const btn = e.target.closest("[data-rl]");
    if (!btn) return;
    const act = btn.getAttribute("data-rl");
    if (act === "clause-del") {
      ensureProgram();
      const node = state.program.nodes[state.selectedNodeId];
      const idx = Number(btn.getAttribute("data-idx"));
      if (node && node.clauses) node.clauses.splice(idx, 1);
      render();
      return;
    }
    if (handlePlantAction(act)) return;
    if (act === "close") {
      const section = document.getElementById("recovery-lab-section");
      if (section) section.hidden = true;
      const openBtn = document.getElementById("btn-open-recovery-lab");
      if (openBtn) openBtn.classList.remove("active");
      return;
    }
    if (act === "reset") {
      startCase(state.caseId);
      return;
    }
    if (act === "hint") {
      state.hintOpen = !state.hintOpen;
      render();
      return;
    }
    if (act === "d1-pause") return chooseD1("pause");
    if (act === "d1-cancel") return chooseD1("cancel");
    if (act === "d1-estop") return chooseD1("estop");
    if (act === "d1-nothing") return chooseD1("nothing");
    if (act === "inject") return injectMove();
    if (act === "d2-lost") return chooseD2("lost");
    if (act === "d2-ok") return chooseD2("ok");
    if (act === "drive-marker") return driveToMarker();
    if (act === "initpos") return runInitPosition();
    if (act === "skip-reloc") {
      state.phase = "d3";
      state.step = 7;
      state.hintKey = "d3";
      setFeedback("You skipped re-localize. If positionInitialized is still 0, release will stay blocked. Check the load next.");
      render();
      return;
    }
    if (act === "read-sensor") return readSensor();
    if (act === "scan-robot") return scanCart("ROBOT");
    if (act === "scan-lineside") return scanCart(LINESIDE);
    if (act === "scan-drop") return scanCart(DROP);
    if (act === "scan-buf") return scanCart(BUFFER);
    if (act === "visual") return visualCheck();
    if (act === "d3-robot") return chooseD3("on_robot");
    if (act === "d3-lineside") return chooseD3("lineside");
    if (act === "d3-drop") return chooseD3("drop");
    if (act === "d3-buf") return chooseD3("buffer");
    if (act === "d4-back") return chooseD4("put_back");
    if (act === "d4-drop") return chooseD4("manual_drop");
    if (act === "d4-fleet") return chooseD4("fleet_only");
    if (act === "drop-both-real") return recordManualDrop(state.physicalLoad, "both");
    if (act === "drop-fleet-real") return recordManualDrop(state.physicalLoad, "fleet");
    if (act === "drop-wms-real") return recordManualDrop(state.physicalLoad, "wms");
    if (act === "drop-both-lineside") return recordManualDrop(LINESIDE, "both");
    if (act === "release") return tryRelease();
    if (act === "d5-resume") return chooseD5("resume");
    if (act === "d5-redispatch") return chooseD5("redispatch");
    if (act === "to-supervisor") {
      state.role = "supervisor";
      setFeedback("Escalated. Role is now Supervisor. Handover should include robot ID, load ID, timestamps, and screenshots of fleet and WMS. A Supervisor may override a load record.");
      render();
      return;
    }
    if (act === "override-real") return supervisorOverride(state.physicalLoad === "UNKNOWN" ? LINESIDE : state.physicalLoad);
    if (act === "debug-none") {
      if (firstDisagreementIndex() < 0) {
        state.debugFound = 1;
        setFeedback("You checked every paired row and fleet and WMS never named two different places for " + LOAD_ID + ". Next, compare those records with the sensor column. Agreement between two stale records is not the same as agreement with the floor.");
      } else {
        setFeedback("Look again. There is at least one paired row where the fleet location and the WMS location for " + LOAD_ID + " are not the same. Find the first such row.");
      }
      render();
      return;
    }
  }

  function onChange(e) {
    const t = e.target;
    if (!t || !t.getAttribute) return;
    if (t.getAttribute("data-rl") === "role") {
      state.role = t.value === "supervisor" ? "supervisor" : "operator";
      audit(state.role, "Role switched to " + state.role);
      render();
    }
    if (t.getAttribute("data-rl") === "exception") {
      state.exception = t.value || "none";
      render();
    }
    if (t.getAttribute("data-rl") === "plant-fault") {
      state.plantFault = t.value || "auto";
      applyPlantFaultNow();
      runPlantWorkflow();
      render();
    }
    if (t.getAttribute("data-rl") === "hasload-reset") {
      state.hasLoadResetReason = t.value || "";
      state.hasLoadReset = state.hasLoadResetReason ? 1 : 0;
      applyPlantFaultNow();
      runPlantWorkflow();
      render();
    }
    const prog = t.getAttribute("data-rl-prog");
    if (prog) {
      ensureProgram();
      const node = state.program.nodes[state.selectedNodeId];
      if (node && prog === "success") node.success = t.value;
      if (node && prog === "fail") node.fail = t.value;
      if (node && prog === "join") node.join = t.value;
      if (node && prog === "wait") node.waitRetry = t.checked ? 1 : 0;
      render();
      return;
    }
    if (t.getAttribute("data-rl-clause") != null) {
      ensureProgram();
      const node = state.program.nodes[state.selectedNodeId];
      const idx = Number(t.getAttribute("data-rl-clause"));
      const field = t.getAttribute("data-rl-field");
      if (node && node.clauses && node.clauses[idx] && field) {
        node.clauses[idx][field] = t.value;
        if (field === "prop" && t.value === "Robot.LOAD_ID") node.clauses[idx].group = "id";
        if (field === "value" && t.value === "LOAD_ID") {
          state.idBinding = "tracked";
          state.tautologyFix = 1;
        }
        if (field === "value" && t.value === "Robot.LOAD_ID") {
          state.idBinding = "robot_self";
          state.tautologyFix = 0;
        }
      }
      render();
      return;
    }
    const fix = t.getAttribute("data-rl-fix");
    if (fix === "pause") state.pauseInsteadOfCancel = t.checked ? 1 : 0;
    if (fix === "split") state.splitFix = t.checked ? 1 : 0;
    if (fix === "wait") state.waitRetryFix = t.checked ? 1 : 0;
    if (fix === "hold") state.holdFix = t.checked ? 1 : 0;
    if (fix === "trackid") {
      state.tautologyFix = t.checked ? 1 : 0;
      state.idBinding = t.checked ? "tracked" : (state.plantFault === "tautology" ? "robot_self" : "tracked");
    }
    if (fix) {
      render();
      return;
    }
    if (t.getAttribute("data-rl-fault") === "wipe") {
      state.wipeLoadIdOnCancel = t.checked ? 1 : 0;
      render();
    }
  }

  function mount(el) {
    root = el;
    if (!root) return;
    root.addEventListener("click", onClick);
    root.addEventListener("change", onChange);
    startCase("W1");
  }

  function open() {
    const section = document.getElementById("recovery-lab-section");
    if (section) section.hidden = false;
    if (root && !root.innerHTML) startCase(state.caseId);
    else render();
  }

  const api = {
    mount: mount,
    open: open,
    render: render,
    getState: () => state,
    startCase: startCase,
    CASES: CASES,
  };

  if (typeof window !== "undefined") window.AMRRecoveryLab = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
