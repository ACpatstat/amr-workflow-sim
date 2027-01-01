(() => {
  "use strict";

  const MAIN_VIEWS = ["jobs", "simulator", "ai", "parts", "recovery"];
  const OVERLAYS = ["config", "benchmark"];

  function isOverlay(name) {
    return OVERLAYS.indexOf(name) !== -1;
  }

  function createViewManager(host) {
    let currentView = "jobs";
    let previousView = "simulator";
    let resumeView = "simulator";
    let resumePrevious = "simulator";
    let focusReturn = null;

    function getState() {
      return { currentView: currentView, previousView: previousView, focusReturn: focusReturn };
    }

    function setView(name) {
      const next = name || "simulator";
      const leavingOverlay = isOverlay(currentView);
      const leftView = currentView;
      host.closeModals();
      if (isOverlay(next)) {
        if (!leavingOverlay) {
          resumeView = leftView || "simulator";
          resumePrevious = previousView || "simulator";
          previousView = leftView || "simulator";
          focusReturn = host.modalOpener ? host.modalOpener() : (host.activeElement ? host.activeElement() : null);
        }
        currentView = next;
        if (host.hidePanels) host.hidePanels();
        host.openModal(next);
        return currentView;
      }
      currentView = MAIN_VIEWS.indexOf(next) === -1 ? "simulator" : next;
      if (leavingOverlay) previousView = currentView === resumeView ? resumePrevious : resumeView;
      else if (currentView !== leftView) previousView = leftView || "simulator";
      host.showMain(currentView);
      if (leavingOverlay && focusReturn && typeof focusReturn.focus === "function") {
        focusReturn.focus();
      }
      if (leavingOverlay) focusReturn = null;
      return currentView;
    }

    function restorePreviousView() {
      return setView(previousView || "simulator");
    }

    function closeModal() {
      if (!isOverlay(currentView)) {
        host.closeModals();
        return currentView;
      }
      return restorePreviousView();
    }

    return {
      setView: setView,
      restorePreviousView: restorePreviousView,
      closeModal: closeModal,
      getState: getState,
    };
  }

  function makeStubHost() {
    const surfaces = {
      jobs: true,
      simulator: false,
      ai: false,
      parts: false,
      recovery: false,
      config: false,
      benchmark: false,
    };
    const trigger = {
      id: "more-trigger",
      focused: false,
      focus() { this.focused = true; surfaces.focusedId = this.id; },
    };
    const host = {
      surfaces: surfaces,
      trigger: trigger,
      closeModals() {
        surfaces.config = false;
        surfaces.benchmark = false;
      },
      hidePanels() {
        surfaces.ai = false;
        surfaces.parts = false;
        surfaces.recovery = false;
      },
      showMain(name) {
        surfaces.jobs = name === "jobs";
        surfaces.simulator = name === "simulator";
        surfaces.ai = name === "ai";
        surfaces.parts = name === "parts";
        surfaces.recovery = name === "recovery";
        surfaces.config = false;
        surfaces.benchmark = false;
      },
      openModal(name) {
        surfaces.config = name === "config";
        surfaces.benchmark = name === "benchmark";
      },
      activeElement() { return trigger; },
    };
    return host;
  }

  function visibleMain(surfaces) {
    return MAIN_VIEWS.filter((name) => surfaces[name]);
  }

  function assertExclusive(surfaces, label, failures, expectModal) {
    const mains = visibleMain(surfaces);
    const modals = OVERLAYS.filter((name) => surfaces[name]);
    if (expectModal) {
      if (mains.length > 1) failures.push(label + ": more than one main view stayed open under the modal");
      if (modals.length !== 1 || modals[0] !== expectModal) {
        failures.push(label + ": expected only " + expectModal + " open, saw " + (modals.join(",") || "none"));
      }
    } else {
      if (mains.length !== 1) failures.push(label + ": expected exactly one main view, saw " + (mains.join(",") || "none"));
      if (modals.length) failures.push(label + ": modal left open (" + modals.join(",") + ")");
    }
    if (surfaces.config && surfaces.benchmark) failures.push(label + ": Config and Run A/B were both open");
  }

  function selfCheck() {
    const failures = [];
    const more = ["ai", "parts", "recovery", "config", "benchmark"];

    function runFrom(start) {
      const host = makeStubHost();
      const vm = createViewManager(host);
      vm.setView(start);
      assertExclusive(host.surfaces, start + " start", failures);

      more.forEach((entry) => {
        vm.setView(entry);
        if (entry === "config" || entry === "benchmark") {
          assertExclusive(host.surfaces, start + " open " + entry, failures, entry);
        } else {
          assertExclusive(host.surfaces, start + " open " + entry, failures);
          if (!host.surfaces[entry]) failures.push(start + " open " + entry + ": panel was not shown");
        }
        if (entry === "config" || entry === "benchmark") vm.closeModal();
        else vm.restorePreviousView();
        assertExclusive(host.surfaces, start + " close " + entry, failures);
        if (!host.surfaces[start]) failures.push(start + " close " + entry + ": did not restore " + start);
      });

      vm.setView("ai");
      vm.setView("config");
      assertExclusive(host.surfaces, start + " nested config", failures, "config");
      vm.closeModal();
      assertExclusive(host.surfaces, start + " nested config close", failures);
      if (!host.surfaces.ai) failures.push(start + " nested config close: AI Dispatcher did not come back");
      vm.restorePreviousView();
      assertExclusive(host.surfaces, start + " nested AI hide", failures);
      if (!host.surfaces[start]) failures.push(start + " nested AI hide: builder did not come back");

      vm.setView("config");
      vm.setView("benchmark");
      assertExclusive(host.surfaces, start + " config then benchmark", failures, "benchmark");
      if (host.surfaces.config) failures.push(start + ": Config stayed open under Run A/B");
      vm.closeModal();
      assertExclusive(host.surfaces, start + " benchmark close", failures);
      if (!host.surfaces[start]) failures.push(start + " benchmark close: did not restore " + start);

      vm.setView("recovery");
      vm.restorePreviousView();
      assertExclusive(host.surfaces, start + " manual move hide", failures);
      if (!host.surfaces[start]) failures.push(start + " manual move hide: left a blank page");

      vm.setView("config");
      vm.closeModal();
      if (host.surfaces.focusedId !== "more-trigger") failures.push(start + ": closing Config did not return focus");
    }

    runFrom("jobs");
    runFrom("simulator");

    const clickHost = makeStubHost();
    const clickVm = createViewManager(clickHost);
    clickVm.setView("simulator");
    clickVm.setView("ai");
    clickVm.setView("config");
    const fakeClick = { type: "click" };
    if (fakeClick) clickVm.closeModal();
    assertExclusive(clickHost.surfaces, "click close config", failures);
    if (!clickHost.surfaces.ai) failures.push("click close config: AI Dispatcher did not come back");
    clickVm.restorePreviousView();
    if (!clickHost.surfaces.simulator) failures.push("Hide AI after config close: builder did not come back");

    if (failures.length) {
      failures.forEach((line) => console.error(line));
      throw new Error("view manager self-check failed");
    }
    return true;
  }

  const api = {
    MAIN_VIEWS: MAIN_VIEWS,
    OVERLAYS: OVERLAYS,
    createViewManager: createViewManager,
    selfCheck: selfCheck,
  };

  if (typeof window !== "undefined") window.AMRViewManager = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof require !== "undefined" && typeof module !== "undefined" && require.main === module) {
    selfCheck();
    console.log("view manager self-check ok");
  }
})();
