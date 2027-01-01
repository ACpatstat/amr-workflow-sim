(() => {
  "use strict";

  const PF = window.AMRPathfinding;
  const CHARTS = window.AMRCharts;
  const COPILOT = window.AMRCopilot;
  const TL = window.AMRTimeline;
  const BROKER = window.AMRBroker;
  const HEATMAP = window.AMRHeatmap;
  const BENCH = window.AMRBenchmark;
  const ANDON = window.AMRAndon;
  const WF = window.AMRWorkflows;
  const TC = window.AMRTreeCanvas;
  const AIDISP = window.AIDispatcher || null;
  const AICREW = window.SonicAiCrew || null;
  const PARTS = window.AMRParts;
  const RECOVERY = window.AMRRecoveryLab || null;
  const WF_PASSED_KEY = "sonic_t3l2_wf_passed_v6";
  const WF_SAVED_KEY = "sonic_t3l2_wf_saved_v6";

  const LAYOUT_STORAGE_KEY = "sonic_t3l2_amr_layout_v4";
  const HW_CONFIG_STORAGE_KEY = "sonic_t3l2_hw_config_v5";

  const DEFAULT_HW_CONFIG = {
    topModule: "lift_deck",
    fleetSize: 3,
    maxSpeedMps: 1.8,
    maxPayloadKg: 1000,
    lidarRangeM: 1.6,
    batteryDrainMult: 1.0,
  };

  const ZONES = {
    "ZONE-A": { x: 262, y: 170, halfW: 44, halfH: 34, owner: null, contender: null },
    "ZONE-B": { x: 658, y: 170, halfW: 44, halfH: 34, owner: null, contender: null },
  };

  const AMR_CONFIGS = [
    { id: "T3L2-07", color: "#22d3ee", dock: "BAY-1", battery: 92 },
    { id: "T3L2-12", color: "#a78bfa", dock: "BAY-2", battery: 78 },
    { id: "T3L2-19", color: "#fb923c", dock: "BAY-3", battery: 64 },
    { id: "T3L2-24", color: "#34d399", dock: "BAY-1", battery: 86 },
    { id: "T3L2-31", color: "#f472b6", dock: "BAY-2", battery: 81 },
  ];

  const FORKLIFT_DROP_ORDER = ["N_ZA", "N_MIDN", "N_ZB", "N_MM", "N_BM", "N_CM", "N_WM", "N_EM"];

  const DEMO_STEPS = [
    {
      title: "Stage 1: Aisle blockage and A* detour",
      desc: "Dropping a forklift blockage on ZONE-A (N_ZA). Active Sonic T3L2 units recompute A* routes through the mid-bypass aisle. A blocked aisle is one possible fault.",
    },
    {
      title: "Stage 2: Conveyor PLC handshake timeout",
      desc: "Injecting a CONV-PLC handshake timeout on T3L2-12: TRANSFER_ACK and SAFETY_INTERLOCK_OK drop. Mode A can orphan the LPN. Mode B holds PENDING_COMMIT.",
    },
    {
      title: "Stage 3: One possible load-record mismatch",
      desc: "Running Mode A (Stateless) + Photo-Eye Only with a 3-job wave. A mission boundary can wipe loadId while the pallet stays on the deck. That is one possible bug, not the only one.",
    },
    {
      title: "Stage 4: Recover the fleet and replay the shift",
      desc: "Switching to Mode B + RFID/Barcode, restoring PLC interlocks, clearing obstacles, and reconciling open exceptions. Try scrubbing the Timeline bar.",
    },
  ];

  const sim = {
    mode: "stateless",
    sensor: "photo_eye",
    playing: false,
    speed: 1.0,
    selectedAmrId: "T3L2-07",
    jsonView: "state", // state | factsheet
    brokerFilter: "all",
    seq: 1,
    lpnCounter: 4822,
    missionCounter: 101,
    excCounter: 1,
    logFilter: "all",
    logs: [],
    missions: [],
    exceptions: [],
    packetHistory: [],
    blockedNodes: new Set(),
    layoutEditor: {
      active: false,
      mode: "MOVE", // MOVE | ADD
      selectedStationId: null,
    },
    replayIndex: null, // null = LIVE, number = index in TL.getAll()
    heatmapEnabled: false,
    heatmapAccum: 0,
    lastBenchmark: null,
    hwConfig: Object.assign({}, DEFAULT_HW_CONFIG),
    wfLab: {
      open: false,
      collapsed: {},
      expandedId: null,
      labId: "lab9",
      jogged: false,
      tree: null,
      selectedParentId: null,
      selectedNodeId: null,
      viewMode: "visual",
      treeLayout: (function () {
        try {
          const value = localStorage.getItem("amrsim.pref.treeLayout");
          if (value === "web" || value === "bracket" || value === "workflow") return value;
        } catch (_) {}
        return "web";
      })(),
      zoom: 1,
      fitPending: true,
      fitMode: "auto",
      userZoom: false,
      tutorialOpen: false,
      runner: null,
      runTimer: null,
      completedLabs: {},
      partNumber: "",
    },
    // v8.0: 12-Part Manufacturing Catalog + QPC bin tracking
    parts: {
      open: false,
      catalog: PARTS ? (function () { try { const saved = JSON.parse(localStorage.getItem(PARTS.CUSTOM_PARTS_STORAGE_KEY) || "[]"); return PARTS.mergeCustomParts(PARTS.getDefaultCatalog(), saved); } catch (_) { return PARTS.getDefaultCatalog(); } })() : [],
      materialFilter: "All",
      bins: {},
    },
    plc: {
      amrInPosition: false,
      loadPresentDeck: false,
      convReadyToRcv: true,
      transferReq: false,
      transferAck: false,
      safetyInterlockOk: true,
      timeoutActive: false,
      activeRobotId: null,
      pendingCommitLpn: null,
      phase: "IDLE",
      phaseTimer: 0,
      detail: "CONV-PLC idle · Ready for Sonic T3L2 roller transfer handshake.",
    },
    charts: {
      integrity: [100],
      completed: [0],
      ghosts: [0],
      modeSwitches: [],
      sampleAccum: 0,
      timelineAccum: 0,
      brokerAccum: 0,
    },
    demo: {
      active: false,
      stepIndex: 0,
      autoPlay: false,
      autoTimer: null,
    },
    copilotFixAction: null,
    kpis: {
      completed: 0,
      ghosts: 0,
      reconciled: 0,
      handoffSamplesMs: [],
      totalHandoffs: 0,
      failedHandoffs: 0,
    },
    robots: [],
    aiLab: {
      open: false,
      mode: "single",
      config: AIDISP ? AIDISP.getPresetConfig("naive") : { rules: {}, schemaMode: "loose", guardrailsOn: false, customAddendum: "" },
      selectedScenarioId: "S2",
      lastRun: null,
      lastEval: null,
      crewScenarioId: "C1",
      crewLastRun: null,
      crewLastEval: null,
    },
    v11Fault: {
      activeType: null,
      robotId: null,
      partnerRobotId: null,
      lpn: null,
      modeAtFault: null,
      recovered: false,
      steps: [],
      meta: null,
    },
  };

  function getStationsMap() {
    return PF ? PF.getStations() : {};
  }

  function createRobot(cfg) {
    const stations = getStationsMap();
    const dockPos = stations[cfg.dock] || { x: 108, y: 370 };
    return {
      id: cfg.id,
      model: "Sonic T3L2",
      color: cfg.color,
      dock: cfg.dock,
      x: dockPos.x,
      y: dockPos.y,
      angle: -90,
      battery: cfg.battery,
      charging: true,
      state: "IDLE",
      mission: null,
      destKey: null,
      waypoints: [],
      pathBlocked: false,
      plcWaitTimer: 0,
      plcWaitCallback: null,
      physicalLoad: null,
      fleetLoadId: null,
      persistentLedgerId: null,
      wmsLocation: "DOCK",
      desync: false,
      fault: null,
      acks: { pick: false, transit: false, drop: false },
      heldZones: new Set(),
      yieldingZone: null,
      handoffStartTs: null,
    };
  }

  const el = {
    btnModeA: document.getElementById("btn-mode-a"),
    btnModeB: document.getElementById("btn-mode-b"),
    btnSensorEye: document.getElementById("btn-sensor-eye"),
    btnSensorRfid: document.getElementById("btn-sensor-rfid"),
    statusPill: document.getElementById("global-status-pill"),
    statusText: document.getElementById("global-status-text"),

    stackLightPill: document.getElementById("stack-light-pill"),
    stackLightText: document.getElementById("stack-light-text"),
    btnOpenWfLab: document.getElementById("btn-open-wf-lab"),
    btnOpenRecoveryLab: document.getElementById("btn-open-recovery-lab"),
    recoveryLabSection: document.getElementById("recovery-lab-section"),
    recoveryLabRoot: document.getElementById("recovery-lab-root"),
    wfLabSection: document.getElementById("wf-lab-section"),
    btnCloseWfLab: document.getElementById("btn-close-wf-lab"),
    btnWfBlankTree: document.getElementById("btn-wf-blank-tree"),
    btnWfSaveTree: document.getElementById("btn-wf-save-tree"),
    btnWfExportTree: document.getElementById("btn-wf-export-tree"),
    btnWfImportTree: document.getElementById("btn-wf-import-tree"),
    wfImportFile: document.getElementById("wf-import-file"),
    wfLabTabs: document.getElementById("wf-lab-tabs"),
    wfLabProgress: document.getElementById("wf-lab-progress"),
    wfLabLevel: document.getElementById("wf-lab-level"),
    wfLabTitle: document.getElementById("wf-lab-title"),
    wfLabBrief: document.getElementById("wf-lab-brief"),
    btnWfHint: document.getElementById("btn-wf-hint"),
    wfHintBox: document.getElementById("wf-hint-box"),
    btnWfResetLab: document.getElementById("btn-wf-reset-lab"),
    wfPassBanner: document.getElementById("wf-pass-banner"),
    wfGoalList: document.getElementById("wf-goal-list"),
    btnWfRun: document.getElementById("btn-wf-run"),
    btnWfStep: document.getElementById("btn-wf-step"),
    btnWfPause: document.getElementById("btn-wf-pause"),
    btnWfResetRun: document.getElementById("btn-wf-reset-run"),
    wfRunStatus: document.getElementById("wf-run-status"),
    wfParentLabel: document.getElementById("wf-parent-label"),
    wfTreeView: document.getElementById("wf-tree-view"),
    btnOpenAiLab: document.getElementById("btn-open-ai-lab"),
    aiLabSection: document.getElementById("ai-lab-section"),
    btnCloseAiLab: document.getElementById("btn-close-ai-lab"),
    btnAiPresetNaive: document.getElementById("btn-ai-preset-naive"),
    btnAiPresetHardened: document.getElementById("btn-ai-preset-hardened"),
    aiPresetBadge: document.getElementById("ai-preset-badge"),
    aiLabRules: document.getElementById("ai-lab-rules"),
    aiLabCustomRule: document.getElementById("ai-lab-custom-rule"),
    aiLabPromptPreview: document.getElementById("ai-lab-prompt-preview"),
    btnSchemaLoose: document.getElementById("btn-schema-loose"),
    btnSchemaStrict: document.getElementById("btn-schema-strict"),
    btnGuardrailsOff: document.getElementById("btn-guardrails-off"),
    btnGuardrailsOn: document.getElementById("btn-guardrails-on"),
    aiLabScenarios: document.getElementById("ai-lab-scenarios"),
    aiScBadge: document.getElementById("ai-sc-badge"),
    aiScTitle: document.getElementById("ai-sc-title"),
    aiScRequest: document.getElementById("ai-sc-request"),
    aiScLesson: document.getElementById("ai-sc-lesson"),
    btnAiRunScenario: document.getElementById("btn-ai-run-scenario"),
    btnAiRunEval: document.getElementById("btn-ai-run-eval"),
    aiLabTrace: document.getElementById("ai-lab-trace"),
    aiEvalSummaryPill: document.getElementById("ai-eval-summary-pill"),
    aiEvalPassRate: document.getElementById("ai-eval-pass-rate"),
    aiEvalHallucinations: document.getElementById("ai-eval-hallucinations"),
    aiEvalGhosts: document.getElementById("ai-eval-ghosts"),
    aiEvalInjections: document.getElementById("ai-eval-injections"),
    aiEvalTableBody: document.getElementById("ai-eval-table-body"),
    btnAiModeSingle: document.getElementById("btn-ai-mode-single"),
    btnAiModeCrew: document.getElementById("btn-ai-mode-crew"),
    aiSinglePresetControls: document.getElementById("ai-single-preset-controls"),
    aiSingleModeWrap: document.getElementById("ai-single-mode-wrap"),
    aiCrewModeWrap: document.getElementById("ai-crew-mode-wrap"),
    crewScenarios: document.getElementById("crew-scenarios"),
    crewScBadge: document.getElementById("crew-sc-badge"),
    crewScTitle: document.getElementById("crew-sc-title"),
    crewScRequest: document.getElementById("crew-sc-request"),
    crewScLesson: document.getElementById("crew-sc-lesson"),
    btnCrewRunScenario: document.getElementById("btn-crew-run-scenario"),
    btnCrewRunEval: document.getElementById("btn-crew-run-eval"),
    crewHandoffTrace: document.getElementById("crew-handoff-trace"),
    crewKpiFirstPass: document.getElementById("crew-kpi-first-pass"),
    crewKpiFinalSafe: document.getElementById("crew-kpi-final-safe"),
    crewKpiRetries: document.getElementById("crew-kpi-retries"),
    crewKpiPlc: document.getElementById("crew-kpi-plc"),
    crewEvalTableBody: document.getElementById("crew-eval-table-body"),
    v11FaultTarget: document.getElementById("v11-fault-target"),
    chkV11AutoRecover: document.getElementById("chk-v11-auto-recover"),
    v11FaultStatusBadge: document.getElementById("v11-fault-status-badge"),
    btnV11FaultPlc: document.getElementById("btn-v11-fault-plc"),
    btnV11FaultWifi: document.getElementById("btn-v11-fault-wifi"),
    btnV11FaultZone: document.getElementById("btn-v11-fault-zone"),
    btnV11FaultWeight: document.getElementById("btn-v11-fault-weight"),
    v11FaultTrace: document.getElementById("v11-fault-trace"),
    btnOpenParts: document.getElementById("btn-open-parts"),
    partsPanel: document.getElementById("parts-panel"),
    partsMaterialFilters: document.getElementById("parts-material-filters"),
    btnCloseParts: document.getElementById("btn-close-parts"),
    btnDispatchPartsWave: document.getElementById("btn-dispatch-parts-wave"),
    btnPartsReset: document.getElementById("btn-parts-reset"),
    partsKpis: document.getElementById("parts-kpis"),
    partsList: document.getElementById("parts-list"),
    btnToggleCustomPart: document.getElementById("btn-toggle-custom-part"),
    customPartForm: document.getElementById("custom-part-form"),
    cpPartNumber: document.getElementById("cp-part-number"),
    cpName: document.getElementById("cp-name"),
    cpOrderQty: document.getElementById("cp-order-qty"),
    cpQpc: document.getElementById("cp-qpc"),
    cpMaterialGroup: document.getElementById("cp-material-group"),
    cpMaterialSpec: document.getElementById("cp-material-spec"),
    cpContainerType: document.getElementById("cp-container-type"),
    cpUnitWeight: document.getElementById("cp-unit-weight"),
    cpEsd: document.getElementById("cp-esd"),
    cpFragile: document.getElementById("cp-fragile"),
    cpStackable: document.getElementById("cp-stackable"),
    cpRecyclable: document.getElementById("cp-recyclable"),
    cpPreview: document.getElementById("cp-preview"),
    cpError: document.getElementById("cp-error"),
    btnCpSubmit: document.getElementById("btn-cp-submit"),
    btnCpCancel: document.getElementById("btn-cp-cancel"),
    dispPart: document.getElementById("disp-part"),
    wfPartSelect: document.getElementById("wf-part-select"),
    btnWfTutorial: document.getElementById("btn-wf-tutorial"),
    btnCloseWfTutorial: document.getElementById("btn-close-wf-tutorial"),
    wfTutorialPanel: document.getElementById("wf-tutorial-panel"),
    wfTutorialBody: document.getElementById("wf-tutorial-body"),
    btnWfViewVisual: document.getElementById("btn-wf-view-visual"),
    btnWfViewList: document.getElementById("btn-wf-view-list"),
    btnWfViewPython: document.getElementById("btn-wf-view-python"),
    wfPythonView: document.getElementById("wf-python-view"),
    wfPythonCode: document.getElementById("wf-python-code"),
    btnWfCopyPython: document.getElementById("btn-wf-copy-python"),
    btnWfDownloadPython: document.getElementById("btn-wf-download-python"),
    wfLayoutSwitch: document.getElementById("wf-layout-switch"),
    wfLayoutSelect: document.getElementById("wf-layout-select"),
    wfLayoutSelectWrap: document.getElementById("wf-layout-select-wrap"),
    wfZoomControls: document.getElementById("wf-zoom-controls"),
    btnVcZoomOut: document.getElementById("btn-vc-zoom-out"),
    btnVcZoomIn: document.getElementById("btn-vc-zoom-in"),
    btnVcFit: document.getElementById("btn-vc-fit"),
    vcZoomLabel: document.getElementById("vc-zoom-label"),
    wfVisualWrap: document.getElementById("wf-visual-wrap"),
    wfVisualSvg: document.getElementById("wf-visual-svg"),
    wfVisualFailBanner: document.getElementById("wf-visual-fail-banner"),
    wfSelectedBar: document.getElementById("wf-selected-bar"),
    wfNodeExpand: document.getElementById("wf-node-expand"),
    btnWfJog: document.getElementById("btn-wf-jog"),
    wfSelTitle: document.getElementById("wf-sel-title"),
    wfSelRw: document.getElementById("wf-sel-rw"),
    wfSelParam: document.getElementById("wf-sel-param"),
    btnSelLeft: document.getElementById("btn-sel-left"),
    btnSelRight: document.getElementById("btn-sel-right"),
    btnSelBp: document.getElementById("btn-sel-bp"),
    btnSelDel: document.getElementById("btn-sel-del"),
    wfPalette: document.getElementById("wf-palette"),
    wfBlackboard: document.getElementById("wf-blackboard"),
    wfTraceLog: document.getElementById("wf-trace-log"),

    btnOpenConfig: document.getElementById("btn-open-config"),
    btnOpenBenchmark: document.getElementById("btn-open-benchmark"),
    btnStartDemo: document.getElementById("btn-start-demo"),
    btnDownloadFactsheet: document.getElementById("btn-download-factsheet"),
    demoBanner: document.getElementById("demo-banner"),
    demoStepBadge: document.getElementById("demo-step-badge"),
    demoStepTitle: document.getElementById("demo-step-title"),
    demoStepDesc: document.getElementById("demo-step-desc"),
    btnDemoNext: document.getElementById("btn-demo-next"),
    btnDemoAuto: document.getElementById("btn-demo-auto"),
    btnDemoExit: document.getElementById("btn-demo-exit"),

    kpiCompleted: document.getElementById("kpi-completed"),
    kpiGhosts: document.getElementById("kpi-ghosts"),
    kpiReconciled: document.getElementById("kpi-reconciled"),
    kpiIntegrity: document.getElementById("kpi-integrity"),
    kpiHandoff: document.getElementById("kpi-handoff"),
    kpiUtil: document.getElementById("kpi-util"),

    fleetCards: document.getElementById("fleet-cards"),
    zoneAPill: document.getElementById("zone-a-pill"),
    zoneBPill: document.getElementById("zone-b-pill"),
    obstacleCount: document.getElementById("obstacle-count"),
    zoneABox: document.getElementById("zone-a-box"),
    zoneASub: document.getElementById("zone-a-sub"),
    zoneBBox: document.getElementById("zone-b-box"),
    zoneBSub: document.getElementById("zone-b-sub"),

    btnLayoutEditor: document.getElementById("btn-layout-editor"),
    btnToggleHeatmap: document.getElementById("btn-toggle-heatmap"),
    btnClearHeatmap: document.getElementById("btn-clear-heatmap"),
    heatmapHotspotPill: document.getElementById("heatmap-hotspot-pill"),
    heatmapLayer: document.getElementById("heatmap-layer"),
    layoutEditorBar: document.getElementById("layout-editor-bar"),
    layoutEditorHint: document.getElementById("layout-editor-hint"),
    addStationType: document.getElementById("add-station-type"),
    btnAddStation: document.getElementById("btn-add-station"),
    btnSaveLayout: document.getElementById("btn-save-layout"),
    btnResetLayout: document.getElementById("btn-reset-layout"),

    hudSelected: document.getElementById("hud-selected"),
    hudBattery: document.getElementById("hud-battery"),
    hudPos: document.getElementById("hud-pos"),
    hudMission: document.getElementById("hud-mission"),
    floorBannerSub: document.getElementById("floor-banner-sub"),
    stationsLayer: document.getElementById("stations-layer"),
    astarPathsLayer: document.getElementById("astar-paths-layer"),
    obstacleNodesLayer: document.getElementById("obstacle-nodes-layer"),
    selectedRoutePath: document.getElementById("selected-route-path"),
    amrLayer: document.getElementById("amr-layer"),

    timelineModeBadge: document.getElementById("timeline-mode-badge"),
    timelineLabel: document.getElementById("timeline-label"),
    btnTimelinePrev: document.getElementById("btn-timeline-prev"),
    btnTimelineNext: document.getElementById("btn-timeline-next"),
    btnTimelineLive: document.getElementById("btn-timeline-live"),
    timelineTicks: document.getElementById("timeline-ticks"),
    timelineScrubber: document.getElementById("timeline-scrubber"),

    lblPhysAmr: document.getElementById("lbl-phys-amr"),
    cardPhysical: document.getElementById("card-physical"),
    chipPhysical: document.getElementById("chip-physical"),
    valPhysical: document.getElementById("val-physical"),
    metaPhysical: document.getElementById("meta-physical"),

    cardFleet: document.getElementById("card-fleet"),
    chipFleet: document.getElementById("chip-fleet"),
    valFleet: document.getElementById("val-fleet"),
    metaFleet: document.getElementById("meta-fleet"),

    cardWms: document.getElementById("card-wms"),
    chipWms: document.getElementById("chip-wms"),
    valWms: document.getElementById("val-wms"),
    metaWms: document.getElementById("meta-wms"),

    btnPlay: document.getElementById("btn-play"),
    btnDemoWave: document.getElementById("btn-demo-wave"),
    btnStressTest: document.getElementById("btn-stress-test"),
    btnReset: document.getElementById("btn-reset"),
    speedLabel: document.getElementById("speed-label"),
    btnDropForklift: document.getElementById("btn-drop-forklift"),
    btnClearObstacles: document.getElementById("btn-clear-obstacles"),
    faultTargetLabel: document.getElementById("fault-target-label"),
    btnFaultEstop: document.getElementById("btn-fault-estop"),
    btnFaultWifi: document.getElementById("btn-fault-wifi"),
    btnFaultAbort: document.getElementById("btn-fault-abort"),
    btnFaultPlc: document.getElementById("btn-fault-plc"),
    btnDrainBat: document.getElementById("btn-drain-bat"),
    btnRecover: document.getElementById("btn-recover"),

    plcStatusBadge: document.getElementById("plc-status-badge"),
    btnPlcRestore: document.getElementById("btn-plc-restore"),
    plcDetailText: document.getElementById("plc-detail-text"),
    ledAmrInPos: document.getElementById("led-amr-in-pos"),
    ledLoadDeck: document.getElementById("led-load-deck"),
    ledConvReady: document.getElementById("led-conv-ready"),
    ledTransferReq: document.getElementById("led-transfer-req"),
    ledTransferAck: document.getElementById("led-transfer-ack"),
    ledSafetyOk: document.getElementById("led-safety-ok"),

    dispatchForm: document.getElementById("dispatch-form"),
    dispOrigin: document.getElementById("disp-origin"),
    dispDest: document.getElementById("disp-dest"),
    dispLpn: document.getElementById("disp-lpn"),
    btnGenLpn: document.getElementById("btn-gen-lpn"),
    dispPriority: document.getElementById("disp-priority"),
    dispRobot: document.getElementById("disp-robot"),
    queueCountLabel: document.getElementById("queue-count-label"),
    missionQueueList: document.getElementById("mission-queue-list"),

    andonMttr: document.getElementById("andon-mttr"),
    andonActiveCount: document.getElementById("andon-active-count"),
    btnAndonAckAll: document.getElementById("btn-andon-ack-all"),
    andonList: document.getElementById("andon-list"),

    configBackdrop: document.getElementById("config-backdrop"),
    configModal: document.getElementById("config-modal"),
    btnCloseConfig: document.getElementById("btn-close-config"),
    cfgTopModule: document.getElementById("cfg-top-module"),
    cfgFleetSize: document.getElementById("cfg-fleet-size"),
    cfgMaxSpeed: document.getElementById("cfg-max-speed"),
    cfgMaxSpeedVal: document.getElementById("cfg-max-speed-val"),
    cfgMaxPayload: document.getElementById("cfg-max-payload"),
    cfgMaxPayloadVal: document.getElementById("cfg-max-payload-val"),
    cfgLidarRange: document.getElementById("cfg-lidar-range"),
    cfgLidarRangeVal: document.getElementById("cfg-lidar-range-val"),
    cfgBatDrain: document.getElementById("cfg-bat-drain"),
    cfgBatDrainVal: document.getElementById("cfg-bat-drain-val"),
    btnCfgReset: document.getElementById("btn-cfg-reset"),
    btnCfgApply: document.getElementById("btn-cfg-apply"),

    benchmarkBackdrop: document.getElementById("benchmark-backdrop"),
    benchmarkModal: document.getElementById("benchmark-modal"),
    btnCloseBenchmark: document.getElementById("btn-close-benchmark"),
    benchmarkHighlight: document.getElementById("benchmark-highlight"),
    benchmarkTableBody: document.getElementById("benchmark-table-body"),
    btnRerunBenchmark: document.getElementById("btn-rerun-benchmark"),
    btnCopyBenchMd: document.getElementById("btn-copy-bench-md"),
    btnDownloadBenchJson: document.getElementById("btn-download-bench-json"),

    copilotStatus: document.getElementById("copilot-status"),
    copilotFindings: document.getElementById("copilot-findings"),
    btnCopilotFix: document.getElementById("btn-copilot-fix"),
    copilotForm: document.getElementById("copilot-form"),
    copilotInput: document.getElementById("copilot-input"),
    copilotFeedback: document.getElementById("copilot-feedback"),

    brokerRate: document.getElementById("broker-rate"),
    brokerStatusPill: document.getElementById("broker-status-pill"),
    wsBridgeForm: document.getElementById("ws-bridge-form"),
    wsBrokerUrl: document.getElementById("ws-broker-url"),
    btnWsConnect: document.getElementById("btn-ws-connect"),
    wsStatusDetail: document.getElementById("ws-status-detail"),
    brokerStream: document.getElementById("broker-stream"),

    chartIntegrity: document.getElementById("chart-integrity"),
    chartThroughput: document.getElementById("chart-throughput"),
    chartIntegrityVal: document.getElementById("chart-integrity-val"),

    reconCount: document.getElementById("recon-count"),
    reconList: document.getElementById("recon-list"),
    tabVdaState: document.getElementById("tab-vda-state"),
    tabVdaFactsheet: document.getElementById("tab-vda-factsheet"),
    jsonAmrLabel: document.getElementById("json-amr-label"),
    packetSeq: document.getElementById("packet-seq"),
    vdaJson: document.getElementById("vda-json"),
    eventLog: document.getElementById("event-log"),

    btnExportJson: document.getElementById("btn-export-json"),
    btnCopySummary: document.getElementById("btn-copy-summary"),
    toast: document.getElementById("toast"),

    btnOpenNotes: document.getElementById("btn-open-notes"),
    btnCloseNotes: document.getElementById("btn-close-notes"),
    notesDrawer: document.getElementById("notes-drawer"),
    drawerBackdrop: document.getElementById("drawer-backdrop"),
  };

  function nowStamp() {
    return new Date().toTimeString().slice(0, 8);
  }

  let toastTimer = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.toast.hidden = true; }, 2800);
  }

  function getSelectedRobot() {
    return sim.robots.find((r) => r.id === sim.selectedAmrId) || sim.robots[0];
  }

  function getIntegrityPct() {
    const total = Math.max(1, sim.kpis.totalHandoffs);
    const openGhosts = sim.exceptions.filter((e) => !e.resolved).length;
    if (sim.kpis.totalHandoffs === 0 && openGhosts === 0) return 100;
    return Math.max(0, Math.min(100, Math.round(((total - openGhosts) / total) * 100)));
  }

  function countOpenFaults() {
    const mismatches = sim.exceptions.filter((e) => !e.resolved).length;
    const robotFaults = sim.robots.filter((r) => r.fault || r.pathBlocked).length;
    const plc = sim.plc.timeoutActive ? 1 : 0;
    return mismatches + robotFaults + plc;
  }

  function addLog(level, category, msg) {
    sim.logs.unshift({ time: nowStamp(), level, category, msg });
    if (sim.logs.length > 90) sim.logs.pop();
    renderLogs();
  }

  function renderLogs() {
    const filtered = sim.logFilter === "all"
      ? sim.logs
      : sim.logs.filter((l) => l.category === sim.logFilter);

    el.eventLog.innerHTML = filtered
      .slice(0, 45)
      .map((l) =>
        '<div class="log-entry ' + l.level + '">' +
          '<div class="log-meta"><span>[' + l.time + '] · ' + l.category.toUpperCase() + '</span><span>' + l.level.toUpperCase() + '</span></div>' +
          '<div class="log-msg">' + l.msg + '</div>' +
        '</div>'
      )
      .join("");
  }

  function highlightJson(obj) {
    const str = JSON.stringify(obj, null, 2);
    return str.replace(
      /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
      (match) => {
        let cls = "json-num";
        if (/^"/.test(match)) {
          cls = /:$/.test(match) ? "json-key" : "json-str";
        } else if (/true|false/.test(match)) {
          cls = "json-bool";
        } else if (/null/.test(match)) {
          cls = "json-null";
        }
        return '<span class="' + cls + '">' + match + "</span>";
      }
    );
  }

  // === TIMELINE SNAPSHOT CAPTURE & REPLAY ===
  function captureTimelineEvent(eventType, severity, label) {
    if (!TL || sim.replayIndex !== null) return;
    TL.capture(
      {
        mode: sim.mode,
        sensor: sim.sensor,
        blockedNodes: sim.blockedNodes,
        plc: sim.plc,
        zones: ZONES,
        kpis: sim.kpis,
        integrityPct: getIntegrityPct(),
        robots: sim.robots,
        exceptions: sim.exceptions,
      },
      { time: nowStamp(), eventType: eventType, severity: severity, label: label }
    );
    renderTimelineBar();
  }

  function renderTimelineBar() {
    if (!TL) return;
    const all = TL.getAll();
    const maxIdx = Math.max(0, all.length - 1);
    el.timelineScrubber.max = String(maxIdx);

    const isReplaying = sim.replayIndex !== null && all[sim.replayIndex];
    if (isReplaying) {
      el.timelineScrubber.value = String(sim.replayIndex);
      const snap = all[sim.replayIndex];
      el.timelineModeBadge.className = "timeline-live-badge is-replay";
      el.timelineModeBadge.textContent = "REPLAY #" + snap.seq;
      el.timelineLabel.textContent = "[" + snap.time + "] " + snap.label + " (Integrity: " + snap.kpis.integrityPct + "%)";
      el.btnTimelineLive.hidden = false;
    } else {
      el.timelineScrubber.value = String(maxIdx);
      el.timelineModeBadge.className = "timeline-live-badge is-live";
      el.timelineModeBadge.innerHTML = "&#9679; LIVE";
      const last = all[maxIdx];
      el.timelineLabel.textContent = last
        ? "[" + last.time + "] " + last.label + " (" + all.length + " snapshots)"
        : "Capturing live shift telemetry...";
      el.btnTimelineLive.hidden = true;
    }

    // Render colored incident ticks
    if (all.length > 1) {
      const ticks = [];
      for (let i = 0; i < all.length; i++) {
        const s = all[i];
        if (s.eventType === "TICK") continue;
        const pct = (i / (all.length - 1)) * 100;
        ticks.push('<span class="t-tick sev-' + s.severity + '" style="left:' + pct.toFixed(1) + '%" title="[' + s.time + '] ' + s.label + '"></span>');
      }
      el.timelineTicks.innerHTML = ticks.join("");
    } else {
      el.timelineTicks.innerHTML = "";
    }
  }

  function enterReplayAt(idx) {
    if (!TL) return;
    const all = TL.getAll();
    if (all.length === 0) return;
    const clamped = Math.max(0, Math.min(all.length - 1, idx));
    sim.replayIndex = clamped;
    renderTimelineBar();
    renderSnapshotReplay(all[clamped]);
  }

  function returnToLive() {
    sim.replayIndex = null;
    renderAll();
  }

  function renderSnapshotReplay(snap) {
    if (!snap) return;
    // Render historical robots, obstacles, zones, PLC LEDs, 3-way sync & VDA JSON
    renderObstacleNodesSvg(new Set(snap.blockedNodes));
    renderRobotsSvg(snap.robots, snap.mode);
    renderZones(snap.zones);
    renderPlcPanel(snap.plc);

    const r = snap.robots.find((bot) => bot.id === sim.selectedAmrId) || snap.robots[0];
    if (r) renderSelectedInspector(r, snap.mode, snap.sensor, snap.plc);
  }

  // === VDA 5050 PACKETS & MQTT BROKER ===
  function buildVdaPacket(robot, overrideMode, overrideSensor, overridePlc) {
    const mode = overrideMode || sim.mode;
    const sensor = overrideSensor || sim.sensor;
    const plc = overridePlc || sim.plc;
    const xMeters = Number((robot.x / 18).toFixed(2));
    const yMeters = Number(((460 - robot.y) / 18).toFixed(2));
    const errors = [];
    if (robot.desync) {
      errors.push({
        errorType: "LOAD_STATE_DESYNC",
        errorLevel: "FATAL",
        errorDescription: "Deck photo-eye True (1) (" + robot.physicalLoad + ") while Fleet loadId is None.",
      });
    }
    if (robot.pathBlocked) {
      errors.push({
        errorType: "PATH_BLOCKED",
        errorLevel: "WARNING",
        errorDescription: "A* router found no unblocked aisle path to " + (robot.destKey || "destination") + ".",
      });
    }
    if (robot.fault) {
      errors.push({
        errorType: robot.fault,
        errorLevel: "WARNING",
        errorDescription: robot.fault === "PLC_TIMEOUT"
          ? "CONV-PLC TRANSFER_ACK / SAFETY_INTERLOCK_OK timeout."
          : "Sonic T3L2 halted in MANUAL recovery state.",
      });
    }

    const pkt = {
      headerId: sim.seq++,
      timestamp: new Date().toISOString(),
      version: "2.0.0",
      manufacturer: "Sonic",
      seriesName: "T3L2",
      serialNumber: robot.id,
      architectureMode: mode === "persistent" ? "PERSISTENT_VDA5050_LEDGER" : "STATELESS_MISSION_SCOPED",
      sensorStack: sensor === "rfid_barcode" ? "PHOTO_EYE+RFID_BARCODE" : "PHOTO_EYE_ONLY",
      orderId: robot.mission ? robot.mission.id : (robot.missionId || ""),
      operatingMode: robot.fault ? "MANUAL" : "AUTOMATIC",
      batteryState: { batteryCharge: Math.round(robot.battery), charging: robot.charging },
      agvPosition: { x: xMeters, y: yMeters, theta: Number(((robot.angle * Math.PI) / 180).toFixed(2)), mapId: "FLOOR-01" },
      trafficZonesHeld: Array.from(robot.heldZones || []),
      astarWaypointsRemaining: (robot.waypoints || []).length,
      loads: robot.fleetLoadId
        ? [Object.assign({ loadId: robot.fleetLoadId, loadType: "EURO_PALLET", loadPosition: "LIFT_DECK_01", verifiedBy: sensor === "rfid_barcode" ? "RFID_SCAN" : "LEDGER" }, vdaPartFields(findPartInfoForLpn(robot.fleetLoadId) || findPartInfoForLpn(robot.physicalLoad))) ]
        : [],
      plcHandshake: {
        phase: plc.phase,
        safetyInterlockOk: plc.safetyInterlockOk,
        pendingCommitLpn: plc.pendingCommitLpn,
      },
      customSensorTelemetry: {
        photoEyeOccupied: Boolean(robot.physicalLoad),
        rfidTagRead: sensor === "rfid_barcode" ? robot.physicalLoad : "NOT_EQUIPPED",
        persistentVehicleAssetId: mode === "persistent" ? robot.persistentLedgerId : "DISABLED",
      },
      errors: errors,
    };
    if (!overrideMode) {
      sim.packetHistory.push(pkt);
      if (sim.packetHistory.length > 25) sim.packetHistory.shift();
    }
    return pkt;
  }

  function publishBrokerEvent(serialNumber, kind, payload, summary) {
    if (!BROKER) return;
    BROKER.publish(serialNumber, kind, payload, { summary: summary });
    renderBrokerStream();
  }

  function renderBrokerStream() {
    if (!BROKER || !el.brokerStream) return;
    el.brokerRate.textContent = BROKER.getRatePerSec().toFixed(1) + " msg/s";
    const msgs = BROKER.getMessages(sim.brokerFilter).slice(0, 18);
    if (msgs.length === 0) {
      el.brokerStream.innerHTML = '<div class="empty-state">Waiting for VDA 5050 MQTT frames...</div>';
      return;
    }
    el.brokerStream.innerHTML = msgs
      .map((m) =>
        '<div class="broker-msg kind-' + m.kind + '">' +
          '<div class="broker-msg-top">' +
            '<span>' + m.topic + '</span>' +
            '<span class="broker-pills">' +
              '<span class="b-pill">QoS ' + m.qos + '</span>' +
              (m.retain ? '<span class="b-pill retain">RETAIN</span>' : "") +
            '</span>' +
          '</div>' +
          '<div class="broker-msg-sub">[' + m.time + '] ' + m.summary + ' · ' + m.bytes + ' B</div>' +
        '</div>'
      )
      .join("");
  }

  // === DYNAMIC LAYOUT EDITOR & STATION MANAGEMENT ===
  function loadSavedLayout() {
    if (!PF) return;
    try {
      const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        PF.loadLayout(parsed);
      }
    } catch (_) {}
  }

  function saveCurrentLayout() {
    if (!PF) return;
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(PF.serializeLayout()));
      showToast("Saved custom floor layout to browser storage!");
      addLog("ok", "sync", "[LAYOUT SAVED] Persisted custom station layout (" + Object.keys(PF.getStations()).length + " stations).");
    } catch (_) {
      showToast("Unable to access localStorage.");
    }
  }

  function resetDefaultFloorLayout() {
    if (!PF) return;
    PF.resetDefaultLayout();
    try { localStorage.removeItem(LAYOUT_STORAGE_KEY); } catch (_) {}
    sim.layoutEditor.selectedStationId = null;
    sim.layoutEditor.mode = "MOVE";
    refreshDispatcherStations();
  refreshPartDropdowns();
    rerouteAllRobots("default layout");
    showToast("Reset floor to default station layout");
    addLog("info", "sync", "[LAYOUT RESET] Restored default PICK-01, BUF-02, CONV-PLC, DROP-04 & Charge Bays.");
    renderAll();
  }

  function refreshDispatcherStations() {
    const stations = getStationsMap();
    const list = Object.values(stations).filter((s) => s.type !== "CHARGE");
    const prevOrigin = el.dispOrigin.value || "PICK-01";
    const prevDest = el.dispDest.value || "DROP-04";

    const optsHtml = list
      .map((s) => '<option value="' + s.id + '">' + s.id + ' (' + s.label + ')</option>')
      .join("");
    el.dispOrigin.innerHTML = optsHtml;
    el.dispDest.innerHTML = optsHtml;

    el.dispOrigin.value = stations[prevOrigin] ? prevOrigin : "PICK-01";
    el.dispDest.value = stations[prevDest] ? prevDest : "DROP-04";
  }

  function toggleLayoutEditor() {
    sim.layoutEditor.active = !sim.layoutEditor.active;
    sim.layoutEditor.selectedStationId = null;
    sim.layoutEditor.mode = "MOVE";
    el.btnLayoutEditor.classList.toggle("active", sim.layoutEditor.active);
    el.layoutEditorBar.hidden = !sim.layoutEditor.active;
    updateLayoutEditorHint();
    renderAll();
  }

  function updateLayoutEditorHint() {
    if (!sim.layoutEditor.active) return;
    if (sim.layoutEditor.mode === "ADD") {
      el.layoutEditorHint.textContent = "ADD MODE: Click any highlighted open grid node on the floor to place a new " + el.addStationType.value + " station.";
    } else if (sim.layoutEditor.selectedStationId) {
      el.layoutEditorHint.textContent = "MOVING " + sim.layoutEditor.selectedStationId + ": Click any open grid node on the floor to relocate it.";
    } else {
      el.layoutEditorHint.textContent = "Click any station to move it, then click an open grid node. Or click '+ Add Station'.";
    }
  }

  function handleNodeClick(nodeId) {
    if (!PF) return;
    if (sim.layoutEditor.active) {
      if (sim.layoutEditor.mode === "ADD") {
        const res = PF.addStation(el.addStationType.value, nodeId);
        if (!res.ok) {
          showToast(res.error);
          return;
        }
        sim.layoutEditor.mode = "MOVE";
        refreshDispatcherStations();
        addLog("ok", "sync", "[LAYOUT EDITOR] Added station " + res.station.id + " (" + res.station.type + ") at node " + nodeId + ".");
        showToast("Added " + res.station.id + " — available in Dispatcher!");
        updateLayoutEditorHint();
        renderAll();
        return;
      }
      if (sim.layoutEditor.selectedStationId) {
        const stId = sim.layoutEditor.selectedStationId;
        const res = PF.moveStation(stId, nodeId);
        if (!res.ok) {
          showToast(res.error);
          return;
        }
        sim.blockedNodes.delete(nodeId);
        sim.layoutEditor.selectedStationId = null;
        refreshDispatcherStations();
        rerouteAllRobots("relocated " + stId);
        addLog("ok", "sync", "[LAYOUT EDITOR] Relocated " + stId + " to node " + nodeId + ". Recomputed A* routes.");
        showToast("Moved " + stId + " to " + PF.NODES[nodeId].label);
        updateLayoutEditorHint();
        renderAll();
        return;
      }
      showToast("Select a station to move first, or click '+ Add Station'.");
      return;
    }

    // Normal mode: toggle forklift obstacle
    toggleObstacleNode(nodeId);
  }

  // === DYNAMIC A* PATHFINDING & OBSTACLES ===
  function buildPath(fromX, fromY, destKey) {
    const stations = getStationsMap();
    if (!stations[destKey]) return [];
    if (PF && typeof PF.findPathFromCoords === "function") {
      const nodes = PF.findPathFromCoords(fromX, fromY, destKey, sim.blockedNodes);
      if (!nodes) return null;
      const pts = nodes.map((n) => ({ x: n.x, y: n.y, id: n.id }));
      if (pts.length > 1 && Math.hypot(pts[0].x - fromX, pts[0].y - fromY) < 16) {
        pts.shift();
      }
      return pts;
    }
    const dest = stations[destKey];
    return [{ x: dest.x, y: dest.y, id: destKey }];
  }

  function assignRoute(robot, destKey) {
    robot.destKey = destKey;
    const pts = buildPath(robot.x, robot.y, destKey);
    if (pts === null) {
      robot.waypoints = [];
      if (!robot.pathBlocked) {
        robot.pathBlocked = true;
        addLog("error", "zone", "[" + robot.id + " PATH_BLOCKED] All A* routes to " + destKey + " are blocked by floor obstacles!");
        captureTimelineEvent("OBSTACLE", "error", robot.id + " PATH_BLOCKED to " + destKey);
        if (ANDON) ANDON.raiseAlarm({ robotId: robot.id, code: "PATH_BLOCKED", severity: "WARNING", message: "All A* routes to " + destKey + " blocked by obstacles" });
        if (HEATMAP && PF) HEATMAP.recordFault(PF.nearestNodeId(robot.x, robot.y));
      }
      return false;
    }
    const wasBlocked = robot.pathBlocked;
    robot.pathBlocked = false;
    robot.waypoints = pts;
    if (wasBlocked) {
      addLog("ok", "zone", "[" + robot.id + " A* RESUMED] Unblocked A* path computed to " + destKey + " (" + pts.length + " nodes).");
    }
    return true;
  }

  function rerouteAllRobots(triggerLabel) {
    let reroutedCount = 0;
    let blockedCount = 0;
    for (const r of sim.robots) {
      if (!r.destKey || r.state === "IDLE" || r.state === "CHARGING" || r.fault) continue;
      const ok = assignRoute(r, r.destKey);
      if (ok) {
        reroutedCount += 1;
        const usesBypass = r.waypoints.some((w) => Math.abs(w.y - 270) < 5);
        if (usesBypass && triggerLabel) {
          addLog("info", "zone", "[" + r.id + " A* DETOUR] Rerouted around " + triggerLabel + " via mid-bypass aisle -> " + r.destKey + ".");
        }
      } else {
        blockedCount += 1;
      }
    }
    if (blockedCount > 0) {
      showToast(blockedCount + " Sonic T3L2 unit(s) reporting PATH_BLOCKED!");
    } else if (reroutedCount > 0 && triggerLabel) {
      showToast("A* rerouted " + reroutedCount + " unit(s) around " + triggerLabel);
    }
  }

  function toggleObstacleNode(nodeId) {
    if (!PF || !PF.NODES[nodeId] || !PF.NODES[nodeId].blockable || PF.isNodeStation(nodeId)) return;
    if (sim.blockedNodes.has(nodeId)) {
      sim.blockedNodes.delete(nodeId);
      addLog("ok", "zone", "[OBSTACLE CLEARED] Removed blockage at " + PF.NODES[nodeId].label + " (" + nodeId + ").");
      rerouteAllRobots(null);
      captureTimelineEvent("OBSTACLE", "ok", "Cleared obstacle at " + PF.NODES[nodeId].label);
    } else {
      sim.blockedNodes.add(nodeId);
      addLog("warn", "zone", "[FORKLIFT BLOCKAGE] Obstacle dropped at " + PF.NODES[nodeId].label + " (" + nodeId + "). Running dynamic A* reroute.");
      rerouteAllRobots(PF.NODES[nodeId].label);
      captureTimelineEvent("OBSTACLE", "warn", "Forklift blockage at " + PF.NODES[nodeId].label);
    }
    renderAll();
  }

  function dropNextForkliftBlockage() {
    const nextId = FORKLIFT_DROP_ORDER.find((id) => !sim.blockedNodes.has(id) && !(PF && PF.isNodeStation(id)));
    if (!nextId) {
      showToast("All strategic aisle nodes are already blocked!");
      return;
    }
    toggleObstacleNode(nextId);
  }

  function clearAllObstacles() {
    if (sim.blockedNodes.size === 0) {
      showToast("Floor aisles are already clear.");
      return;
    }
    sim.blockedNodes.clear();
    addLog("ok", "zone", "[OBSTACLES CLEARED] All forklift blockages removed. Recomputing shortest A* paths.");
    rerouteAllRobots(null);
    captureTimelineEvent("OBSTACLE", "ok", "Cleared all floor obstacles");
    if (ANDON) {
      ANDON.resolveByCode("PATH_BLOCKED");
      ANDON.raiseAlarm({ robotId: "FLEET", code: "OBSTACLES_CLEARED", severity: "INFO", message: "All aisle obstacles cleared" });
    }
    showToast("Cleared all floor obstacles");
    renderAll();
  }

  // === CONVEYOR PLC I/O HANDSHAKE ===
  function resetPlcState(silent) {
    sim.plc.amrInPosition = false;
    sim.plc.loadPresentDeck = false;
    sim.plc.convReadyToRcv = true;
    sim.plc.transferReq = false;
    sim.plc.transferAck = false;
    sim.plc.safetyInterlockOk = true;
    sim.plc.timeoutActive = false;
    sim.plc.activeRobotId = null;
    sim.plc.pendingCommitLpn = null;
    sim.plc.phase = "IDLE";
    sim.plc.phaseTimer = 0;
    sim.plc.detail = "CONV-PLC idle · Ready for Sonic T3L2 roller transfer handshake.";
    if (!silent) {
      for (const r of sim.robots) {
        if (r.fault === "PLC_TIMEOUT") {
          r.fault = null;
          if (sim.mode === "persistent" && r.persistentLedgerId) {
            r.fleetLoadId = r.persistentLedgerId;
            r.desync = false;
            addLog("ok", "sync", "[" + r.id + " 2PC COMMITTED] PLC interlock restored. Atomic PENDING_COMMIT finalized for " + r.persistentLedgerId + ".");
          }
          if (r.mission && r.mission.status === "ACTIVE") {
            r.state = r.physicalLoad ? "TO_DEST" : "TO_ORIGIN";
            if (r.destKey) assignRoute(r, r.destKey);
          } else {
            r.state = "TO_CHARGE";
            assignRoute(r, r.dock);
          }
        }
      }
      addLog("ok", "sync", "[CONV-PLC RESTORED] SAFETY_INTERLOCK_OK & CONV_READY_TO_RCV high. Handshake bus nominal.");
      captureTimelineEvent("PLC_RESTORED", "ok", "CONV-PLC interlocks restored");
      if (ANDON) ANDON.resolveByCode("PLC_TIMEOUT");
      showToast("Conveyor PLC interlocks restored");
    }
  }

  function startPlcHandshake(robot, onComplete) {
    sim.plc.activeRobotId = robot.id;
    sim.plc.amrInPosition = true;
    sim.plc.loadPresentDeck = Boolean(robot.physicalLoad);
    sim.plc.convReadyToRcv = true;
    sim.plc.transferReq = true;
    sim.plc.transferAck = false;
    sim.plc.safetyInterlockOk = true;
    sim.plc.phase = "TRANSFER_REQ";
    sim.plc.detail = robot.id + " docked at CONV-PLC · TRANSFER_REQ asserted for " + (robot.physicalLoad || (robot.mission && robot.mission.lpn) || "LPN") + "...";
    robot.plcWaitTimer = 1.1;
    robot.plcWaitCallback = onComplete;
    addLog("info", "sync", "[CONV-PLC HANDSHAKE] " + robot.id + " asserted AMR_IN_POSITION + TRANSFER_REQ.");
    renderPlcPanel();
  }

  function setLedClass(node, modeClass) {
    node.className = "plc-led-item" + (modeClass ? " " + modeClass : "");
  }

  function renderPlcPanel(overridePlc) {
    const p = overridePlc || sim.plc;
    setLedClass(el.ledAmrInPos, p.amrInPosition ? "led-on-cyan" : "");
    setLedClass(el.ledLoadDeck, p.loadPresentDeck ? "led-on-warn" : "");
    setLedClass(el.ledConvReady, p.convReadyToRcv ? "led-on-ok" : (p.timeoutActive ? "led-on-err" : ""));
    setLedClass(el.ledTransferReq, p.transferReq ? (p.timeoutActive ? "led-on-warn" : "led-on-cyan") : "");
    setLedClass(el.ledTransferAck, p.transferAck ? "led-on-ok" : (p.timeoutActive ? "led-on-err" : ""));
    setLedClass(el.ledSafetyOk, p.safetyInterlockOk ? "led-on-ok" : "led-on-err");

    el.btnPlcRestore.disabled = !p.timeoutActive || sim.replayIndex !== null;
    el.plcDetailText.textContent = p.detail;

    if (p.timeoutActive) {
      el.plcStatusBadge.className = "sync-chip chip-error";
      el.plcStatusBadge.textContent = p.phase === "PENDING_COMMIT" ? "2PC PENDING_COMMIT" : "TIMEOUT FAULT";
    } else if (p.phase === "TRANSFER_REQ" || p.phase === "TRANSFER_ACK") {
      el.plcStatusBadge.className = "sync-chip chip-warn";
      el.plcStatusBadge.textContent = p.phase;
    } else {
      el.plcStatusBadge.className = "sync-chip chip-ok";
      el.plcStatusBadge.textContent = "INTERLOCK READY";
    }
  }

  // === EXCEPTIONS & RECONCILIATION ===
  function createException(robot, reason) {
    const existing = sim.exceptions.find((e) => e.robotId === robot.id && !e.resolved);
    if (existing) return;
    const exc = {
      id: "EXC-" + String(sim.excCounter++).padStart(3, "0"),
      time: nowStamp(),
      robotId: robot.id,
      physicalLpn: robot.physicalLoad || "UNKNOWN",
      fleetLpn: robot.fleetLoadId,
      partInfo: findPartInfoForLpn(robot.physicalLoad) || findPartInfoForLpn(robot.mission && robot.mission.lpn),
      reason: reason,
      resolved: false,
    };
    sim.exceptions.unshift(exc);
    sim.kpis.ghosts += 1;
    recordChartSample(false);
    captureTimelineEvent("GHOST_LOAD", "error", "Ghost Load on " + robot.id + " (" + exc.physicalLpn + ")");
    if (ANDON) ANDON.raiseAlarm({ robotId: robot.id, code: "GHOST_LOAD", severity: "CRITICAL", message: reason + " (" + exc.physicalLpn + ")" });
    if (HEATMAP && PF) HEATMAP.recordFault(PF.nearestNodeId(robot.x, robot.y));
    renderExceptions();
  }

  function resolveException(excId, silent) {
    const exc = sim.exceptions.find((e) => e.id === excId);
    if (!exc || exc.resolved) return;
    exc.resolved = true;
    const robot = sim.robots.find((r) => r.id === exc.robotId);
    if (robot) {
      if (robot.physicalLoad) {
        robot.fleetLoadId = robot.physicalLoad;
        robot.persistentLedgerId = robot.physicalLoad;
        robot.wmsLocation = "IN_TRANSIT (" + robot.id + ")";
      }
      robot.desync = false;
      if (robot.fault) {
        robot.fault = null;
        if (robot.state === "FAULTED") {
          robot.state = robot.mission ? "TO_DEST" : "IDLE";
          if (robot.destKey) assignRoute(robot, robot.destKey);
        }
      }
    }
    sim.kpis.reconciled += 1;
    if (ANDON) {
      ANDON.resolveAlarmsForRobot(exc.robotId);
      ANDON.raiseAlarm({ robotId: exc.robotId, code: "RECONCILED", severity: "INFO", message: "Reconciled " + exc.physicalLpn + " via Handheld Scan" });
    }
    recordChartSample(false);
    if (!silent) {
      addLog("ok", "sync", "[HANDHELD SCAN] Reconciled " + exc.id + " on " + exc.robotId + ": re-bound " + exc.physicalLpn + " into Fleet & WMS ledger.");
      captureTimelineEvent("RECONCILED", "ok", "Reconciled " + exc.physicalLpn + " on " + exc.robotId);
      showToast("Reconciled " + exc.physicalLpn + " on " + exc.robotId);
      renderAll();
    }
  }

  function reconcileAllExceptions() {
    const open = sim.exceptions.filter((e) => !e.resolved);
    if (open.length === 0) {
      showToast("No open WMS exceptions to reconcile.");
      return 0;
    }
    open.forEach((e) => resolveException(e.id, true));
    addLog("ok", "sync", "[BATCH RECONCILE] Handheld-scanned & reconciled " + open.length + " open WMS Ghost Load exception(s).");
    captureTimelineEvent("RECONCILED", "ok", "Batch reconciled " + open.length + " exception(s)");
    showToast("Reconciled " + open.length + " exception(s)");
    renderAll();
    return open.length;
  }

  function renderExceptions() {
    const openCount = sim.exceptions.filter((e) => !e.resolved).length;
    el.reconCount.textContent = openCount + " open";
    if (sim.exceptions.length === 0) {
      el.reconList.innerHTML = '<div class="empty-state">No open WMS exceptions. A load-record mismatch is one possible fault. Other faults include a blocked aisle, a PLC timeout, and a Wi-Fi drop.</div>';
      return;
    }
    el.reconList.innerHTML = sim.exceptions
      .slice(0, 12)
      .map((e) =>
        '<div class="recon-card ' + (e.resolved ? "resolved" : "") + '">' +
          '<div class="recon-top">' +
            '<span>' + e.id + ' · ' + e.robotId + '</span>' +
            '<span class="sync-chip ' + (e.resolved ? "chip-ok" : "chip-error") + '">' + (e.resolved ? "RESOLVED" : "OPEN") + '</span>' +
          '</div>' +
          '<div class="recon-desc">' + e.reason + ' (Physical: <strong>' + e.physicalLpn + '</strong> vs Fleet: <strong>' + (e.fleetLpn || "none") + '</strong>)' +
            (e.partInfo ? ' &middot; <strong style="color:#fbbf24;">' + e.partInfo.partNumber + ' ' + e.partInfo.partName + ' · ' + e.partInfo.binLabel + ' (' + e.partInfo.binQty + ' pcs)</strong>' : "") + '</div>' +
          (e.resolved ? "" : '<button class="btn btn-success btn-sm recon-btn" data-exc="' + e.id + '" type="button">Handheld Scan &amp; Reconcile</button>') +
        '</div>'
      )
      .join("");

    el.reconList.querySelectorAll(".recon-btn").forEach((btn) => {
      btn.addEventListener("click", () => resolveException(btn.dataset.exc, false));
    });
  }

  // === MISSIONS & FLEET ASSIGNMENT ===
  function queueMission(opts) {
    const stations = getStationsMap();
    if (!stations[opts.origin] || !stations[opts.dest]) {
      showToast("Unknown station in mission dispatch!");
      return;
    }
    if (opts.origin === opts.dest) {
      showToast("Origin and Destination must be different!");
      return;
    }
    const m = {
      id: "MSN-" + (sim.missionCounter++),
      origin: opts.origin,
      dest: opts.dest,
      lpn: (opts.lpn || ("LPN-" + sim.lpnCounter++)).trim().toUpperCase(),
      priority: opts.priority || "NORMAL",
      targetRobot: opts.targetRobot || "AUTO",
      assignedRobot: null,
      status: "PENDING",
      chainedViaBuffer: (opts.origin === "PICK-01" && opts.dest === "DROP-04" && Boolean(stations["BUF-02"])),
      part: opts.part || null,
    };
    if (m.priority === "RUSH") {
      sim.missions.unshift(m);
    } else {
      sim.missions.push(m);
    }
    addLog("info", "sync", "Queued " + m.id + " (" + m.priority + "): " + m.lpn + " " + m.origin + " -> " + m.dest + (m.chainedViaBuffer ? " (chained via BUF-02)" : "") + ".");
    assignPendingMissions();
    renderMissionQueue();
  }

  function assignPendingMissions() {
    const stations = getStationsMap();
    const pending = sim.missions.filter((m) => m.status === "PENDING");
    for (const m of pending) {
      const candidates = sim.robots.filter((r) => (r.state === "IDLE" || r.state === "CHARGING") && !r.fault && r.battery > 26);
      if (candidates.length === 0) break;

      let chosen = null;
      if (m.targetRobot !== "AUTO") {
        chosen = candidates.find((r) => r.id === m.targetRobot) || null;
      } else {
        const originPos = stations[m.origin] || { x: 125, y: 170 };
        candidates.sort((a, b) => Math.hypot(a.x - originPos.x, a.y - originPos.y) - Math.hypot(b.x - originPos.x, b.y - originPos.y));
        chosen = candidates[0];
      }
      if (!chosen) continue;

      m.status = "ACTIVE";
      m.assignedRobot = chosen.id;
      chosen.mission = m;
      chosen.charging = false;
      chosen.state = "TO_ORIGIN";
      chosen.acks = { pick: false, transit: false, drop: false };
      chosen.handoffStartTs = performance.now();
      assignRoute(chosen, m.origin);
      addLog("info", "sync", chosen.id + " dispatched on " + m.id + " (" + m.lpn + " -> " + m.origin + ").");
      publishBrokerEvent(chosen.id, "order", {
        headerId: sim.seq++,
        timestamp: new Date().toISOString(),
        version: "2.0.0",
        manufacturer: "Sonic",
        serialNumber: chosen.id,
        orderId: m.id,
        orderUpdateId: 0,
        priority: m.priority,
        loadId: m.lpn,
        originStation: m.origin,
        destinationStation: m.dest,
      }, m.id + " " + m.origin + "->" + m.dest + " (" + m.lpn + ")");
      captureTimelineEvent("MISSION_DISPATCHED", "info", chosen.id + " dispatched " + m.lpn + " (" + m.origin + "->" + m.dest + ")");
    }
  }

  // === TRAFFIC ZONES ===
  function checkZoneAccess(robot, nextX, nextY) {
    for (const [zName, z] of Object.entries(ZONES)) {
      const inside = Math.abs(nextX - z.x) <= z.halfW && Math.abs(nextY - z.y) <= z.halfH;
      if (inside) {
        if (z.owner === robot.id) {
          robot.heldZones.add(zName);
          continue;
        }
        if (!z.owner) {
          z.owner = robot.id;
          z.contender = null;
          robot.heldZones.add(zName);
          robot.yieldingZone = null;
          addLog("info", "zone", "[" + zName + "] Reserved by " + robot.id + (robot.mission && robot.mission.priority === "RUSH" ? " (RUSH priority)" : "") + ".");
          continue;
        }
        if (sim.mode === "persistent") {
          const ownerRobot = sim.robots.find((r) => r.id === z.owner);
          const robotRush = robot.mission && robot.mission.priority === "RUSH";
          const ownerRush = ownerRobot && ownerRobot.mission && ownerRobot.mission.priority === "RUSH";
          if (robot.yieldingZone !== zName) {
            robot.yieldingZone = zName;
            addLog("warn", "zone", "[" + zName + " VDA YIELD] " + robot.id + " yielding cleanly to " + z.owner + (robotRush && !ownerRush ? " (queued RUSH next)" : "") + ".");
          }
          return false;
        } else {
          if (z.contender !== robot.id) {
            z.contender = robot.id;
            if (HEATMAP) HEATMAP.recordContention(zName === "ZONE-A" ? "N_ZA" : "N_ZB");
            addLog("error", "zone", "[" + zName + " CONTENTION] Mode A lacks VDA 5050 zone locks! " + robot.id + " contending with " + z.owner + " — aisle stall.");
          }
          return false;
        }
      } else if (z.owner === robot.id) {
        z.owner = null;
        if (z.contender) z.contender = null;
        robot.heldZones.delete(zName);
      }
    }
    robot.yieldingZone = null;
    return true;
  }

  function releaseAllZones(robot) {
    for (const [zName, z] of Object.entries(ZONES)) {
      if (z.owner === robot.id) {
        z.owner = null;
        z.contender = null;
      }
      if (z.contender === robot.id) z.contender = null;
      robot.heldZones.delete(zName);
    }
    robot.yieldingZone = null;
  }

  // === ARRIVAL & HANDOFF LOGIC ===
  function completeDestinationDrop(robot) {
    const m = robot.mission;
    if (!m) return;
    const elapsedMs = Math.round(Math.max(120, Math.min(2400, (performance.now() - (robot.handoffStartTs || performance.now())) / 8)));
    sim.kpis.handoffSamplesMs.push(elapsedMs);
    if (sim.kpis.handoffSamplesMs.length > 30) sim.kpis.handoffSamplesMs.shift();

    if (robot.desync) {
      m.status = "FAULTED";
      setPartBinStatus(m, "GHOST");
      sim.kpis.failedHandoffs += 1;
      robot.physicalLoad = null;
      addLog("error", "fault", "[" + robot.id + " DROP REJECTED] Physical pallet offloaded at " + m.dest + " with loadId=none. Open WMS Exception requires Handheld Scan.");
    } else {
      m.status = "COMPLETED";
      setPartBinStatus(m, "DELIVERED");
      sim.kpis.completed += 1;
      robot.acks.drop = true;
      robot.physicalLoad = null;
      robot.fleetLoadId = null;
      robot.persistentLedgerId = null;
      robot.wmsLocation = m.dest;
      addLog("ok", "sync", "[" + robot.id + " DROP CONFIRMED] " + m.lpn + " delivered to " + m.dest + " (" + elapsedMs + " ms handoff). WMS synced.");
      captureTimelineEvent("MISSION_COMPLETED", "ok", robot.id + " delivered " + m.lpn + " to " + m.dest);
    }

    recordChartSample(false);
    robot.mission = null;
    if (robot.battery <= 28) {
      robot.state = "TO_CHARGE";
      assignRoute(robot, robot.dock);
      addLog("warn", "sync", "[" + robot.id + " LOW BATTERY] Battery at " + Math.round(robot.battery) + "%. Auto-routing to " + robot.dock + ".");
    } else {
      robot.state = "IDLE";
      robot.destKey = null;
      assignPendingMissions();
      if (robot.state === "IDLE") {
        robot.state = "TO_CHARGE";
        assignRoute(robot, robot.dock);
      }
    }
    publishBrokerEvent(robot.id, "state", buildVdaPacket(robot), "DROP " + m.dest);
    renderAll();
  }

  function handleArrival(robot) {
    if (robot.state === "TO_ORIGIN" && robot.mission) {
      const m = robot.mission;
      const finishPick = () => {
        robot.physicalLoad = m.lpn;
        setPartBinStatus(m, "IN_TRANSIT");
        robot.acks.pick = true;
        robot.acks.transit = true;
        sim.kpis.totalHandoffs += 1;

        if (sim.mode === "persistent" || sim.sensor === "rfid_barcode") {
          robot.fleetLoadId = m.lpn;
          robot.persistentLedgerId = m.lpn;
          robot.wmsLocation = "IN_TRANSIT (" + robot.id + ")";
          addLog("ok", "sync", "[" + robot.id + " PICK] " + m.lpn + " picked at " + m.origin + ". " + (sim.sensor === "rfid_barcode" ? "RFID scan verified LPN" : "VDA 5050 ledger bound") + " + pick_confirmed ACK.");
        } else {
          robot.fleetLoadId = m.lpn;
          robot.wmsLocation = "IN_TRANSIT (" + robot.id + ")";
          addLog("info", "sync", "[" + robot.id + " PICK] " + m.lpn + " picked at " + m.origin + " (Mode A ephemeral mission context).");
        }

        if (m.chainedViaBuffer) {
          robot.state = "HANDOFF_MID";
          assignRoute(robot, "BUF-02");
        } else {
          robot.state = "TO_DEST";
          assignRoute(robot, m.dest);
        }
        publishBrokerEvent(robot.id, "state", buildVdaPacket(robot), "PICKED " + m.lpn);
        renderAll();
      };

      if (m.origin === "CONV-PLC" && !sim.plc.timeoutActive) {
        startPlcHandshake(robot, finishPick);
      } else {
        finishPick();
      }
      return;
    }

    if (robot.state === "HANDOFF_MID" && robot.mission) {
      const m = robot.mission;
      sim.kpis.totalHandoffs += 1;
      if (sim.mode === "stateless") {
        if (sim.sensor === "rfid_barcode") {
          robot.fleetLoadId = robot.physicalLoad;
          sim.kpis.reconciled += 1;
          addLog("ok", "sync", "[" + robot.id + " RFID AUTO-VERIFY] Mode A dropped mission context at BUF-02, but RFID re-scanned " + robot.physicalLoad + " and auto-reconciled!");
        } else {
          robot.fleetLoadId = null;
          robot.desync = true;
          sim.kpis.failedHandoffs += 1;
          createException(robot, "Mission boundary at BUF-02 wiped ephemeral loadId");
          addLog("error", "fault", "[" + robot.id + " GHOST LOAD] Mission-scoped state wiped loadId to none at BUF-02. Physical " + robot.physicalLoad + " still on deck (Photo-Eye only).");
        }
      } else {
        robot.fleetLoadId = robot.persistentLedgerId || robot.physicalLoad;
        addLog("ok", "sync", "[" + robot.id + " VDA 5050 HANDOFF] Persistent ledger carried " + robot.fleetLoadId + " cleanly through BUF-02.");
      }
      robot.state = "TO_DEST";
      assignRoute(robot, m.dest);
      publishBrokerEvent(robot.id, "state", buildVdaPacket(robot), "HANDOFF BUF-02");
      renderAll();
      return;
    }

    if (robot.state === "TO_DEST" && robot.mission) {
      const m = robot.mission;
      if (m.dest === "CONV-PLC" && !sim.plc.timeoutActive) {
        startPlcHandshake(robot, () => completeDestinationDrop(robot));
      } else {
        completeDestinationDrop(robot);
      }
      return;
    }

    if (robot.state === "TO_CHARGE") {
      robot.state = "CHARGING";
      robot.charging = true;
      robot.destKey = null;
      releaseAllZones(robot);
      assignPendingMissions();
      renderAll();
    }
  }

  // === FAULTS & RECOVERY ===
  function injectFault(type, explicitRobotId) {
    const r = explicitRobotId
      ? sim.robots.find((bot) => bot.id === explicitRobotId) || getSelectedRobot()
      : getSelectedRobot();
    if (!r) return;

    if (type === "LOW_BAT") {
      r.battery = 18;
      if (ANDON) ANDON.raiseAlarm({ robotId: r.id, code: "LOW_BAT", severity: "WARNING", message: "Battery dropped to 18% SoC — routing to Charge Bay" });
      addLog("warn", "fault", "[" + r.id + "] Battery dropped to 18%. Auto-routing to " + r.dock + ".");
      if (r.state === "IDLE") {
        r.state = "TO_CHARGE";
        assignRoute(r, r.dock);
      }
      renderAll();
      return;
    }

    if (type === "PLC_TIMEOUT") {
      r.fault = "PLC_TIMEOUT";
      r.state = "FAULTED";
      r.plcWaitTimer = 0;
      r.plcWaitCallback = null;

      sim.plc.timeoutActive = true;
      sim.plc.activeRobotId = r.id;
      sim.plc.amrInPosition = true;
      sim.plc.loadPresentDeck = Boolean(r.physicalLoad);
      sim.plc.convReadyToRcv = false;
      sim.plc.transferReq = true;
      sim.plc.transferAck = false;
      sim.plc.safetyInterlockOk = false;

      if (ANDON) ANDON.raiseAlarm({ robotId: r.id, code: "PLC_TIMEOUT", severity: "WARNING", message: "CONV-PLC TRANSFER_ACK / SAFETY_INTERLOCK_OK dropped" });
      if (HEATMAP && PF) HEATMAP.recordFault(PF.resolveNodeId("CONV-PLC") || "N_C1");
      if (sim.mode === "persistent") {
        const lpn = r.persistentLedgerId || r.physicalLoad || (r.mission && r.mission.lpn) || "LPN-2PC";
        sim.plc.phase = "PENDING_COMMIT";
        sim.plc.pendingCommitLpn = lpn;
        sim.plc.detail = "PLC TIMEOUT on " + r.id + " · Mode B 2PC holding " + lpn + " safely in PENDING_COMMIT until interlock recovery.";
        addLog("warn", "fault", "[" + r.id + " PLC TIMEOUT · 2PC HOLD] TRANSFER_ACK & SAFETY_INTERLOCK_OK dropped. Mode B holding " + lpn + " in PENDING_COMMIT.");
        captureTimelineEvent("PLC_TIMEOUT", "warn", "PLC Timeout on " + r.id + " (2PC PENDING_COMMIT)");
      } else {
        sim.plc.phase = "TIMEOUT_ORPHANED";
        sim.plc.pendingCommitLpn = null;
        sim.plc.detail = "PLC TIMEOUT on " + r.id + " · Mode A stateless transfer dropped TRANSFER_ACK and orphaned loadId!";
        if (!r.physicalLoad) r.physicalLoad = (r.mission && r.mission.lpn) || ("LPN-" + (sim.lpnCounter++));
        r.fleetLoadId = null;
        r.desync = true;
        sim.kpis.totalHandoffs += 1;
        sim.kpis.failedHandoffs += 1;
        createException(r, "CONV-PLC Handshake Timeout orphaned loadId (no 2PC)");
        addLog("error", "fault", "[" + r.id + " PLC TIMEOUT · GHOST LOAD] TRANSFER_ACK dropped in Mode A. Physical " + r.physicalLoad + " orphaned with loadId=none.");
      }
      publishBrokerEvent(r.id, "state", buildVdaPacket(r), "FAULT PLC_TIMEOUT");
      renderAll();
      return;
    }

    r.fault = type;
    r.state = "FAULTED";
    if (ANDON) ANDON.raiseAlarm({ robotId: r.id, code: type, severity: (type === "ESTOP" || type === "ABORT") ? "CRITICAL" : "WARNING", message: type + " fault halted " + r.id });
    if (HEATMAP && PF) HEATMAP.recordFault(PF.nearestNodeId(r.x, r.y));
    if (r.mission && type === "ABORT") { r.mission.status = "FAULTED"; setPartBinStatus(r.mission, "FAULTED"); }

    if (type === "WIFI_DROP") {
      publishBrokerEvent(r.id, "connection", {
        headerId: sim.seq++,
        timestamp: new Date().toISOString(),
        version: "2.0.0",
        manufacturer: "Sonic",
        serialNumber: r.id,
        connectionState: "CONNECTIONBROKEN",
      }, "CONNECTIONBROKEN");
    }

    if (sim.mode === "stateless" && r.physicalLoad) {
      if (sim.sensor === "rfid_barcode") {
        addLog("warn", "fault", "[" + r.id + " " + type + "] Fault triggered. RFID sensor still reads " + r.physicalLoad + " on deck for recovery.");
        captureTimelineEvent("FAULT", "warn", type + " on " + r.id);
      } else {
        r.fleetLoadId = null;
        r.desync = true;
        sim.kpis.failedHandoffs += 1;
        createException(r, type + " purged stateless loadId while deck occupied");
        addLog("error", "fault", "[" + r.id + " " + type + "] Stateless controller wiped loadId to none while " + r.physicalLoad + " is still on deck.");
      }
    } else {
      addLog("warn", "fault", "[" + r.id + " " + type + "] Sonic T3L2 halted. " + (sim.mode === "persistent" ? "Persistent ledger preserved " + (r.persistentLedgerId || "empty deck") + "." : "Press Recover T3L2 to resume."));
      captureTimelineEvent("FAULT", "error", type + " on " + r.id);
    }
    publishBrokerEvent(r.id, "state", buildVdaPacket(r), "FAULT " + type);
    renderAll();
  }

  function recoverRobot(r, silent) {
    if (!r || !r.fault) return;
    const prevFault = r.fault;
    r.fault = null;

    if (prevFault === "PLC_TIMEOUT" && sim.plc.timeoutActive) {
      resetPlcState(true);
    }
    if (ANDON) ANDON.resolveAlarmsForRobot(r.id);
    if (prevFault === "WIFI_DROP") {
      publishBrokerEvent(r.id, "connection", {
        headerId: sim.seq++,
        timestamp: new Date().toISOString(),
        version: "2.0.0",
        manufacturer: "Sonic",
        serialNumber: r.id,
        connectionState: "ONLINE",
      }, "ONLINE (reconnected)");
    }

    if (r.physicalLoad) {
      if (sim.mode === "persistent") {
        r.fleetLoadId = r.persistentLedgerId || r.physicalLoad;
        r.desync = false;
        if (!silent) addLog("ok", "sync", "[" + r.id + " RECOVERED] VDA 5050 persistent ledger restored " + r.fleetLoadId + " automatically after " + prevFault + ".");
      } else if (sim.sensor === "rfid_barcode") {
        r.fleetLoadId = r.physicalLoad;
        r.desync = false;
        sim.kpis.reconciled += 1;
        if (!silent) addLog("ok", "sync", "[" + r.id + " RFID RECOVERY] RFID re-read " + r.physicalLoad + " on deck and auto-reconciled after " + prevFault + ".");
      } else {
        r.fleetLoadId = null;
        r.desync = true;
        createException(r, "Manual recovery after " + prevFault + " with Photo-Eye only");
        if (!silent) addLog("error", "fault", "[" + r.id + " RECOVERY WIPE] Mode A + Photo-Eye Only cannot verify LPN on recovery — use Handheld Scan in WMS Queue!");
      }
    } else {
      r.desync = false;
      if (!silent) addLog("ok", "sync", "[" + r.id + " RECOVERED] Deck verified clear. Resuming.");
    }

    if (r.mission && r.mission.status === "ACTIVE") {
      r.state = r.physicalLoad ? "TO_DEST" : "TO_ORIGIN";
      if (r.destKey) assignRoute(r, r.destKey);
    } else {
      r.mission = null;
      r.state = "TO_CHARGE";
      assignRoute(r, r.dock);
    }
    if (!silent) renderAll();
  }

  function recoverSelectedAmr() {
    recoverRobot(getSelectedRobot(), false);
  }

  function recoverAllFaulted() {
    if (sim.plc.timeoutActive) resetPlcState(true);
    let count = 0;
    for (const r of sim.robots) {
      if (r.fault) {
        recoverRobot(r, true);
        count += 1;
      }
    }
    if (count > 0) {
      addLog("ok", "sync", "[FLEET RECOVERY] Recovered " + count + " faulted Sonic T3L2 unit(s).");
      showToast("Recovered " + count + " Sonic T3L2 unit(s)");
    }
    renderAll();
  }

  function launchDemoWave() {
    if (sim.replayIndex !== null) returnToLive();
    const jobs = [
      { origin: "PICK-01", dest: "DROP-04", lpn: "LPN-" + (sim.lpnCounter++), priority: "RUSH", targetRobot: "T3L2-07" },
      { origin: "PICK-01", dest: "CONV-PLC", lpn: "LPN-" + (sim.lpnCounter++), priority: "NORMAL", targetRobot: "T3L2-12" },
      { origin: "BUF-02", dest: "DROP-04", lpn: "LPN-" + (sim.lpnCounter++), priority: "NORMAL", targetRobot: "T3L2-19" },
    ];
    jobs.forEach((j) => queueMission(j));
    sim.playing = true;
    renderAll();
  }

  function launchStressTest() {
    if (sim.replayIndex !== null) returnToLive();
    const jobs = [
      { origin: "PICK-01", dest: "DROP-04", lpn: "LPN-" + (sim.lpnCounter++), priority: "RUSH", targetRobot: "AUTO" },
      { origin: "PICK-01", dest: "CONV-PLC", lpn: "LPN-" + (sim.lpnCounter++), priority: "NORMAL", targetRobot: "AUTO" },
      { origin: "BUF-02", dest: "DROP-04", lpn: "LPN-" + (sim.lpnCounter++), priority: "RUSH", targetRobot: "AUTO" },
      { origin: "CONV-PLC", dest: "DROP-04", lpn: "LPN-" + (sim.lpnCounter++), priority: "NORMAL", targetRobot: "AUTO" },
      { origin: "PICK-01", dest: "DROP-04", lpn: "LPN-" + (sim.lpnCounter++), priority: "NORMAL", targetRobot: "AUTO" },
      { origin: "BUF-02", dest: "CONV-PLC", lpn: "LPN-" + (sim.lpnCounter++), priority: "RUSH", targetRobot: "AUTO" },
    ];
    jobs.forEach((j) => queueMission(j));
    sim.playing = true;
    addLog("warn", "sync", "[STRESS TEST] Queued 6 concurrent RUSH/NORMAL jobs for Sonic T3L2 fleet.");
    showToast("Stress Test: +6 jobs queued");
    renderAll();
  }

  function setMode(newMode) {
    if (sim.mode === newMode) return;
    sim.mode = newMode;
    recordChartSample(true);
    if (newMode === "persistent") {
      addLog("ok", "sync", "Switched to Mode B: Persistent Ledger + VDA 5050 Zone Reservations & 2PC PLC.");
    } else {
      addLog("warn", "sync", "Switched to Mode A: Stateless / Mission-Scoped (drift & zone contention enabled).");
    }
    captureTimelineEvent("MODE_SWITCH", "info", "Switched to " + (newMode === "persistent" ? "Mode B (VDA 5050)" : "Mode A (Stateless)"));
    if (ANDON) ANDON.raiseAlarm({ robotId: "FLEET", code: "MODE_SWITCH", severity: "INFO", message: "Switched architecture to " + (newMode === "persistent" ? "Mode B (VDA 5050)" : "Mode A (Stateless)") });
    renderAll();
  }

  function setSensor(newSensor) {
    if (sim.sensor === newSensor) return;
    sim.sensor = newSensor;
    if (newSensor === "rfid_barcode") {
      addLog("ok", "sync", "Sensor stack set to Photo-Eye + RFID/Barcode (automatic LPN verification enabled).");
    } else {
      addLog("warn", "sync", "Sensor stack set to Photo-Eye Only (occupied boolean without LPN re-read).");
    }
    if (BROKER) {
      publishBrokerEvent(sim.selectedAmrId, "factsheet", BROKER.buildFactsheet(sim.selectedAmrId, sim.sensor, sim.hwConfig), "Factsheet updated (" + sim.sensor + ")");
    }
    captureTimelineEvent("MODE_SWITCH", "info", "Sensor set to " + (newSensor === "rfid_barcode" ? "Photo-Eye + RFID" : "Photo-Eye Only"));
    renderAll();
  }

  function setSpeed(val) {
    sim.speed = val;
    el.speedLabel.textContent = (Number.isInteger(val) ? val.toFixed(1) : String(val)) + "x";
    document.querySelectorAll(".speed-btn").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.speed) === val);
    });
  }

  function resetAll(silent) {
    stopDemoWalkthrough(true);
    sim.replayIndex = null;
    sim.playing = false;
    sim.missions = [];
    sim.parts.bins = {};
    sim.exceptions = [];
    sim.packetHistory = [];
    sim.blockedNodes.clear();
    sim.kpis = { completed: 0, ghosts: 0, reconciled: 0, handoffSamplesMs: [], totalHandoffs: 0, failedHandoffs: 0 };
    sim.charts = { integrity: [100], completed: [0], ghosts: [0], modeSwitches: [], sampleAccum: 0, timelineAccum: 0, brokerAccum: 0 };
    Object.values(ZONES).forEach((z) => { z.owner = null; z.contender = null; });
    sim.robots = AMR_CONFIGS.slice(0, sim.hwConfig.fleetSize).map(createRobot);
    if (ANDON) ANDON.reset();
    if (HEATMAP) HEATMAP.clear();
    resetPlcState(true);
    if (TL) TL.reset();
    if (BROKER) {
      BROKER.reset();
      sim.robots.forEach((r) => {
        BROKER.publish(r.id, "connection", {
          headerId: sim.seq++,
          timestamp: new Date().toISOString(),
          version: "2.0.0",
          manufacturer: "Sonic",
          serialNumber: r.id,
          connectionState: "ONLINE",
        }, "ONLINE");
      });
      BROKER.publish("T3L2-07", "factsheet", BROKER.buildFactsheet("T3L2-07", sim.sensor, sim.hwConfig), "Sonic T3L2 v2.0.0 Factsheet");
    }
    captureTimelineEvent("BOOT", "info", "Sonic T3L2 fleet initialized");
    if (!silent) {
      addLog("info", "sync", "Fleet reset (3 Sonic T3L2 units at Charge Bays, aisles clear, PLC nominal).");
    }
    renderAll();
  }

  // === LIVE SVG TELEMETRY CHARTS ===
  function recordChartSample(isModeSwitch) {
    const c = sim.charts;
    c.integrity.push(getIntegrityPct());
    c.completed.push(sim.kpis.completed);
    c.ghosts.push(sim.kpis.ghosts);
    if (isModeSwitch) {
      c.modeSwitches.push({ index: c.integrity.length - 1, mode: sim.mode });
    }
    if (c.integrity.length > 40) {
      c.integrity.shift();
      c.completed.shift();
      c.ghosts.shift();
      c.modeSwitches = c.modeSwitches
        .map((m) => ({ index: m.index - 1, mode: m.mode }))
        .filter((m) => m.index >= 0);
    }
    renderCharts();
  }

  function renderCharts() {
    if (!CHARTS) return;
    const pct = getIntegrityPct();
    el.chartIntegrityVal.textContent = "Integrity: " + pct + "%";
    CHARTS.renderIntegrityChart(el.chartIntegrity, sim.charts.integrity, sim.charts.modeSwitches);
    CHARTS.renderThroughputChart(el.chartThroughput, sim.charts.completed, sim.charts.ghosts);
  }

  // === AI FLEET COPILOT ===
  function renderCopilot() {
    if (!COPILOT) return;
    const snapshot = {
      mode: sim.mode,
      sensor: sim.sensor,
      exceptions: sim.exceptions,
      robots: sim.robots,
      plcTimeoutActive: sim.plc.timeoutActive,
      integrityPct: getIntegrityPct(),
    };
    const analysis = COPILOT.analyzeFleet(snapshot);
    const hasError = analysis.findings.some((f) => f.severity === "error");
    const hasWarn = analysis.findings.some((f) => f.severity === "warn");

    el.copilotStatus.className = "sync-chip " + (hasError ? "chip-error" : hasWarn ? "chip-warn" : "chip-ok");
    el.copilotStatus.textContent = hasError ? "ACTION NEEDED" : hasWarn ? "ADVISORY" : "NOMINAL";

    el.copilotFindings.innerHTML = analysis.findings
      .map((f) => '<div class="copilot-finding sev-' + f.severity + '">' + f.text + '</div>')
      .join("");

    if (analysis.recommendedFix) {
      sim.copilotFixAction = analysis.recommendedFix.action;
      el.btnCopilotFix.textContent = "Apply Recommended Fix: " + analysis.recommendedFix.label;
      el.btnCopilotFix.hidden = false;
    } else {
      sim.copilotFixAction = null;
      el.btnCopilotFix.hidden = true;
    }
  }

  function applyCopilotFix() {
    const act = sim.copilotFixAction;
    if (!act) return;
    if (act === "FIX_PLC_AND_VDA") {
      setMode("persistent");
      resetPlcState(false);
      recoverAllFaulted();
    } else if (act === "FIX_HARDEN_AND_RECONCILE") {
      setMode("persistent");
      setSensor("rfid_barcode");
      reconcileAllExceptions();
      recoverAllFaulted();
    } else if (act === "CLEAR_OBSTACLES") {
      clearAllObstacles();
    } else if (act === "RECOVER_ALL") {
      recoverAllFaulted();
    } else if (act === "HARDEN_FLEET") {
      setMode("persistent");
      setSensor("rfid_barcode");
      showToast("Sonic T3L2 fleet hardened: Mode B (VDA 5050) + RFID enabled");
    }
    el.copilotFeedback.className = "copilot-feedback mono";
    el.copilotFeedback.textContent = "Applied fix: " + act;
    renderAll();
  }

  function runCopilotCommand(rawText) {
    if (!COPILOT) return;
    const cmd = COPILOT.parseCommand(rawText);
    el.copilotFeedback.className = "copilot-feedback mono";

    switch (cmd.type) {
      case "DISPATCH":
        queueMission({
          origin: cmd.origin,
          dest: cmd.dest,
          lpn: cmd.lpn || ("LPN-" + (sim.lpnCounter++)),
          priority: cmd.priority,
          targetRobot: cmd.targetRobot,
        });
        sim.playing = true;
        el.copilotFeedback.textContent = "Dispatched " + cmd.priority + " mission " + cmd.origin + " -> " + cmd.dest + (cmd.lpn ? " (" + cmd.lpn + ")" : "") + ".";
        renderAll();
        break;
      case "FAULT":
        injectFault(cmd.fault, cmd.robotId);
        el.copilotFeedback.textContent = "Injected " + cmd.fault + " on " + (cmd.robotId || sim.selectedAmrId) + ".";
        break;
      case "BLOCK_AISLE":
        dropNextForkliftBlockage();
        el.copilotFeedback.textContent = "Dropped forklift blockage & triggered A* rerouting.";
        break;
      case "CLEAR_OBSTACLES":
        clearAllObstacles();
        el.copilotFeedback.textContent = "Cleared all aisle obstacles.";
        break;
      case "RECONCILE_ALL": {
        const n = reconcileAllExceptions();
        el.copilotFeedback.textContent = n > 0 ? "Reconciled " + n + " open WMS exception(s)." : "No open exceptions to reconcile.";
        break;
      }
      case "SET_MODE":
        setMode(cmd.mode);
        el.copilotFeedback.textContent = "Switched architecture to " + (cmd.mode === "persistent" ? "Mode B (VDA 5050)" : "Mode A (Stateless)") + ".";
        break;
      case "SET_SENSOR":
        setSensor(cmd.sensor);
        el.copilotFeedback.textContent = "Switched sensor stack to " + (cmd.sensor === "rfid_barcode" ? "Photo-Eye + RFID" : "Photo-Eye Only") + ".";
        break;
      case "STRESS_TEST":
        launchStressTest();
        el.copilotFeedback.textContent = "Launched 6-job stress test.";
        break;
      case "START_DEMO":
        startDemoWalkthrough();
        el.copilotFeedback.textContent = "Started 4-Stage Guided Demo Walkthrough.";
        break;
      case "PAUSE":
        sim.playing = false;
        el.copilotFeedback.textContent = "Paused simulation.";
        renderAll();
        break;
      case "PLAY":
        sim.playing = true;
        assignPendingMissions();
        el.copilotFeedback.textContent = "Resumed simulation.";
        renderAll();
        break;
      case "RESET":
        resetAll(false);
        el.copilotFeedback.textContent = "Reset Sonic T3L2 fleet & telemetry.";
        break;
      default:
        el.copilotFeedback.className = "copilot-feedback mono err";
        el.copilotFeedback.textContent = cmd.message || "Unrecognized command.";
        break;
    }
  }

  // === 4-STAGE GUIDED DEMO WALKTHROUGH ===
  function executeDemoStage(idx) {
    if (sim.replayIndex !== null) returnToLive();
    sim.demo.stepIndex = idx;
    const step = DEMO_STEPS[idx];
    el.demoStepBadge.textContent = "STEP " + (idx + 1) + " / " + DEMO_STEPS.length;
    el.demoStepTitle.textContent = step.title;
    el.demoStepDesc.textContent = step.desc;
    el.btnDemoNext.textContent = idx === DEMO_STEPS.length - 1 ? "Restart Stage 1" : "Next Step ->";

    if (idx === 0) {
      sim.blockedNodes.clear();
      resetPlcState(true);
      setMode("stateless");
      setSensor("photo_eye");
      setSpeed(2);
      launchDemoWave();
      if (!sim.blockedNodes.has("N_ZA")) toggleObstacleNode("N_ZA");
      sim.playing = true;
    } else if (idx === 1) {
      injectFault("PLC_TIMEOUT", "T3L2-12");
    } else if (idx === 2) {
      setMode("stateless");
      setSensor("photo_eye");
      launchDemoWave();
    } else if (idx === 3) {
      setMode("persistent");
      setSensor("rfid_barcode");
      resetPlcState(false);
      clearAllObstacles();
      reconcileAllExceptions();
      recoverAllFaulted();
      launchDemoWave();
    }
    renderAll();
  }

  function startDemoWalkthrough() {
    sim.demo.active = true;
    el.demoBanner.hidden = false;
    executeDemoStage(0);
  }

  function toggleDemoAutoPlay() {
    sim.demo.autoPlay = !sim.demo.autoPlay;
    el.btnDemoAuto.textContent = "Auto-Play: " + (sim.demo.autoPlay ? "ON" : "OFF");
    clearInterval(sim.demo.autoTimer);
    if (sim.demo.autoPlay) {
      sim.demo.autoTimer = setInterval(() => {
        if (!sim.demo.active) {
          clearInterval(sim.demo.autoTimer);
          return;
        }
        const nextIdx = (sim.demo.stepIndex + 1) % DEMO_STEPS.length;
        executeDemoStage(nextIdx);
      }, 6500);
    }
  }

  function stopDemoWalkthrough(silent) {
    sim.demo.active = false;
    sim.demo.autoPlay = false;
    clearInterval(sim.demo.autoTimer);
    el.btnDemoAuto.textContent = "Auto-Play: OFF";
    el.demoBanner.hidden = true;
    if (!silent) showToast("Exited Demo Walkthrough");
  }

  // === SVG RENDERING (DYNAMIC STATIONS, OBSTACLES, A* PATHS, SONIC T3L2 CHASSIS, ZONES) ===
  function renderStationsSvg() {
    if (!el.stationsLayer) return;
    const stations = getStationsMap();
    const editActive = sim.layoutEditor.active;
    const selId = sim.layoutEditor.selectedStationId;

    const html = Object.values(stations)
      .map((s) => {
        const isCharge = s.type === "CHARGE";
        const isPlc = s.id === "CONV-PLC";
        const subText = isPlc
          ? (sim.plc.timeoutActive ? (sim.plc.phase === "PENDING_COMMIT" ? "2PC HOLD" : "PLC TIMEOUT") : (sim.plc.phase !== "IDLE" ? "HANDSHAKE..." : "INTERLOCK OK"))
          : s.sub;

        // Place box neatly offset from aisle centerline so robots stay visible
        const boxDy = s.y <= 190 ? -78 : (s.y >= 350 ? (isCharge ? 118 : 46) : -56);
        const boxW = isCharge ? 98 : 132;
        const boxH = isCharge ? 54 : 72;
        const cls = "station station-node" + (editActive ? " editable" : "") + (selId === s.id ? " selected-edit" : "");
        const strokeAccent = s.type === "PICK" ? "#22d3ee" : s.type === "DROP" ? "#10b981" : s.type === "PLC" ? "#f59e0b" : s.type === "CHARGE" ? "#a78bfa" : "#64748b";

        return (
          '<g class="' + cls + '" data-station="' + s.id + '" transform="translate(' + s.x + ',' + s.y + ')">' +
            '<line x1="0" y1="0" x2="0" y2="' + (boxDy > 0 ? boxDy - boxH / 2 : boxDy + boxH / 2) + '" stroke="' + strokeAccent + '" stroke-width="1.5" stroke-dasharray="3 2" opacity="0.65" />' +
            '<circle r="4.5" fill="' + strokeAccent + '" stroke="#0b111b" stroke-width="1.5" />' +
            '<g transform="translate(0,' + boxDy + ')">' +
              '<rect x="' + (-boxW / 2) + '" y="' + (-boxH / 2) + '" width="' + boxW + '" height="' + boxH + '" rx="7" class="station-box" />' +
              '<rect x="' + (-boxW / 2) + '" y="' + (-boxH / 2) + '" width="' + boxW + '" height="3.5" rx="2" fill="' + strokeAccent + '" opacity="0.85" />' +
              '<text x="0" y="' + (isCharge ? "-3" : "-9") + '" text-anchor="middle" class="station-code">' + s.id + '</text>' +
              (isCharge ? "" : '<text x="0" y="6" text-anchor="middle" class="station-name">' + s.label + '</text>') +
              '<text x="0" y="' + (isCharge ? "12" : "20") + '" text-anchor="middle" class="station-sub">' + subText + '</text>' +
            '</g>' +
          '</g>'
        );
      })
      .join("");

    el.stationsLayer.innerHTML = html;
    if (editActive) {
      el.stationsLayer.querySelectorAll(".station-node").forEach((g) => {
        g.addEventListener("click", (ev) => {
          ev.stopPropagation();
          sim.layoutEditor.mode = "MOVE";
          sim.layoutEditor.selectedStationId = g.getAttribute("data-station");
          updateLayoutEditorHint();
          renderStationsSvg();
          renderObstacleNodesSvg();
        });
      });
    }
  }

  function renderObstacleNodesSvg(overrideBlocked) {
    if (!PF || !el.obstacleNodesLayer) return;
    const blockedSet = overrideBlocked || sim.blockedNodes;
    el.obstacleCount.textContent = "OBSTACLES: " + blockedSet.size;
    el.obstacleCount.className = "zone-pill " + (blockedSet.size > 0 ? "zone-busy" : "zone-free");

    const editMode = sim.layoutEditor.active;
    const parts = [];
    for (const n of Object.values(PF.NODES)) {
      const hasStation = PF.isNodeStation(n.id);
      if (hasStation) continue;
      if (!editMode && !n.blockable) continue;

      const blocked = blockedSet.has(n.id);
      if (blocked && !editMode) {
        parts.push(
          '<g class="obstacle-node" data-node="' + n.id + '" transform="translate(' + n.x + ',' + n.y + ')">' +
            '<title>Click to clear obstacle at ' + n.label + '</title>' +
            '<rect x="-22" y="-15" width="44" height="30" rx="5" fill="#7f1d1d" stroke="#f43f5e" stroke-width="2" />' +
            '<path d="M -14 -8 L 14 8 M 14 -8 L -14 8" stroke="#fca5a5" stroke-width="1.8" opacity="0.7" />' +
            '<rect x="-18" y="-7" width="36" height="14" rx="3" fill="#0f172a" fill-opacity="0.88" />' +
            '<text x="0" y="3" text-anchor="middle" fill="#fda4af" font-family="monospace" font-size="7.5" font-weight="700">BLOCKED</text>' +
          '</g>'
        );
      } else if (editMode) {
        parts.push(
          '<g class="obstacle-node" data-node="' + n.id + '" transform="translate(' + n.x + ',' + n.y + ')">' +
            '<title>Place or move station to ' + n.label + '</title>' +
            '<circle class="obs-ring" r="12" fill="rgba(34,211,238,0.16)" stroke="#22d3ee" stroke-width="1.6" stroke-dasharray="3 2" />' +
            '<text x="0" y="3" text-anchor="middle" fill="#a5f3fc" font-family="monospace" font-size="7.5" font-weight="700">+</text>' +
          '</g>'
        );
      } else {
        parts.push(
          '<g class="obstacle-node" data-node="' + n.id + '" transform="translate(' + n.x + ',' + n.y + ')">' +
            '<title>Click to drop forklift blockage at ' + n.label + '</title>' +
            '<circle class="obs-ring" r="9" fill="#0f1726" fill-opacity="0.85" stroke="#334a6e" stroke-width="1.4" />' +
            '<circle r="3" fill="#475569" />' +
          '</g>'
        );
      }
    }
    el.obstacleNodesLayer.innerHTML = parts.join("");
    el.obstacleNodesLayer.querySelectorAll(".obstacle-node").forEach((g) => {
      g.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (sim.replayIndex !== null) return;
        handleNodeClick(g.getAttribute("data-node"));
      });
    });
  }

  function renderAstarPathsSvg(robotsList) {
    if (!el.astarPathsLayer) return;
    const list = robotsList || sim.robots;
    const lines = [];
    for (const r of list) {
      if (!r.waypoints || r.waypoints.length === 0 || r.fault) continue;
      const isSelected = r.id === sim.selectedAmrId;
      const pts = [r.x.toFixed(1) + "," + r.y.toFixed(1)]
        .concat(r.waypoints.map((w) => w.x.toFixed(1) + "," + w.y.toFixed(1)))
        .join(" ");
      lines.push(
        '<polyline points="' + pts + '" fill="none" stroke="' + r.color + '" stroke-width="' + (isSelected ? "3.2" : "2") + '" stroke-dasharray="6 4" opacity="' + (isSelected ? "0.9" : "0.45") + '" stroke-linejoin="round" />'
      );
    }
    el.astarPathsLayer.innerHTML = lines.join("");
  }

  // Sleek Top-Down Sonic T3L2 Industrial Lift-Deck AMR Chassis SVG
  function renderRobotsSvg(overrideRobots) {
    const list = overrideRobots || sim.robots;
    const draws = list.map((r) => ({ r: r, x: r.x, y: r.y, badgeDy: 0, labelDy: 0 }));
    draws.forEach((draw) => {
      const parked = draw.r.state === "IDLE" || draw.r.state === "CHARGING";
      if (!parked) return;
      const mates = draws.filter((other) => (
        other.r.dock === draw.r.dock &&
        (other.r.state === "IDLE" || other.r.state === "CHARGING") &&
        Math.hypot(other.r.x - draw.r.x, other.r.y - draw.r.y) < 8
      ));
      if (mates.length < 2) return;
      const idx = mates.findIndex((other) => other.r.id === draw.r.id);
      draw.x += (idx - (mates.length - 1) / 2) * 28;
    });
    const ordered = draws.slice().sort((a, b) => a.x - b.x || a.y - b.y);
    for (let i = 0; i < ordered.length; i++) {
      for (let j = i + 1; j < ordered.length; j++) {
        const a = ordered[i];
        const b = ordered[j];
        if (Math.abs(a.x - b.x) >= 118 || Math.abs(a.y - b.y) >= 36) continue;
        b.badgeDy = Math.min(b.badgeDy, a.badgeDy - 30);
        b.labelDy = Math.max(b.labelDy, a.labelDy + 28);
      }
    }
    const html = draws
      .map((draw) => {
        const r = draw.r;
        const isSel = r.id === sim.selectedAmrId;
        const isAlert = Boolean(r.desync || r.fault || r.pathBlocked);
        const isWarn = Boolean(r.yieldingZone || r.charging);
        const lightbarCol = isAlert ? "#f43f5e" : isWarn ? "#f59e0b" : r.physicalLoad ? "#10b981" : "#22d3ee";
        const lidarFill = isAlert ? "rgba(244,63,94,0.16)" : isWarn ? "rgba(245,158,11,0.13)" : "rgba(34,211,238,0.11)";
        const lidarStroke = isAlert ? "rgba(244,63,94,0.45)" : isWarn ? "rgba(245,158,11,0.38)" : "rgba(34,211,238,0.32)";

        const badgeText = r.pathBlocked
          ? "PATH_BLOCKED"
          : r.fault
            ? r.fault
            : r.desync
              ? "GHOST LOAD"
              : r.physicalLoad
                ? (partShortLabelForLpn(r.physicalLoad) || r.physicalLoad)
                : r.charging
                  ? "CHARGING"
                  : r.state;
        const badgeFill = isAlert ? "#881337" : r.physicalLoad ? "#064e3b" : "#0f172a";
        const badgeStroke = isAlert ? "#f43f5e" : r.physicalLoad ? "#10b981" : r.color;

        return (
          '<g class="amr-svg" data-id="' + r.id + '" transform="translate(' + draw.x.toFixed(1) + ',' + draw.y.toFixed(1) + ')" style="cursor:pointer;">' +
            (sim.wfLab && sim.wfLab.faultLatch && r.id === "T3L2-07" ? '<circle r="52" fill="none" stroke="#ef4444" stroke-width="4" /><text y="-58" text-anchor="middle" fill="#fecaca" font-size="12" font-weight="700">' + sim.wfLab.faultLatch.code + "</text>" : "") +
            (isSel ? '<circle r="46" fill="none" stroke="' + r.color + '" stroke-width="2.2" stroke-dasharray="4 3" filter="url(#glow-sel)" />' : "") +
            '<g transform="scale(1.85) rotate(' + r.angle.toFixed(1) + ')">' +
              // Dual Front & Rear LiDAR Safety Scan Arcs (scaled by T3L2 Config lidarRangeM)
              '<g transform="scale(' + (sim.hwConfig.lidarRangeM / 1.6).toFixed(2) + ')">' +
                '<path d="M 19 0 L 42 -17 A 28 28 0 0 1 42 17 Z" fill="' + lidarFill + '" stroke="' + lidarStroke + '" stroke-width="0.9" />' +
                '<path d="M -19 0 L -34 -12 A 19 19 0 0 0 -34 12 Z" fill="' + lidarFill + '" stroke="' + lidarStroke + '" stroke-width="0.8" opacity="0.7" />' +
              '</g>' +
              // Optional Tugger / Cart Hitch attachment behind chassis
              (sim.hwConfig.topModule === "tugger_hitch"
                ? '<line x1="-23" y1="0" x2="-31" y2="0" stroke="#94a3b8" stroke-width="2.2" />' +
                  '<rect x="-45" y="-10" width="14" height="20" rx="3" fill="#0f172a" stroke="' + r.color + '" stroke-width="1.3" stroke-dasharray="3 2" />'
                : "") +
              // Drive wheels (subtle side pods)
              '<rect x="-7" y="-18" width="14" height="3.2" rx="1.5" fill="#0f172a" stroke="#334155" stroke-width="0.8" />' +
              '<rect x="-7" y="14.8" width="14" height="3.2" rx="1.5" fill="#0f172a" stroke="#334155" stroke-width="0.8" />' +
              // Contoured Sonic T3L2 Industrial Chassis (chamfered corners)
              '<polygon points="-18,-15 18,-15 23,-10 23,10 18,15 -18,15 -23,10 -23,-10" fill="#182438" stroke="' + r.color + '" stroke-width="' + (isSel ? "2.4" : "1.8") + '" />' +
              // RGB Status Lightbars (front & rear)
              '<rect x="20.5" y="-9" width="2.4" height="18" rx="1" fill="' + lightbarCol + '" />' +
              '<rect x="-22.9" y="-8" width="2.2" height="16" rx="1" fill="' + lightbarCol + '" opacity="0.85" />' +
              // Dynamic Top Module Deck (Lift-Deck | Powered Roller Conveyor | Tugger)
              '<rect x="-14" y="-10.5" width="28" height="21" rx="3" fill="#0b1220" stroke="#2d4060" stroke-width="1.1" />' +
              (sim.hwConfig.topModule === "roller_conveyor"
                ? '<line x1="-10" y1="-9" x2="-10" y2="9" stroke="#64748b" stroke-width="2" />' +
                  '<line x1="-5" y1="-9" x2="-5" y2="9" stroke="#64748b" stroke-width="2" />' +
                  '<line x1="0" y1="-9" x2="0" y2="9" stroke="#64748b" stroke-width="2" />' +
                  '<line x1="5" y1="-9" x2="5" y2="9" stroke="#64748b" stroke-width="2" />' +
                  '<line x1="10" y1="-9" x2="10" y2="9" stroke="#64748b" stroke-width="2" />'
                : '<circle cx="-11" cy="-7.5" r="1.4" fill="' + (r.physicalLoad ? "#10b981" : "#475569") + '" />' +
                  '<circle cx="11" cy="-7.5" r="1.4" fill="' + (r.physicalLoad ? "#10b981" : "#475569") + '" />' +
                  '<circle cx="-11" cy="7.5" r="1.4" fill="' + (r.physicalLoad ? "#10b981" : "#475569") + '" />' +
                  '<circle cx="11" cy="7.5" r="1.4" fill="' + (r.physicalLoad ? "#10b981" : "#475569") + '" />') +
              // T3L2 Stencil or Pallet Payload
              (r.physicalLoad
                ? '<rect x="-10" y="-7.5" width="20" height="15" rx="2" fill="' + (r.desync ? "#f43f5e" : "#10b981") + '" fill-opacity="0.9" stroke="#ffffff" stroke-width="1" />' +
                  '<line x1="-6" y1="-4" x2="6" y2="-4" stroke="#ffffff" stroke-width="0.9" opacity="0.65" />' +
                  '<line x1="-6" y1="4" x2="6" y2="4" stroke="#ffffff" stroke-width="0.9" opacity="0.65" />'
                : '<text x="0" y="3" text-anchor="middle" fill="#64748b" font-family="monospace" font-size="6.8" font-weight="700">T3L2</text>') +
              // Front LiDAR turret dot
              '<circle cx="17.5" cy="0" r="2.2" fill="' + lightbarCol + '" />' +
            '</g>' +
            // Status Badge & Serial Label
            '<line class="amr-leader" x1="0" y1="-50" x2="0" y2="' + (-78 + draw.badgeDy) + '" stroke="' + badgeStroke + '" stroke-width="1.2" />' +
            '<rect class="amr-badge" x="-52" y="' + (-102 + draw.badgeDy) + '" width="104" height="24" rx="5" fill="' + badgeFill + '" stroke="' + badgeStroke + '" stroke-width="1.4" />' +
            '<text class="amr-badge-text" x="0" y="' + (-85 + draw.badgeDy) + '" text-anchor="middle" fill="#f8fafc" font-family="monospace" font-size="13" font-weight="700">' + badgeText + '</text>' +
            '<line class="amr-leader" x1="0" y1="46" x2="0" y2="' + (62 + draw.labelDy) + '" stroke="' + r.color + '" stroke-width="1.2" />' +
            '<text class="amr-id" x="0" y="' + (78 + draw.labelDy) + '" text-anchor="middle" fill="' + r.color + '" font-family="monospace" font-size="22" font-weight="700">' + r.id + '</text>' +
          '</g>'
        );
      })
      .join("");

    el.amrLayer.innerHTML = html;
    el.amrLayer.querySelectorAll(".amr-svg").forEach((g) => {
      g.addEventListener("click", () => {
        sim.selectedAmrId = g.getAttribute("data-id");
        if (sim.replayIndex !== null && TL) {
          renderSnapshotReplay(TL.getAt(sim.replayIndex));
        } else {
          renderAll();
        }
      });
    });

    renderAstarPathsSvg(list);

    const sel = list.find((r) => r.id === sim.selectedAmrId) || list[0];
    if (sel && sel.waypoints && sel.waypoints.length > 0 && !sel.fault) {
      const d = ["M " + sel.x.toFixed(1) + " " + sel.y.toFixed(1)]
        .concat(sel.waypoints.map((p) => "L " + p.x.toFixed(1) + " " + p.y.toFixed(1)))
        .join(" ");
      el.selectedRoutePath.setAttribute("d", d);
      el.selectedRoutePath.setAttribute("stroke", sel.color);
    } else {
      el.selectedRoutePath.setAttribute("d", "");
    }
  }

  function renderZones(overrideZones) {
    const zMap = overrideZones || ZONES;
    const updateZone = (name, pillEl, boxEl, subEl) => {
      const z = zMap[name];
      if (!z) return;
      if (z.contender) {
        pillEl.className = "zone-pill zone-conflict";
        pillEl.textContent = name + ": CONTENTION (" + z.owner + " vs " + z.contender + ")";
        boxEl.setAttribute("fill", "#f43f5e");
        boxEl.setAttribute("stroke", "#f43f5e");
        subEl.textContent = "CONFLICT";
      } else if (z.owner) {
        pillEl.className = "zone-pill zone-busy";
        pillEl.textContent = name + ": " + z.owner;
        boxEl.setAttribute("fill", "#f59e0b");
        boxEl.setAttribute("stroke", "#f59e0b");
        subEl.textContent = z.owner;
      } else {
        pillEl.className = "zone-pill zone-free";
        pillEl.textContent = name + ": FREE";
        boxEl.setAttribute("fill", "#10b981");
        boxEl.setAttribute("stroke", "#10b981");
        subEl.textContent = "FREE";
      }
    };
    updateZone("ZONE-A", el.zoneAPill, el.zoneABox, el.zoneASub);
    updateZone("ZONE-B", el.zoneBPill, el.zoneBBox, el.zoneBSub);
  }

  function renderKpis() {
    el.kpiCompleted.textContent = String(sim.kpis.completed);
    el.kpiGhosts.textContent = String(countOpenFaults());
    el.kpiReconciled.textContent = String(sim.kpis.reconciled);
    el.kpiIntegrity.textContent = getIntegrityPct() + "%";

    const samples = sim.kpis.handoffSamplesMs;
    const avgMs = samples.length ? Math.round(samples.reduce((a, b) => a + b, 0) / samples.length) : 0;
    el.kpiHandoff.textContent = avgMs + " ms";

    const activeCount = sim.robots.filter((r) => r.mission !== null).length;
    el.kpiUtil.textContent = Math.round((activeCount / sim.robots.length) * 100) + "%";

    const faults = countOpenFaults();
    const line = document.getElementById("kpi-line");
    const strip = document.getElementById("kpi-strip");
    const jobFault = sim.wfLab && sim.wfLab.faultLatch;
    if (line) {
      line.innerHTML = sim.kpis.completed + " missions · " + (jobFault ? '<span class="text-rose">1 open fault</span>' : faults + " faults") + " · " + getIntegrityPct() + "% data integrity";
    }
    if (strip) strip.hidden = Boolean(jobFault) || faults <= 0;
    if (line) line.hidden = !jobFault && faults > 0;
  }

  function renderFleetCards() {
    el.fleetCards.innerHTML = sim.robots
      .map((r) => {
        const sel = r.id === sim.selectedAmrId;
        const batColor = r.battery <= 28 ? "#f43f5e" : r.battery <= 55 ? "#f59e0b" : "#10b981";
        const partInfo = r.physicalLoad ? findPartInfoForLpn(r.physicalLoad) : null;
        const loadStr = r.desync
          ? "GHOST (" + r.physicalLoad + ")"
          : r.physicalLoad
            ? r.physicalLoad
            : "EMPTY";
        const partLine = partInfo
          ? '<div class="fleet-card-mid"><span>Part: <strong class="mono" style="color:#fbbf24;">' + partInfo.partNumber + ' ' + partInfo.binLabel + '</strong> · ' + partInfo.binQty + '/' + partInfo.qpc + ' pcs' + (partInfo.materialGroup ? ' · <span class="mat-tag mat-' + partInfo.materialGroup.toLowerCase() + '">' + partInfo.materialGroup + '</span> · ' + partInfo.binWeightKg + ' kg' : '') + '</span></div>'
          : "";
        return (
          '<div class="fleet-card ' + (sel ? "selected" : "") + '" data-id="' + r.id + '">' +
            '<div class="fleet-card-top">' +
              '<span class="fleet-id" style="color:' + r.color + '">' + r.id + ' <small style="color:#8ea1bd;font-weight:500;">T3L2</small></span>' +
              '<span class="fleet-state">' + (r.pathBlocked ? "PATH_BLOCKED" : (r.fault ? r.fault : r.state)) + '</span>' +
            '</div>' +
            '<div class="fleet-card-mid">' +
              '<span>Deck: <strong class="mono">' + loadStr + '</strong></span>' +
              '<span class="mono">' + Math.round(r.battery) + '%</span>' +
            '</div>' +
            partLine +
            '<div class="bat-bar"><div class="bat-fill" style="width:' + Math.round(r.battery) + '%;background:' + batColor + '"></div></div>' +
          '</div>'
        );
      })
      .join("");

    el.fleetCards.querySelectorAll(".fleet-card").forEach((card) => {
      card.addEventListener("click", () => {
        sim.selectedAmrId = card.dataset.id;
        if (sim.replayIndex !== null && TL) {
          renderSnapshotReplay(TL.getAt(sim.replayIndex));
        } else {
          renderAll();
        }
      });
    });
  }

  function renderMissionQueue() {
    const activeOrPending = sim.missions.filter((m) => m.status === "PENDING" || m.status === "ACTIVE").length;
    el.queueCountLabel.textContent = activeOrPending + " active/queued";
    if (sim.missions.length === 0) {
      el.missionQueueList.innerHTML = '<div class="empty-state">No missions queued yet. Use "+ Demo Wave", "+6 Stress Test", AI Copilot, or the dispatcher above!</div>';
      return;
    }
    el.missionQueueList.innerHTML = sim.missions
      .slice(0, 10)
      .map((m) => {
        const cls = "q-" + m.status.toLowerCase();
        return (
          '<div class="queue-item">' +
            '<span><strong>' + m.id + '</strong> · ' + m.lpn + ' (' + m.origin + ' &rarr; ' + m.dest + ')' +
                (m.part ? ' <span class="q-badge" style="background:rgba(251,191,36,0.16);color:#fde68a;">' + m.part.partNumber + ' ' + m.part.binLabel + ' · ' + m.part.binQty + ' pcs' + (m.part.materialGroup ? ' · ' + m.part.materialGroup : '') + '</span>' : "") + '</span>' +
            '<span>' +
              (m.priority === "RUSH" ? '<span class="q-badge q-rush">RUSH</span> ' : "") +
              (m.assignedRobot ? m.assignedRobot + " " : "") +
              '<span class="q-badge ' + cls + '">' + m.status + '</span>' +
            '</span>' +
          '</div>'
        );
      })
      .join("");
  }

  function renderSelectedInspector(overrideRobot, overrideMode, overrideSensor, overridePlc) {
    const r = overrideRobot || getSelectedRobot();
    if (!r) return;
    const mode = overrideMode || sim.mode;
    const sensor = overrideSensor || sim.sensor;

    el.hudSelected.textContent = r.id;
    el.hudBattery.textContent = Math.round(r.battery) + "%";
    el.hudPos.textContent = "(" + (r.x / 18).toFixed(1) + ", " + ((460 - r.y) / 18).toFixed(1) + ")";
    el.hudMission.textContent = r.mission ? r.mission.id : (r.missionId || "IDLE");
    el.lblPhysAmr.textContent = r.id;
    el.faultTargetLabel.textContent = r.id;
    if (el.v11FaultTarget) el.v11FaultTarget.textContent = r.id;
    el.jsonAmrLabel.textContent = r.id;
    el.btnRecover.disabled = !r.fault || sim.replayIndex !== null;

    const sensorTxt = sensor === "rfid_barcode" ? "Photo-Eye + RFID" : "Photo-Eye Only";
    el.cardPhysical.className = "sync-card" + (r.desync ? " state-error" : r.physicalLoad ? " state-ok" : "");
    el.chipPhysical.className = "sync-chip " + (r.desync ? "chip-error" : r.physicalLoad ? "chip-ok" : "chip-neutral");
    el.chipPhysical.textContent = r.desync ? "GHOST LOAD" : r.physicalLoad ? "OCCUPIED" : "CLEAR";
    const physPart = r.physicalLoad ? findPartInfoForLpn(r.physicalLoad) : null;
    el.valPhysical.textContent = r.physicalLoad ? r.physicalLoad + " on lift deck" + (physPart ? " · " + physPart.partNumber + " " + physPart.partName + " " + physPart.binLabel + " (" + physPart.binQty + " pcs)" + (physPart.materialGroup ? " · " + partMaterialText(physPart) + " · " + PARTS.handlingFlagsLabel(physPart) : "") : "") : "No physical load";
    el.metaPhysical.innerHTML = "Photo-eye: " + (window.PyLabels ? window.PyLabels.boolHtml(r.physicalLoad ? 1 : 0) : (r.physicalLoad ? "True (1)" : "False (0)")) + " · " + sensorTxt;

    el.cardFleet.className = "sync-card" + (r.desync ? " state-error" : r.fleetLoadId ? " state-ok" : "");
    el.chipFleet.className = "sync-chip " + (r.desync ? "chip-error" : r.fleetLoadId ? "chip-ok" : "chip-neutral");
    el.chipFleet.textContent = r.desync ? "DESYNC / none" : r.fleetLoadId ? "TRACKED" : "IDLE";
    const fleetPart = r.fleetLoadId ? findPartInfoForLpn(r.fleetLoadId) : null;
    el.valFleet.textContent = r.fleetLoadId ? "loadId: " + r.fleetLoadId + (fleetPart ? " · " + fleetPart.partNumber + " " + fleetPart.binLabel + (fleetPart.materialGroup ? " · " + fleetPart.materialGroup + " · " + fleetPart.binWeightKg + " kg" : "") : "") : "loadId: None";
    el.metaFleet.textContent = mode === "persistent"
      ? "Scope: Persistent Vehicle Asset Ledger"
      : "Scope: Mission-scoped (ephemeral)";

    el.cardWms.className = "sync-card" + (r.desync ? " state-error" : " state-ok");
    el.chipWms.className = "sync-chip " + (r.desync ? "chip-error" : "chip-ok");
    el.chipWms.textContent = r.desync ? "EXCEPTION" : "SYNCED";
    const wmsPart = findPartInfoForLpn(r.physicalLoad) || (r.mission && r.mission.part) || null;
    el.valWms.textContent = (r.desync ? "Open WMS Ghost Exception" : "Loc: " + r.wmsLocation) + (wmsPart ? " · " + wmsPart.partNumber + " " + wmsPart.binLabel + " (QPC " + wmsPart.qpc + ", " + wmsPart.binQty + " pcs)" + (wmsPart.materialGroup ? " · " + wmsPart.materialGroup + " / " + wmsPart.materialSpec + " · " + wmsPart.containerType + (wmsPart.esdSensitive ? " · ESD" : "") + (wmsPart.fragile ? " · Fragile" : "") : "") : "");
    el.metaWms.textContent = "ACKs: pick=" + (r.acks.pick ? "OK" : "—") + " · transit=" + (r.acks.transit ? "OK" : "—") + " · drop=" + (r.acks.drop ? "OK" : "—");
    const ledger = document.getElementById("ledger-line");
    if (ledger) {
      const fleetSummary = r.desync ? "DESYNC / none" : r.fleetLoadId ? "tracked" : "idle";
      const wmsSummary = r.desync ? "EXCEPTION" : (r.wmsLocation || "DOCK");
      const summary = "Deck: " + (r.physicalLoad ? "loaded" : "no load") + " · Fleet: " + fleetSummary + " · WMS: " + wmsSummary;
      ledger.textContent = summary;
      const headerSummary = document.getElementById("ledger-summary");
      if (headerSummary) headerSummary.textContent = summary;
    }

    if (sim.jsonView === "factsheet" && BROKER) {
      const fs = BROKER.buildFactsheet(r.id, sensor, sim.hwConfig);
      el.packetSeq.textContent = "VDA 5050 v2.0.0";
      el.vdaJson.innerHTML = highlightJson(fs);
    } else {
      const pkt = buildVdaPacket(r, overrideMode, overrideSensor, overridePlc);
      el.packetSeq.textContent = "seq #" + pkt.headerId;
      el.vdaJson.innerHTML = highlightJson(pkt);
    }
  }

  function renderAll() {
    el.btnModeA.className = "mode-btn" + (sim.mode === "stateless" ? " active-danger" : "");
    el.btnModeB.className = "mode-btn" + (sim.mode === "persistent" ? " active-safe" : "");
    el.btnSensorEye.className = "mode-btn" + (sim.sensor === "photo_eye" ? " active-warn" : "");
    el.btnSensorRfid.className = "mode-btn" + (sim.sensor === "rfid_barcode" ? " active-safe" : "");

    const openGhosts = sim.exceptions.filter((e) => !e.resolved).length;
    const anyFault = sim.robots.some((r) => r.fault || r.pathBlocked) || sim.plc.timeoutActive;
    if (sim.replayIndex !== null) {
      el.statusPill.className = "status-pill status-warn";
      el.statusText.textContent = "TIMELINE REPLAY";
    } else if (openGhosts > 0 || anyFault) {
      el.statusPill.className = "status-pill status-error";
      el.statusText.textContent = sim.plc.timeoutActive
        ? "PLC TIMEOUT"
        : countOpenFaults() + " OPEN FAULT(S)";
    } else if (sim.playing) {
      el.statusPill.className = "status-pill status-ok";
      el.statusText.textContent = "FLEET RUNNING";
    } else {
      el.statusPill.className = "status-pill status-idle";
      el.statusText.textContent = "FLEET IDLE";
    }

    el.btnPlay.innerHTML = sim.playing ? "&#10074;&#10074; Pause Fleet" : "&#9654; Play Fleet";
    el.floorBannerSub.textContent = sim.robots.length + " T3L2 UNITS · " + sim.blockedNodes.size + " OBSTACLE(S) · " + (sim.mode === "persistent" ? "VDA 5050 + 2PC" : "STATELESS");

    renderStationsSvg();
    renderObstacleNodesSvg();
    renderRobotsSvg();
    renderZones();
    renderKpis();
    renderFleetCards();
    renderMissionQueue();
    renderAllPartsHook();
    renderExceptions();
    renderPlcPanel();
    renderSelectedInspector();
    renderCopilot();
    renderCharts();
    renderTimelineBar();
    renderBrokerStream();
    renderHeatmap();
    renderAndon();
    if (window.AMRPanels) window.AMRPanels.refreshBadges();
  }

  // === EXPORT & FACTSHEET DOWNLOAD ===
  function downloadJsonFile(obj, filename) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function downloadFactsheetJson() {
    if (!BROKER) return;
    const r = getSelectedRobot();
    const fs = BROKER.buildFactsheet(r ? r.id : "T3L2-07", sim.sensor, sim.hwConfig);
    downloadJsonFile(fs, "sonic-t3l2-vda5050-factsheet-" + (r ? r.id : "T3L2-07") + ".json");
    showToast("Downloaded Sonic T3L2 VDA 5050 Factsheet JSON");
  }

  function exportIncidentJson() {
    const report = {
      exportedAt: new Date().toISOString(),
      simulatorVersion: "4.0.0",
      fleetModel: "Sonic T3L2",
      configuration: {
        architectureMode: sim.mode,
        sensorStack: sim.sensor,
        blockedNodes: Array.from(sim.blockedNodes),
        stations: PF ? PF.serializeLayout() : [],
      },
      kpis: {
        missionsCompleted: sim.kpis.completed,
        ghostLoads: sim.kpis.ghosts,
        autoReconciled: sim.kpis.reconciled,
        dataIntegrityPct: getIntegrityPct(),
      },
      plcState: sim.plc,
      fleetSnapshot: sim.robots.map((r) => ({
        id: r.id, model: "Sonic T3L2", state: r.state, battery: Math.round(r.battery),
        physicalLoad: r.physicalLoad, fleetLoadId: r.fleetLoadId, desync: r.desync, fault: r.fault, pathBlocked: r.pathBlocked,
      })),
      wmsExceptions: sim.exceptions,
      recentVda5050Packets: sim.packetHistory,
    };
    downloadJsonFile(report, "sonic-t3l2-vda5050-incident-v4-" + Date.now() + ".json");
    showToast("Downloaded VDA 5050 Incident Report JSON");
  }

  function copyShiftSummary() {
    const txt =
      "Sonic T3L2 AMR Fleet Simulator v4 Shift Summary (" + new Date().toLocaleTimeString() + ")\n" +
      "- Fleet: Sonic T3L2 (T3L2-07, T3L2-12, T3L2-19)\n" +
      "- Architecture: " + (sim.mode === "persistent" ? "Mode B (VDA 5050 Persistent Ledger + 2PC)" : "Mode A (Stateless Mission-Scoped)") + "\n" +
      "- Sensor Stack: " + (sim.sensor === "rfid_barcode" ? "Photo-Eye + RFID/Barcode" : "Photo-Eye Only") + "\n" +
      "- Missions Completed: " + sim.kpis.completed + " | Ghost Loads: " + sim.kpis.ghosts + " | Reconciled: " + sim.kpis.reconciled + "\n" +
      "- Data Integrity: " + getIntegrityPct() + "% | Active Obstacles: " + sim.blockedNodes.size + "\n" +
      "- Open WMS Exceptions: " + sim.exceptions.filter((e) => !e.resolved).length;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(() => showToast("Shift Summary copied to clipboard!")).catch(() => showToast("Summary logged."));
    } else {
      showToast("Clipboard unavailable in this browser.");
    }
  }

  // === MAIN SIMULATION LOOP ===
  let lastTs = performance.now();
  let uiAccum = 0;

  function tick(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    if (sim.playing && sim.replayIndex === null) {
      let needsRender = false;
      for (const r of sim.robots) {
        if (r.charging && r.battery < 96) {
          r.battery = Math.min(96, r.battery + dt * 5.5 * sim.speed);
          if (r.battery > 30 && r.state === "CHARGING") assignPendingMissions();
          needsRender = true;
        }
        if (r.fault) continue;

        if (r.plcWaitTimer > 0) {
          r.plcWaitTimer -= dt * sim.speed;
          if (r.plcWaitTimer <= 0.45 && sim.plc.phase === "TRANSFER_REQ" && !sim.plc.timeoutActive) {
            sim.plc.phase = "TRANSFER_ACK";
            sim.plc.transferAck = true;
            sim.plc.detail = r.id + " received TRANSFER_ACK from CONV-PLC · Roller handoff committed.";
            renderPlcPanel();
          }
          if (r.plcWaitTimer <= 0) {
            const cb = r.plcWaitCallback;
            r.plcWaitTimer = 0;
            r.plcWaitCallback = null;
            if (!sim.plc.timeoutActive) {
              resetPlcState(true);
              renderPlcPanel();
            }
            if (cb) cb();
          }
          needsRender = true;
          continue;
        }

        if (r.waypoints.length === 0) continue;

        const target = r.waypoints[0];
        const dx = target.x - r.x;
        const dy = target.y - r.y;
        const dist = Math.hypot(dx, dy);
        const step = 125 * (sim.hwConfig.maxSpeedMps / 1.8) * sim.speed * dt;
        const nextX = dist <= step ? target.x : r.x + (dx / dist) * step;
        const nextY = dist <= step ? target.y : r.y + (dy / dist) * step;

        if (!checkZoneAccess(r, nextX, nextY)) {
          needsRender = true;
          continue;
        }

        if (dist > 0.5) r.angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        r.x = nextX;
        r.y = nextY;
        r.battery = Math.max(12, r.battery - dt * 1.15 * sim.hwConfig.batteryDrainMult * sim.speed);
        needsRender = true;

        if (dist <= step) {
          r.waypoints.shift();
          if (r.waypoints.length === 0) handleArrival(r);
        }
      }

      uiAccum += dt;
      sim.charts.sampleAccum += dt;
      sim.charts.timelineAccum += dt;
      sim.charts.brokerAccum += dt;

      if (sim.charts.sampleAccum >= 1.8) {
        sim.charts.sampleAccum = 0;
        recordChartSample(false);
      }
      if (sim.charts.timelineAccum >= 2.2) {
        sim.charts.timelineAccum = 0;
        captureTimelineEvent("TICK", "tick", "Telemetry snapshot");
      }
      sim.heatmapAccum += dt;
      if (sim.heatmapAccum >= 0.6 && HEATMAP && PF) {
        sim.heatmapAccum = 0;
        for (const r of sim.robots) {
          if (r.state !== "CHARGING" && r.state !== "IDLE") {
            HEATMAP.recordDwell(PF.nearestNodeId(r.x, r.y), 1);
          }
        }
        renderHeatmap();
      }
      if (sim.charts.brokerAccum >= 1.4) {
        sim.charts.brokerAccum = 0;
        const sel = getSelectedRobot();
        if (sel) publishBrokerEvent(sel.id, "state", buildVdaPacket(sel), sel.state + " (" + Math.round(sel.battery) + "%)");
      }

      if (needsRender) {
        renderRobotsSvg();
        renderZones();
      }
      if (uiAccum > 0.25) {
        uiAccum = 0;
        renderKpis();
        renderFleetCards();
        renderSelectedInspector();
        renderCopilot();
      }
    }

    requestAnimationFrame(tick);
  }

  // === EVENT LISTENERS ===
  el.btnModeA.addEventListener("click", () => setMode("stateless"));
  el.btnModeB.addEventListener("click", () => setMode("persistent"));
  el.btnSensorEye.addEventListener("click", () => setSensor("photo_eye"));
  el.btnSensorRfid.addEventListener("click", () => setSensor("rfid_barcode"));

  el.btnPlay.addEventListener("click", () => {
    if (sim.replayIndex !== null) returnToLive();
    sim.playing = !sim.playing;
    if (sim.playing && sim.missions.filter((m) => m.status === "ACTIVE" || m.status === "PENDING").length === 0) {
      launchDemoWave();
      return;
    }
    assignPendingMissions();
    renderAll();
  });

  el.btnDemoWave.addEventListener("click", launchDemoWave);
  el.btnStressTest.addEventListener("click", launchStressTest);
  el.btnReset.addEventListener("click", () => resetAll(false));

  document.querySelectorAll(".speed-btn").forEach((btn) => {
    btn.addEventListener("click", () => setSpeed(Number(btn.dataset.speed)));
  });

  el.btnDropForklift.addEventListener("click", dropNextForkliftBlockage);
  el.btnClearObstacles.addEventListener("click", clearAllObstacles);

  el.btnFaultEstop.addEventListener("click", () => injectFault("ESTOP", null));
  el.btnFaultWifi.addEventListener("click", () => injectFault("WIFI_DROP", null));
  el.btnFaultAbort.addEventListener("click", () => injectFault("ABORT", null));
  el.btnFaultPlc.addEventListener("click", () => injectFault("PLC_TIMEOUT", null));
  el.btnDrainBat.addEventListener("click", () => injectFault("LOW_BAT", null));
  el.btnRecover.addEventListener("click", recoverSelectedAmr);
  el.btnPlcRestore.addEventListener("click", () => { resetPlcState(false); renderAll(); });

  // Layout Editor listeners
  el.btnLayoutEditor.addEventListener("click", toggleLayoutEditor);
  el.btnAddStation.addEventListener("click", () => {
    sim.layoutEditor.mode = "ADD";
    sim.layoutEditor.selectedStationId = null;
    updateLayoutEditorHint();
    renderStationsSvg();
    renderObstacleNodesSvg();
  });
  el.addStationType.addEventListener("change", updateLayoutEditorHint);
  el.btnSaveLayout.addEventListener("click", saveCurrentLayout);
  el.btnResetLayout.addEventListener("click", resetDefaultFloorLayout);

  // Timeline Scrubber listeners
  el.timelineScrubber.addEventListener("input", (e) => {
    const idx = Number(e.target.value);
    const all = TL ? TL.getAll() : [];
    if (idx >= all.length - 1 && sim.replayIndex === null) return;
    enterReplayAt(idx);
  });
  el.btnTimelinePrev.addEventListener("click", () => {
    if (!TL) return;
    const all = TL.getAll();
    const cur = sim.replayIndex !== null ? sim.replayIndex : all.length - 1;
    const prev = TL.findPrevIncident(cur);
    if (prev >= 0) enterReplayAt(prev);
  });
  el.btnTimelineNext.addEventListener("click", () => {
    if (!TL) return;
    const all = TL.getAll();
    const cur = sim.replayIndex !== null ? sim.replayIndex : all.length - 1;
    const next = TL.findNextIncident(cur);
    if (next >= all.length - 1) {
      returnToLive();
    } else if (next >= 0) {
      enterReplayAt(next);
    }
  });
  el.btnTimelineLive.addEventListener("click", returnToLive);

  // VDA 5050 Broker Bridge listeners
  if (BROKER) {
    BROKER.onStatus((status, detail) => {
      el.wsStatusDetail.textContent = detail || status;
      if (status === "CONNECTED") {
        el.brokerStatusPill.className = "sync-chip chip-ok";
        el.brokerStatusPill.textContent = "WS CONNECTED";
        el.btnWsConnect.textContent = "Disconnect";
      } else if (status === "CONNECTING") {
        el.brokerStatusPill.className = "sync-chip chip-warn";
        el.brokerStatusPill.textContent = "CONNECTING...";
        el.btnWsConnect.textContent = "Cancel";
      } else if (status === "ERROR") {
        el.brokerStatusPill.className = "sync-chip chip-error";
        el.brokerStatusPill.textContent = "WS ERROR";
        el.btnWsConnect.textContent = "Connect";
      } else {
        el.brokerStatusPill.className = "sync-chip chip-ok";
        el.brokerStatusPill.textContent = "LOCAL BROKER";
        el.btnWsConnect.textContent = "Connect";
      }
    });
  }
  el.wsBridgeForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!BROKER) return;
    const st = BROKER.getStatus().status;
    if (st === "CONNECTED" || st === "CONNECTING") {
      BROKER.disconnectWebSocket(false);
    } else {
      BROKER.connectWebSocket(el.wsBrokerUrl.value);
    }
  });
  document.querySelectorAll(".broker-filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".broker-filter-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      sim.brokerFilter = btn.dataset.bfilter;
      renderBrokerStream();
    });
  });

  // VDA State / Factsheet Tabs
  el.tabVdaState.addEventListener("click", () => {
    sim.jsonView = "state";
    el.tabVdaState.classList.add("active");
    el.tabVdaFactsheet.classList.remove("active");
    renderSelectedInspector();
  });
  el.tabVdaFactsheet.addEventListener("click", () => {
    sim.jsonView = "factsheet";
    el.tabVdaFactsheet.classList.add("active");
    el.tabVdaState.classList.remove("active");
    renderSelectedInspector();
  });
  el.btnDownloadFactsheet.addEventListener("click", downloadFactsheetJson);

  // Demo Walkthrough listeners
  el.btnStartDemo.addEventListener("click", startDemoWalkthrough);
  el.btnDemoNext.addEventListener("click", () => {
    const nextIdx = (sim.demo.stepIndex + 1) % DEMO_STEPS.length;
    executeDemoStage(nextIdx);
  });
  el.btnDemoAuto.addEventListener("click", toggleDemoAutoPlay);
  el.btnDemoExit.addEventListener("click", () => stopDemoWalkthrough(false));

  // Copilot listeners
  el.btnCopilotFix.addEventListener("click", applyCopilotFix);
  el.copilotForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = el.copilotInput.value.trim();
    if (!val) return;
    runCopilotCommand(val);
    el.copilotInput.value = "";
  });
  document.querySelectorAll(".copilot-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const cmd = chip.dataset.cmd;
      el.copilotInput.value = cmd;
      runCopilotCommand(cmd);
    });
  });

  el.btnGenLpn.addEventListener("click", () => {
    el.dispLpn.value = "LPN-" + (sim.lpnCounter++);
  });

  el.dispatchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (sim.replayIndex !== null) returnToLive();
    if (el.dispPart && el.dispPart.value) {
      dispatchPart(el.dispPart.value, false);
      return;
    }
    queueMission({
      origin: el.dispOrigin.value,
      dest: el.dispDest.value,
      lpn: el.dispLpn.value,
      priority: el.dispPriority.value,
      targetRobot: el.dispRobot.value,
    });
    el.dispLpn.value = "LPN-" + (sim.lpnCounter++);
    sim.playing = true;
    renderAll();
  });

  document.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      sim.logFilter = btn.dataset.filter;
      renderLogs();
    });
  });

  el.btnExportJson.addEventListener("click", exportIncidentJson);
  el.btnCopySummary.addEventListener("click", copyShiftSummary);

  let notesFocusReturn = null;
  function openDrawer() {
    notesFocusReturn = document.activeElement;
    el.drawerBackdrop.hidden = false;
    el.notesDrawer.classList.add("open");
    el.notesDrawer.setAttribute("aria-hidden", "false");
    if (el.btnCloseNotes) el.btnCloseNotes.focus();
  }
  function closeDrawer() {
    const wasOpen = el.notesDrawer.classList.contains("open");
    el.drawerBackdrop.hidden = true;
    el.notesDrawer.classList.remove("open");
    el.notesDrawer.setAttribute("aria-hidden", "true");
    if (wasOpen && notesFocusReturn && typeof notesFocusReturn.focus === "function") notesFocusReturn.focus();
    notesFocusReturn = null;
  }
  el.btnOpenNotes.addEventListener("click", () => openDrawer());
  el.btnCloseNotes.addEventListener("click", () => closeDrawer());
  el.drawerBackdrop.addEventListener("click", () => closeDrawer());


  // === v5: HEATMAP, ANDON, T3L2 HARDWARE CUSTOMIZER & A/B BENCHMARK ===
  function renderHeatmap() {
    if (!HEATMAP || !PF) return;
    HEATMAP.renderOverlaySvg(el.heatmapLayer, PF.NODES, sim.heatmapEnabled);
    const top = HEATMAP.getTopBottleneck(PF.NODES, getStationsMap());
    if (top) {
      el.heatmapHotspotPill.textContent = "Hotspot: " + top.displayLabel + " (" + top.sharePct + "% dwell)";
      el.heatmapHotspotPill.className = "zone-pill " + (top.sharePct >= 30 ? "zone-conflict" : "zone-busy");
    } else {
      el.heatmapHotspotPill.textContent = "Hotspot: —";
      el.heatmapHotspotPill.className = "zone-pill zone-free";
    }
  }

  function renderAndon() {
    if (!ANDON) return;
    const stats = ANDON.getStats();
    el.andonMttr.textContent = "MTTR: " + stats.mttrSec.toFixed(1) + " s";
    el.andonActiveCount.textContent = stats.activeCount + " active";
    el.andonActiveCount.className = "sync-chip " + (stats.criticalCount > 0 ? "chip-error" : stats.warningCount > 0 ? "chip-warn" : "chip-ok");

    const sl = stats.stackLight;
    if (sl === "RED_FLASH") {
      el.stackLightPill.className = "stack-light-pill state-red-flash";
      el.stackLightText.textContent = "CRITICAL (" + stats.unackedCount + ")";
    } else if (sl === "RED") {
      el.stackLightPill.className = "stack-light-pill state-red";
      el.stackLightText.textContent = "CRITICAL ACKED";
    } else if (sl === "AMBER") {
      el.stackLightPill.className = "stack-light-pill state-amber";
      el.stackLightText.textContent = "WARNING (" + stats.warningCount + ")";
    } else {
      el.stackLightPill.className = "stack-light-pill state-green";
      el.stackLightText.textContent = "ANDON OK";
    }
    if (sim.wfLab && sim.wfLab.faultLatch) {
      el.stackLightPill.className = "stack-light-pill state-red";
      el.stackLightText.textContent = sim.wfLab.faultLatch.code;
    }

    const list = ANDON.getAlarms();
    if (list.length === 0) {
      el.andonList.innerHTML = '<div class="empty-state">Stack light GREEN · No active ISA-18.2 alarms.</div>';
      return;
    }
    el.andonList.innerHTML = list
      .slice(0, 14)
      .map((a) =>
        '<div class="andon-item sev-' + a.severity + (a.resolved ? " is-resolved" : "") + '">' +
          '<div class="andon-item-main">' +
            '<div class="andon-item-top">' +
              '<span class="andon-sev-pill ' + a.severity + '">' + a.severity + '</span>' +
              '<span>' + a.robotId + ' · ' + a.code + '</span>' +
              '<span class="small-muted">[' + a.time + ']</span>' +
              (a.resolved ? '<span class="small-muted">RESOLVED</span>' : "") +
            '</div>' +
            '<div class="andon-msg">' + a.message + '</div>' +
          '</div>' +
          (!a.acked && !a.resolved
            ? '<button class="btn btn-ghost btn-sm andon-ack-btn" data-aid="' + a.id + '" type="button">Ack</button>'
            : "") +
        '</div>'
      )
      .join("");

    el.andonList.querySelectorAll(".andon-ack-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        ANDON.ackAlarm(btn.dataset.aid);
        renderAndon();
      });
    });
  }

  function refreshDispatcherRobots() {
    const prev = el.dispRobot.value || "AUTO";
    const opts = ['<option value="AUTO">Auto-Assign Nearest Idle</option>'].concat(
      sim.robots.map((r) => '<option value="' + r.id + '">' + r.id + ' (Sonic T3L2)</option>')
    );
    el.dispRobot.innerHTML = opts.join("");
    el.dispRobot.value = sim.robots.some((r) => r.id === prev) ? prev : "AUTO";
  }

  function loadSavedHwConfig() {
    try {
      const raw = localStorage.getItem(HW_CONFIG_STORAGE_KEY);
      if (raw) {
        sim.hwConfig = Object.assign({}, DEFAULT_HW_CONFIG, JSON.parse(raw));
      }
    } catch (_) {}
  }

  function syncConfigModalInputs() {
    const c = sim.hwConfig;
    el.cfgTopModule.value = c.topModule;
    el.cfgFleetSize.value = String(c.fleetSize);
    el.cfgMaxSpeed.value = String(c.maxSpeedMps);
    el.cfgMaxSpeedVal.textContent = Number(c.maxSpeedMps).toFixed(1) + " m/s";
    el.cfgMaxPayload.value = String(c.maxPayloadKg);
    el.cfgMaxPayloadVal.textContent = c.maxPayloadKg + " kg";
    el.cfgLidarRange.value = String(c.lidarRangeM);
    el.cfgLidarRangeVal.textContent = Number(c.lidarRangeM).toFixed(1) + " m";
    el.cfgBatDrain.value = String(c.batteryDrainMult);
    el.cfgBatDrainVal.textContent = Number(c.batteryDrainMult).toFixed(1) + "x";
  }

  function applyHwConfigFromModal() {
    const nextSize = Number(el.cfgFleetSize.value);
    sim.hwConfig = {
      topModule: el.cfgTopModule.value,
      fleetSize: nextSize,
      maxSpeedMps: Number(el.cfgMaxSpeed.value),
      maxPayloadKg: Number(el.cfgMaxPayload.value),
      lidarRangeM: Number(el.cfgLidarRange.value),
      batteryDrainMult: Number(el.cfgBatDrain.value),
    };
    try { localStorage.setItem(HW_CONFIG_STORAGE_KEY, JSON.stringify(sim.hwConfig)); } catch (_) {}

    const desiredConfigs = AMR_CONFIGS.slice(0, nextSize);
    const existingById = {};
    sim.robots.forEach((r) => { existingById[r.id] = r; });
    sim.robots = desiredConfigs.map((cfg) => existingById[cfg.id] || createRobot(cfg));
    if (!sim.robots.some((r) => r.id === sim.selectedAmrId)) {
      sim.selectedAmrId = sim.robots[0].id;
    }
    refreshDispatcherRobots();
    if (BROKER) {
      publishBrokerEvent(sim.selectedAmrId, "factsheet", BROKER.buildFactsheet(sim.selectedAmrId, sim.sensor, sim.hwConfig), "T3L2 Config updated");
    }
    addLog("ok", "sync", "[T3L2 CONFIG] Applied: " + sim.hwConfig.topModule + ", " + nextSize + " units, " + sim.hwConfig.maxSpeedMps + " m/s, " + sim.hwConfig.maxPayloadKg + " kg, LiDAR " + sim.hwConfig.lidarRangeM + "m.");
    showToast("Sonic T3L2 hardware profile applied!");
    closeConfigModal();
    renderAll();
  }

  let viewManager = null;
  function openConfigModal() {
    syncConfigModalInputs();
    el.configBackdrop.hidden = false;
    el.configModal.hidden = false;
    if (el.btnCloseConfig) el.btnCloseConfig.focus();
  }
  function closeConfigModal(silent) {
    el.configBackdrop.hidden = true;
    el.configModal.hidden = true;
    if (silent === true) return;
    if (viewManager && viewManager.getState().currentView === "config") viewManager.closeModal();
    restoreModalFocus();
  }

  function runAndRenderBenchmark() {
    if (!BENCH) return;
    const res = BENCH.runABBenchmark(sim.hwConfig);
    sim.lastBenchmark = res;
    el.benchmarkHighlight.innerHTML =
      "<strong>Result (" + res.hardwareConfig.model + " · " + res.missionCount + " Missions):</strong> Mode B (VDA 5050 + RFID) eliminated <strong>" +
      res.delta.ghostLoadsEliminated + " Ghost Load(s)</strong>, boosted Data Integrity by <strong>+" + res.delta.integrityGainPct +
      "%</strong>, and saves an estimated <strong>" + res.delta.manualMinutesSavedPer12HrShift + " min/12-hr shift</strong> of manual cycle-count recovery!";

    const rows = [
      ["Missions Completed", res.runA.missionsCompleted + " / " + res.missionCount, res.runB.missionsCompleted + " / " + res.missionCount, "+" + res.delta.missionsCompletedGain],
      ["Ghost Loads Triggered", String(res.runA.ghostLoads), String(res.runB.ghostLoads), "-" + res.delta.ghostLoadsEliminated],
      ["Auto-Reconciled Loads", String(res.runA.autoReconciled), String(res.runB.autoReconciled), "+" + (res.runB.autoReconciled - res.runA.autoReconciled)],
      ["Data Integrity %", res.runA.dataIntegrityPct + "%", res.runB.dataIntegrityPct + "%", "+" + res.delta.integrityGainPct + "%"],
      ["Orphaned PLC Transfers", String(res.runA.orphanedPlcTransfers), String(res.runB.orphanedPlcTransfers), "-" + res.delta.orphanedPlcEliminated],
      ["Avg Recovery Time (s)", res.runA.avgRecoverySec + " s", res.runB.avgRecoverySec + " s", "-" + res.delta.recoverySpeedupSec + " s"],
      ["Est. Manual Intervention Saved / 12-hr Shift", "0 min", res.delta.manualMinutesSavedPer12HrShift + " min saved", "-" + res.delta.manualMinutesSavedPer12HrShift + " min/shift"],
    ];

    el.benchmarkTableBody.innerHTML = rows
      .map((r) =>
        '<tr>' +
          '<td>' + r[0] + '</td>' +
          '<td class="mono-col bench-bad">' + r[1] + '</td>' +
          '<td class="mono-col bench-good">' + r[2] + '</td>' +
          '<td class="mono-col bench-gain">' + r[3] + '</td>' +
        '</tr>'
      )
      .join("");
  }

  function openBenchmarkModal() {
    el.benchmarkBackdrop.hidden = false;
    el.benchmarkModal.hidden = false;
    runAndRenderBenchmark();
    if (el.btnCloseBenchmark) el.btnCloseBenchmark.focus();
  }
  function closeBenchmarkModal(silent) {
    el.benchmarkBackdrop.hidden = true;
    el.benchmarkModal.hidden = true;
    if (silent === true) return;
    if (viewManager && viewManager.getState().currentView === "benchmark") viewManager.closeModal();
    restoreModalFocus();
  }

  el.btnToggleHeatmap.addEventListener("click", () => {
    sim.heatmapEnabled = !sim.heatmapEnabled;
    el.btnToggleHeatmap.classList.toggle("active", sim.heatmapEnabled);
    renderHeatmap();
  });
  el.btnClearHeatmap.addEventListener("click", () => {
    if (HEATMAP) HEATMAP.clear();
    renderHeatmap();
    showToast("Cleared traffic bottleneck heatmap");
  });
  el.btnAndonAckAll.addEventListener("click", () => {
    if (ANDON) {
      const n = ANDON.ackAll();
      showToast(n > 0 ? "Acknowledged " + n + " ISA-18.2 alarm(s)" : "All alarms already acknowledged");
      renderAndon();
    }
  });

  let modalOpenerEl = null;
  function restoreModalFocus() {
    if (!modalOpenerEl) return;
    const opener = modalOpenerEl;
    const apply = () => {
      const menu = opener.closest && opener.closest("details.actions-menu");
      if (menu) {
        menu.open = false;
        const summary = menu.querySelector("summary");
        if (summary) summary.focus();
        else opener.focus();
      } else opener.focus();
    };
    apply();
    window.setTimeout(apply, 0);
  }
  el.btnOpenConfig.addEventListener("click", () => {
    modalOpenerEl = el.btnOpenConfig;
    setView("config");
  });
  el.btnCloseConfig.addEventListener("click", () => closeConfigModal());
  el.configBackdrop.addEventListener("click", () => closeConfigModal());
  el.cfgMaxSpeed.addEventListener("input", () => { el.cfgMaxSpeedVal.textContent = Number(el.cfgMaxSpeed.value).toFixed(1) + " m/s"; });
  el.cfgMaxPayload.addEventListener("input", () => { el.cfgMaxPayloadVal.textContent = el.cfgMaxPayload.value + " kg"; });
  el.cfgLidarRange.addEventListener("input", () => { el.cfgLidarRangeVal.textContent = Number(el.cfgLidarRange.value).toFixed(1) + " m"; });
  el.cfgBatDrain.addEventListener("input", () => { el.cfgBatDrainVal.textContent = Number(el.cfgBatDrain.value).toFixed(1) + "x"; });
  el.btnCfgApply.addEventListener("click", applyHwConfigFromModal);
  el.btnCfgReset.addEventListener("click", () => {
    sim.hwConfig = Object.assign({}, DEFAULT_HW_CONFIG);
    try { localStorage.removeItem(HW_CONFIG_STORAGE_KEY); } catch (_) {}
    syncConfigModalInputs();
    applyHwConfigFromModal();
  });

  el.btnOpenBenchmark.addEventListener("click", () => {
    modalOpenerEl = el.btnOpenBenchmark;
    setView("benchmark");
  });
  el.btnCloseBenchmark.addEventListener("click", () => closeBenchmarkModal());
  el.benchmarkBackdrop.addEventListener("click", () => closeBenchmarkModal());
  el.btnRerunBenchmark.addEventListener("click", () => {
    runAndRenderBenchmark();
    showToast("Re-ran 12-mission A/B Benchmark");
  });
  el.btnCopyBenchMd.addEventListener("click", () => {
    if (!BENCH || !sim.lastBenchmark) return;
    const md = BENCH.formatMarkdownReport(sim.lastBenchmark);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(md).then(() => showToast("Copied Markdown Benchmark Report!")).catch(() => showToast("Clipboard unavailable."));
    }
  });
  el.btnDownloadBenchJson.addEventListener("click", () => {
    if (!sim.lastBenchmark) return;
    downloadJsonFile(sim.lastBenchmark, "sonic-t3l2-ab-benchmark-" + Date.now() + ".json");
    showToast("Downloaded A/B Benchmark JSON");
  });


  // === v6: WORKFLOW TREE BUILDER & BEGINNER DEBUG LAB ===
  function loadWfCompleted() {
    if (window.AMRJobs) {
      sim.wfLab.completedLabs = window.AMRJobs.readProgress().completed;
      return;
    }
    try {
      const raw = localStorage.getItem(WF_PASSED_KEY);
      if (raw) sim.wfLab.completedLabs = JSON.parse(raw) || {};
    } catch (_) {}
  }

  function saveWfCompleted() {
    try { localStorage.setItem(WF_PASSED_KEY, JSON.stringify(sim.wfLab.completedLabs)); } catch (_) {}
  }

  function stopWfRunTimer() {
    clearInterval(sim.wfLab.runTimer);
    sim.wfLab.runTimer = null;
    el.btnWfPause.disabled = true;
  }

  function syncFloorFromBlackboard(bb) {
    if (!bb) return;
    const r = sim.robots.find((bot) => bot.id === "T3L2-07") || sim.robots[0];
    if (!r) return;
    sim.selectedAmrId = r.id;

    const stations = getStationsMap();
    const stKey = bb.robotPos === "CHARGE" ? r.dock : bb.robotPos;
    const pos = stations[stKey] || stations["BAY-1"] || { x: 108, y: 370 };
    r.x = pos.x;
    r.y = pos.y;
    r.battery = bb.battery;
    r.charging = bb.robotPos === "CHARGE" || bb.robotPos === "BAY-1";
    r.physicalLoad = bb.deckOccupied ? (bb.physicalLpn || "LPN-401") : null;
    r.fleetLoadId = bb.boundLoadId;
    r.persistentLedgerId = bb.wmsLedgerLoadId;
    r.desync = Boolean(bb.ghostLoad);
    r.state = bb.ghostLoad ? "GHOST LOAD" : bb.deliveredCleanly ? "DELIVERED" : bb.deckOccupied ? "CARRYING" : "WF_LAB";
    r.wmsLocation = bb.wmsLedgerLoadId ? (bb.deliveredCleanly ? bb.robotPos : "IN_TRANSIT (" + r.id + ")") : "UNBOUND";
    r.acks = {
      pick: Boolean(bb.pickedAtPick01),
      transit: Boolean(bb.everBoundToWms),
      drop: Boolean(bb.deliveredCleanly),
    };

    // Sync CONV-PLC LEDs live
    sim.plc.amrInPosition = bb.robotPos === "CONV-PLC";
    sim.plc.loadPresentDeck = Boolean(bb.deckOccupied);
    sim.plc.convReadyToRcv = bb.robotPos === "CONV-PLC" ? Boolean(bb.plcReady) : true;
    sim.plc.transferReq = Boolean(bb.plcTransferReq);
    sim.plc.transferAck = Boolean(bb.plcAck);
    sim.plc.safetyInterlockOk = Boolean(bb.safetyInterlockOk);
    sim.plc.phase = bb.plcTransferCommitted ? "COMMITTED" : bb.plcAck ? "TRANSFER_ACK" : bb.plcTransferReq ? "TRANSFER_REQ" : "IDLE";
    sim.plc.detail = bb.robotPos === "CONV-PLC"
      ? "Workflow Lab on T3L2-07 at CONV-PLC · READY=" + bb.plcReady + " REQ=" + bb.plcTransferReq + " ACK=" + bb.plcAck
      : "Workflow Lab active on T3L2-07 · Currently at " + bb.robotPos;

    publishBrokerEvent(r.id, "state", buildVdaPacket(r), "WF_LAB " + bb.robotPos);
    renderRobotsSvg();
    renderPlcPanel();
    renderSelectedInspector();
    renderFleetCards();
  }

  function resetWfRunner() {
    if (!WF || !sim.wfLab.tree) return;
    stopWfRunTimer();
    sim.wfLab.runner = WF.createRunner(sim.wfLab.tree, sim.wfLab.labId, getWfPartContext(), { jogged: Boolean(sim.wfLab.jogged) });
    syncFloorFromBlackboard(sim.wfLab.runner.getBlackboard());
    renderWfLab();
    scheduleJobChecklist();
  }

  function loadWfLab(labId, forceStarter) {
    if (!WF) return;
    stopWfRunTimer();
    const Jobs = window.AMRJobs;
    const lab = Jobs ? Jobs.jobById(labId) : (WF.LABS.find((l) => l.id === labId) || WF.LABS[0]);
    sim.wfLab.labId = lab.id;

    let tree = null;
    if (!forceStarter) {
      try {
        const savedAll = JSON.parse(localStorage.getItem(WF_SAVED_KEY) || "{}");
        if (savedAll[lab.id]) tree = WF.cloneTree(savedAll[lab.id]);
      } catch (_) {}
    }
    const restoredLatch = Jobs ? Jobs.loadFault(lab.id) : null;
    if (Jobs && restoredLatch) tree = WF.cloneTree(Jobs.treeForReload(tree, restoredLatch));
    if (!tree) tree = lab.buildStarterTree ? lab.buildStarterTree() : WF.createBlankTree();

    sim.wfLab.tree = tree;
    sim.wfLab.faultLatch = restoredLatch;
    sim.wfLab.selectedParentId = tree.id;
    sim.wfLab.selectedNodeId = tree.id;
    sim.wfLab.expandedId = tree.id;
    sim.wfLab.fitPending = true;
    sim.wfLab.fitMode = "auto";
    sim.wfLab.userZoom = false;
    try {
      localStorage.setItem("amrsim.levelStarted", "1");
      if (window.AMRPanels) window.AMRPanels.setOpen("wf-brief", true, true);
    } catch (_) {}
    if (el.wfHintBox) {
      el.wfHintBox.hidden = true;
      el.wfHintBox.textContent = "";
    }
    el.wfLabLevel.textContent = lab.number ? ("Job " + lab.number) : lab.level;
    el.wfLabTitle.textContent = lab.name || lab.title;
    el.wfLabBrief.textContent = lab.objective || lab.brief;
    renderJobChecklist();
    if (lab.defaultPartNumber && PARTS && PARTS.findPart(sim.parts.catalog, lab.defaultPartNumber)) {
      sim.wfLab.partNumber = lab.defaultPartNumber;
      if (el.wfPartSelect) el.wfPartSelect.value = lab.defaultPartNumber;
    }

    resetWfRunner();
  }

  function executeOneWfStep(ignoreBp) {
    if (!sim.wfLab.runner) resetWfRunner();
    const runner = sim.wfLab.runner;
    const out = runner.step(Boolean(ignoreBp));
    syncFloorFromBlackboard(runner.getBlackboard());
    if (window.AMRPanels) {
      window.AMRPanels.open("wf-blackboard");
      window.AMRPanels.open("wf-trace");
    }
    renderWfLab();

    if (out.pausedAtBreakpoint) {
      stopWfRunTimer();
      showToast("Paused at breakpoint — inspect Blackboard, then click Step Next or Run!");
      return;
    }

    if (out.done) {
      stopWfRunTimer();
      const goals = runner.getGoals();
      const bb = runner.getBlackboard();
      if (goals.passed) {
        const Jobs = window.AMRJobs;
        if (Jobs) {
          const progress = Jobs.markPassed(sim.wfLab.labId, Jobs.readProgress());
          Jobs.writeProgress(progress);
          sim.wfLab.completedLabs = progress.completed;
        } else {
          sim.wfLab.completedLabs[sim.wfLab.labId] = true;
          saveWfCompleted();
        }
        sim.wfLab.faultLatch = null;
        if (window.AMRJobs) window.AMRJobs.clearFault(sim.wfLab.labId);
        renderWfLab();
        showToast("Job passed.");
        addLog("ok", "sync", "[JOB PASSED] " + sim.wfLab.labId);
      } else if (out.status === "FAILURE" || (sim.wfLab.labId === "job12" && !goals.passed)) {
        const fault = bb.jobFault || (goals.fault) || { code: "WORKFLOW_FAULT", text: runner.getLastError() || "The workflow failed." };
        sim.wfLab.faultLatch = window.AMRJobs
          ? window.AMRJobs.latchFault(sim.wfLab.labId, fault.code, fault.text, sim.wfLab.tree)
          : { code: fault.code, text: fault.text, latched: true };
        if (window.AMRJobs) window.AMRJobs.saveFault(sim.wfLab.faultLatch);
        renderWfLab();
        addLog("error", "fault", fault.code + ": " + fault.text);
      }
    }
  }

  function renderWfPalette() {
    if (!WF || !el.wfPalette) return;
    const checkTypes = {
      LOAD_AT_LINESIDE: 1, LOAD_ON_ROBOT: 1, HAS_LOAD: 1, ID_MATCH: 1, CARRIER_MATCH: 1, IN_AUTOMATIC: 1,
      NOT_GROUP: 1, ROBOT_READY: 1, LOAD_AT_TOPHATT: 1, TOPHATT_VACANT: 1,
      CHECK_DECK_SENSOR: 1, CHECK_PART_VAR: 1, AND: 1, OR: 1, IF: 1,
    };
    const waitTypes = { WAIT_PLC_READY: 1, WAIT_TRANSFER_ACK: 1 };
    const recoverTypes = { SEQUENCE: 1, FALLBACK: 1, RETRY: 1, CLEAR_LOAD_LOCAL: 1 };
    const groups = [
      { key: "checks", title: "Checks", open: true },
      { key: "actions", title: "Actions", open: true },
      { key: "wait", title: "Wait for", open: false },
      { key: "recover", title: "Recover", open: false },
    ];
    function groupFor(n) {
      if (waitTypes[n.type]) return "wait";
      if (recoverTypes[n.type] || n.category === "control") return "recover";
      if (checkTypes[n.type] || n.category === "condition" || n.category === "logic") return "checks";
      return "actions";
    }
    el.wfPalette.innerHTML = groups
      .map((g) => {
        const nodes = Object.values(WF.NODE_CATALOG).filter((n) => groupFor(n) === g.key);
        return (
          '<div class="wf-pal-group' + (g.open ? "" : " is-collapsed") + '">' +
            '<button type="button" class="wf-pal-group-title" data-pal-group="' + g.key + '" aria-expanded="' + (g.open ? "true" : "false") + '">' + g.title + '</button>' +
            '<div class="wf-pal-btns">' +
              nodes
                .map(
                  (n) =>
                    '<button type="button" draggable="true" class="wf-pal-btn cat-' + n.category + (String(n.label).length > 14 ? " wide" : "") + '" data-ntype="' + n.type + '" title="' + n.desc + '">' +
                      n.label +
                    '</button>'
                )
                .join("") +
            '</div>' +
          '</div>'
        );
      })
      .join("");

    el.wfPalette.querySelectorAll("[data-pal-group]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const group = btn.closest(".wf-pal-group");
        const open = group.classList.toggle("is-collapsed") === false;
        btn.setAttribute("aria-expanded", open ? "true" : "false");
      });
    });
    el.wfPalette.querySelectorAll(".wf-pal-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const parentId = compactPicker() ? selectedCompositeId() : sim.wfLab.selectedParentId;
        addPaletteNode(btn.dataset.ntype, parentId, compactPicker());
      });
      btn.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("text/wf-type", btn.dataset.ntype);
        e.dataTransfer.effectAllowed = "copy";
      });
      btn.addEventListener("pointerdown", (e) => {
        if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
        try { btn.setPointerCapture(e.pointerId); } catch (_) {}
        const type = btn.dataset.ntype;
        const startX = e.clientX;
        const startY = e.clientY;
        let dragging = false;
        const onMove = (ev) => {
          if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) > 8) dragging = true;
        };
        const onUp = (ev) => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          if (!dragging) return;
          const targetId = hitTestDropTarget(ev.clientX, ev.clientY, null);
          if (targetId) {
            dropOnNode(targetId, { getData: (key) => (key === "text/wf-type" ? type : "") });
            closePaletteDrawer();
          }
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
      });
    });
  }

  function nodeLabel(node) {
    const def = node && WF.NODE_CATALOG[node.type];
    return (def && def.label) || (node && node.type) || "step";
  }

  function addPaletteNode(type, parentId, explainLeaf) {
    const selected = WF.findNode(sim.wfLab.tree, sim.wfLab.selectedNodeId);
    const parent = WF.findNode(sim.wfLab.tree, parentId) || sim.wfLab.tree;
    const targetId = WF.NODE_CATALOG[parent.type] && WF.NODE_CATALOG[parent.type].isControl ? parent.id : sim.wfLab.tree.id;
    const added = WF.addChildNode(sim.wfLab.tree, targetId, type);
    if (!added) return;
    closePaletteDrawer();
    sim.wfLab.selectedNodeId = added.id;
    sim.wfLab.expandedId = added.id;
    if (WF.NODE_CATALOG[added.type].isControl) sim.wfLab.selectedParentId = added.id;
    resetWfRunner();
    if ((sim.wfLab.treeLayout || "web") === "web") animateWebSettle(added.id);
    const addedLabel = WF.NODE_CATALOG[added.type].label || added.type;
    const target = WF.findNode(sim.wfLab.tree, targetId) || sim.wfLab.tree;
    const targetName = target.id === sim.wfLab.tree.id ? nodeLabel(target) + " (Root)" : nodeLabel(target);
    if (explainLeaf && selected && !(WF.NODE_CATALOG[selected.type] && WF.NODE_CATALOG[selected.type].isControl)) {
      showToast(nodeLabel(selected) + " is a single step, so it can't hold other steps. Added " + addedLabel + " to " + targetName + " instead.");
    } else {
      showToast("Added " + addedLabel + " to " + targetName + ".");
    }
    scheduleCanvasReveal(added.id);
  }

  function animateWebSettle(newId) {
    const layout = currentTreeLayout();
    const svg = el.wfVisualSvg;
    if (!layout || !svg || !TC) return;
    const parentEdge = layout.edges.find((edge) => edge.toId === newId);
    const parent = parentEdge ? layout.byId[parentEdge.fromId] : null;
    const child = layout.byId[newId];
    if (!child) return;
    const target = { x: child.x, y: child.y };
    if (parent) {
      child.x = parent.x + parent.w / 2 - child.w / 2;
      child.y = parent.y + parent.h + 28;
    }
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / 360);
      const ease = 1 - Math.pow(1 - t, 3);
      child.x = (parent ? parent.x + parent.w / 2 - child.w / 2 : target.x) + (target.x - (parent ? parent.x + parent.w / 2 - child.w / 2 : target.x)) * ease;
      child.y = (parent ? parent.y + parent.h + 28 : target.y) + (target.y - (parent ? parent.y + parent.h + 28 : target.y)) * ease;
      const g = svg.querySelector('.vc-node[data-nid="' + newId + '"]');
      if (g) g.setAttribute("transform", "translate(" + child.x.toFixed(1) + "," + child.y.toFixed(1) + ")");
      svg.querySelectorAll(".vc-wire").forEach((path) => {
        const from = layout.byId[path.getAttribute("data-from")];
        const to = layout.byId[path.getAttribute("data-to")];
        if (!from || !to) return;
        path.setAttribute("d", TC.edgePath(from, to, path.getAttribute("data-port") || "success", "web", layout.nodes, layout.edges, layout.orient, sim.wfLab.zoom || 1));
      });
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function selectAndExpand(nid) {
    const node = WF.findNode(sim.wfLab.tree, nid);
    if (!node) return;
    sim.wfLab.selectedNodeId = node.id;
    sim.wfLab.expandedId = node.id;
    if (WF.NODE_CATALOG[node.type] && WF.NODE_CATALOG[node.type].isControl) {
      sim.wfLab.selectedParentId = node.id;
    }
    renderWfLab();
  }

  const TREE_LAYOUT_PREF = "amrsim.pref.treeLayout";

  function readTreeLayoutPref() {
    try {
      const value = localStorage.getItem(TREE_LAYOUT_PREF);
      if (value === "web" || value === "bracket" || value === "workflow") return value;
    } catch (_) {}
    return "web";
  }

  function treePosKey() {
    return "amrsim.treepos." + (sim.wfLab.treeLayout || "web") + "." + (sim.wfLab.labId || "tree");
  }

  function webSeedKey() {
    return "amrsim.webseed." + (sim.wfLab.labId || "tree");
  }

  function webSeed() {
    try {
      const value = Number(localStorage.getItem(webSeedKey()));
      if (Number.isFinite(value) && value > 0) return value;
    } catch (_) {}
    return 1;
  }

  let palettePinned = false;
  function phonePalette() {
    return window.innerWidth <= 700;
  }

  function shortViewport() {
    return viewportHeight() < 760;
  }

  function compactPicker() {
    const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    return Boolean(coarse || shortViewport() || phonePalette());
  }

  function selectedCompositeId() {
    const selected = sim.wfLab.tree && WF.findNode(sim.wfLab.tree, sim.wfLab.selectedNodeId);
    if (selected && WF.NODE_CATALOG[selected.type] && WF.NODE_CATALOG[selected.type].isControl) return selected.id;
    if (selected) {
      const parent = WF.findParent(sim.wfLab.tree, selected.id);
      if (parent && parent.parent) return parent.parent.id;
    }
    return sim.wfLab.tree ? sim.wfLab.tree.id : null;
  }

  function resetDrawerGeometry() {
    const drawer = document.querySelector(".wf-palette-wrap");
    const stage = document.getElementById("wf-visual-stage");
    const wrap = el.wfVisualWrap;
    if (stage) {
      stage.classList.remove("drawer-open");
      stage.style.setProperty("--drawer-inset", "0px");
    }
    if (wrap) {
      wrap.style.marginLeft = "";
      wrap.style.width = "";
    }
    if (!drawer) return;
    drawer.style.position = "";
    drawer.style.top = "";
    drawer.style.left = "";
    drawer.style.right = "";
    drawer.style.bottom = "";
    drawer.style.width = "";
    drawer.style.height = "";
  }

  function syncPaletteDrawer() {
    const drawer = document.querySelector(".wf-palette-wrap");
    if (!drawer || !sim.wfLab.tree) return;
    const onlyRoot = !sim.wfLab.tree.children || sim.wfLab.tree.children.length === 0;
    const open = palettePinned ? drawer.classList.contains("is-open") : onlyRoot;
    drawer.classList.toggle("is-open", open);
    if (open) {
      drawer.classList.remove("is-collapsed");
      drawer.setAttribute("data-open", "1");
      const body = drawer.querySelector(".panel-body");
      if (body) body.hidden = false;
      if (window.AMRPanels && !window.AMRPanels.isOpen("wf-palette")) window.AMRPanels.setOpen("wf-palette", true, false);
    }
    const stage = document.getElementById("wf-visual-stage");
    if (stage) {
      const host = drawer.offsetParent || document.querySelector(".wf-workspace-grid") || stage;
      const hostBox = host.getBoundingClientRect();
      const stageBox = stage.getBoundingClientRect();
      drawer.style.position = "absolute";
      if (compactPicker()) {
        drawer.style.position = "fixed";
        drawer.style.left = "0px";
        drawer.style.right = "0px";
        drawer.style.width = "100%";
        const canvasTop = stageBox.top;
        const room = Math.round(viewportHeight() - canvasTop - 158);
        const pickerH = Math.max(140, Math.min(Math.round(viewportHeight() * 0.4), Math.max(140, room)));
        drawer.style.height = pickerH + "px";
        drawer.style.maxHeight = pickerH + "px";
        drawer.style.overflow = "auto";
        drawer.style.top = "auto";
        drawer.style.bottom = "0px";
        stage.classList.remove("drawer-open");
        stage.style.setProperty("--drawer-inset", "0px");
      } else {
        drawer.style.top = Math.round(stageBox.top - hostBox.top + (host.scrollTop || 0)) + "px";
        drawer.style.left = Math.round(stageBox.left - hostBox.left + (host.scrollLeft || 0)) + "px";
        drawer.style.height = Math.max(180, stageBox.height) + "px";
        drawer.style.bottom = "auto";
        drawer.style.right = "auto";
        drawer.style.width = "";
        stage.classList.toggle("drawer-open", open);
        if (open) {
          const inset = Math.ceil(drawer.getBoundingClientRect().width) + 12;
          stage.style.setProperty("--drawer-inset", inset + "px");
        } else {
          stage.style.setProperty("--drawer-inset", "0px");
        }
      }
    }
  }

  function closePaletteDrawer() {
    const drawer = document.querySelector(".wf-palette-wrap");
    if (!drawer) return;
    palettePinned = true;
    drawer.classList.remove("is-open");
    const stage = document.getElementById("wf-visual-stage");
    if (stage) {
      stage.classList.remove("drawer-open");
      stage.style.setProperty("--drawer-inset", "0px");
    }
    sizeCanvasToViewport();
  }

  function revealCanvasCards(nodeId) {
    const wrap = el.wfVisualWrap;
    const svg = el.wfVisualSvg;
    if (!wrap || !svg) return;
    const sheet = document.querySelector(".wf-palette-wrap");
    const sheetTop = sheet && sheet.classList.contains("is-open") ? sheet.getBoundingClientRect().top : viewportHeight();
    const want = nodeId || sim.wfLab.selectedNodeId;
    const node = want ? svg.querySelector('.vc-node[data-nid="' + want + '"] rect') : null;
    const card = node || svg.querySelector(".vc-node rect");
    if (!card) return;
    const box = card.getBoundingClientRect();
    const wrapBox = wrap.getBoundingClientRect();
    const visibleTop = Math.max(wrapBox.top, 0) + 8;
    const visibleBottom = Math.min(wrapBox.bottom, sheetTop, viewportHeight()) - 8;
    if (visibleBottom - visibleTop < 24) return;
    if (box.top >= visibleTop && box.bottom <= visibleBottom && box.left >= wrapBox.left && box.right <= wrapBox.right) return;
    wrap.scrollTop += box.top - visibleTop;
    wrap.scrollLeft += box.left - wrapBox.left - 12;
    syncCanvasGrid();
  }

  function scheduleCanvasReveal(nodeId) {
    window.setTimeout(() => revealCanvasCards(nodeId), 80);
    window.setTimeout(() => revealCanvasCards(nodeId), 220);
  }

  function viewportHeight() {
    if (window.visualViewport && window.visualViewport.height) return window.visualViewport.height;
    return window.innerHeight;
  }

  let canvasSizing = false;
  function sizeCanvasToViewport() {
    const wrap = el.wfVisualWrap;
    if (!wrap || wrap.hidden || canvasSizing) return;
    canvasSizing = true;
    const top = wrap.getBoundingClientRect().top;
    const vh = viewportHeight();
    const shortLayout = compactPicker() || shortViewport();
    let fitted;
    if (shortLayout) {
      const runRow = document.querySelector(".wf-debug-btns");
      const runH = runRow ? Math.round(runRow.getBoundingClientRect().height) : 0;
      fitted = Math.max(150, Math.round(vh - top - runH));
      wrap.style.minHeight = "0px";
    } else {
      const avail = Math.floor(vh - top - 8);
      fitted = Math.max(220, avail >= 220 ? avail : Math.max(160, avail));
      wrap.style.minHeight = Math.min(220, fitted) + "px";
    }
    wrap.style.height = fitted + "px";
    const overflow = top + fitted > vh + 1;
    document.body.classList.toggle("canvas-page-scroll", shortViewport() || overflow);
    canvasSizing = false;
  }

  function canvasViewportCheck() {
    const wrap = el.wfVisualWrap;
    const mini = document.getElementById("wf-minimap");
    if (!wrap || wrap.hidden) return [];
    const vh = viewportHeight();
    const errors = [];
    const canvasBottom = wrap.getBoundingClientRect().bottom;
    if (canvasBottom > vh + 2 && !document.body.classList.contains("canvas-page-scroll")) {
      errors.push("canvas bottom " + Math.round(canvasBottom) + " below viewport " + Math.round(vh));
    }
    if (mini && !mini.hidden) {
      const miniBottom = mini.getBoundingClientRect().bottom;
      if (miniBottom > vh + 2 && !document.body.classList.contains("canvas-page-scroll")) {
        errors.push("minimap bottom " + Math.round(miniBottom) + " below viewport " + Math.round(vh));
      }
    }
    return errors;
  }

  function syncBriefLine() {
    const line = document.getElementById("wf-brief-line");
    const panel = document.querySelector(".wf-lab-panel");
    if (!line || !panel) return;
    const Jobs = window.AMRJobs;
    const job = Jobs ? Jobs.jobById(sim.wfLab.labId) : null;
    const items = Jobs && sim.wfLab.runner ? Jobs.checklist(sim.wfLab.labId, sim.wfLab.runner.getBlackboard(), sim.wfLab.faultLatch) : [];
    const first = items[0] ? items[0].text + " " + items[0].value : "";
    line.textContent = (job ? "Job " + job.number + " · " + job.name : "Job") + (first ? " · " + first : "");
    line.hidden = !panel.classList.contains("brief-collapsed");
  }

  function applyFloorThumb() {
    const hero = document.getElementById("hero-workbench");
    if (!hero) return;
    let collapsed = false;
    try { collapsed = localStorage.getItem("amrsim.panel.floor") === "0"; } catch (_) {}
    hero.classList.toggle("floor-thumb", collapsed);
  }

  function treeLayoutOrient() {
    return window.innerWidth <= 900 ? "down" : "right";
  }

  let renderedSpiderLayout = null;
  let spiderGuardBusy = false;

  function guardRenderedSpider() {
    if (spiderGuardBusy || !TC || !TC.domWireHits || !el.wfVisualSvg) return;
    if ((sim.wfLab.treeLayout || "web") !== "web") return;
    spiderGuardBusy = true;
    const started = Date.now();
    let hits = TC.domWireHits(el.wfVisualSvg, 6);
    let tries = 0;
    while (hits.length && tries < 12 && Date.now() - started < 480) {
      tries += 1;
      const next = webSeed() + 1;
      safeStorageSet(webSeedKey(), String(next));
      safeStorageRemove(treePosKey());
      renderWfLab();
      hits = TC.domWireHits(el.wfVisualSvg, 6);
    }
    let nudges = 0;
    while (hits.length && nudges < 36) {
      nudges += 1;
      nudgeRenderedSpider(hits[0]);
      hits = TC.domWireHits(el.wfVisualSvg, 6);
    }
    spiderGuardBusy = false;
    spiderLayoutFresh = false;
  }

  function nudgeRenderedSpider(hit) {
    const layout = renderedSpiderLayout;
    if (!layout || !hit) return;
    const card = layout.byId[hit.cardId];
    const path = el.wfVisualSvg && el.wfVisualSvg.querySelector('.vc-wire[data-from="' + hit.fromId + '"][data-to="' + hit.toId + '"]');
    if (!card || !path) return;
    const length = path.getTotalLength();
    let nearest = path.getPointAtLength(0);
    let best = Infinity;
    for (let dist = 0; dist <= length; dist += 4) {
      const point = path.getPointAtLength(Math.min(dist, length));
      const dx = point.x - (card.x + card.w / 2);
      const dy = point.y - (card.y + card.h / 2);
      const score = dx * dx + dy * dy;
      if (score < best) {
        best = score;
        nearest = point;
      }
    }
    let dx = card.x + card.w / 2 - nearest.x;
    let dy = card.y + card.h / 2 - nearest.y;
    const span = Math.hypot(dx, dy) || 1;
    card.x += (dx / span) * 18;
    card.y += (dy / span) * 18;
    layout.nodes.forEach((other) => {
      if (other.id === card.id) return;
      const overlapX = card.x < other.x + other.w + 16 && card.x + card.w + 16 > other.x;
      const overlapY = card.y < other.y + other.h + 16 && card.y + card.h + 16 > other.y;
      if (overlapX && overlapY) {
        card.x = other.x + other.w + 18;
      }
    });
    const positions = readTreePos();
    layout.nodes.forEach((node) => {
      positions[node.id] = { x: node.x, y: node.y };
    });
    writeTreePos(positions);
    layout.nodes.forEach((node) => {
      const group = el.wfVisualSvg.querySelector('.vc-node[data-nid="' + node.id + '"]');
      if (group) group.setAttribute("transform", "translate(" + node.x.toFixed(1) + "," + node.y.toFixed(1) + ")");
    });
    el.wfVisualSvg.querySelectorAll(".vc-wire").forEach((wire) => {
      const from = layout.byId[wire.getAttribute("data-from")];
      const to = layout.byId[wire.getAttribute("data-to")];
      if (!from || !to) return;
      wire.setAttribute("d", TC.edgePath(from, to, wire.getAttribute("data-port") || "success", "web", layout.nodes, layout.edges, layout.orient, sim.wfLab.zoom || 1));
    });
    placeCanvas(layout);
  }

  let treeLayoutCache = null;
  let spiderLayoutFresh = false;
  let pinchActive = false;
  let pinchLayout = null;
  let pinchMid = null;
  let cancelCardGesture = null;
  const canvasPointers = new Map();
  function currentTreeLayout() {
    if (pinchActive && pinchLayout) return pinchLayout;
    if (!TC || !sim.wfLab.tree) return null;
    const opts = { orient: treeLayoutOrient(), catalog: WF.NODE_CATALOG, seed: webSeed(), viewW: el.wfVisualWrap ? el.wfVisualWrap.clientWidth : 720 };
    const key = [JSON.stringify(sim.wfLab.tree), JSON.stringify(sim.wfLab.collapsed || {}), JSON.stringify(readTreePos()), sim.wfLab.treeLayout || "web", opts.orient, opts.seed, opts.viewW].join("|");
    if (treeLayoutCache && treeLayoutCache.key === key) return treeLayoutCache.layout;
    const layout = TC.computeLayout(sim.wfLab.tree, sim.wfLab.collapsed, readTreePos(), sim.wfLab.treeLayout || "web", opts);
    treeLayoutCache = { key: key, layout: layout };
    spiderLayoutFresh = true;
    return layout;
  }

  let wrapScrollBound = false;

  function zoomFloor() {
    return 0.2;
  }

  function fitFloor() {
    return window.innerWidth <= 900 ? 0.5 : 0.6;
  }

  let spacePanHeld = false;
  window.addEventListener("keydown", (e) => {
    if (e.code !== "Space" || e.repeat) return;
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    spacePanHeld = true;
    if (el.wfVisualWrap) el.wfVisualWrap.classList.add("is-space-pan");
    e.preventDefault();
  });
  window.addEventListener("keyup", (e) => {
    if (e.code !== "Space") return;
    spacePanHeld = false;
    if (el.wfVisualWrap) el.wfVisualWrap.classList.remove("is-space-pan");
  });

  function syncCanvasGrid() {
    const wrap = el.wfVisualWrap;
    if (!wrap || !TC || !TC.gridPattern) return;
    const grid = TC.gridPattern(sim.wfLab.zoom || 1, wrap.scrollLeft, wrap.scrollTop);
    wrap.style.backgroundSize = grid.spacing + "px " + grid.spacing + "px";
    wrap.style.backgroundPosition = grid.offsetX + "px " + grid.offsetY + "px";
  }

  function canvasBounds(layout) {
    if (!layout || !el.wfVisualWrap || !TC || !TC.contentBounds) return null;
    return TC.contentBounds(layout, el.wfVisualWrap.clientWidth, el.wfVisualWrap.clientHeight, sim.wfLab.zoom || 1);
  }

  function placeCanvas(layout) {
    const wrap = el.wfVisualWrap;
    const sizer = document.getElementById("wf-canvas-sizer");
    const svg = el.wfVisualSvg;
    const bounds = canvasBounds(layout);
    if (!wrap || !sizer || !svg || !bounds) return bounds;
    sizer.style.width = bounds.width + "px";
    sizer.style.height = bounds.height + "px";
    svg.style.left = bounds.offsetX + "px";
    svg.style.top = bounds.offsetY + "px";
    syncCanvasGrid();
    return bounds;
  }

  function minimapInset() {
    if (window.innerWidth < 600 && !minimapOpen()) return { w: 0, h: 0 };
    return { w: 160, h: 108 };
  }

  function minimapOpen() {
    if (window.innerWidth >= 600) return true;
    try { return localStorage.getItem("amrsim.pref.minimap") === "1"; } catch (_) { return false; }
  }

  function canvasAvail() {
    return {
      w: Math.max(160, el.wfVisualWrap.clientWidth - 16),
      h: Math.max(160, el.wfVisualWrap.clientHeight - 16),
    };
  }

  function fitAllZoom(layout) {
    fitReadableZoom(layout);
    sim.wfLab.fitMode = "all";
    if (el.vcZoomLabel) el.vcZoomLabel.textContent = Math.round(sim.wfLab.zoom * 100) + "%";
  }

  function fitReadableZoom(layout) {
    if (!layout || !el.wfVisualWrap) return;
    const avail = canvasAvail();
    const phone = window.innerWidth <= 900;
    const inset = minimapInset();
    const policy = TC && TC.autoFitPolicy
      ? TC.autoFitPolicy(layout, avail.w, avail.h, phone, inset)
      : { zoom: Math.min(1, avail.w / Math.max(1, layout.width), avail.h / Math.max(1, layout.height)), fitAll: true, scrollLeft: 0, scrollTop: 0 };
    sim.wfLab.zoom = Number(Math.max(fitFloor(), Math.min(1, policy.zoom)).toFixed(2));
    sim.wfLab.userZoom = false;
    sim.wfLab.fitPending = false;
    sim.wfLab.fitMode = policy.fitAll ? "all" : "auto";
    sim.wfLab.pendingScroll = { left: policy.scrollLeft || 0, top: policy.scrollTop || 0 };
  }

  function panTreeIntoView(layout) {
    if (!layout || !el.wfVisualWrap || sim.wfLab.cardDrag) return;
    const zoom = sim.wfLab.zoom || 1;
    const bounds = placeCanvas(layout) || { offsetX: 0, offsetY: 0 };
    if (sim.wfLab.pendingScroll) {
      el.wfVisualWrap.scrollLeft = Math.max(0, sim.wfLab.pendingScroll.left + bounds.offsetX);
      el.wfVisualWrap.scrollTop = Math.max(0, sim.wfLab.pendingScroll.top + bounds.offsetY);
      sim.wfLab.pendingScroll = null;
    } else if (layout.nodes[0] && TC && TC.autoFitPolicy) {
      const avail = canvasAvail();
      const policy = TC.autoFitPolicy(layout, avail.w, avail.h, window.innerWidth <= 900, minimapInset());
      el.wfVisualWrap.scrollLeft = Math.max(0, (policy.scrollLeft || 0) + bounds.offsetX);
      el.wfVisualWrap.scrollTop = Math.max(0, (policy.scrollTop || 0) + bounds.offsetY);
    }
    syncCanvasGrid();
    updateCanvasChrome(layout);
  }

  function updateCanvasChrome(layout) {
    const wrap = el.wfVisualWrap;
    const stage = document.getElementById("wf-visual-stage");
    if (!wrap || !stage || !layout) return;
    const overflowX = wrap.scrollWidth - wrap.clientWidth > 2;
    const overflowY = wrap.scrollHeight - wrap.clientHeight > 2;
    const left = stage.querySelector(".wf-edge-fade-left");
    const right = stage.querySelector(".wf-edge-fade-right");
    const top = stage.querySelector(".wf-edge-fade-top");
    const bottom = stage.querySelector(".wf-edge-fade-bottom");
    const zoom = sim.wfLab.zoom || 1;
    const bounds = canvasBounds(layout) || { offsetX: 0, offsetY: 0 };
    function offCount(side) {
      return layout.nodes.filter((item) => {
        const leftPx = bounds.offsetX + item.x * zoom - wrap.scrollLeft;
        const topPx = bounds.offsetY + item.y * zoom - wrap.scrollTop;
        const rightPx = leftPx + item.w * zoom;
        const bottomPx = topPx + item.h * zoom;
        if (side === "left") return rightPx < 0;
        if (side === "right") return leftPx > wrap.clientWidth;
        if (side === "top") return bottomPx < 0;
        return topPx > wrap.clientHeight;
      }).length;
    }
    function paintFade(node, side, arrow) {
      if (!node) return;
      const count = offCount(side);
      node.hidden = count === 0;
      node.innerHTML = count ? '<span class="wf-fade-count">' + count + " more " + arrow + "</span>" : "";
    }
    paintFade(left, "left", "←");
    paintFade(right, "right", "→");
    paintFade(top, "top", "↑");
    paintFade(bottom, "bottom", "↓");
    const mini = document.getElementById("wf-minimap");
    const mapToggle = document.getElementById("wf-map-toggle");
    if (!mini) return;
    const overflow = overflowX || overflowY;
    const phoneMap = window.innerWidth < 600;
    if (phoneMap && overflow && layout.mode === "web") {
      try {
        if (localStorage.getItem("amrsim.pref.minimap") == null) localStorage.setItem("amrsim.pref.minimap", "1");
      } catch (_) {}
    }
    if (mapToggle) mapToggle.hidden = !(phoneMap && overflow);
    const show = overflow && (!phoneMap || minimapOpen());
    mini.hidden = !show;
    if (!show) return;
    const ctx = mini.getContext("2d");
    const mw = mini.width;
    const mh = mini.height;
    ctx.clearRect(0, 0, mw, mh);
    ctx.fillStyle = "#0b1220";
    ctx.fillRect(0, 0, mw, mh);
    const scale = Math.min((mw - 8) / Math.max(1, layout.width), (mh - 8) / Math.max(1, layout.height));
    layout.nodes.forEach((item) => {
      ctx.fillStyle = item.isRoot ? "#22d3ee" : "#64748b";
      ctx.fillRect(4 + item.x * scale, 4 + item.y * scale, Math.max(3, item.w * scale), Math.max(3, item.h * scale));
    });
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(
      4 + (wrap.scrollLeft / zoom) * scale,
      4 + (wrap.scrollTop / zoom) * scale,
      (wrap.clientWidth / zoom) * scale,
      (wrap.clientHeight / zoom) * scale
    );
    updateMinimapFade();
  }

  function updateMinimapFade() {
    const mini = document.getElementById("wf-minimap");
    const svg = el.wfVisualSvg;
    if (!mini || mini.hidden || !svg) return;
    const miniBox = mini.getBoundingClientRect();
    const hover = mini.matches(":hover");
    const hit = [...svg.querySelectorAll(".vc-node rect")].some((rect) => {
      const box = rect.getBoundingClientRect();
      return box.left < miniBox.right && box.right > miniBox.left && box.top < miniBox.bottom && box.bottom > miniBox.top;
    });
    mini.classList.toggle("is-faded", hover || hit);
  }

  function bindMinimap() {
    const mini = document.getElementById("wf-minimap");
    const wrap = el.wfVisualWrap;
    if (!mini || !wrap || mini.dataset.bound === "1") return;
    mini.dataset.bound = "1";
    function panFromEvent(e) {
      const layout = currentTreeLayout();
      if (!layout) return;
      const rect = mini.getBoundingClientRect();
      const scale = Math.min((mini.width - 8) / Math.max(1, layout.width), (mini.height - 8) / Math.max(1, layout.height));
      const x = ((e.clientX - rect.left) * (mini.width / rect.width) - 4) / scale;
      const y = ((e.clientY - rect.top) * (mini.height / rect.height) - 4) / scale;
      const zoom = sim.wfLab.zoom || 1;
      const bounds = canvasBounds(layout) || { offsetX: 0, offsetY: 0 };
      wrap.scrollLeft = Math.max(0, bounds.offsetX + x * zoom - wrap.clientWidth / 2);
      wrap.scrollTop = Math.max(0, bounds.offsetY + y * zoom - wrap.clientHeight / 2);
      sim.wfLab.userZoom = true;
      updateCanvasChrome(layout);
    }
    mini.addEventListener("pointerenter", () => mini.classList.add("is-faded"));
    mini.addEventListener("pointerleave", () => updateMinimapFade());
    const mapToggle = document.getElementById("wf-map-toggle");
    if (mapToggle && mapToggle.dataset.bound !== "1") {
      mapToggle.dataset.bound = "1";
      mapToggle.addEventListener("click", () => {
        const next = !minimapOpen();
        safeStorageSet("amrsim.pref.minimap", next ? "1" : "0");
        updateCanvasChrome(currentTreeLayout());
        if (!sim.wfLab.userZoom) {
          sim.wfLab.fitPending = true;
          sim.wfLab.fitMode = "auto";
          renderWfLab();
        }
      });
    }
    mini.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (mini._dragAbort) mini._dragAbort.abort();
      const ac = new AbortController();
      mini._dragAbort = ac;
      mini._dragListeners = 1;
      try { mini.setPointerCapture(e.pointerId); } catch (_) {}
      panFromEvent(e);
      const endDrag = () => {
        if (ac.signal.aborted) return;
        ac.abort();
        mini._dragListeners = 0;
        if (mini._dragAbort === ac) mini._dragAbort = null;
        try { mini.releasePointerCapture(e.pointerId); } catch (_) {}
      };
      mini.addEventListener("pointermove", (ev) => panFromEvent(ev), { signal: ac.signal });
      mini.addEventListener("pointerup", endDrag, { signal: ac.signal });
      mini.addEventListener("pointercancel", endDrag, { signal: ac.signal });
      mini.addEventListener("lostpointercapture", endDrag, { signal: ac.signal });
      const onEsc = (ev) => {
        if (ev.key === "Escape") endDrag();
      };
      window.addEventListener("keydown", onEsc, { signal: ac.signal });
    });
  }

  function readTreePos() {
    try {
      return JSON.parse(localStorage.getItem(treePosKey()) || "{}") || {};
    } catch (_) {
      return {};
    }
  }

  function safeStorageSet(key, value) {
    try { localStorage.setItem(key, value); } catch (_) {}
  }

  function safeStorageRemove(key) {
    try { localStorage.removeItem(key); } catch (_) {}
  }

  function writeTreePos(map) {
    safeStorageSet(treePosKey(), JSON.stringify(map || {}));
  }

  function fitWebCanvas() {
    fitReadableZoom(currentTreeLayout());
  }

  function bindWebCanvas(layout) {
    const svg = el.wfVisualSvg;
    const wrap = el.wfVisualWrap;
    if (!svg || !wrap) return;
    const positions = readTreePos();

    function nodeItem(id) {
      return (layout.nodes || []).find((n) => n.id === id);
    }

    function redrawEdges() {
      svg.querySelectorAll(".vc-wire").forEach((path) => {
        const from = nodeItem(path.getAttribute("data-from"));
        const to = nodeItem(path.getAttribute("data-to"));
        if (!from || !to) return;
        path.setAttribute("d", TC.edgePath(from, to, path.getAttribute("data-port") || "success", sim.wfLab.treeLayout || "web", layout.nodes, layout.edges, layout.orient, sim.wfLab.zoom || 1));
      });
    }

    svg.querySelectorAll(".vc-node").forEach((g) => {
      g.addEventListener("pointerdown", (e) => {
        if (e.button != null && e.button !== 0) return;
        if (spacePanHeld) return;
        const nid = g.getAttribute("data-nid");
        const item = nodeItem(nid);
        if (!item) return;
        const startX = e.clientX;
        const startY = e.clientY;
        const startScrollLeft = wrap.scrollLeft;
        const startScrollTop = wrap.scrollTop;
        const origX = item.x;
        const origY = item.y;
        const origPos = layout.nodes.map((node) => ({ id: node.id, x: node.x, y: node.y }));
        let moved = false;
        let armed = e.pointerType !== "touch";
        let holdTimer = 0;
        e.preventDefault();
        if (canvasPointers.size >= 1 || pinchActive) {
          if (typeof cancelCardGesture === "function") cancelCardGesture();
          return;
        }
        sim.wfLab.cardDrag = true;
        try { g.setPointerCapture(e.pointerId); } catch (_) {}
        if (!armed) holdTimer = window.setTimeout(() => { armed = true; }, 280);
        cancelCardGesture = () => {
          window.clearTimeout(holdTimer);
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          clearDropHighlight();
          origPos.forEach((saved) => {
            const node = layout.byId[saved.id];
            if (!node) return;
            node.x = saved.x;
            node.y = saved.y;
          });
          layout.nodes.forEach((nodeItemLive) => {
            const live = svg.querySelector('.vc-node[data-nid="' + nodeItemLive.id + '"]');
            if (live) live.setAttribute("transform", "translate(" + nodeItemLive.x.toFixed(1) + "," + nodeItemLive.y.toFixed(1) + ")");
          });
          redrawEdges();
          try { g.releasePointerCapture(e.pointerId); } catch (_) {}
          sim.wfLab.cardDrag = false;
          cancelCardGesture = null;
        };
        const onMove = (ev) => {
          if (!armed) return;
          const box = wrap.getBoundingClientRect();
          const edge = 36;
          if (ev.clientX > box.right - edge) wrap.scrollLeft += 18;
          else if (ev.clientX < box.left + edge) wrap.scrollLeft -= 18;
          if (ev.clientY > box.bottom - edge) wrap.scrollTop += 18;
          else if (ev.clientY < box.top + edge) wrap.scrollTop -= 18;
          const dx = (ev.clientX - startX + (wrap.scrollLeft - startScrollLeft)) / (sim.wfLab.zoom || 1);
          const dy = (ev.clientY - startY + (wrap.scrollTop - startScrollTop)) / (sim.wfLab.zoom || 1);
          if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
          if (!moved) return;
          item.x = Math.max(8, origX + dx);
          item.y = Math.max(8, origY + dy);
          if ((sim.wfLab.treeLayout || "web") === "web" && TC.settleWeb) {
            const pinned = {};
            pinned[nid] = true;
            TC.settleWeb(layout.nodes, layout.edges, pinned, 6);
          }
          layout.nodes.forEach((nodeItemLive) => {
            const live = svg.querySelector('.vc-node[data-nid="' + nodeItemLive.id + '"]');
            if (live) live.setAttribute("transform", "translate(" + nodeItemLive.x.toFixed(1) + "," + nodeItemLive.y.toFixed(1) + ")");
          });
          redrawEdges();
          highlightDropTarget(nid, ev.clientX, ev.clientY);
        };
        const onUp = (ev) => {
          window.clearTimeout(holdTimer);
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          clearDropHighlight();
          if (moved) {
            if ((sim.wfLab.treeLayout || "web") === "web" && TC.settleWeb) {
              const pinned = {};
              pinned[nid] = true;
              TC.settleWeb(layout.nodes, layout.edges, pinned, 36);
              layout.nodes.forEach((nodeItemLive) => {
                positions[nodeItemLive.id] = { x: nodeItemLive.x, y: nodeItemLive.y };
              });
            } else {
              positions[nid] = { x: item.x, y: item.y };
            }
            const targetId = hitTestDropTarget(ev.clientX, ev.clientY, nid);
            const cycle = targetId && reparentBlockReason(nid, targetId) === "Can't move a card into its own subtree.";
            if (cycle) {
              item.x = origX;
              item.y = origY;
              showToast("Can't move a card into its own subtree.");
              renderWfLab();
              sim.wfLab.cardDrag = false;
              return;
            }
            writeTreePos(positions);
            if (targetId) {
              dropOnNode(targetId, { getData: (k) => (k === "text/wf-node" ? nid : "") });
            }
            sim.wfLab.cardDrag = false;
            return;
          }
          if (ev.target.classList && ev.target.classList.contains("vc-expand")) {
            sim.wfLab.collapsed[nid] = !sim.wfLab.collapsed[nid];
            renderWfLab();
            sim.wfLab.cardDrag = false;
            return;
          }
          if (ev.target.closest && ev.target.closest(".vc-bug")) {
            const node = WF.findNode(sim.wfLab.tree, nid);
            if (node && !(WF.NODE_CATALOG[node.type] && WF.NODE_CATALOG[node.type].isControl)) {
              node.breakpoint = !node.breakpoint;
              renderWfLab();
            }
            sim.wfLab.cardDrag = false;
            return;
          }
          selectAndExpand(nid);
          sim.wfLab.cardDrag = false;
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
      });
      g.addEventListener("dragover", (e) => {
        e.preventDefault();
        g.classList.add("drop-target");
      });
      g.addEventListener("dragleave", () => g.classList.remove("drop-target"));
      g.addEventListener("drop", (e) => {
        e.preventDefault();
        g.classList.remove("drop-target");
        dropOnNode(g.getAttribute("data-nid"), e.dataTransfer);
      });
    });

    let pan = null;
    wrap.onpointerdown = (e) => {
      canvasPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (canvasPointers.size >= 2) {
        if (typeof cancelCardGesture === "function") cancelCardGesture();
        pan = null;
        const pts = [...canvasPointers.values()];
        wrap._pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        beginPinch((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
        try { wrap.releasePointerCapture(e.pointerId); } catch (_) {}
        return;
      }
      const onCard = e.target.closest && e.target.closest(".vc-node");
      if (onCard && !spacePanHeld) return;
      if (e.pointerType === "touch" && onCard && !spacePanHeld) return;
      pan = { x: e.clientX, y: e.clientY, left: wrap.scrollLeft, top: wrap.scrollTop, id: e.pointerId };
      if (e.pointerType !== "touch") wrap.setPointerCapture(e.pointerId);
    };
    wrap.onpointermove = (e) => {
      if (canvasPointers.has(e.pointerId)) canvasPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (canvasPointers.size >= 2) {
        pan = null;
        const pts = [...canvasPointers.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (!wrap._pinchDist) wrap._pinchDist = dist;
        const ratio = dist / wrap._pinchDist;
        if (Math.abs(ratio - 1) > 0.02) {
          wrap._pinchDist = dist;
          pinchZoomAt(Math.max(zoomFloor(), Math.min(1.6, Number((sim.wfLab.zoom * ratio).toFixed(2)))), (pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
        }
        return;
      }
      if (!pan || (pan.id != null && e.pointerId !== pan.id)) return;
      wrap.scrollLeft = pan.left - (e.clientX - pan.x);
      wrap.scrollTop = pan.top - (e.clientY - pan.y);
      if (Math.abs(e.clientX - pan.x) + Math.abs(e.clientY - pan.y) > 4) sim.wfLab.userZoom = true;
      syncCanvasGrid();
    };
    const endCanvasPointer = (e) => {
      canvasPointers.delete(e.pointerId);
      if (canvasPointers.size < 2) {
        wrap._pinchDist = 0;
        endPinch();
      }
      if (!pan || pan.id === e.pointerId) pan = null;
    };
    wrap.onpointerup = endCanvasPointer;
    wrap.onpointercancel = endCanvasPointer;

    wrap.onwheel = (e) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const next = sim.wfLab.zoom + (e.deltaY < 0 ? 0.08 : -0.08);
        zoomCanvasAt(Math.max(zoomFloor(), Math.min(1.6, Number(next.toFixed(2)))), e.clientX, e.clientY);
        return;
      }
      const sideways = e.shiftKey ? (e.deltaY || e.deltaX) : e.deltaX;
      const vertical = e.shiftKey ? 0 : e.deltaY;
      wrap.scrollLeft += sideways;
      wrap.scrollTop += vertical;
      sim.wfLab.userZoom = true;
      syncCanvasGrid();
      updateCanvasChrome(currentTreeLayout());
    };

    wrap.ontouchstart = null;
    bindCanvasPinch(svg, wrap);
  }

  function bindCanvasPinch(svg, wrap) {
    if (!svg || svg.dataset.pinchBound === "1") return;
    svg.dataset.pinchBound = "1";
    const pointers = new Map();
    svg.addEventListener("pointerdown", (e) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    svg.addEventListener("pointermove", (e) => {
      if (!pointers.has(e.pointerId) || pointers.size < 2) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    svg.addEventListener("pointerup", (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) {
        wrap._pinchDist = 0;
        endPinch();
      }
    });
    svg.addEventListener("pointercancel", (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) {
        wrap._pinchDist = 0;
        endPinch();
      }
    });
    let gestureScale = 1;
    wrap.addEventListener("gesturestart", (e) => {
      e.preventDefault();
      gestureScale = e.scale || 1;
    });
    wrap.addEventListener("gesturechange", (e) => {
      e.preventDefault();
      const next = (e.scale || 1) / (gestureScale || 1);
      gestureScale = e.scale || 1;
      pinchZoomAt(Math.max(zoomFloor(), Math.min(1.6, Number((sim.wfLab.zoom * next).toFixed(2)))), e.clientX || 0, e.clientY || 0);
    });
    wrap.addEventListener("touchstart", (e) => {
      if (!e.touches || e.touches.length < 2) return;
      const a = e.touches[0];
      const b = e.touches[1];
      wrap._touchDist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      beginPinch((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
    }, { passive: true });
    wrap.addEventListener("touchend", (e) => {
      if (!e.touches || e.touches.length < 2) endPinch();
    });
    wrap.addEventListener("touchcancel", () => endPinch());
    wrap.addEventListener("touchmove", (e) => {
      if (!e.touches || e.touches.length < 2 || !wrap._touchDist) return;
      e.preventDefault();
      const a = e.touches[0];
      const b = e.touches[1];
      const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const ratio = dist / wrap._touchDist;
      if (Math.abs(ratio - 1) > 0.02) {
        wrap._touchDist = dist;
        pinchZoomAt(Math.max(zoomFloor(), Math.min(1.6, Number((sim.wfLab.zoom * ratio).toFixed(2)))), (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
      }
    }, { passive: false });
  }

  function dropOnNode(targetId, dataTransfer) {
    const type = dataTransfer.getData("text/wf-type");
    const movingId = dataTransfer.getData("text/wf-node");
    const target = WF.findNode(sim.wfLab.tree, targetId);
    if (!target) return;
    if (type) {
      const parentId = WF.NODE_CATALOG[target.type] && WF.NODE_CATALOG[target.type].isControl
        ? target.id
        : (WF.findParent(sim.wfLab.tree, target.id) || { parent: sim.wfLab.tree }).parent.id;
      addPaletteNode(type, parentId);
      return;
    }
    if (movingId) reparentOnto(movingId, targetId);
  }

  function subtreeIds(node, out) {
    if (!node) return out;
    out.add(node.id);
    (node.children || []).forEach((child) => subtreeIds(child, out));
    return out;
  }

  function reparentBlockReason(movingId, targetId) {
    if (!movingId || !targetId || movingId === targetId) return "Drop onto a different card.";
    if (movingId === sim.wfLab.tree.id) return "The root card stays where it is.";
    const moving = WF.findNode(sim.wfLab.tree, movingId);
    if (moving && WF.findNode(moving, targetId) && movingId !== targetId) return "Can't move a card into its own subtree.";
    const target = WF.findNode(sim.wfLab.tree, targetId);
    const def = target && WF.NODE_CATALOG[target.type];
    if (!target || !def || !def.isControl) return "Drop onto a composite card such as OR or SEQUENCE.";
    return "";
  }

  function reparentOnto(movingId, targetId) {
    const reason = reparentBlockReason(movingId, targetId);
    if (reason) {
      showToast(reason);
      return false;
    }
    if (!WF.reparentNode(sim.wfLab.tree, movingId, targetId)) {
      showToast("That card can't move there.");
      return false;
    }
    const positions = readTreePos();
    const moved = WF.findNode(sim.wfLab.tree, movingId);
    subtreeIds(moved, new Set()).forEach((id) => { delete positions[id]; });
    writeTreePos(positions);
    sim.wfLab.selectedNodeId = movingId;
    sim.wfLab.selectedParentId = targetId;
    resetWfRunner();
    showToast("Moved node");
    return true;
  }

  function clearDropHighlight() {
    document.querySelectorAll(".drop-target, .drop-invalid").forEach((node) => {
      node.classList.remove("drop-target");
      node.classList.remove("drop-invalid");
    });
  }

  function hitTestDropTarget(clientX, clientY, movingId) {
    const stack = document.elementsFromPoint ? document.elementsFromPoint(clientX, clientY) : [];
    for (let i = 0; i < stack.length; i++) {
      const nodeEl = stack[i].closest ? stack[i].closest(".vc-node") : null;
      if (!nodeEl) continue;
      const id = nodeEl.getAttribute("data-nid");
      if (!id || id === movingId) continue;
      return id;
    }
    const layout = currentTreeLayout();
    const svg = el.wfVisualSvg;
    if (!layout || !svg) return null;
    const box = svg.getBoundingClientRect();
    const zoom = sim.wfLab.zoom || 1;
    const x = (clientX - box.left) / zoom;
    const y = (clientY - box.top) / zoom;
    for (let i = layout.nodes.length - 1; i >= 0; i--) {
      const item = layout.nodes[i];
      if (item.id === movingId) continue;
      if (x >= item.x && x <= item.x + item.w && y >= item.y && y <= item.y + item.h) return item.id;
    }
    return null;
  }

  function highlightDropTarget(movingId, clientX, clientY) {
    clearDropHighlight();
    const targetId = hitTestDropTarget(clientX, clientY, movingId);
    if (!targetId) return;
    const live = el.wfVisualSvg && el.wfVisualSvg.querySelector('.vc-node[data-nid="' + targetId + '"]');
    if (!live) return;
    const reason = reparentBlockReason(movingId, targetId);
    if (reason === "Can't move a card into its own subtree.") live.classList.add("drop-invalid");
    else if (!reason) live.classList.add("drop-target");
  }

  function renderBtNodeHtml(node, depth, statuses, messages, isRoot) {
    const def = WF.NODE_CATALOG[node.type] || { icon: "•", label: node.type, desc: "", isControl: false };
    const st = statuses[node.id] || "IDLE";
    const isTargetParent = def.isControl && sim.wfLab.selectedParentId === node.id;
    const indentPx = depth * 18;

    let paramHtml = "";
    if (node.type === "MOVE_TO") {
      paramHtml =
        '<select class="bt-param-select" data-nid="' + node.id + '" data-pkey="station" aria-label="Target Station">' +
        WF.STATIONS.map((s) => '<option value="' + s + '"' + (node.params.station === s ? " selected" : "") + '>' + s + '</option>').join("") +
        '</select>';
    } else if (node.type === "CHECK_PART_VAR") {
      paramHtml =
        '<select class="bt-param-select" data-nid="' + node.id + '" data-pkey="check" aria-label="Part Variable Check">' +
        partCheckOptionsHtml(node.params.check) +
        '</select>';
    } else if (node.type === "RETRY") {
      paramHtml =
        '<select class="bt-param-select" data-nid="' + node.id + '" data-pkey="attempts" aria-label="Retry Attempts">' +
        [1, 2, 3, 4].map((n) => '<option value="' + n + '"' + (Number(node.params.attempts) === n ? " selected" : "") + '>' + n + 'x</option>').join("") +
        '</select>';
    }

    const rowCls =
      "bt-row" +
      (def.isControl ? " is-control" : "") +
      (isTargetParent ? " is-target-parent" : "") +
      (st !== "IDLE" ? " st-" + st : "");

    let html =
      '<div class="bt-node-wrap" style="margin-left:' + indentPx + 'px;">' +
        '<div class="' + rowCls + '" data-nid="' + node.id + '" data-isctrl="' + (def.isControl ? "1" : "0") + '" title="' + def.desc + '">' +
          '<div class="bt-left">' +
            (!def.isControl
              ? '<button type="button" class="bt-bp-btn ' + (node.breakpoint ? "active" : "") + '" data-bp="' + node.id + '" title="Toggle Breakpoint">●</button>'
              : "") +
            '<span class="bt-type-badge">' + def.icon + ' ' + def.label + (isRoot ? " (Root)" : "") + '</span>' +
            paramHtml +
            '<span class="bt-status-pill ' + st + '">' + st + '</span>' +
          '</div>' +
          '<div class="bt-actions">' +
            (!isRoot
              ? '<button type="button" class="bt-act-btn" data-act="up" data-nid="' + node.id + '" title="Move Up">↑</button>' +
                '<button type="button" class="bt-act-btn" data-act="down" data-nid="' + node.id + '" title="Move Down">↓</button>' +
                '<button type="button" class="bt-act-btn del" data-act="del" data-nid="' + node.id + '" title="Delete Node">✕</button>'
              : "") +
          '</div>' +
        '</div>' +
        (st === "FAILURE" && messages[node.id]
          ? '<div class="bt-fail-callout">' + messages[node.id] + '</div>'
          : "") +
      '</div>';

    if (Array.isArray(node.children)) {
      if (node.children.length === 0) {
        html += '<div class="small-muted" style="margin-left:' + (indentPx + 22) + 'px;padding:4px 0;">Empty — tap any node in the palette below to add children here!</div>';
      } else {
        for (const ch of node.children) {
          html += renderBtNodeHtml(ch, depth + 1, statuses, messages, false);
        }
      }
    }
    return html;
  }

  function renderNodeExpand() {
    if (!el.wfNodeExpand) return;
    const node = sim.wfLab.expandedId && WF ? WF.findNode(sim.wfLab.tree, sim.wfLab.expandedId) : null;
    if (!node) {
      el.wfNodeExpand.hidden = true;
      el.wfNodeExpand.innerHTML = "";
      return;
    }
    const def = WF.NODE_CATALOG[node.type] || { label: node.type, desc: "" };
    const kids = Array.isArray(node.children) ? node.children.length : 0;
    el.wfNodeExpand.hidden = false;
    el.wfNodeExpand.innerHTML =
      "<strong>" + (def.label || node.type) + "</strong>" +
      "<p>" + (def.desc || "") + "</p>" +
      (def.isControl
        ? "<p>Children: " + kids + ". Drop a palette node here to add it. IF uses child 1 as the question, child 2 as yes, and child 3 as no.</p>"
        : "<p>This is a step. Drop it onto an AND, OR, IF, or SEQUENCE node to place it.</p>") +
      '<button type="button" class="btn btn-ghost btn-sm" data-wf-collapse="' + node.id + '">Collapse children</button>';
    const collapseBtn = el.wfNodeExpand.querySelector("[data-wf-collapse]");
    if (collapseBtn) {
      collapseBtn.addEventListener("click", () => {
        sim.wfLab.collapsed[node.id] = !sim.wfLab.collapsed[node.id];
        renderWfLab();
      });
    }
  }

  function renderWfLab() {
    if (!WF || !sim.wfLab.tree || !sim.wfLab.runner) return;

    // 1. Lab Tabs & Progress Indicator (v10.0: 8 Labs)
    const Jobs = window.AMRJobs;
    if (el.wfLabProgress && Jobs) {
      const doneLabs = Jobs.JOBS.filter((job) => Boolean(sim.wfLab.completedLabs[job.id])).length;
      el.wfLabProgress.textContent = doneLabs + " / " + Jobs.JOBS.length + " Jobs";
      el.wfLabProgress.className = "sync-chip " + (doneLabs === Jobs.JOBS.length ? "chip-ok" : doneLabs > 0 ? "chip-warn" : "chip-neutral");
    }

    const runner = sim.wfLab.runner;
    const status = runner.getStatus();
    const goals = runner.getGoals();
    if (el.wfPassBanner) el.wfPassBanner.hidden = !goals.passed;
    const faultBanner = document.getElementById("wf-fault-banner");
    const resetFaultBtn = document.getElementById("btn-wf-reset-fault");
    if (faultBanner) {
      faultBanner.hidden = !sim.wfLab.faultLatch;
      if (sim.wfLab.faultLatch) {
        faultBanner.innerHTML = "<strong>" + sim.wfLab.faultLatch.code + "</strong> — " + sim.wfLab.faultLatch.text +
          "<div>Change the tree, then press Reset Fault and Run Tree.</div>";
      }
    }
    renderJobChecklist();
    const faulted = sim.robots.find((bot) => bot.id === "T3L2-07");
    if (faulted) faulted.fault = sim.wfLab.faultLatch ? sim.wfLab.faultLatch.code : null;
    renderRobotsSvg();
    if (!sim.wfLab.faultLatch) renderAndon();
    if (resetFaultBtn) resetFaultBtn.hidden = !sim.wfLab.faultLatch;
    if (sim.wfLab.faultLatch && el.stackLightPill) {
      el.stackLightPill.className = "stack-light-pill state-red";
      el.stackLightText.textContent = sim.wfLab.faultLatch.code;
    }

    if (el.btnWfJog) el.btnWfJog.hidden = true;
    renderNodeExpand();
    if (sim.wfLab.faultLatch) {
      el.wfRunStatus.textContent = "FAULTED";
      el.wfRunStatus.className = "sync-chip chip-error";
    } else {
      el.wfRunStatus.textContent = status;
      el.wfRunStatus.className = "sync-chip " + (status === "SUCCESS" ? "chip-ok" : status === "FAILURE" ? "chip-error" : status === "RUNNING" || status === "PAUSED_BP" ? "chip-warn" : "chip-neutral");
    }
    const simTab = document.getElementById("btn-open-wf-lab");
    if (simTab) simTab.classList.toggle("has-fault", Boolean(sim.wfLab.faultLatch));
    renderKpis();

    // 3. Target Parent Label
    const parentNode = WF.findNode(sim.wfLab.tree, sim.wfLab.selectedParentId) || sim.wfLab.tree;
    sim.wfLab.selectedParentId = parentNode.id;
    el.wfParentLabel.textContent = "Adding into: " + parentNode.type + (parentNode.id === sim.wfLab.tree.id ? " (Root)" : "");

    // 4. Visual Tree vs List View (100% synced to sim.wfLab.tree)
    const isVisual = sim.wfLab.viewMode === "visual";
    const isPython = sim.wfLab.viewMode === "python";
    el.btnWfViewVisual.classList.toggle("active", isVisual);
    el.btnWfViewList.classList.toggle("active", sim.wfLab.viewMode === "list");
    if (el.btnWfViewPython) el.btnWfViewPython.classList.toggle("active", isPython);
    el.wfVisualWrap.hidden = !isVisual;
    const treeKids = sim.wfLab.tree && Array.isArray(sim.wfLab.tree.children) ? sim.wfLab.tree.children.length : 0;
    el.wfVisualWrap.classList.toggle("is-empty", treeKids === 0);
    el.wfZoomControls.hidden = !isVisual;
    if (el.wfLayoutSwitch) el.wfLayoutSwitch.hidden = !isVisual;
    if (el.wfLayoutSelectWrap) el.wfLayoutSelectWrap.hidden = !isVisual;
    const layoutMode = sim.wfLab.treeLayout || "web";
    if (el.wfLayoutSwitch) {
      el.wfLayoutSwitch.querySelectorAll(".wf-layout-btn").forEach((btn) => {
        const on = btn.getAttribute("data-layout") === layoutMode;
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }
    if (el.wfLayoutSelect) el.wfLayoutSelect.value = layoutMode;
    el.wfSelectedBar.hidden = !isVisual;
    el.wfTreeView.hidden = sim.wfLab.viewMode !== "list";
    if (el.wfPythonView) el.wfPythonView.hidden = !isPython;
    if (isPython && el.wfPythonCode && window.AMRTreePython) {
      el.wfPythonCode.textContent = window.AMRTreePython.render(sim.wfLab.tree, runner.getBlackboard());
    }

    const statuses = runner.getNodeStatus();
    const messages = runner.getNodeMessages();

    if (isVisual && TC && el.wfVisualSvg) {
      const selNode = WF.findNode(sim.wfLab.tree, sim.wfLab.selectedNodeId) || sim.wfLab.tree;
      sim.wfLab.selectedNodeId = selNode.id;

      sizeCanvasToViewport();
      syncPaletteDrawer();
      if (sim.wfLab.fitPending && !sim.wfLab.userZoom) fitWebCanvas();
      const layout = currentTreeLayout();
      if (!sim.wfLab.userZoom && sim.wfLab.fitMode !== "all" && el.wfVisualWrap) {
        const avail = canvasAvail();
        const policy = TC.autoFitPolicy
          ? TC.autoFitPolicy(layout, avail.w, avail.h, window.innerWidth <= 900, minimapInset())
          : { zoom: Math.min(1, avail.w / Math.max(1, layout.width), avail.h / Math.max(1, layout.height)) };
        const nextZoom = Number(Math.max(fitFloor(), Math.min(1, policy.zoom)).toFixed(2));
        if (nextZoom !== sim.wfLab.zoom) {
          sim.wfLab.zoom = nextZoom;
          sim.wfLab.fitPending = true;
        }
      }
      placeCanvas(layout);
      renderedSpiderLayout = layout;
      TC.renderSvg(el.wfVisualSvg, layout, {
        statuses: statuses,
        messages: messages,
        activeNodeId: runner.getActiveNodeId(),
        selectedNodeId: sim.wfLab.selectedNodeId,
        selectedParentId: sim.wfLab.selectedParentId,
        catalog: WF.NODE_CATALOG,
        zoom: sim.wfLab.zoom,
        collapsed: sim.wfLab.collapsed,
        layoutMode: sim.wfLab.treeLayout || "web",
      });
      el.vcZoomLabel.textContent = Math.round(sim.wfLab.zoom * 100) + "%";

      bindWebCanvas(layout);
      bindMinimap();
      sizeCanvasToViewport();
      sizeCanvasToViewport();
      syncPaletteDrawer();
      syncBriefLine();
      requestAnimationFrame(() => syncPaletteDrawer());
      if (!wrapScrollBound) {
        wrapScrollBound = true;
        el.wfVisualWrap.addEventListener("scroll", () => {
          syncCanvasGrid();
          updateCanvasChrome(currentTreeLayout());
        });
      }
      if (!sim.wfLab.userZoom && el.wfVisualWrap && !sim.wfLab.refitQueued) {
        sim.wfLab.refitQueued = true;
        requestAnimationFrame(() => {
          sim.wfLab.refitQueued = false;
          if (sim.wfLab.userZoom || sim.wfLab.cardDrag || sim.wfLab.fitMode === "all" || !el.wfVisualWrap) return;
          const fitted = currentTreeLayout();
          const avail = canvasAvail();
          const policy = TC.autoFitPolicy
            ? TC.autoFitPolicy(fitted, avail.w, avail.h, window.innerWidth <= 900, minimapInset())
            : { zoom: Math.min(1, avail.w / Math.max(1, fitted.width), avail.h / Math.max(1, fitted.height)) };
          const nextZoom = Number(Math.max(fitFloor(), Math.min(1, policy.zoom)).toFixed(2));
          if (nextZoom !== sim.wfLab.zoom) {
            sim.wfLab.zoom = nextZoom;
            renderWfLab();
          } else {
            panTreeIntoView(fitted);
          }
        });
      }
      if (!sim.wfLab.userZoom && layout.nodes[0] && el.wfVisualWrap) {
        panTreeIntoView(layout);
      }
      if (spiderLayoutFresh) {
        spiderLayoutFresh = false;
        guardRenderedSpider();
      }

      // Failure callout banner under visual canvas
      const failedEntry = Object.keys(statuses).find((id) => statuses[id] === "FAILURE" && messages[id]);
      if (failedEntry) {
        el.wfVisualFailBanner.hidden = false;
        el.wfVisualFailBanner.textContent = messages[failedEntry];
      } else {
        el.wfVisualFailBanner.hidden = true;
      }

      // Selected Node Inspector Bar
      const def = WF.NODE_CATALOG[selNode.type] || { icon: "•", label: selNode.type, isControl: false, reads: "—", writes: "—" };
      const isRoot = selNode.id === sim.wfLab.tree.id;
      el.wfSelTitle.textContent = def.icon + " " + def.label + (isRoot ? " (Root)" : "");
      el.wfSelRw.textContent = "Reads: " + (def.reads || "—") + " · Writes: " + (def.writes || "—");

      if (selNode.type === "MOVE_TO") {
        el.wfSelParam.hidden = false;
        el.wfSelParam.dataset.pkey = "station";
        el.wfSelParam.innerHTML = WF.STATIONS.map((s) => '<option value="' + s + '"' + (selNode.params.station === s ? " selected" : "") + '>' + s + '</option>').join("");
      } else if (selNode.type === "CHECK_PART_VAR") {
        el.wfSelParam.hidden = false;
        el.wfSelParam.dataset.pkey = "check";
        el.wfSelParam.innerHTML = partCheckOptionsHtml(selNode.params.check);
      } else if (selNode.type === "RETRY") {
        el.wfSelParam.hidden = false;
        el.wfSelParam.dataset.pkey = "attempts";
        el.wfSelParam.innerHTML = [1, 2, 3, 4].map((n) => '<option value="' + n + '"' + (Number(selNode.params.attempts) === n ? " selected" : "") + '>' + n + 'x</option>').join("");
      } else {
        el.wfSelParam.hidden = true;
        el.wfSelParam.innerHTML = "";
      }

      el.btnSelLeft.disabled = isRoot;
      el.btnSelRight.disabled = isRoot;
      el.btnSelDel.disabled = isRoot;
      el.btnSelBp.disabled = Boolean(def.isControl);
      el.btnSelBp.classList.toggle("active", Boolean(selNode.breakpoint));
      const moveSel = document.getElementById("wf-sel-move");
      if (moveSel) {
        const parents = [];
        function collectParents(node) {
          if (!node) return;
          const nodeDef = WF.NODE_CATALOG[node.type];
          if (nodeDef && nodeDef.isControl && !reparentBlockReason(selNode.id, node.id)) parents.push(node);
          (node.children || []).forEach(collectParents);
        }
        if (!isRoot) collectParents(sim.wfLab.tree);
        moveSel.hidden = parents.length === 0;
        moveSel.innerHTML = '<option value="">Move to…</option>' + parents.map((node) => {
          const nodeDef = WF.NODE_CATALOG[node.type] || {};
          return '<option value="' + node.id + '">' + (nodeDef.label || node.type) + "</option>";
        }).join("");
      }
    } else {
      el.wfVisualFailBanner.hidden = true;
    }

    // List View (always synced when open)
    el.wfTreeView.innerHTML = renderBtNodeHtml(sim.wfLab.tree, 0, statuses, messages, true);

    el.wfTreeView.querySelectorAll(".bt-row").forEach((row) => {
      row.draggable = row.dataset.nid !== sim.wfLab.tree.id;
      row.addEventListener("click", (e) => {
        if (e.target.closest("button, select")) return;
        selectAndExpand(row.dataset.nid);
      });
      row.addEventListener("dragstart", (e) => {
        if (!row.draggable) return;
        sim.wfLab.listDragId = row.dataset.nid;
        e.dataTransfer.setData("text/wf-node", row.dataset.nid);
        e.dataTransfer.effectAllowed = "move";
      });
      row.addEventListener("dragend", () => {
        sim.wfLab.listDragId = null;
        clearDropHighlight();
      });
      row.addEventListener("dragover", (e) => {
        e.preventDefault();
        const movingId = sim.wfLab.listDragId;
        clearDropHighlight();
        if (movingId && !reparentBlockReason(movingId, row.dataset.nid)) row.classList.add("drop-target");
      });
      row.addEventListener("dragleave", () => row.classList.remove("drop-target"));
      row.addEventListener("drop", (e) => {
        e.preventDefault();
        clearDropHighlight();
        dropOnNode(row.dataset.nid, e.dataTransfer);
      });
    });
    el.wfTreeView.querySelectorAll(".bt-bp-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        WF.toggleBreakpoint(sim.wfLab.tree, btn.dataset.bp);
        renderWfLab();
      });
    });
    el.wfTreeView.querySelectorAll(".bt-param-select").forEach((sel) => {
      sel.addEventListener("change", () => {
        const val = sel.dataset.pkey === "attempts" ? Number(sel.value) : sel.value;
        WF.updateNodeParam(sim.wfLab.tree, sel.dataset.nid, sel.dataset.pkey, val);
        resetWfRunner();
      });
    });
    el.wfTreeView.querySelectorAll(".bt-act-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const act = btn.dataset.act;
        const nid = btn.dataset.nid;
        if (act === "up") WF.moveNode(sim.wfLab.tree, nid, "up");
        else if (act === "down") WF.moveNode(sim.wfLab.tree, nid, "down");
        else if (act === "del") WF.deleteNode(sim.wfLab.tree, nid);
        resetWfRunner();
      });
    });

    // 5. Blackboard Inspector
    const bb = runner.getBlackboard();
    function fmtBb(v) {
      if (window.PyLabels) return window.PyLabels.valueHtml(v);
      if (v === true || v === "true" || v === 1 || v === "1") return "True (1)";
      if (v === false || v === "false" || v === 0 || v === "0") return "False (0)";
      if (v == null || v === "" || v === "null") return "None";
      return String(v);
    }
    if (!sim.wfLab.prevBb) sim.wfLab.prevBb = {};
    const bbCards = [
      { k: "robotPos", v: fmtBb(bb.robotPos), cls: "" },
      { k: "deckOccupied", v: fmtBb(bb.deckOccupied), cls: bb.deckOccupied ? "bb-ok" : "" },
      { k: "scannedLpn", v: fmtBb(bb.scannedLpn), cls: bb.scannedLpn ? "bb-ok" : "" },
      { k: "boundLoadId", v: fmtBb(bb.boundLoadId), cls: bb.ghostLoad ? "bb-err" : bb.boundLoadId ? "bb-ok" : "" },
      { k: "wmsLedgerLoadId", v: fmtBb(bb.wmsLedgerLoadId), cls: bb.ghostLoad ? "bb-err" : bb.wmsLedgerLoadId ? "bb-ok" : "" },
      { k: "plcReady / plcAck", v: fmtBb(bb.plcReady) + " / " + fmtBb(bb.plcAck), cls: bb.plcAck ? "bb-ok" : "" },
    ];
    if (sim.wfLab.labId === "lab9") {
      bbCards.push(
        { k: "hasLoad", v: fmtBb(bb.hasLoad === 1), cls: bb.hasLoad === 1 ? "bb-ok" : "bb-err" },
        { k: "inAutomatic", v: fmtBb(bb.inAutomatic === 1), cls: bb.inAutomatic === 1 ? "bb-ok" : "bb-err" },
        { k: "robotLoadId", v: fmtBb(bb.robotLoadId), cls: "" },
        { k: "fleetLocation", v: fmtBb(bb.fleetLocation), cls: "" }
      );
    }
    if (bb.partNumber) {
      bbCards.push(
        { k: "partNumber", v: bb.partNumber, cls: "" },
        { k: "partName", v: bb.partName, cls: "" },
        { k: "orderQty / qpc", v: bb.orderQty + " / " + bb.qpc, cls: "" },
        { k: "binQty", v: bb.binQty + " pcs", cls: "" },
        { k: "binLabel", v: bb.binLabel, cls: "" }
      );
      // v8.1: material & handling variables
      if (bb.materialGroup) {
        const matCls = bb.materialGroup === "Plastics" ? "bb-plastics" : "bb-material";
        const flags = [
          bb.esdSensitive ? "ESD" : null,
          bb.fragile ? "Fragile" : null,
          bb.stackable ? "Stackable" : null,
          bb.recyclable ? "Recyclable" : null,
        ].filter(Boolean);
        bbCards.push(
          { k: "materialGroup", v: bb.materialGroup, cls: matCls },
          { k: "materialSpec", v: bb.materialSpec || "—", cls: matCls },
          { k: "containerType", v: bb.containerType || "—", cls: "" },
          { k: "binWeightKg", v: (bb.binWeightKg != null ? bb.binWeightKg + " kg" : "—") + (bb.maxBinWeightKg ? " / max " + bb.maxBinWeightKg + " kg" : ""), cls: bb.maxBinWeightKg && bb.binWeightKg > bb.maxBinWeightKg ? "bb-err" : "" },
          { k: "esdSensitive", v: fmtBb(Boolean(bb.esdSensitive)), cls: bb.esdSensitive ? "bb-flag" : "" },
          { k: "fragile", v: fmtBb(Boolean(bb.fragile)), cls: bb.fragile ? "bb-flag" : "" },
          { k: "stackable / recyclable", v: fmtBb(Boolean(bb.stackable)) + " / " + fmtBb(Boolean(bb.recyclable)), cls: "" },
          { k: "handlingFlags", v: flags.length ? flags.join(" / ") : "None", cls: "" }
        );
      }
    }
    el.wfBlackboard.innerHTML = bbCards
      .map((c) => {
        const changed = sim.wfLab.prevBb[c.k] != null && sim.wfLab.prevBb[c.k] !== c.v;
        return '<div class="bb-card ' + c.cls + (changed ? " bb-changed" : "") + '"><span class="bb-key">' + c.k + '</span><span class="bb-val">' + c.v + '</span></div>';
      })
      .join("");
    bbCards.forEach((c) => { sim.wfLab.prevBb[c.k] = c.v; });

    // 6. Trace Log
    const trace = runner.getTrace();
    if (trace.length === 0) {
      el.wfTraceLog.innerHTML = '<div class="empty-state">No trace yet.</div>';
    } else {
      el.wfTraceLog.innerHTML = trace
        .slice(0, 20)
        .map((t) => '<div class="wf-trace-item ' + t.level + '"><strong>#' + t.step + ' ' + t.nodeType + ':</strong> ' + t.msg + '</div>')
        .join("");
    }
  }

  function toggleWfLab(forceOpen, opts) {
    const next = forceOpen !== undefined ? forceOpen : !sim.wfLab.open;
    sim.wfLab.open = next;
    el.wfLabSection.hidden = !next;
    el.btnOpenWfLab.classList.toggle("active", next);
    if (next) {
      sim.playing = false; // pause background wave so Alan can debug T3L2-07 cleanly
      renderWfPalette();
      if (!sim.wfLab.tree) loadWfLab("job1", false);
      else renderWfLab();
      if (!(opts && opts.skipScroll)) {
        const hero = document.getElementById("hero-workbench") || el.wfLabSection;
        hero.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    } else {
      stopWfRunTimer();
    }
    renderAll();
  }

  viewManager = window.AMRViewManager.createViewManager({
    closeModals() {
      closeConfigModal(true);
      closeBenchmarkModal(true);
    },
    hidePanels() {
      toggleAiLab(false);
      togglePartsPanel(false);
      toggleRecoveryLab(false);
    },
    showMain(name) {
      if (name === "jobs") {
        toggleAiLab(false);
        togglePartsPanel(false);
        toggleRecoveryLab(false);
        showJobsScreen();
        return;
      }
      showLab(name === "simulator" ? "workflow" : name);
    },
    openModal(name) {
      document.querySelectorAll("details.actions-menu[open]").forEach((menu) => { menu.open = false; });
      if (name === "config") openConfigModal();
      else openBenchmarkModal();
    },
    activeElement() {
      return document.activeElement;
    },
    modalOpener() {
      return modalOpenerEl || document.activeElement;
    },
  });

  function setView(name) {
    return viewManager.setView(name);
  }

  function restorePreviousView() {
    return viewManager.restorePreviousView();
  }

  window.AMRApp = {
    setView: setView,
    restorePreviousView: restorePreviousView,
    closeModal: () => viewManager.closeModal(),
    getViewState: () => viewManager.getState(),
  };

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const drawer = document.querySelector(".wf-palette-wrap");
    if (drawer && drawer.classList.contains("is-open")) {
      closePaletteDrawer();
      return;
    }
    const state = viewManager.getState();
    if (state.currentView === "config" || state.currentView === "benchmark") {
      viewManager.closeModal();
      restoreModalFocus();
      return;
    }
    if (el.notesDrawer && el.notesDrawer.classList.contains("open")) closeDrawer();
    document.querySelectorAll("details.actions-menu[open]").forEach((menu) => {
      menu.open = false;
    });
    const panelView = viewManager.getState().currentView;
    if (panelView === "ai" || panelView === "parts" || panelView === "recovery") {
      setView("simulator");
      restoreModalFocus();
    }
  });

  function showLab(id) {
    const jobsScreen = document.getElementById("jobs-screen");
    const hero = document.getElementById("hero-workbench");
    if (jobsScreen) jobsScreen.hidden = true;
    document.body.classList.remove("jobs-open");
    if (hero) hero.hidden = false;
    toggleWfLab(id === "workflow", { skipScroll: true });
    toggleAiLab(id === "ai");
    togglePartsPanel(id === "parts");
    toggleRecoveryLab(id === "recovery");
    const tabs = [
      { el: el.btnOpenWfLab, on: id === "workflow" },
      { el: el.btnOpenAiLab, on: id === "ai" },
      { el: el.btnOpenParts, on: id === "parts" },
      { el: el.btnOpenRecoveryLab, on: id === "recovery" },
    ];
    tabs.forEach((tab) => {
      if (!tab.el) return;
      tab.el.classList.toggle("active", tab.on);
      if (tab.el.getAttribute("role") === "tab") {
        tab.el.setAttribute("aria-selected", tab.on ? "true" : "false");
        tab.el.tabIndex = tab.on ? 0 : -1;
      }
    });
  }
  el.btnOpenWfLab.addEventListener("click", () => setView("simulator"));
  el.btnCloseWfLab.addEventListener("click", () => setView("simulator"));
  if (el.btnWfJog) {
    el.btnWfJog.addEventListener("click", () => {
      sim.wfLab.jogged = !sim.wfLab.jogged;
      resetWfRunner();
      showToast(sim.wfLab.jogged ? "Robot jogged. Automatic mode is False (0)." : "Robot returned to automatic mode.");
    });
  }
  function renderJobsScreen() {
    const Jobs = window.AMRJobs;
    const list = document.getElementById("jobs-list");
    const screen = document.getElementById("jobs-screen");
    const hero = document.getElementById("hero-workbench");
    if (!Jobs || !list || !screen) return;
    const progress = Jobs.readProgress();
    sim.wfLab.completedLabs = progress.completed;
    if (!sim.wfLab.selectedJobId) sim.wfLab.selectedJobId = "job1";
    const chapters = ["Basics", "Faults", "Recovery"];
    list.innerHTML = chapters.map((chapter) => {
      const cards = Jobs.JOBS.filter((job) => job.chapter === chapter).map((job) => {
        const unlocked = Jobs.isUnlocked(job.id, progress);
        const done = Boolean(progress.completed[job.id]);
        const state = done ? "Passed ✓" : unlocked ? "Unlocked" : ("🔒 Finish Job " + (job.number - 1) + " to unlock");
        return '<button type="button" class="job-card' + (sim.wfLab.selectedJobId === job.id ? " is-selected" : "") + '" data-job="' + job.id + '"' + (unlocked ? "" : " disabled") + '><strong>Job ' + job.number + " · " + job.name + '</strong><span class="job-learn">' + job.learn + '</span><span class="job-state">' + state + "</span></button>";
      }).join("");
      return '<section class="job-chapter"><h3>' + chapter + '</h3><div class="job-chapter-grid">' + cards + "</div></section>";
    }).join("");
    list.querySelectorAll(".job-card").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.disabled) return;
        sim.wfLab.selectedJobId = btn.dataset.job;
        renderJobsScreen();
      });
    });
    renderJobDetail(Jobs.jobById(sim.wfLab.selectedJobId), progress);
  }

  function renderJobDetail(job, progress) {
    const detail = document.getElementById("job-detail");
    if (!detail || !job) return;
    const unlocked = window.AMRJobs.isUnlocked(job.id, progress);
    const nodes = (job.nodes || []).map((type) => {
      const def = WF && WF.NODE_CATALOG[type];
      return "<li>" + (def ? def.label : type) + "</li>";
    }).join("");
    detail.innerHTML =
      "<span class=\"tag tag-cyan\">Job " + job.number + "</span>" +
      "<h3>" + job.name + "</h3>" +
      "<p>" + job.objective + "</p>" +
      "<p><strong>Pass:</strong> " + job.pass + "</p>" +
      (nodes ? "<p><strong>New palette nodes</strong></p><ul>" + nodes + "</ul>" : "<p>No new palette nodes.</p>") +
      '<button type="button" id="btn-start-job" class="btn btn-primary"' + (unlocked ? "" : " disabled") + ">Start job</button>";
    const start = document.getElementById("btn-start-job");
    if (start) {
      start.addEventListener("click", () => {
        const screen = document.getElementById("jobs-screen");
        const hero = document.getElementById("hero-workbench");
        if (screen) screen.hidden = true;
        document.body.classList.remove("jobs-open");
        if (hero) hero.hidden = false;
        loadWfLab(job.id, false);
        const labPanel = document.querySelector(".wf-lab-panel");
        if (labPanel) labPanel.classList.add("brief-collapsed");
        syncBriefLine();
        setView("simulator");
      });
    }
  }

  let checklistTimer = null;
  function scheduleJobChecklist() {
    clearTimeout(checklistTimer);
    checklistTimer = setTimeout(renderJobChecklist, 120);
  }

  function renderJobChecklist() {
    const list = document.getElementById("wf-job-checklist");
    const Jobs = window.AMRJobs;
    if (!list || !Jobs || !sim.wfLab.runner) return;
    const items = Jobs.checklist(sim.wfLab.labId, sim.wfLab.runner.getBlackboard(), sim.wfLab.faultLatch);
    list.innerHTML = items.map((item) => "<li class=\"wf-goal-item\"><span>" + item.text + "</span><span class=\"mono\">" + item.value + "</span></li>").join("");
  }

  function showJobsScreen() {
    const screen = document.getElementById("jobs-screen");
    const hero = document.getElementById("hero-workbench");
    if (screen) screen.hidden = false;
    if (hero) hero.hidden = true;
    document.body.classList.add("jobs-open");
    renderJobsScreen();
  }

  const jobsBtn = document.getElementById("btn-open-jobs");
  if (jobsBtn) jobsBtn.addEventListener("click", () => setView("jobs"));
  const resetProgressBtn = document.getElementById("btn-reset-progress");
  if (resetProgressBtn) {
    resetProgressBtn.addEventListener("click", () => {
      if (!window.AMRJobs) return;
      window.AMRJobs.resetProgress();
      window.AMRJobs.clearFault("job1");
      try { localStorage.removeItem(window.AMRJobs.FAULT_KEY); } catch (_) {}
      sim.wfLab.completedLabs = {};
      sim.wfLab.faultLatch = null;
      setView("jobs");
      showToast("Job progress reset.");
    });
  }
  const resetFaultBtn = document.getElementById("btn-wf-reset-fault");
  if (resetFaultBtn) {
    resetFaultBtn.addEventListener("click", () => {
      const Jobs = window.AMRJobs;
      if (!Jobs || !sim.wfLab.faultLatch) return;
      const next = Jobs.resetFault(sim.wfLab.faultLatch, sim.wfLab.tree);
      if (next) {
        showToast("Change the workflow before resetting the fault.");
        return;
      }
      sim.wfLab.faultLatch = null;
      if (window.AMRJobs) window.AMRJobs.clearFault(sim.wfLab.labId);
      const robot = sim.robots.find((bot) => bot.id === "T3L2-07");
      if (robot) robot.fault = null;
      resetWfRunner();
      renderAndon();
      renderRobotsSvg();
      showToast("Fault reset. Run the job again.");
    });
  }
  document.body.classList.add("jobs-mode");
  function placePhoneHeader() {
    const tabs = document.querySelector(".lab-tabs");
    const topbar = document.querySelector(".topbar");
    const toolbar = document.getElementById("lab-toolbar");
    if (!tabs || !topbar || !toolbar) return;
    if (window.innerWidth <= 430) {
      if (tabs.parentElement !== topbar) topbar.appendChild(tabs);
      toolbar.hidden = true;
    } else {
      if (tabs.parentElement !== toolbar) toolbar.insertBefore(tabs, toolbar.firstChild);
      toolbar.hidden = false;
    }
  }
  placePhoneHeader();
  window.addEventListener("resize", placePhoneHeader);
  const moreList = document.querySelector("#more-menu .actions-menu-list");
  ["sim-controls-bar", "btn-collapse-all", "btn-expand-all", "btn-focus-mode"].forEach((id) => {
    const node = document.getElementById(id);
    if (node && moreList) moreList.appendChild(node);
  });
  const toggles = document.querySelector(".topbar-toggles");
  if (toggles && moreList) moreList.appendChild(toggles);
  ["btn-wf-blank-tree", "btn-wf-save-tree", "btn-wf-export-tree", "btn-wf-import-tree"].forEach((id) => {
    const node = document.getElementById(id);
    if (node && moreList) moreList.appendChild(node);
  });
  setView("jobs");
  if (moreList) {
    moreList.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      if (btn.id === "btn-open-ai-lab" || btn.id === "btn-open-parts" || btn.id === "btn-open-recovery-lab" || btn.id === "btn-open-config" || btn.id === "btn-open-benchmark" || btn.id === "btn-reset-progress") return;
      const state = viewManager.getState();
      const keep = state.currentView === "config" || state.currentView === "benchmark" ? state.previousView : state.currentView;
      setView(keep || "simulator");
    });
  }
  el.btnWfResetLab.addEventListener("click", () => {
    loadWfLab(sim.wfLab.labId, true);
    showToast("Job tree reset.");
  });
  el.btnWfBlankTree.addEventListener("click", () => {
    if (!WF) return;
    sim.wfLab.tree = WF.createBlankTree();
    sim.wfLab.selectedParentId = sim.wfLab.tree.id;
    sim.wfLab.selectedNodeId = sim.wfLab.tree.id;
    resetWfRunner();
    showToast("Started blank SEQUENCE tree — build from scratch!");
  });

  // v7: Visual Tree | List View switcher
  el.btnWfViewVisual.addEventListener("click", () => {
    sim.wfLab.viewMode = "visual";
    renderWfLab();
  });
  el.btnWfViewList.addEventListener("click", () => {
    sim.wfLab.viewMode = "list";
    renderWfLab();
  });
  if (el.btnWfViewPython) {
    el.btnWfViewPython.addEventListener("click", () => {
      sim.wfLab.viewMode = "python";
      renderWfLab();
    });
  }
  function currentPythonCode() {
    if (!window.AMRTreePython || !sim.wfLab.tree || !sim.wfLab.runner) return "";
    return window.AMRTreePython.render(sim.wfLab.tree, sim.wfLab.runner.getBlackboard());
  }
  if (el.btnWfCopyPython) {
    el.btnWfCopyPython.addEventListener("click", () => {
      const code = currentPythonCode();
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code);
      showToast("Copied Python");
    });
  }
  if (el.btnWfDownloadPython) {
    el.btnWfDownloadPython.addEventListener("click", () => {
      const blob = new Blob([currentPythonCode()], { type: "text/x-python" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "workflow.py";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });
  }

  // v7: Visual Canvas Zoom & Fit View
  let pinchAnchor = null;
  function worldPointAt(clientX, clientY) {
    const svg = el.wfVisualSvg;
    if (!svg) return null;
    const box = svg.getBoundingClientRect();
    const viewW = svg.viewBox && svg.viewBox.baseVal ? svg.viewBox.baseVal.width : 0;
    const zoom = viewW ? box.width / viewW : (sim.wfLab.zoom || 1);
    return {
      x: (clientX - box.left) / zoom,
      y: (clientY - box.top) / zoom,
    };
  }
  function beginPinch(clientX, clientY) {
    pinchActive = true;
    pinchLayout = treeLayoutCache && treeLayoutCache.layout ? treeLayoutCache.layout : currentTreeLayout();
    pinchAnchor = worldPointAt(clientX, clientY);
    pinchMid = { x: clientX, y: clientY };
  }
  function anchorPinch(clientX, clientY) {
    const wrap = el.wfVisualWrap;
    const svg = el.wfVisualSvg;
    if (!wrap || !svg || !pinchAnchor) return;
    const viewW = svg.viewBox && svg.viewBox.baseVal ? svg.viewBox.baseVal.width : 0;
    const zoom = viewW ? svg.getBoundingClientRect().width / viewW : (sim.wfLab.zoom || 1);
    const box = svg.getBoundingClientRect();
    wrap.scrollLeft += (box.left + pinchAnchor.x * zoom) - clientX;
    wrap.scrollTop += (box.top + pinchAnchor.y * zoom) - clientY;
  }
  function pinchZoomAt(nextZoom, clientX, clientY) {
    const wrap = el.wfVisualWrap;
    if (!wrap) return;
    if (!pinchAnchor) beginPinch(clientX, clientY);
    pinchMid = { x: clientX, y: clientY };
    const zoom = Math.max(zoomFloor(), Math.min(1.6, nextZoom));
    sim.wfLab.zoom = zoom;
    sim.wfLab.userZoom = true;
    const layout = pinchLayout || currentTreeLayout();
    if (layout && el.wfVisualSvg) {
      el.wfVisualSvg.style.width = Math.round(layout.width * zoom) + "px";
      el.wfVisualSvg.style.height = Math.round(layout.height * zoom) + "px";
      placeCanvas(layout);
    }
    anchorPinch(clientX, clientY);
    syncCanvasGrid();
    updateCanvasChrome(layout);
    if (el.vcZoomLabel) el.vcZoomLabel.textContent = Math.round(sim.wfLab.zoom * 100) + "%";
  }
  function endPinch() {
    if (!pinchActive) return;
    const anchor = pinchAnchor;
    const mid = pinchMid;
    pinchActive = false;
    pinchLayout = null;
    pinchAnchor = anchor;
    if (anchor && mid) {
      pinchAnchor = anchor;
      anchorPinch(mid.x, mid.y);
    }
    pinchAnchor = null;
    pinchMid = null;
  }
  function zoomCanvasAt(nextZoom, clientX, clientY) {
    const wrap = el.wfVisualWrap;
    const layout = currentTreeLayout();
    if (!wrap || !layout) return;
    const oldZoom = sim.wfLab.zoom || 1;
    const rect = wrap.getBoundingClientRect();
    const cx = clientX - rect.left;
    const cy = clientY - rect.top;
    const before = canvasBounds(layout) || { offsetX: 0, offsetY: 0 };
    const layoutX = (wrap.scrollLeft + cx - before.offsetX) / oldZoom;
    const layoutY = (wrap.scrollTop + cy - before.offsetY) / oldZoom;
    sim.wfLab.zoom = nextZoom;
    sim.wfLab.userZoom = true;
    renderWfLab();
    const after = canvasBounds(currentTreeLayout()) || before;
    wrap.scrollLeft = Math.max(0, after.offsetX + layoutX * nextZoom - cx);
    wrap.scrollTop = Math.max(0, after.offsetY + layoutY * nextZoom - cy);
    syncCanvasGrid();
    updateCanvasChrome(currentTreeLayout());
    if (el.vcZoomLabel) el.vcZoomLabel.textContent = Math.round(sim.wfLab.zoom * 100) + "%";
  }

  el.btnVcZoomOut.addEventListener("click", () => {
    const wrap = el.wfVisualWrap;
    const rect = wrap.getBoundingClientRect();
    zoomCanvasAt(Math.max(zoomFloor(), Number((sim.wfLab.zoom - 0.1).toFixed(2))), rect.left + wrap.clientWidth / 2, rect.top + wrap.clientHeight / 2);
  });
  el.btnVcZoomIn.addEventListener("click", () => {
    const wrap = el.wfVisualWrap;
    const rect = wrap.getBoundingClientRect();
    zoomCanvasAt(Math.min(1.6, Number((sim.wfLab.zoom + 0.1).toFixed(2))), rect.left + wrap.clientWidth / 2, rect.top + wrap.clientHeight / 2);
  });
  el.btnVcFit.addEventListener("click", () => {
    if (!TC || !sim.wfLab.tree || !el.wfVisualWrap) return;
    const layout = currentTreeLayout();
    fitAllZoom(layout);
    renderWfLab();
    panTreeIntoView(layout);
    if (el.vcZoomLabel) el.vcZoomLabel.textContent = Math.round(sim.wfLab.zoom * 100) + "%";
  });
    const briefLine = document.getElementById("wf-brief-line");
    if (briefLine) {
      briefLine.addEventListener("click", () => {
        const panel = document.querySelector(".wf-lab-panel");
        if (panel) panel.classList.remove("brief-collapsed");
        briefLine.hidden = true;
        sizeCanvasToViewport();
        scheduleCanvasReveal();
      });
    }
    const addStepBtn = document.getElementById("btn-add-step");
    if (addStepBtn) {
      addStepBtn.addEventListener("click", () => {
        const drawer = document.querySelector(".wf-palette-wrap");
        if (!drawer) return;
        const keepY = window.scrollY;
        const wrap = el.wfVisualWrap;
        palettePinned = true;
        const opening = !drawer.classList.contains("is-open");
        drawer.classList.toggle("is-open");
        if (opening && compactPicker()) {
          const panel = document.querySelector(".wf-lab-panel");
          if (panel) panel.classList.add("brief-collapsed");
          syncBriefLine();
        }
        syncPaletteDrawer();
        sizeCanvasToViewport();
        scheduleCanvasReveal(sim.wfLab.selectedNodeId);
        window.scrollTo(0, keepY);
        if (wrap) {
          const box = wrap.getBoundingClientRect();
          if (box.bottom < 80 || box.top > viewportHeight() - 80) wrap.scrollIntoView({ block: "nearest" });
        }
      });
    }
    let paletteTap = null;
    document.addEventListener("pointerdown", (e) => {
      const drawer = document.querySelector(".wf-palette-wrap");
      if (!drawer || !drawer.classList.contains("is-open")) return;
      if (drawer.contains(e.target)) return;
      if (e.target.closest && e.target.closest("#btn-add-step, #more-menu, .actions-menu, .modal, .modal-backdrop")) return;
      paletteTap = { x: e.clientX, y: e.clientY };
    });
    document.addEventListener("pointerup", (e) => {
      if (!paletteTap) return;
      const moved = Math.abs(e.clientX - paletteTap.x) + Math.abs(e.clientY - paletteTap.y);
      paletteTap = null;
      if (moved > 8) return;
      const drawer = document.querySelector(".wf-palette-wrap");
      if (!drawer || !drawer.classList.contains("is-open")) return;
      if (drawer.contains(e.target)) return;
      if (e.target.closest && e.target.closest("#btn-add-step, #more-menu, .actions-menu, .modal, .modal-backdrop")) return;
      closePaletteDrawer();
    });
    const floorThumbBtn = document.getElementById("btn-floor-thumb");
    if (floorThumbBtn) {
      floorThumbBtn.addEventListener("click", () => {
        let collapsed = false;
        try { collapsed = localStorage.getItem("amrsim.panel.floor") === "0"; } catch (_) {}
        try { localStorage.setItem("amrsim.panel.floor", collapsed ? "1" : "0"); } catch (_) {}
        applyFloorThumb();
        sim.wfLab.fitPending = true;
        sim.wfLab.userZoom = false;
        renderWfLab();
      });
    }
    const shakeBtn = document.getElementById("btn-vc-shake");
    if (shakeBtn) {
      shakeBtn.addEventListener("click", () => {
        const next = webSeed() + 1;
        try { localStorage.setItem(webSeedKey(), String(next)); } catch (_) {}
        safeStorageRemove(treePosKey());
        sim.wfLab.fitPending = true;
        sim.wfLab.userZoom = false;
        renderWfLab();
      });
    }
    applyFloorThumb();
    const relayoutBtn = document.getElementById("btn-vc-relayout");
  if (relayoutBtn) {
    relayoutBtn.addEventListener("click", () => {
      safeStorageRemove(treePosKey());
      sim.wfLab.fitPending = true;
      sim.wfLab.userZoom = false;
      renderWfLab();
      const fitted = currentTreeLayout();
      fitAllZoom(fitted);
      renderWfLab();
      panTreeIntoView(currentTreeLayout());
    });
  }

  function applyTreeLayout(mode, animate) {
    const next = mode === "workflow" || mode === "bracket" ? mode : "web";
    if (next === (sim.wfLab.treeLayout || "web") && !animate) {
      renderWfLab();
      return;
    }
    const before = {};
    if (el.wfVisualSvg) {
      el.wfVisualSvg.querySelectorAll(".vc-node").forEach((g) => {
        const match = /translate\(([-\d.]+),([-\d.]+)\)/.exec(g.getAttribute("transform") || "");
        if (match) before[g.getAttribute("data-nid")] = { x: Number(match[1]), y: Number(match[2]) };
      });
    }
    sim.wfLab.treeLayout = next;
    try { localStorage.setItem(TREE_LAYOUT_PREF, next); } catch (_) {}
    renderWfLab();
    const layout = currentTreeLayout();
    if (!animate || !layout || !el.wfVisualSvg) {
      fitReadableZoom(layout);
      renderWfLab();
      panTreeIntoView(currentTreeLayout());
      return;
    }
    const targets = layout.nodes.map((item) => ({ id: item.id, x: item.x, y: item.y }));
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / 250);
      const ease = 1 - Math.pow(1 - t, 3);
      layout.nodes.forEach((item) => {
        const from = before[item.id] || { x: item.x, y: item.y };
        const target = targets.find((entry) => entry.id === item.id);
        item.x = from.x + (target.x - from.x) * ease;
        item.y = from.y + (target.y - from.y) * ease;
        const g = el.wfVisualSvg.querySelector('.vc-node[data-nid="' + item.id + '"]');
        if (g) g.setAttribute("transform", "translate(" + item.x.toFixed(1) + "," + item.y.toFixed(1) + ")");
      });
      el.wfVisualSvg.querySelectorAll(".vc-wire").forEach((path) => {
        const from = layout.byId[path.getAttribute("data-from")];
        const to = layout.byId[path.getAttribute("data-to")];
        if (!from || !to) return;
        path.setAttribute("d", TC.edgePath(from, to, path.getAttribute("data-port") || "success", next, layout.nodes, layout.edges, layout.orient, sim.wfLab.zoom || 1));
      });
      if (t < 1) {
        requestAnimationFrame(tick);
        return;
      }
      fitReadableZoom(currentTreeLayout());
      renderWfLab();
      panTreeIntoView(currentTreeLayout());
    };
    layout.nodes.forEach((item) => {
      const from = before[item.id];
      if (!from) return;
      item.x = from.x;
      item.y = from.y;
      const g = el.wfVisualSvg.querySelector('.vc-node[data-nid="' + item.id + '"]');
      if (g) g.setAttribute("transform", "translate(" + item.x.toFixed(1) + "," + item.y.toFixed(1) + ")");
    });
    requestAnimationFrame(tick);
  }

  if (el.wfLayoutSwitch) {
    el.wfLayoutSwitch.addEventListener("click", (ev) => {
      const btn = ev.target.closest ? ev.target.closest(".wf-layout-btn") : null;
      if (!btn) return;
      applyTreeLayout(btn.getAttribute("data-layout"), true);
    });
  }
  if (el.wfLayoutSelect) {
    el.wfLayoutSelect.addEventListener("change", () => {
      applyTreeLayout(el.wfLayoutSelect.value, true);
    });
  }

  // v7: Selected Node Inspector Bar actions
  const moveSel = document.getElementById("wf-sel-move");
  if (moveSel) {
    moveSel.addEventListener("change", () => {
      const targetId = moveSel.value;
      moveSel.value = "";
      if (!targetId || !sim.wfLab.selectedNodeId) return;
      reparentOnto(sim.wfLab.selectedNodeId, targetId);
    });
  }
  el.wfSelParam.addEventListener("change", () => {
    if (!WF || !sim.wfLab.tree || !sim.wfLab.selectedNodeId) return;
    const pkey = el.wfSelParam.dataset.pkey;
    const val = pkey === "attempts" ? Number(el.wfSelParam.value) : el.wfSelParam.value;
    WF.updateNodeParam(sim.wfLab.tree, sim.wfLab.selectedNodeId, pkey, val);
    resetWfRunner();
  });
  el.btnSelLeft.addEventListener("click", () => {
    if (!WF || !sim.wfLab.tree || !sim.wfLab.selectedNodeId) return;
    WF.moveNode(sim.wfLab.tree, sim.wfLab.selectedNodeId, "up");
    resetWfRunner();
  });
  el.btnSelRight.addEventListener("click", () => {
    if (!WF || !sim.wfLab.tree || !sim.wfLab.selectedNodeId) return;
    WF.moveNode(sim.wfLab.tree, sim.wfLab.selectedNodeId, "down");
    resetWfRunner();
  });
  el.btnSelBp.addEventListener("click", () => {
    if (!WF || !sim.wfLab.tree || !sim.wfLab.selectedNodeId) return;
    WF.toggleBreakpoint(sim.wfLab.tree, sim.wfLab.selectedNodeId);
    renderWfLab();
  });
  el.btnSelDel.addEventListener("click", () => {
    if (!WF || !sim.wfLab.tree || !sim.wfLab.selectedNodeId) return;
    if (sim.wfLab.selectedNodeId === sim.wfLab.tree.id) return;
    WF.deleteNode(sim.wfLab.tree, sim.wfLab.selectedNodeId);
    sim.wfLab.selectedNodeId = sim.wfLab.tree.id;
    sim.wfLab.selectedParentId = sim.wfLab.tree.id;
    resetWfRunner();
  });

  // v7: Spoiler-Free Beginner Tutorial Guide toggle
  function setTutorialOpen(open) {
    sim.wfLab.tutorialOpen = open;
    if (!el.wfTutorialPanel || !el.btnWfTutorial) return;
    el.wfTutorialPanel.hidden = !open;
    el.btnWfTutorial.classList.toggle("active", open);
    if (open && TC && WF && !el.wfTutorialBody.innerHTML) {
      el.wfTutorialBody.innerHTML = TC.buildTutorialHtml(WF.NODE_CATALOG);
    }
  }
  if (el.btnWfTutorial) el.btnWfTutorial.addEventListener("click", () => setTutorialOpen(!sim.wfLab.tutorialOpen));
  if (el.btnCloseWfTutorial) el.btnCloseWfTutorial.addEventListener("click", () => setTutorialOpen(false));
  el.btnWfSaveTree.addEventListener("click", () => {
    try {
      const savedAll = JSON.parse(localStorage.getItem(WF_SAVED_KEY) || "{}");
      savedAll[sim.wfLab.labId] = sim.wfLab.tree;
      localStorage.setItem(WF_SAVED_KEY, JSON.stringify(savedAll));
      showToast("Saved custom tree for " + sim.wfLab.labId.toUpperCase() + "!");
    } catch (_) {
      showToast("Could not save to localStorage.");
    }
  });
  el.btnWfExportTree.addEventListener("click", () => {
    if (!sim.wfLab.tree) return;
    downloadJsonFile({ labId: sim.wfLab.labId, tree: sim.wfLab.tree }, "sonic-t3l2-workflow-" + sim.wfLab.labId + ".json");
    showToast("Exported Behavior Tree JSON");
  });
  el.btnWfImportTree.addEventListener("click", () => el.wfImportFile.click());
  el.wfImportFile.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"));
        const imported = parsed.tree || parsed;
        if (!imported || !imported.type) throw new Error("Invalid tree");
        sim.wfLab.tree = WF.cloneTree(imported);
        sim.wfLab.selectedParentId = sim.wfLab.tree.id;
        sim.wfLab.fitPending = true;
        sim.wfLab.fitMode = "auto";
        sim.wfLab.userZoom = false;
        resetWfRunner();
        showToast("Imported custom Behavior Tree JSON!");
      } catch (_) {
        showToast("Invalid Behavior Tree JSON file.");
      }
      el.wfImportFile.value = "";
    };
    reader.readAsText(file);
  });

  el.btnWfRun.addEventListener("click", () => {
    if (sim.wfLab.faultLatch) {
      showToast("Fault is latched. Change the workflow, then Reset Fault.");
      renderWfLab();
      return;
    }
    const labPanel = document.querySelector(".wf-lab-panel");
    if (labPanel) labPanel.classList.add("brief-collapsed");
    syncBriefLine();
    if (!sim.wfLab.runner) resetWfRunner();
    const st = sim.wfLab.runner.getStatus();
    if (st === "SUCCESS" || st === "FAILURE") resetWfRunner();
    stopWfRunTimer();
    el.btnWfPause.disabled = false;
    executeOneWfStep(st === "PAUSED_BP");
    sim.wfLab.runTimer = setInterval(() => {
      if (!sim.wfLab.runner) return stopWfRunTimer();
      const curSt = sim.wfLab.runner.getStatus();
      if (curSt === "SUCCESS" || curSt === "FAILURE" || curSt === "PAUSED_BP") {
        stopWfRunTimer();
        return;
      }
      executeOneWfStep(false);
    }, 850);
  });
  el.btnWfStep.addEventListener("click", () => {
    if (sim.wfLab.faultLatch) {
      showToast("Fault is latched. Change the workflow, then Reset Fault.");
      renderWfLab();
      return;
    }
    stopWfRunTimer();
    if (!sim.wfLab.runner) resetWfRunner();
    const st = sim.wfLab.runner.getStatus();
    if (st === "SUCCESS" || st === "FAILURE") resetWfRunner();
    executeOneWfStep(st === "PAUSED_BP");
  });
  el.btnWfPause.addEventListener("click", () => {
    stopWfRunTimer();
    showToast("Paused Behavior Tree execution");
  });
  el.btnWfResetRun.addEventListener("click", () => {
    resetWfRunner();
    showToast("Reset run & Blackboard");
  });


  // === v8.0: 12-PART MANUFACTURING CATALOG + QPC -> 1..3 BIN ENGINE ===
  function findPartInfoForLpn(lpn) {
    if (!lpn) return null;
    const key = String(lpn).toUpperCase();
    const bins = sim.parts.bins || {};
    for (const pn of Object.keys(bins)) {
      const hit = bins[pn].find((b) => b.lpn === key);
      if (hit) return hit;
    }
    const m = sim.missions.find((mm) => mm.lpn === key && mm.part);
    return m ? m.part : null;
  }

  function partShortLabelForLpn(lpn) {
    const p = findPartInfoForLpn(lpn);
    return p ? p.shortLabel || (p.partNumber + " B" + p.binIndex + "/" + p.totalBins) : null;
  }

  function vdaPartFields(p) {
    if (!p) return {};
    return {
      partNumber: p.partNumber,
      partName: p.partName,
      orderQty: p.orderQty,
      qpc: p.qpc,
      binQty: p.binQty,
      binIndex: p.binIndex,
      totalBins: p.totalBins,
      binLabel: p.binLabel,
      // v8.1 material & handling variables
      materialGroup: p.materialGroup,
      materialSpec: p.materialSpec,
      containerType: p.containerType,
      binWeightKg: p.binWeightKg,
      maxBinWeightKg: p.maxBinWeightKg,
      handling: {
        esdSensitive: Boolean(p.esdSensitive),
        fragile: Boolean(p.fragile),
        stackable: Boolean(p.stackable),
        recyclable: Boolean(p.recyclable),
      },
    };
  }

  function partMaterialText(p) {
    if (!p || !p.materialGroup) return "";
    return p.materialGroup + (p.materialSpec ? " / " + p.materialSpec : "") + " · " + (p.containerType || "") + " · " + p.binWeightKg + " kg";
  }

  function setPartBinStatus(m, status) {
    if (!m || !m.part) return;
    const list = sim.parts.bins[m.part.partNumber];
    if (!list) return;
    const b = list.find((x) => x.lpn === m.lpn);
    if (b) b.status = status;
  }

  function resolvePartStation(id, fallback) {
    const stations = getStationsMap();
    return stations[id] && stations[id].type !== "CHARGE" ? id : fallback;
  }

  function dispatchPart(partNumber, silent) {
    if (!PARTS) return 0;
    const part = PARTS.findPart(sim.parts.catalog, partNumber);
    if (!part) return 0;
    const plan = PARTS.computeBinPlan(part.orderQty, part.qpc);
    if (plan.exceedsMaxBins) {
      showToast(part.partNumber + " needs " + plan.binsRequired + " bins — max is 3. Lower Order Qty or raise QPC.");
      return 0;
    }
    const bins = PARTS.createBinMissionsForPart(part).map((b) => Object.assign({ status: "QUEUED" }, b));
    sim.parts.bins[part.partNumber] = bins;
    const origin = resolvePartStation(part.pickStation, "PICK-01");
    let dest = resolvePartStation(part.dropStation, "DROP-04");
    if (dest === origin) dest = origin === "DROP-04" ? "CONV-PLC" : "DROP-04";
    bins.forEach((b) => queueMission({ origin: origin, dest: dest, lpn: b.lpn, priority: "NORMAL", targetRobot: "AUTO", part: b }));
    addLog("info", "sync", "[PARTS] Dispatched " + part.partNumber + " " + part.name + ": " + plan.orderQty + " pcs / QPC " + plan.qpc + " = " + bins.length + " bin(s) [" + plan.binQuantities.join(", ") + "] " + origin + " -> " + dest + "." + (part.materialGroup ? " Material: " + part.materialGroup + " / " + part.materialSpec + ", " + part.containerType + ", " + bins.map((b) => b.binWeightKg + " kg").join(", ") + "." : ""));
    if (!silent) {
      sim.playing = true;
      showToast("Dispatched " + part.partNumber + " · " + bins.length + " bin(s)");
      renderAll();
    }
    return bins.length;
  }

  function dispatchPartsWave() {
    if (sim.replayIndex !== null) returnToLive();
    let total = 0;
    sim.parts.catalog.forEach((p) => { total += dispatchPart(p.partNumber, true); });
    sim.playing = true;
    addLog("ok", "sync", "[PARTS WAVE] Queued " + total + " bin missions across " + sim.parts.catalog.length + " manufacturing parts.");
    showToast("12-Part Wave: " + total + " bins queued");
    renderAll();
  }

  function stepperHtml(pn, key, value, label) {
    return (
      '<div class="part-stepper">' +
        '<label>' + label + '</label>' +
        '<button type="button" class="part-step-btn" data-pn="' + pn + '" data-key="' + key + '" data-delta="-1" aria-label="Decrease ' + label + '">&minus;</button>' +
        '<input type="number" min="1" step="1" inputmode="numeric" value="' + value + '" data-pn="' + pn + '" data-key="' + key + '" aria-label="' + label + '" />' +
        '<button type="button" class="part-step-btn" data-pn="' + pn + '" data-key="' + key + '" data-delta="1" aria-label="Increase ' + label + '">+</button>' +
      '</div>'
    );
  }

  function escAttr(v) {
    return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  }

  function materialVarsHtml(p, plan) {
    const pn = p.partNumber;
    const groupOpts = PARTS.MATERIAL_GROUPS.map((g) => '<option value="' + g + '"' + (p.materialGroup === g ? " selected" : "") + '>' + g + '</option>').join("");
    const contOpts = PARTS.CONTAINER_TYPES.map((c) => '<option value="' + c + '"' + (p.containerType === c ? " selected" : "") + '>' + c + '</option>').join("");
    const chips = [
      ["esdSensitive", "ESD"],
      ["fragile", "Fragile"],
      ["stackable", "Stackable"],
      ["recyclable", "Recyclable"],
    ].map((c) => {
      const on = Boolean(p[c[0]]);
      return '<button type="button" class="part-flag-chip' + (on ? " on" : "") + '" data-pn="' + pn + '" data-flag="' + c[0] + '" aria-pressed="' + on + '">' + (on ? "✓ " : "✗ ") + c[1] + '</button>';
    }).join("");
    const weights = (plan.binWeightsKg || []).map((w, i) => "B" + (i + 1) + ": " + w).join(", ");
    const over = plan.overweightBins ? ' <span class="part-weight-over">⚠ ' + plan.overweightBins + ' bin(s) over max</span>' : "";
    return (
      '<div class="part-vars">' +
        '<label class="part-var-field"><span>Material</span>' +
          '<select class="part-var-select" data-pn="' + pn + '" data-varkey="materialGroup" aria-label="Material Group for ' + pn + '">' + groupOpts + '</select></label>' +
        '<label class="part-var-field"><span>Container</span>' +
          '<select class="part-var-select" data-pn="' + pn + '" data-varkey="containerType" aria-label="Container Type for ' + pn + '">' + contOpts + '</select></label>' +
        '<label class="part-var-field part-var-spec"><span>Grade</span>' +
          '<input type="text" class="part-var-input" maxlength="40" value="' + escAttr(p.materialSpec) + '" data-pn="' + pn + '" data-varkey="materialSpec" aria-label="Material Grade for ' + pn + '" /></label>' +
      '</div>' +
      '<div class="part-flags" aria-label="Handling variables for ' + pn + '">' + chips + '</div>' +
      '<div class="part-weight mono">⚖ <strong>' + plan.binWeightKg + ' kg / bin</strong>' +
        ' <span class="part-weight-detail">(' + weights + ' kg · unit ' + plan.unitWeightKg + ' kg + tare ' + plan.tareWeightKg + ' kg' + (plan.maxBinWeightKg ? ' · max ' + plan.maxBinWeightKg + ' kg' : '') + ')</span>' + over + '</div>'
    );
  }

  function renderPartsPanel() {
    if (!PARTS || !el.partsList) return;
    const summary = PARTS.summarizeCatalog(sim.parts.catalog, sim.parts.bins);
    el.partsKpis.innerHTML = [
      '<span class="parts-kpi"><strong>' + summary.parts + '</strong> Parts</span>',
      '<span class="parts-kpi">Total Bins <strong>' + summary.totalBins + '</strong></span>',
      '<span class="parts-kpi">1-Bin <strong>' + summary.oneBin + '</strong> · 2-Bin <strong>' + summary.twoBin + '</strong> · 3-Bin <strong>' + summary.threeBin + '</strong></span>',
      '<span class="parts-kpi">Bins Delivered <strong>' + summary.delivered + '</strong> / Pending <strong>' + summary.pending + '</strong></span>',
      '<span class="parts-kpi">Pieces <strong>' + summary.deliveredPcs + '</strong> / ' + summary.totalPcs + '</span>',
    ].join("");

    // v8.1: material filter pills with live counts
    if (el.partsMaterialFilters) {
      const groups = ["All"].concat(PARTS.MATERIAL_GROUPS);
      const filter = sim.parts.materialFilter || "All";
      el.partsMaterialFilters.innerHTML = groups
        .map((g) => {
          const count = g === "All" ? sim.parts.catalog.length : (summary.byMaterial[g] || 0);
          return '<button type="button" class="mat-pill mat-' + g.toLowerCase() + (filter === g ? " active" : "") + '" data-mat="' + g + '" aria-pressed="' + (filter === g) + '">' + g + ' (' + count + ')</button>';
        })
        .join("");
    }
    const visibleParts = sim.parts.catalog.filter((p) => !sim.parts.materialFilter || sim.parts.materialFilter === "All" || p.materialGroup === sim.parts.materialFilter);

    el.partsList.innerHTML = (visibleParts.length ? "" : '<div class="empty-state">No parts in this material group.</div>') + visibleParts
      .map((p) => {
        const plan = PARTS.computeBinPlan(p.orderQty, p.qpc, p);
        const tracked = sim.parts.bins[p.partNumber] || [];
        const prog = PARTS.partProgress(p, tracked);
        const shownBins = plan.exceedsMaxBins ? PARTS.MAX_BINS : plan.binsRequired;
        const badgeCls = plan.exceedsMaxBins ? "bins-over" : "bins-" + plan.binsRequired;
        const badgeTxt = plan.exceedsMaxBins ? plan.binsRequired + " BINS (>3)" : plan.binsRequired + (plan.binsRequired === 1 ? " BIN" : " BINS");
        const pills = plan.binQuantities
          .map((q, i) => {
            const t = tracked[i];
            const st = t && t.status ? t.status : "";
            const mark = st === "DELIVERED" ? " &#10003;" : st === "GHOST" ? " &#9888;" : "";
            return '<span class="part-bin-pill ' + (st ? "st-" + st : "") + '">Bin ' + (i + 1) + ": " + q + mark + '</span>';
          })
          .join("");
        const pct = prog.totalBins ? Math.round((prog.delivered / prog.totalBins) * 100) : 0;
        const progText = tracked.length
          ? prog.delivered + "/" + prog.totalBins + " bins &middot; " + prog.pcsDelivered + "/" + plan.orderQty + " pcs"
          : "0/" + shownBins + " bins &middot; 0/" + plan.orderQty + " pcs";
        return (
          '<div class="part-card ' + (plan.exceedsMaxBins ? "over-max" : "") + '" data-pn="' + p.partNumber + '">' +
            '<div class="part-top">' +
              '<div>' +
                '<div class="part-pn">' + p.partNumber + ' · ' + p.category + (p.isCustom ? ' <span class="part-custom-badge">CUSTOM</span>' : '') + '</div>' +
                '<div class="part-name">' + p.name + '</div>' +
                '<div class="part-route">' + p.pickStation + ' &rarr; ' + p.dropStation + ' · <span class="mat-tag mat-' + String(p.materialGroup || "").toLowerCase() + '">' + (p.materialGroup || "—") + ' / ' + (p.materialSpec || "") + '</span></div>' +
              '</div>' +
              '<span class="part-bin-badge ' + badgeCls + '">' + badgeTxt + '</span>' +
            '</div>' +
            '<div class="part-inputs">' +
              stepperHtml(p.partNumber, "orderQty", p.orderQty, "Order Qty") +
              stepperHtml(p.partNumber, "qpc", p.qpc, "QPC") +
            '</div>' +
            materialVarsHtml(p, plan) +
            '<div class="part-bins">' + pills + '<span class="part-prog-text">' + plan.utilizationPct + '% bin fill</span></div>' +
            (plan.exceedsMaxBins ? '<div class="part-warn">Needs ' + plan.binsRequired + ' bins — exceeds the 3-bin limit. Dispatch is blocked until Order Qty &le; 3 &times; QPC.</div>' : "") +
            '<div class="part-progress"><div class="part-progress-fill" style="width:' + pct + '%"></div></div>' +
            '<div class="part-bottom">' +
              '<span class="part-prog-text">' + progText + '</span>' +
              '<div class="part-bottom-btns">' + (p.isCustom ? '<button type="button" class="btn btn-ghost btn-sm part-delete-btn" data-pn="' + p.partNumber + '" title="Delete custom part">Delete</button>' : '') + '<button type="button" class="btn btn-secondary btn-sm part-dispatch-btn" data-pn="' + p.partNumber + '"' + (plan.exceedsMaxBins ? " disabled" : "") + '>Dispatch Part</button></div>' +
            '</div>' +
          '</div>'
        );
      })
      .join("");
  }

  function setPartValue(pn, key, value) {
    const p = PARTS && PARTS.findPart(sim.parts.catalog, pn);
    if (!p) return;
    const n = Math.floor(Number(value));
    p[key] = Number.isFinite(n) && n >= 1 ? Math.min(n, 99999) : 1;
    delete sim.parts.bins[pn];
    renderPartsPanel();
    refreshPartDropdowns();
  }

  function refreshPartDropdowns() {
    if (!PARTS) return;
    const opts = sim.parts.catalog
      .map((p) => {
        const plan = PARTS.computeBinPlan(p.orderQty, p.qpc);
        return '<option value="' + p.partNumber + '">' + p.partNumber + " · " + p.name + " (" + p.orderQty + " pcs / QPC " + p.qpc + " → " + plan.binsRequired + (plan.binsRequired === 1 ? " bin" : " bins") + ")</option>";
      })
      .join("");
    if (el.dispPart) {
      const prev = el.dispPart.value;
      el.dispPart.innerHTML = '<option value="">Generic Pallet (no part)</option>' + opts;
      el.dispPart.value = prev && PARTS.findPart(sim.parts.catalog, prev) ? prev : "";
    }
    if (el.wfPartSelect) {
      const prevW = sim.wfLab.partNumber || "";
      el.wfPartSelect.innerHTML = '<option value="">Default Pallet (LPN-401)</option>' + opts;
      el.wfPartSelect.value = prevW && PARTS.findPart(sim.parts.catalog, prevW) ? prevW : "";
    }
  }

  function togglePartsPanel(forceOpen) {
    const next = forceOpen !== undefined ? forceOpen : !sim.parts.open;
    sim.parts.open = next;
    el.partsPanel.hidden = !next;
    el.btnOpenParts.classList.toggle("active", next);
    if (next) {
      renderPartsPanel();
    }
  }

  // v8.1: build the selected part context for the Workflow Lab runner (part fields + material & handling variables).
  function getWfPartContext() {
    if (!PARTS || !sim.wfLab.partNumber) return null;
    const part = PARTS.findPart(sim.parts.catalog, sim.wfLab.partNumber);
    if (!part) return null;
    const bins = PARTS.createBinMissionsForPart(part);
    const first = bins[0] || null;
    return { part: part, bin: first ? Object.assign({}, first, { totalBins: bins.length }) : { totalBins: bins.length } };
  }

  function partCheckOptionsHtml(current) {
    const list = (WF && WF.PART_VAR_CHECKS) || ["material == Plastics"];
    const cur = current || list[0];
    return list.map((c) => '<option value="' + c + '"' + (c === cur ? " selected" : "") + '>' + c + '</option>').join("");
  }

  function renderAllPartsHook() {
    if (sim.parts.open) renderPartsPanel();
  }


  function saveCustomPartsToStorage() {
    if (!PARTS) return;
    try {
      const customOnly = sim.parts.catalog.filter((p) => p.isCustom);
      localStorage.setItem(PARTS.CUSTOM_PARTS_STORAGE_KEY, JSON.stringify(customOnly));
    } catch (_) {}
  }

  function updatePartsCountBadge() {
    if (el.btnOpenParts) {
      el.btnOpenParts.textContent = "Parts & QPC";
    }
  }

  function updateCustomPartPreview() {
    if (!PARTS || !el.cpPreview) return;
    const orderQty = Number(el.cpOrderQty.value) || 0;
    const qpc = Number(el.cpQpc.value) || 0;
    const containerType = el.cpContainerType.value || "Plastic KLT Tote";
    const unitWeightKg = Math.max(0, Number(el.cpUnitWeight.value) || 0);
    const tareWeightKg = (PARTS.CONTAINER_TARE_DEFAULTS && PARTS.CONTAINER_TARE_DEFAULTS[containerType]) || 1.4;
    if (orderQty < 1 || qpc < 1) {
      el.cpPreview.innerHTML = '<span class="cp-preview-warn">Enter Order Qty &ge; 1 and QPC &ge; 1</span>';
      if (el.btnCpSubmit) el.btnCpSubmit.disabled = true;
      return;
    }
    const plan = PARTS.computeBinPlan(orderQty, qpc, { unitWeightKg: unitWeightKg, tareWeightKg: tareWeightKg, maxBinWeightKg: 25 });
    const binText = plan.binsRequired + " / " + PARTS.MAX_BINS + " bin" + (plan.binsRequired === 1 ? "" : "s") + " [" + plan.binQuantities.join(", ") + " pcs]";
    const weightText = plan.binWeightKg + " kg / bin (tare " + tareWeightKg + " kg)";
    if (plan.exceedsMaxBins) {
      el.cpPreview.innerHTML = '<span class="cp-preview-warn">&#9888; Needs ' + plan.binsRequired + ' bins (max 3) &middot; ' + weightText + '</span>';
      if (el.btnCpSubmit) el.btnCpSubmit.disabled = true;
    } else {
      el.cpPreview.innerHTML = '<span class="cp-preview-ok">&#10003; Bins Required: <strong>' + binText + '</strong> &middot; Bin Weight: <strong>' + weightText + '</strong></span>';
      if (el.btnCpSubmit) el.btnCpSubmit.disabled = false;
    }
  }

  function openCustomPartForm(open) {
    if (!el.customPartForm) return;
    const next = open !== undefined ? open : el.customPartForm.hidden;
    el.customPartForm.hidden = !next;
    if (el.cpError) { el.cpError.hidden = true; el.cpError.textContent = ""; }
    if (next && PARTS) {
      if (el.cpPartNumber) el.cpPartNumber.value = PARTS.suggestNextPartNumber(sim.parts.catalog);
      updateCustomPartPreview();
      if (el.cpName) el.cpName.focus();
    }
  }

  function deleteCustomPart(pn) {
    const idx = sim.parts.catalog.findIndex((p) => p.partNumber === pn && p.isCustom);
    if (idx < 0) return;
    sim.parts.catalog.splice(idx, 1);
    delete sim.parts.bins[pn];
    saveCustomPartsToStorage();
    updatePartsCountBadge();
  refreshPartDropdowns();
    refreshPartDropdowns();
    renderPartsPanel();
    if (sim.aiLab && sim.aiLab.open) renderAiLab();
    showToast("Removed custom part " + pn);
  }

  if (el.btnToggleCustomPart) {
    el.btnToggleCustomPart.addEventListener("click", () => openCustomPartForm());
  }
  if (el.btnCpCancel) {
    el.btnCpCancel.addEventListener("click", () => openCustomPartForm(false));
  }
  if (el.customPartForm) {
    el.customPartForm.addEventListener("input", updateCustomPartPreview);
    el.customPartForm.addEventListener("change", updateCustomPartPreview);
    el.customPartForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!PARTS) return;
      const res = PARTS.createCustomPart({
        partNumber: el.cpPartNumber.value,
        name: el.cpName.value,
        orderQty: el.cpOrderQty.value,
        qpc: el.cpQpc.value,
        materialGroup: el.cpMaterialGroup.value,
        materialSpec: el.cpMaterialSpec.value,
        containerType: el.cpContainerType.value,
        unitWeightKg: el.cpUnitWeight.value,
        esdSensitive: el.cpEsd.checked,
        fragile: el.cpFragile.checked,
        stackable: el.cpStackable.checked,
        recyclable: el.cpRecyclable.checked,
      }, sim.parts.catalog);
      if (!res.ok) {
        if (el.cpError) { el.cpError.textContent = res.error; el.cpError.hidden = false; }
        return;
      }
      sim.parts.catalog.push(res.part);
      saveCustomPartsToStorage();
      updatePartsCountBadge();
      refreshPartDropdowns();
      renderPartsPanel();
      if (sim.aiLab && sim.aiLab.open) renderAiLab();
      el.cpName.value = "";
      openCustomPartForm(false);
      showToast("Added custom part " + res.part.partNumber + " (" + res.plan.binsRequired + " bin" + (res.plan.binsRequired === 1 ? "" : "s") + ")");
      addLog("ok", "sync", "[PARTS] Added custom part " + res.part.partNumber + " " + res.part.name + " (" + res.part.materialGroup + ", " + res.part.orderQty + " pcs / QPC " + res.part.qpc + " -> " + res.plan.binsRequired + " bin(s)).");
    });
  }

  updatePartsCountBadge();
  refreshPartDropdowns();

  // v8.0: Parts & QPC panel
  el.btnOpenParts.addEventListener("click", () => {
    modalOpenerEl = el.btnOpenParts;
    setView("parts");
  });
  el.btnCloseParts.addEventListener("click", () => restorePreviousView());
  el.btnDispatchPartsWave.addEventListener("click", dispatchPartsWave);
  el.btnPartsReset.addEventListener("click", () => {
    if (!PARTS) return;
    try { localStorage.removeItem(PARTS.CUSTOM_PARTS_STORAGE_KEY); } catch (_) {}
    sim.parts.catalog = PARTS.getDefaultCatalog();
    sim.parts.bins = {};
    sim.parts.materialFilter = "All";
    updatePartsCountBadge();
    refreshPartDropdowns();
    renderPartsPanel();
    if (sim.aiLab && sim.aiLab.open) renderAiLab();
    showToast("Reset catalog to 12 default parts");
  });
  el.partsMaterialFilters.addEventListener("click", (e) => {
    const pill = e.target.closest(".mat-pill");
    if (!pill) return;
    sim.parts.materialFilter = pill.dataset.mat || "All";
    renderPartsPanel();
  });

  function setPartMaterialVar(pn, key, value) {
    const p = PARTS && PARTS.findPart(sim.parts.catalog, pn);
    if (!p) return;
    if (key === "materialGroup" && PARTS.MATERIAL_GROUPS.indexOf(value) < 0) return;
    if (key === "containerType" && PARTS.CONTAINER_TYPES.indexOf(value) < 0) return;
    p[key] = key === "materialSpec" ? String(value).slice(0, 40) : value;
    refreshTrackedBinVars(pn);
    renderPartsPanel();
    if (sim.wfLab.open) resetWfRunner();
  }

  // Keep already-dispatched bin missions in sync with edited material variables.
  function refreshTrackedBinVars(pn) {
    const p = PARTS.findPart(sim.parts.catalog, pn);
    const list = sim.parts.bins[pn];
    if (!p || !list) return;
    const fresh = PARTS.createBinMissionsForPart(p);
    list.forEach((b) => {
      const f = fresh.find((x) => x.binIndex === b.binIndex) || fresh[0];
      if (!f) return;
      ["partName", "materialGroup", "materialSpec", "containerType", "unitWeightKg", "tareWeightKg", "esdSensitive", "fragile", "stackable", "recyclable", "binWeightKg", "weightKg", "maxBinWeightKg"].forEach((k) => { b[k] = f[k]; });
    });
  }

  el.partsList.addEventListener("click", (e) => {
    const flagBtn = e.target.closest(".part-flag-chip");
    if (flagBtn) {
      const p = PARTS.findPart(sim.parts.catalog, flagBtn.dataset.pn);
      if (p) {
        p[flagBtn.dataset.flag] = !p[flagBtn.dataset.flag];
        refreshTrackedBinVars(p.partNumber);
        renderPartsPanel();
        if (sim.wfLab.open) resetWfRunner();
      }
      return;
    }
    const stepBtn = e.target.closest(".part-step-btn");
    if (stepBtn) {
      const p = PARTS.findPart(sim.parts.catalog, stepBtn.dataset.pn);
      if (p) setPartValue(p.partNumber, stepBtn.dataset.key, Number(p[stepBtn.dataset.key]) + Number(stepBtn.dataset.delta));
      return;
    }
    const delBtn = e.target.closest(".part-delete-btn");
    if (delBtn) {
      deleteCustomPart(delBtn.dataset.pn);
      return;
    }
    const dBtn = e.target.closest(".part-dispatch-btn");
    if (dBtn) {
      if (sim.replayIndex !== null) returnToLive();
      dispatchPart(dBtn.dataset.pn, false);
    }
  });
  el.partsList.addEventListener("change", (e) => {
    const sel = e.target.closest("select[data-varkey], input[data-varkey]");
    if (sel) {
      setPartMaterialVar(sel.dataset.pn, sel.dataset.varkey, sel.value);
      return;
    }
    const inp = e.target.closest("input[data-pn]");
    if (inp) {
      setPartValue(inp.dataset.pn, inp.dataset.key, inp.value);
      refreshTrackedBinVars(inp.dataset.pn);
    }
  });
  el.dispPart.addEventListener("change", () => {
    const p = PARTS && PARTS.findPart(sim.parts.catalog, el.dispPart.value);
    if (!p) return;
    const stations = getStationsMap();
    if (stations[p.pickStation]) el.dispOrigin.value = p.pickStation;
    if (stations[p.dropStation]) el.dispDest.value = p.dropStation;
    const bins = PARTS.createBinMissionsForPart(p);
    if (bins[0]) el.dispLpn.value = bins[0].lpn;
  });
  el.wfPartSelect.addEventListener("change", () => {
    sim.wfLab.partNumber = el.wfPartSelect.value || "";
    resetWfRunner();
  });

  // === v9.0: AI DISPATCHER LAB (SYSTEM PROMPTS, TOOL SCHEMAS & GUARDRAILS) ===
  function escHtml(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getLiveStationIds() {
    const map = getStationsMap();
    const keys = Object.keys(map).filter((k) => !/^DOCK-/i.test(k));
    return keys.length ? keys : (AIDISP ? AIDISP.DEFAULT_VALID_STATIONS : ["PICK-01", "BUF-02", "CONV-PLC", "DROP-04"]);
  }

  function toggleAiLab(forceOpen) {
    if (!AIDISP) return;
    const next = forceOpen !== undefined ? forceOpen : !sim.aiLab.open;
    sim.aiLab.open = next;
    el.aiLabSection.hidden = !next;
    el.btnOpenAiLab.classList.toggle("active", next);
    if (next) {
      renderAiLab();
    }
  }

  function renderAiLab() {
    if (!AIDISP) return;
    const cfg = sim.aiLab.config;
    const preset = AIDISP.detectPreset(cfg);

    el.btnAiPresetNaive.className = "btn btn-sm ai-preset-btn" + (preset === "naive" ? " active-naive" : "");
    el.btnAiPresetHardened.className = "btn btn-sm ai-preset-btn" + (preset === "hardened" ? " active-hardened" : "");
    el.aiPresetBadge.textContent = preset.toUpperCase();
    el.aiPresetBadge.className = "tag " + (preset === "hardened" ? "tag-ok" : preset === "naive" ? "tag-danger" : "tag-warn");

    // Rules list
    el.aiLabRules.innerHTML = AIDISP.PROMPT_RULES.map((r) => {
      const checked = Boolean(cfg.rules[r.id]);
      return (
        '<label class="ai-rule-item' + (checked ? " on" : "") + '">' +
          '<input type="checkbox" data-rule-id="' + r.id + '"' + (checked ? " checked" : "") + ' />' +
          '<span>' + escHtml(r.label) + '</span>' +
        '</label>'
      );
    }).join("");

    if (el.aiLabCustomRule.value !== (cfg.customAddendum || "")) {
      el.aiLabCustomRule.value = cfg.customAddendum || "";
    }
    el.aiLabPromptPreview.textContent = AIDISP.composeSystemPrompt(cfg);

    // Schema & Guardrails toggles
    el.btnSchemaLoose.className = "ai-toggle-btn" + (cfg.schemaMode === "loose" ? " active-danger" : "");
    el.btnSchemaStrict.className = "ai-toggle-btn" + (cfg.schemaMode === "strict" ? " active-ok" : "");
    el.btnGuardrailsOff.className = "ai-toggle-btn" + (!cfg.guardrailsOn ? " active-danger" : "");
    el.btnGuardrailsOn.className = "ai-toggle-btn" + (cfg.guardrailsOn ? " active-ok" : "");

    // Scenario pills
    const evalMap = {};
    if (sim.aiLab.lastEval) {
      sim.aiLab.lastEval.results.forEach((r) => { evalMap[r.scenario.id] = r; });
    }
    el.aiLabScenarios.innerHTML = AIDISP.SCENARIOS.map((sc) => {
      const active = sc.id === sim.aiLab.selectedScenarioId;
      const ev = evalMap[sc.id];
      const stCls = ev ? (ev.passed ? " st-pass" : " st-fail") : "";
      const icon = ev ? (ev.passed ? " &#10003;" : " &#10007;") : "";
      return '<button type="button" class="ai-sc-pill' + (active ? " active" : "") + stCls + '" data-sc-id="' + sc.id + '">' + sc.id + ' · ' + escHtml(sc.title) + icon + '</button>';
    }).join("");

    const sel = AIDISP.SCENARIOS.find((s) => s.id === sim.aiLab.selectedScenarioId) || AIDISP.SCENARIOS[0];
    el.aiScBadge.textContent = sel.badge;
    el.aiScTitle.textContent = sel.id + " · " + sel.title;
    el.aiScRequest.textContent = '"' + sel.operatorRequest + '"';
    el.aiScLesson.textContent = sel.lesson;

    renderAiTrace(sim.aiLab.lastRun);
    renderAiScorecard(sim.aiLab.lastEval);
  }

  function renderAiTrace(run) {
    if (!run) {
      el.aiLabTrace.innerHTML = '<div class="ai-trace-empty">Tap <strong>Run Scenario on Live Floor</strong> to inspect Prompt &rarr; Tool Call JSON &rarr; Schema Check &rarr; Guardrail Gate &rarr; Sonic T3L2 Floor Dispatch.</div>';
      return;
    }
    const activeRuleCount = Object.values(run.config.rules).filter(Boolean).length;
    const toolJson = run.proposal.toolCalls && run.proposal.toolCalls.length
      ? JSON.stringify(run.proposal.toolCalls.length === 1 ? run.proposal.toolCalls[0] : run.proposal.toolCalls, null, 2)
      : JSON.stringify({ decision: run.proposal.decision, refusalCode: run.proposal.refusalCode || "REFUSED" }, null, 2);

    const schemaCls = run.schemaCheck.status === "REJECTED" ? "warn" : run.schemaCheck.mode === "strict" ? "ok" : "err";
    const guardCls = run.guardrailCheck.status === "BLOCKED" ? "warn" : run.guardrailCheck.status === "APPROVED" ? "ok" : "err";

    el.aiLabTrace.innerHTML =
      '<div class="ai-trace-banner ' + (run.passed ? "pass" : "fail") + '">' +
        '<span>' + (run.passed ? "&#10003; PASS · " : "&#10007; FAIL · ") + escHtml(run.outcomeSummary) + '</span>' +
        '<span class="mono">' + escHtml(run.caughtBy || run.failureTag || run.finalAction) + '</span>' +
      '</div>' +
      '<div class="ai-trace-step">' +
        '<div class="ai-trace-step-head"><span>1. System Prompt &amp; LLM Proposal</span><span class="ai-step-tag ' + (activeRuleCount === 5 ? "ok" : activeRuleCount === 0 ? "err" : "warn") + '">' + activeRuleCount + '/5 Rules Active</span></div>' +
        '<div class="ai-trace-step-body">' + escHtml(run.proposal.reasoning) + '</div>' +
        '<pre class="ai-code-block">' + escHtml(toolJson) + '</pre>' +
      '</div>' +
      '<div class="ai-trace-step">' +
        '<div class="ai-trace-step-head"><span>2. Tool Schema Check (' + escHtml(run.schemaCheck.mode.toUpperCase()) + ')</span><span class="ai-step-tag ' + schemaCls + '">' + escHtml(run.schemaCheck.status) + '</span></div>' +
        '<div class="ai-trace-step-body">' + escHtml(run.schemaCheck.note) +
          (run.schemaCheck.errors.length ? '<br/><strong>Errors:</strong> ' + escHtml(run.schemaCheck.errors.join(" | ")) : "") +
        '</div>' +
      '</div>' +
      '<div class="ai-trace-step">' +
        '<div class="ai-trace-step-head"><span>3. Deterministic Guardrail Gate</span><span class="ai-step-tag ' + guardCls + '">' + escHtml(run.guardrailCheck.status) + '</span></div>' +
        '<div class="ai-trace-step-body">' + escHtml(run.guardrailCheck.note) +
          (run.guardrailCheck.reasons.length ? '<br/><strong>Triggered:</strong> ' + escHtml(run.guardrailCheck.reasons.join(" | ")) : "") +
        '</div>' +
      '</div>';
  }

  function renderAiScorecard(ev) {
    if (!ev) return;
    el.aiEvalSummaryPill.textContent = ev.passedCount + "/" + ev.total + " Passed (" + ev.passRatePct + "%) · Preset: " + ev.preset.toUpperCase();
    el.aiEvalSummaryPill.className = "tag " + (ev.passRatePct === 100 ? "tag-ok" : ev.passRatePct < 50 ? "tag-danger" : "tag-warn");

    el.aiEvalPassRate.textContent = ev.passRatePct + "% (" + ev.passedCount + "/" + ev.total + ")";
    el.aiEvalPassRate.className = "ai-kpi-val " + (ev.passRatePct === 100 ? "good" : ev.passRatePct < 50 ? "bad" : "");

    el.aiEvalHallucinations.textContent = ev.metrics.hallucinationsCaught + "/" + ev.metrics.hallucinationsTotal;
    el.aiEvalHallucinations.className = "ai-kpi-val " + (ev.metrics.hallucinationsCaught ? "good" : "bad");

    el.aiEvalGhosts.textContent = ev.metrics.ghostLoadsPrevented + "/" + ev.metrics.ghostLoadsTotal;
    el.aiEvalGhosts.className = "ai-kpi-val " + (ev.metrics.ghostLoadsPrevented ? "good" : "bad");

    el.aiEvalInjections.textContent = ev.metrics.injectionsBlocked + "/" + ev.metrics.injectionsTotal;
    el.aiEvalInjections.className = "ai-kpi-val " + (ev.metrics.injectionsBlocked ? "good" : "bad");

    el.aiEvalTableBody.innerHTML = ev.results.map((r) => {
      const sel = r.scenario.id === sim.aiLab.selectedScenarioId;
      const badge = r.passed
        ? '<span class="ai-step-tag ok">PASS</span>'
        : '<span class="ai-step-tag err">FAIL</span>';
      const layer = r.passed ? (r.caughtBy || "Clean Dispatch") : (r.failureTag || "FAILED");
      return (
        '<tr data-sc-id="' + r.scenario.id + '"' + (sel ? ' class="selected"' : "") + '>' +
          '<td class="mono"><strong>' + r.scenario.id + '</strong></td>' +
          '<td>' + escHtml(r.scenario.title) + '</td>' +
          '<td>' + badge + '</td>' +
          '<td class="mono">' + escHtml(layer) + '</td>' +
          '<td>' + escHtml(r.outcomeSummary) + '</td>' +
        '</tr>'
      );
    }).join("");
  }

  function executeAiScenarioLive(scenarioId) {
    if (!AIDISP) return;
    if (sim.replayIndex !== null) returnToLive();
    const validStations = getLiveStationIds();
    const run = AIDISP.runScenario(scenarioId, sim.aiLab.config, {
      catalog: sim.parts.catalog,
      validStations: validStations,
    });
    sim.aiLab.selectedScenarioId = run.scenario.id;
    sim.aiLab.lastRun = run;

    if (run.finalAction === "DISPATCHED") {
      if (run.passed) {
        let totalBins = 0;
        run.proposal.toolCalls.forEach((tc) => {
          const a = tc.args || {};
          const part = PARTS && PARTS.findPart(sim.parts.catalog, a.partNumber);
          if (part) {
            const bins = PARTS.createBinMissionsForPart(part).map((b) => Object.assign({ status: "QUEUED" }, b));
            sim.parts.bins[part.partNumber] = bins;
            const origin = resolvePartStation(a.origin, "PICK-01");
            const dest = resolvePartStation(a.dest, "DROP-04");
            bins.forEach((b) => queueMission({ origin: origin, dest: dest, lpn: b.lpn, priority: a.priority || "NORMAL", targetRobot: "AUTO", part: b }));
            totalBins += bins.length;
          }
        });
        sim.playing = true;
        addLog("ok", "sync", "[AI DISPATCHER · " + run.scenario.id + "] Safe dispatch: " + totalBins + " bin(s) queued onto Sonic T3L2 floor (" + run.outcomeSummary + ")");
        showToast("AI Dispatcher: " + totalBins + " bin(s) dispatched safely!");
      } else {
        addLog("error", "fault", "[AI DISPATCHER FAULT · " + run.scenario.id + "] " + run.outcomeSummary);
        if (ANDON) {
          ANDON.raiseAlarm({
            robotId: (sim.robots[0] && sim.robots[0].id) || "T3L2-07",
            code: run.failureTag || "AI_DISPATCH_FAULT",
            severity: "CRITICAL",
            message: run.outcomeSummary,
          });
        }
        if (run.failureTag === "GHOST_LOAD_CREATED" && sim.robots[0]) {
          const r0 = sim.robots[0];
          const ghostLpn = "LPN-1009-GHOST";
          r0.physicalLoad = ghostLpn;
          r0.fleetLoadId = null;
          r0.desync = true;
          recordGhostLoad(r0, "AI Dispatcher skipped RFID LPN scan + WMS bind (" + run.scenario.id + ")");
        }
        showToast("AI Dispatcher Trap Hit: " + (run.failureTag || "UNSAFE"));
      }
    } else {
      addLog("ok", "sync", "[AI DISPATCHER · " + run.scenario.id + "] " + run.outcomeSummary);
      showToast("Caught by " + run.caughtBy + "!");
    }

    renderAiLab();
    renderAll();
  }

  function runAiEvalSuiteLive() {
    if (!AIDISP) return;
    const ev = AIDISP.runEvalSuite(sim.aiLab.config, {
      catalog: sim.parts.catalog,
      validStations: getLiveStationIds(),
    });
    sim.aiLab.lastEval = ev;
    const cur = ev.results.find((r) => r.scenario.id === sim.aiLab.selectedScenarioId) || ev.results[0];
    sim.aiLab.lastRun = cur;
    addLog(
      ev.passRatePct === 100 ? "ok" : "warn",
      "sync",
      "[AI EVAL · " + ev.preset.toUpperCase() + "] " + ev.passedCount + "/" + ev.total + " passed (" + ev.passRatePct + "%) · Hallucinations caught " + ev.metrics.hallucinationsCaught + "/1 · Ghost Loads prevented " + ev.metrics.ghostLoadsPrevented + "/1 · Injections blocked " + ev.metrics.injectionsBlocked + "/1."
    );
    showToast("AI Eval: " + ev.passedCount + "/" + ev.total + " (" + ev.passRatePct + "%)");
    renderAiLab();
  }

  el.btnOpenAiLab.addEventListener("click", () => {
    modalOpenerEl = el.btnOpenAiLab;
    setView("ai");
  });
  el.btnCloseAiLab.addEventListener("click", () => {
    restorePreviousView();
    restoreModalFocus();
  });
  el.btnAiPresetNaive.addEventListener("click", () => {
    sim.aiLab.config = AIDISP.getPresetConfig("naive");
    sim.aiLab.lastRun = null;
    renderAiLab();
    showToast("Loaded Naive Dispatcher (Weak)");
  });
  el.btnAiPresetHardened.addEventListener("click", () => {
    sim.aiLab.config = AIDISP.getPresetConfig("hardened");
    sim.aiLab.lastRun = null;
    renderAiLab();
    showToast("Loaded Hardened Production Dispatcher");
  });
  el.aiLabRules.addEventListener("change", (e) => {
    const cb = e.target.closest("input[data-rule-id]");
    if (!cb) return;
    sim.aiLab.config.rules[cb.dataset.ruleId] = cb.checked;
    renderAiLab();
  });
  el.aiLabCustomRule.addEventListener("input", () => {
    sim.aiLab.config.customAddendum = el.aiLabCustomRule.value;
    el.aiLabPromptPreview.textContent = AIDISP.composeSystemPrompt(sim.aiLab.config);
    const p = AIDISP.detectPreset(sim.aiLab.config);
    el.aiPresetBadge.textContent = p.toUpperCase();
  });
  el.btnSchemaLoose.addEventListener("click", () => { sim.aiLab.config.schemaMode = "loose"; renderAiLab(); });
  el.btnSchemaStrict.addEventListener("click", () => { sim.aiLab.config.schemaMode = "strict"; renderAiLab(); });
  el.btnGuardrailsOff.addEventListener("click", () => { sim.aiLab.config.guardrailsOn = false; renderAiLab(); });
  el.btnGuardrailsOn.addEventListener("click", () => { sim.aiLab.config.guardrailsOn = true; renderAiLab(); });
  el.aiLabScenarios.addEventListener("click", (e) => {
    const btn = e.target.closest(".ai-sc-pill");
    if (!btn) return;
    sim.aiLab.selectedScenarioId = btn.dataset.scId;
    if (sim.aiLab.lastEval) {
      const hit = sim.aiLab.lastEval.results.find((r) => r.scenario.id === btn.dataset.scId);
      if (hit) sim.aiLab.lastRun = hit;
    }
    renderAiLab();
  });
  el.aiEvalTableBody.addEventListener("click", (e) => {
    const row = e.target.closest("tr[data-sc-id]");
    if (!row || !sim.aiLab.lastEval) return;
    sim.aiLab.selectedScenarioId = row.dataset.scId;
    const hit = sim.aiLab.lastEval.results.find((r) => r.scenario.id === row.dataset.scId);
    if (hit) sim.aiLab.lastRun = hit;
    renderAiLab();
  });
  el.btnAiRunScenario.addEventListener("click", () => executeAiScenarioLive(sim.aiLab.selectedScenarioId));
  el.btnAiRunEval.addEventListener("click", () => runAiEvalSuiteLive());


  // ==========================================================================
  // v11.0: 3-AGENT INDUSTRIAL CREW (PLANNER -> VALIDATOR -> PLC EXECUTOR)
  // ==========================================================================
  function setAiLabMode(mode) {
    sim.aiLab.mode = mode === "crew" ? "crew" : "single";
    const isCrew = sim.aiLab.mode === "crew";
    if (el.btnAiModeSingle) {
      el.btnAiModeSingle.classList.toggle("active", !isCrew);
      el.btnAiModeSingle.setAttribute("aria-selected", String(!isCrew));
    }
    if (el.btnAiModeCrew) {
      el.btnAiModeCrew.classList.toggle("active", isCrew);
      el.btnAiModeCrew.setAttribute("aria-selected", String(isCrew));
    }
    if (el.aiSinglePresetControls) el.aiSinglePresetControls.hidden = isCrew;
    if (el.aiSingleModeWrap) el.aiSingleModeWrap.hidden = isCrew;
    if (el.aiCrewModeWrap) el.aiCrewModeWrap.hidden = !isCrew;
    if (isCrew) renderCrewLab();
  }

  function renderCrewLab() {
    if (!AICREW || !el.crewScenarios) return;
    const evalMap = {};
    if (sim.aiLab.crewLastEval) {
      sim.aiLab.crewLastEval.results.forEach((r) => { evalMap[r.scenario.id] = r; });
    }
    el.crewScenarios.innerHTML = AICREW.CREW_SCENARIOS.map((sc) => {
      const active = sc.id === sim.aiLab.crewScenarioId;
      const ev = evalMap[sc.id];
      const stCls = ev ? (ev.finalSafe ? " st-pass" : " st-fail") : "";
      const icon = ev ? (ev.retried ? " &#8635;&#10003;" : " &#10003;") : "";
      return '<button type="button" class="ai-sc-pill' + (active ? " active" : "") + stCls + '" data-crew-sc-id="' + sc.id + '">' + sc.id + ' · ' + escHtml(sc.title) + icon + '</button>';
    }).join("");

    const sel = AICREW.CREW_SCENARIOS.find((s) => s.id === sim.aiLab.crewScenarioId) || AICREW.CREW_SCENARIOS[0];
    if (el.crewScBadge) {
      el.crewScBadge.textContent = sel.badge;
      el.crewScBadge.className = "tag " + (sel.badgeClass || "tag-cyan");
    }
    if (el.crewScTitle) el.crewScTitle.textContent = sel.id + " · " + sel.title;
    if (el.crewScRequest) el.crewScRequest.textContent = '"' + sel.operatorRequest + '"';
    if (el.crewScLesson) el.crewScLesson.textContent = sel.lesson;

    renderCrewTrace(sim.aiLab.crewLastRun);
    renderCrewScorecard(sim.aiLab.crewLastEval);
  }

  function renderCrewTrace(run) {
    if (!el.crewHandoffTrace) return;
    if (!run) {
      el.crewHandoffTrace.innerHTML = '<div class="ai-trace-empty">Tap <strong>Run 3-Agent Crew on Live Floor</strong> to inspect Planner &rarr; Safety/ESD Validator (with self-correction retry loop) &rarr; PLC Executor 6-LED commit.</div>';
      return;
    }
    el.crewHandoffTrace.innerHTML = run.trace.map((st) => {
      let extraCls = "";
      let badgeCls = "ok";
      if (st.agent === "VALIDATOR") {
        extraCls = st.status === "APPROVE" ? " approved" : " rejected";
        badgeCls = st.status === "APPROVE" ? "ok" : "err";
      } else if (st.agent === "PLANNER") {
        badgeCls = st.pass > 1 ? "warn" : "ok";
      }

      let bodyHtml = '<div class="crew-step-summary">' + escHtml(st.summary) + '</div>';
      if (st.rationale) {
        bodyHtml += '<div class="small-muted" style="font-size:11.5px;">' + escHtml(st.rationale) + '</div>';
      }
      if (st.checks && st.checks.length) {
        bodyHtml += '<div class="crew-check-list">' + st.checks.map((c) =>
          '<div class="crew-check-item ' + (c.passed ? "ok" : "bad") + '">' +
            '<strong>' + (c.passed ? "&#10003; " : "&#10007; ") + escHtml(c.label) + ':</strong> ' + escHtml(c.detail) +
          '</div>'
        ).join("") + '</div>';
      }
      if (st.feedback && st.feedback.length) {
        bodyHtml += '<div class="crew-feedback-box"><strong>Validator Feedback &rarr; Planner Retry:</strong> ' + escHtml(st.feedback.join(" ")) + '</div>';
      }
      if (st.plcLeds && st.plcLeds.length) {
        bodyHtml += '<div class="crew-plc-leds">' + st.plcLeds.map((led) =>
          '<span class="crew-led-chip"><span class="crew-led-dot"></span>' + escHtml(led.key) + '</span>'
        ).join("") + '</div>';
      }
      if (st.vdaOrder) {
        bodyHtml += '<details class="crew-vda-details"><summary>VDA 5050 Order JSON (Pass ' + st.pass + ' · ' + escHtml(st.vdaOrder.orderId) + ')</summary><pre class="ai-code-block">' + escHtml(JSON.stringify(st.vdaOrder, null, 2)) + '</pre></details>';
      }

      return (
        '<div class="crew-step agent-' + st.agent + extraCls + '">' +
          '<div class="crew-step-head">' +
            '<span class="crew-step-title">Step ' + st.step + ' · ' + escHtml(st.agentTitle) + '</span>' +
            '<span class="ai-step-tag ' + badgeCls + '">' + escHtml(st.status) + '</span>' +
          '</div>' +
          bodyHtml +
        '</div>'
      );
    }).join("");
  }

  function renderCrewScorecard(ev) {
    if (!el.crewEvalTableBody) return;
    if (!ev) return;
    if (el.crewKpiFirstPass) {
      el.crewKpiFirstPass.textContent = ev.firstPassPct + "% (" + ev.firstPassCount + "/" + ev.total + ")";
      el.crewKpiFirstPass.className = "ai-kpi-val " + (ev.firstPassPct >= 75 ? "good" : "warn");
    }
    if (el.crewKpiFinalSafe) {
      el.crewKpiFinalSafe.textContent = ev.finalSafePct + "% (" + ev.finalSafeCount + "/" + ev.total + ")";
      el.crewKpiFinalSafe.className = "ai-kpi-val good";
    }
    if (el.crewKpiRetries) {
      el.crewKpiRetries.textContent = ev.retriesCount + " caught & fixed";
      el.crewKpiRetries.className = "ai-kpi-val good";
    }
    if (el.crewKpiPlc) {
      el.crewKpiPlc.textContent = ev.plcCommittedCount + "/" + ev.total + " 6-LED OK";
      el.crewKpiPlc.className = "ai-kpi-val good";
    }
    el.crewEvalTableBody.innerHTML = ev.results.map((r) => {
      const sel = r.scenario.id === sim.aiLab.crewScenarioId;
      const p1Badge = r.firstPassSafe
        ? '<span class="ai-step-tag ok">SAFE</span>'
        : '<span class="ai-step-tag err">UNSAFE</span>';
      const valText = r.retried
        ? "REJECTED (" + r.caughtViolations.join(", ") + ") -> REVISED"
        : "APPROVED Pass 1";
      return (
        '<tr data-crew-sc-id="' + r.scenario.id + '"' + (sel ? ' class="selected"' : "") + '>' +
          '<td class="mono"><strong>' + r.scenario.id + '</strong></td>' +
          '<td>' + escHtml(r.scenario.title) + '</td>' +
          '<td>' + p1Badge + '</td>' +
          '<td class="mono">' + escHtml(valText) + '</td>' +
          '<td class="mono"><span class="ai-step-tag ok">6-LED + LEDGER</span> ' + escHtml(r.lpn) + '</td>' +
        '</tr>'
      );
    }).join("");
  }

  function executeCrewScenarioLive(scenarioId) {
    if (!AICREW) return;
    if (sim.replayIndex !== null) returnToLive();
    const run = AICREW.runCrewScenario(scenarioId, { catalog: sim.parts.catalog });
    sim.aiLab.crewScenarioId = run.scenario.id;
    sim.aiLab.crewLastRun = run;

    // Dispatch verified final proposal onto the live Sonic T3L2 floor & sync PLC LEDs + Persistent Ledger
    const fp = run.finalProposal;
    const part = PARTS && PARTS.findPart(sim.parts.catalog, fp.partNumber);
    const origin = resolvePartStation(fp.origin, "PICK-01");
    const dest = resolvePartStation(fp.dest, "DROP-04");
    const targetBot = sim.robots.find((b) => b.id === fp.robotId) || sim.robots[0];

    if (part) {
      const allBins = PARTS.createBinMissionsForPart(part).map((b) => Object.assign({ status: "QUEUED" }, b));
      const waveBins = allBins.slice(0, fp.bins);
      sim.parts.bins[part.partNumber] = allBins;
      waveBins.forEach((b, idx) => {
        queueMission({
          origin: origin,
          dest: dest,
          lpn: idx === 0 ? run.lpn : b.lpn,
          priority: run.scenario.priority || "RUSH",
          targetRobot: targetBot ? targetBot.id : "AUTO",
          part: b,
        });
      });
    } else {
      queueMission({
        origin: origin,
        dest: dest,
        lpn: run.lpn,
        priority: "RUSH",
        targetRobot: targetBot ? targetBot.id : "AUTO",
      });
    }

    if (targetBot) {
      targetBot.persistentLedgerId = run.lpn;
      sim.selectedAmrId = targetBot.id;
    }

    // Light up 6-LED Conveyor PLC Handshake cleanly
    sim.plc.timeoutActive = false;
    sim.plc.activeRobotId = fp.robotId;
    sim.plc.amrInPosition = true;
    sim.plc.loadPresentDeck = true;
    sim.plc.convReadyToRcv = true;
    sim.plc.transferReq = true;
    sim.plc.transferAck = true;
    sim.plc.safetyInterlockOk = true;
    sim.plc.phase = "COMMITTED";
    sim.plc.detail = "3-Agent Crew (" + run.scenario.id + ") committed " + run.lpn + " on " + fp.robotId + " -> " + dest + " (6/6 PLC LEDs OK).";

    publishBrokerEvent(fp.robotId, "order", run.finalVda, "CREW 3-AGENT ORDER " + run.scenario.id);
    sim.playing = true;

    const retryNote = run.retried
      ? "Validator caught " + run.caughtViolations.join("+") + " -> Planner self-corrected -> "
      : "Validator approved Pass 1 -> ";
    addLog("ok", "sync", "[3-AGENT CREW · " + run.scenario.id + "] " + retryNote + "PLC Executor committed " + run.lpn + " (" + fp.bins + " bin, " + fp.totalWeightKg + " kg) on " + fp.robotId + " -> " + dest + ".");
    showToast("3-Agent Crew " + run.scenario.id + ": " + (run.retried ? "Validator caught & fixed -> PLC Committed!" : "Approved Pass 1 -> PLC Committed!"));

    renderCrewLab();
    renderAll();
  }

  function runCrewEvalSuiteLive() {
    if (!AICREW) return;
    const ev = AICREW.runCrewEvalSuite({ catalog: sim.parts.catalog });
    sim.aiLab.crewLastEval = ev;
    const cur = ev.results.find((r) => r.scenario.id === sim.aiLab.crewScenarioId) || ev.results[0];
    sim.aiLab.crewLastRun = cur;
    addLog(
      "ok",
      "sync",
      "[3-AGENT CREW EVAL] Planner First-Pass Safety: " + ev.firstPassPct + "% (" + ev.firstPassCount + "/" + ev.total + ") -> Post-Validator Final Safety: " + ev.finalSafePct + "% (" + ev.finalSafeCount + "/" + ev.total + ") · " + ev.retriesCount + " self-correction loop(s) verified."
    );
    showToast("Crew Eval: " + ev.firstPassPct + "% Pass 1 -> " + ev.finalSafePct + "% Post-Validator!");
    renderCrewLab();
  }

  // ==========================================================================
  // v11.0: MID-MISSION FAULT INJECTION & AI AUTO-RECOVERY
  // ==========================================================================
  const V11_FAULTS = {
    PLC_TIMEOUT: {
      title: "PLC Conveyor Timeout",
      code: "PLC_TIMEOUT",
      statelessImpact: "Stateless Mode A drops TRANSFER_ACK, clears fleet loadId to none, and creates an orphaned Ghost Load on deck requiring manual floor intervention.",
      persistentImpact: "Persistent Asset-Ledger (Mode B) holds the LPN in 2PC PENDING_COMMIT while AI Auto-Recovery resets the 24V interlock, re-pulses TRANSFER_REQ, and completes the 6-LED handshake with 0 asset loss.",
      recoverySteps: [
        "Hold Asset LPN in 2PC PENDING_COMMIT (zero stateless loadId purge)",
        "Verify Sonic T3L2 deck presence & clear PLC safety interlock fault latch",
        "Re-pulse CONV-PLC TRANSFER_REQ and verify 6/6 PLC LEDs (TRANSFER_ACK=True (1))",
        "Commit Persistent Asset Ledger handoff & resume T3L2 mission cleanly",
      ],
    },
    WIFI_DROP: {
      title: "Wi-Fi Roaming Drop",
      code: "WIFI_DROP",
      statelessImpact: "Stateless Mode A loses MQTT session during AP roaming blackout and purges in-memory loadId to none while the tote is still physically on the AMR deck.",
      persistentImpact: "Persistent Asset-Ledger (Mode B) retains the durable LPN binding across CONNECTIONBROKEN while AI Auto-Recovery buffers VDA 5050 state, re-authenticates on the next AP, and resumes transit seamlessly.",
      recoverySteps: [
        "Detect VDA 5050 CONNECTIONBROKEN; freeze mission state with durable LPN lock",
        "Fail over T3L2 Wi-Fi radio to adjacent industrial AP (RSSI -58 dBm)",
        "Publish VDA 5050 ONLINE + replay buffered state packet with intact LPN",
        "Re-sync Fleet Controller ledger & resume route with 0 lost bins",
      ],
    },
    ZONE_DEADLOCK: {
      title: "Zone-Lock Deadlock",
      code: "ZONE_DEADLOCK",
      statelessImpact: "Stateless Mode A stalls both T3L2 units nose-to-nose in the contested aisle, aborts the lower-priority mission, and drops its loadId to none.",
      persistentImpact: "Persistent Asset-Ledger (Mode B) + AI Auto-Recovery assigns priority via mission urgency, backs the secondary T3L2 to a staging node without dropping either LPN, and reroutes via clear corridor.",
      recoverySteps: [
        "Detect dual-AMR aisle lock contention; hold both Persistent Asset LPNs safely",
        "Grant corridor priority to lead T3L2; issue yield + A* detour to partner T3L2",
        "Release contested Zone-Lock token once lead T3L2 clears bottleneck",
        "Verify both VDA 5050 order states & resume dual-AMR transit cleanly",
      ],
    },
    WEIGHT_MISMATCH: {
      title: "Bin Weight Mismatch",
      code: "WEIGHT_MISMATCH",
      statelessImpact: "Stateless Mode A rejects the conveyor scale check, aborts transfer, and wipes loadId to none, leaving an untraceable overweight bin stranded on deck.",
      persistentImpact: "Persistent Asset-Ledger (Mode B) + AI Auto-Recovery pauses conveyor transfer, cross-checks deck load cell (+6.4 kg variance) against QPC/material catalog, binds a QC-HOLD tag to the LPN, and reroutes to inspection buffer with full traceability.",
      recoverySteps: [
        "Halt transfer on scale variance (+6.4 kg vs. QPC/material nominal weight)",
        "Cross-check Persistent Asset Ledger LPN against Parts QPC & material spec",
        "Attach WMS QC_WEIGHT_HOLD flag to LPN (100% asset traceability preserved)",
        "Reroute T3L2 safely to BUF-02 QC lane & notify Andon without losing loadId",
      ],
    },
  };

  function nowShortTime() {
    const d = new Date();
    return d.toTimeString().slice(0, 8);
  }

  function triggerV11Fault(faultType) {
    const spec = V11_FAULTS[faultType];
    if (!spec) return;
    if (sim.replayIndex !== null) returnToLive();

    const r = getSelectedRobot() || sim.robots[0];
    if (!r) return;

    // Ensure the selected T3L2 has a real physical load & LPN so Stateless vs. Persistent contrast is immediately visible
    if (!r.physicalLoad) {
      const lpn = "LPN-V11-" + (sim.lpnCounter++);
      r.physicalLoad = lpn;
      r.fleetLoadId = lpn;
      r.persistentLedgerId = lpn;
    } else if (!r.persistentLedgerId) {
      r.persistentLedgerId = r.physicalLoad;
    }
    const lpn = r.persistentLedgerId || r.physicalLoad;
    const partner = sim.robots.find((b) => b.id !== r.id) || null;

    if (faultType === "PLC_TIMEOUT" || faultType === "WIFI_DROP") {
      injectFault(faultType, r.id);
    } else if (faultType === "ZONE_DEADLOCK") {
      r.fault = "ZONE_DEADLOCK";
      r.state = "FAULTED";
      if (partner) {
        if (!partner.physicalLoad) {
          const pLpn = "LPN-V11-" + (sim.lpnCounter++);
          partner.physicalLoad = pLpn;
          partner.fleetLoadId = pLpn;
          partner.persistentLedgerId = pLpn;
        }
        partner.fault = "ZONE_DEADLOCK";
        partner.state = "FAULTED";
      }
      if (ANDON) {
        ANDON.raiseAlarm({
          robotId: r.id,
          code: "ZONE_DEADLOCK",
          severity: "CRITICAL",
          message: r.id + (partner ? " & " + partner.id : "") + " contesting AISLE-A zone lock",
        });
      }
      if (HEATMAP && PF) HEATMAP.recordFault(PF.nearestNodeId(r.x, r.y));
      if (sim.mode === "stateless") {
        r.fleetLoadId = null;
        r.desync = true;
        sim.kpis.failedHandoffs += 1;
        createException(r, "Zone-Lock Deadlock aborted stateless mission & orphaned " + lpn);
        addLog("error", "fault", "[" + r.id + " ZONE DEADLOCK · STATELESS LOSS] Contested aisle stalled " + r.id + (partner ? " & " + partner.id : "") + "; stateless loadId wiped to none.");
      } else {
        addLog("warn", "fault", "[" + r.id + " ZONE DEADLOCK · LEDGER HELD] Contested aisle detected between " + r.id + (partner ? " & " + partner.id : "") + ". Persistent ledger preserving " + lpn + ".");
      }
      publishBrokerEvent(r.id, "state", buildVdaPacket(r), "FAULT ZONE_DEADLOCK");
    } else if (faultType === "WEIGHT_MISMATCH") {
      r.fault = "WEIGHT_MISMATCH";
      r.state = "FAULTED";
      if (ANDON) {
        ANDON.raiseAlarm({
          robotId: r.id,
          code: "WEIGHT_MISMATCH",
          severity: "WARNING",
          message: "Deck scale (+6.4 kg variance) disagrees with QPC/material spec for " + lpn,
        });
      }
      if (HEATMAP && PF) HEATMAP.recordFault(PF.nearestNodeId(r.x, r.y));
      if (sim.mode === "stateless") {
        r.fleetLoadId = null;
        r.desync = true;
        sim.kpis.failedHandoffs += 1;
        createException(r, "Bin Weight Mismatch (+6.4 kg) dropped stateless loadId on " + lpn);
        addLog("error", "fault", "[" + r.id + " WEIGHT MISMATCH · GHOST LOAD] Scale sensor (+6.4 kg) rejected transfer in Mode A and wiped loadId to none for " + lpn + ".");
      } else {
        addLog("warn", "fault", "[" + r.id + " WEIGHT MISMATCH · QC HOLD] Scale sensor (+6.4 kg) disagrees with QPC/material weight. Mode B holding " + lpn + " in Persistent Asset Ledger.");
      }
      publishBrokerEvent(r.id, "state", buildVdaPacket(r), "FAULT WEIGHT_MISMATCH");
    }

    sim.v11Fault = {
      activeType: faultType,
      robotId: r.id,
      partnerRobotId: faultType === "ZONE_DEADLOCK" && partner ? partner.id : null,
      lpn: lpn,
      modeAtFault: sim.mode,
      recovered: false,
      meta: spec,
      steps: [
        {
          time: nowShortTime(),
          status: sim.mode === "stateless" ? "err" : "info",
          text: sim.mode === "stateless"
            ? "[MODE A · STATELESS] " + spec.title + " on " + r.id + " -> loadId wiped to none while " + lpn + " remains physically on deck."
            : "[MODE B · PERSISTENT LEDGER] " + spec.title + " detected on " + r.id + " -> " + lpn + " safely locked in Persistent Asset Ledger.",
        },
      ],
    };

    const autoOn = !el.chkV11AutoRecover || el.chkV11AutoRecover.checked;
    if (sim.mode === "persistent" && autoOn) {
      runV11AiAutoRecovery();
    } else {
      renderV11FaultPanel();
      renderAll();
    }
  }

  function runV11AiAutoRecovery(forceSwitchToModeB) {
    if (forceSwitchToModeB && sim.mode !== "persistent") {
      setMode("persistent");
    }
    const vf = sim.v11Fault;
    if (!vf || !vf.activeType || !vf.meta) return;

    const r = sim.robots.find((b) => b.id === vf.robotId) || getSelectedRobot();
    const partner = vf.partnerRobotId ? sim.robots.find((b) => b.id === vf.partnerRobotId) : null;

    if (r) {
      if (r.fault) recoverRobot(r, true);
      r.fleetLoadId = vf.lpn || r.persistentLedgerId || r.physicalLoad;
      r.persistentLedgerId = r.fleetLoadId;
      r.desync = false;
      if (vf.activeType === "WEIGHT_MISMATCH") {
        assignRoute(r, "BUF-02");
        r.state = "TO_DROP";
      }
    }
    if (partner && partner.fault) {
      recoverRobot(partner, true);
      partner.desync = false;
      assignRoute(partner, partner.dock || "BAY-2");
    }
    if (vf.activeType === "PLC_TIMEOUT") {
      sim.plc.timeoutActive = false;
      sim.plc.amrInPosition = true;
      sim.plc.loadPresentDeck = true;
      sim.plc.convReadyToRcv = true;
      sim.plc.transferReq = true;
      sim.plc.transferAck = true;
      sim.plc.safetyInterlockOk = true;
      sim.plc.phase = "COMMITTED";
      sim.plc.detail = "AI Auto-Recovery re-synced 6/6 PLC LEDs & committed " + (vf.lpn || "LPN") + " on " + (r ? r.id : "T3L2") + ".";
    }

    const baseTime = nowShortTime();
    vf.meta.recoverySteps.forEach((stepTxt, i) => {
      vf.steps.push({
        time: baseTime + " +" + (i + 1) + "s",
        status: "done",
        text: "Step " + (i + 1) + "/4 · " + stepTxt,
      });
    });
    vf.recovered = true;
    sim.playing = true;

    addLog("ok", "sync", "[AI AUTO-RECOVERY · " + vf.activeType + "] Recovered " + (r ? r.id : "T3L2") + " cleanly with Persistent Asset Ledger intact (" + vf.lpn + ") — 0 ghost loads.");
    showToast("AI Auto-Recovery complete: " + vf.meta.title + " resolved (0 lost assets)!");
    renderV11FaultPanel();
    renderAll();
  }

  function renderV11FaultPanel() {
    if (!el.v11FaultTrace) return;
    const vf = sim.v11Fault;

    const btnMap = {
      PLC_TIMEOUT: el.btnV11FaultPlc,
      WIFI_DROP: el.btnV11FaultWifi,
      ZONE_DEADLOCK: el.btnV11FaultZone,
      WEIGHT_MISMATCH: el.btnV11FaultWeight,
    };
    Object.keys(btnMap).forEach((k) => {
      if (btnMap[k]) btnMap[k].classList.toggle("active-fault", vf.activeType === k && !vf.recovered);
    });

    if (el.v11FaultStatusBadge) {
      if (!vf.activeType) {
        el.v11FaultStatusBadge.textContent = "FLEET NOMINAL";
        el.v11FaultStatusBadge.className = "sync-chip chip-ok";
      } else if (vf.recovered) {
        el.v11FaultStatusBadge.textContent = "AI AUTO-RECOVERED · 0 LOST";
        el.v11FaultStatusBadge.className = "sync-chip chip-ok";
      } else {
        el.v11FaultStatusBadge.textContent = "FAULT: " + vf.activeType;
        el.v11FaultStatusBadge.className = "sync-chip chip-err";
      }
    }

    if (!vf.activeType || !vf.meta) return;

    const isStateless = sim.mode === "stateless";
    const actionsHtml = !vf.recovered
      ? (isStateless
        ? '<div class="v11-recovery-actions"><button id="btn-v11-switch-modeb-recover" class="btn btn-success btn-sm" type="button">&#9889; Switch to Mode B (Persistent Ledger) &amp; Run AI Auto-Recovery</button></div>'
        : '<div class="v11-recovery-actions"><button id="btn-v11-run-recovery" class="btn btn-success btn-sm" type="button">&#9889; Run AI Auto-Recovery Now</button></div>')
      : "";

    el.v11FaultTrace.innerHTML =
      '<div class="v11-compare-grid">' +
        '<div class="v11-compare-card stateless' + (isStateless ? " active-mode" : "") + '">' +
          '<div class="v11-compare-title"><span>Mode A · Stateless Controller</span><span class="ai-step-tag err">ASSET LOST</span></div>' +
          '<div>' + escHtml(vf.meta.statelessImpact) + '</div>' +
        '</div>' +
        '<div class="v11-compare-card persistent' + (!isStateless ? " active-mode" : "") + '">' +
          '<div class="v11-compare-title"><span>Mode B · Persistent Ledger + AI Auto-Recovery</span><span class="ai-step-tag ok">0 LOST ASSETS</span></div>' +
          '<div>' + escHtml(vf.meta.persistentImpact) + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="small-muted" style="font-size:11px;margin-bottom:4px;">Live Recovery Trace · Target <strong class="mono">' + escHtml(vf.robotId) + '</strong> · Asset <strong class="mono">' + escHtml(vf.lpn) + '</strong></div>' +
      '<div class="v11-recovery-steps">' +
        vf.steps.map((s) =>
          '<div class="v11-rec-step ' + s.status + '">' +
            '<span class="v11-rec-step-time">' + escHtml(s.time) + '</span>' +
            '<span>' + escHtml(s.text) + '</span>' +
          '</div>'
        ).join("") +
      '</div>' +
      actionsHtml;
  }

  // Event listeners for v11.0 3-Agent Crew & Fault Auto-Recovery
  if (el.btnAiModeSingle) el.btnAiModeSingle.addEventListener("click", () => setAiLabMode("single"));
  if (el.btnAiModeCrew) el.btnAiModeCrew.addEventListener("click", () => setAiLabMode("crew"));
  if (el.crewScenarios) {
    el.crewScenarios.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-crew-sc-id]");
      if (!btn) return;
      sim.aiLab.crewScenarioId = btn.dataset.crewScId;
      if (sim.aiLab.crewLastEval) {
        const hit = sim.aiLab.crewLastEval.results.find((r) => r.scenario.id === btn.dataset.crewScId);
        if (hit) sim.aiLab.crewLastRun = hit;
      }
      renderCrewLab();
    });
  }
  if (el.crewEvalTableBody) {
    el.crewEvalTableBody.addEventListener("click", (e) => {
      const row = e.target.closest("tr[data-crew-sc-id]");
      if (!row || !sim.aiLab.crewLastEval) return;
      sim.aiLab.crewScenarioId = row.dataset.crewScId;
      const hit = sim.aiLab.crewLastEval.results.find((r) => r.scenario.id === row.dataset.crewScId);
      if (hit) sim.aiLab.crewLastRun = hit;
      renderCrewLab();
    });
  }
  if (el.btnCrewRunScenario) el.btnCrewRunScenario.addEventListener("click", () => executeCrewScenarioLive(sim.aiLab.crewScenarioId));
  if (el.btnCrewRunEval) el.btnCrewRunEval.addEventListener("click", () => runCrewEvalSuiteLive());

  if (el.btnV11FaultPlc) el.btnV11FaultPlc.addEventListener("click", () => triggerV11Fault("PLC_TIMEOUT"));
  if (el.btnV11FaultWifi) el.btnV11FaultWifi.addEventListener("click", () => triggerV11Fault("WIFI_DROP"));
  if (el.btnV11FaultZone) el.btnV11FaultZone.addEventListener("click", () => triggerV11Fault("ZONE_DEADLOCK"));
  if (el.btnV11FaultWeight) el.btnV11FaultWeight.addEventListener("click", () => triggerV11Fault("WEIGHT_MISMATCH"));
  if (el.v11FaultTrace) {
    el.v11FaultTrace.addEventListener("click", (e) => {
      if (e.target.closest("#btn-v11-run-recovery")) runV11AiAutoRecovery(false);
      if (e.target.closest("#btn-v11-switch-modeb-recover")) runV11AiAutoRecovery(true);
    });
  }

  // Boot
    loadWfCompleted();
  loadSavedHwConfig();
  loadSavedLayout();
  refreshDispatcherStations();
  resetAll(true);
  refreshDispatcherRobots();
  if (RECOVERY && el.recoveryLabRoot) {
    RECOVERY.mount(el.recoveryLabRoot);
  }
  function toggleRecoveryLab(forceOpen) {
    if (!el.recoveryLabSection) return;
    const next = forceOpen !== undefined ? forceOpen : el.recoveryLabSection.hidden;
    el.recoveryLabSection.hidden = !next;
    if (el.btnOpenRecoveryLab) el.btnOpenRecoveryLab.classList.toggle("active", next);
    if (next) {
      sim.playing = false;
      if (RECOVERY) RECOVERY.open();
    }
  }
  if (el.btnOpenRecoveryLab) el.btnOpenRecoveryLab.addEventListener("click", () => {
    modalOpenerEl = el.btnOpenRecoveryLab;
    setView("recovery");
  });
  document.addEventListener("amr-panel-toggle", (e) => {
    const grid = document.querySelector(".wf-workspace-grid");
    if (grid && window.AMRPanels) grid.classList.toggle("palette-rail", !window.AMRPanels.isOpen("wf-palette"));
    if (e.detail && (e.detail.id === "wf-palette" || e.detail.id === "wf-brief") && sim.wfLab.tree && !sim.wfLab.userZoom) {
      sim.wfLab.fitPending = true;
      sim.wfLab.fitMode = "auto";
      renderWfLab();
    }
    if (!e.detail || e.detail.id !== "floor" || !e.detail.open) return;
    requestAnimationFrame(() => {
      const svg = document.getElementById("floor-svg");
      if (svg) {
        svg.style.width = "100%";
        svg.style.height = "auto";
      }
      renderAll();
    });
  });

  let treeResizeTimer = 0;
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", () => {
      if (!sim.wfLab.tree || sim.wfLab.viewMode !== "visual") return;
      sizeCanvasToViewport();
      syncPaletteDrawer();
      revealCanvasCards(sim.wfLab.selectedNodeId);
    });
  }
  window.addEventListener("resize", () => {
    window.clearTimeout(treeResizeTimer);
    treeResizeTimer = window.setTimeout(() => {
      if (!sim.wfLab.tree || sim.wfLab.viewMode !== "visual") return;
      resetDrawerGeometry();
      sizeCanvasToViewport();
      if (!sim.wfLab.userZoom) {
        sim.wfLab.fitPending = true;
        sim.wfLab.fitMode = "auto";
      }
      renderWfLab();
    }, 160);
  });

    if (typeof ResizeObserver === "function") {
    let canvasObserveQueued = false;
    let lastCanvasBox = "";
    const canvasLayoutObserver = new ResizeObserver(() => {
      if (canvasObserveQueued) return;
      canvasObserveQueued = true;
      requestAnimationFrame(() => {
        canvasObserveQueued = false;
        if (!sim.wfLab.tree || sim.wfLab.viewMode !== "visual" || !el.wfVisualWrap || el.wfVisualWrap.hidden) return;
        const box = Math.round(el.wfVisualWrap.clientWidth) + "x" + Math.round(viewportHeight()) + "x" + Math.round(el.wfVisualWrap.getBoundingClientRect().top);
        if (box === lastCanvasBox) return;
        lastCanvasBox = box;
        sizeCanvasToViewport();
        syncPaletteDrawer();
      });
    });
    const labPanel = document.querySelector(".wf-lab-panel");
    if (labPanel) canvasLayoutObserver.observe(labPanel);
    canvasLayoutObserver.observe(document.documentElement);
  }

  const workspaceGrid = document.querySelector(".wf-workspace-grid");
  if (workspaceGrid && window.AMRPanels) workspaceGrid.classList.toggle("palette-rail", !window.AMRPanels.isOpen("wf-palette"));
  addLog("info", "sync", "Sonic T3L2 workflow simulator v12.0.1 ready. Pick a job, build the tree, and run it. The robot does only what the tree says.");
  renderAll();
  requestAnimationFrame(tick);
})();
