const http = require("http");
const fs = require("fs");
const path = require("path");

function loadPuppeteer() {
  const candidates = ["puppeteer-core", "/tmp/amr-qa/node_modules/puppeteer-core"];
  for (let i = 0; i < candidates.length; i++) {
    try { return require(candidates[i]); } catch (_) {}
  }
  throw new Error("puppeteer-core is required for the phone layout self-check");
}

function chromePath() {
  const candidates = [
    "/usr/bin/google-chrome",
    "/usr/local/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "Google", "Chrome", "Application", "chrome.exe") : "",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  ];
  return candidates.find((file) => fs.existsSync(file));
}

function serve() {
  const root = __dirname;
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = path.join(root, url === "/" ? "index.html" : url);
    if (!file.startsWith(root)) {
      res.writeHead(403);
      res.end();
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
      res.end(data);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

async function openJob(page) {
  await page.evaluate(() => {
    const jobsTab = document.getElementById("btn-open-jobs");
    if (jobsTab) jobsTab.click();
  });
  await new Promise((resolve) => setTimeout(resolve, 150));
  await page.evaluate(() => {
    const card = document.querySelector('.job-card[data-job="job1"]');
    if (card) card.click();
    const start = document.getElementById("btn-start-job");
    if (start) start.click();
  });
  await new Promise((resolve) => setTimeout(resolve, 450));
}

async function measure(page) {
  return page.evaluate(() => {
    const wrap = document.getElementById("wf-visual-wrap");
    const mini = document.getElementById("wf-minimap");
    const sheet = document.querySelector(".wf-palette-wrap");
    const canvas = wrap.getBoundingClientRect();
    const sheetOpen = sheet && sheet.classList.contains("is-open");
    const sheetTop = sheetOpen ? sheet.getBoundingClientRect().top : window.innerHeight;
    const visible = Math.max(0, Math.min(canvas.bottom, sheetTop, window.innerHeight) - Math.max(canvas.top, 0));
    const miniBottom = mini && !mini.hidden ? mini.getBoundingClientRect().bottom : null;
    const scrollable = document.documentElement.scrollHeight > window.innerHeight + 1 || document.body.scrollHeight > window.innerHeight + 1;
    return {
      vh: window.innerHeight,
      canvasBottom: canvas.bottom,
      canvasTop: canvas.top,
      canvasH: canvas.height,
      miniBottom: miniBottom,
      visible: visible,
      sheetOpen: sheetOpen,
      scrollable: scrollable,
      overflow: getComputedStyle(document.body).overflowY,
    };
  });
}

function reachable(bottom, vh, scrollable) {
  if (bottom == null) return true;
  if (bottom <= vh + 2) return true;
  return vh < 760 && scrollable;
}

async function checkViewport(browser, base, width, height) {
  const page = await browser.newPage();
  const failures = [];
  page.on("pageerror", (err) => failures.push("pageerror " + err.message));
  page.on("console", (msg) => { if (msg.type() === "error") failures.push("console.error " + msg.text()); });
  await page.setViewport({ width: width, height: height, isMobile: true, hasTouch: true });
  await page.goto(base, { waitUntil: "networkidle0" });
  await openJob(page);
  const fixture = path.join(__dirname, "tests", "fixtures", "qa-large-56.json");
  const input = await page.$("#wf-import-file");
  if (input) await input.uploadFile(fixture);
  await new Promise((resolve) => setTimeout(resolve, 400));
  await page.keyboard.press("Escape");
  await new Promise((resolve) => setTimeout(resolve, 150));
  const closed = await measure(page);
  if (closed.sheetOpen) failures.push(width + "x" + height + " palette stayed open before the closed measurement");
  await page.evaluate(() => {
    const panel = document.querySelector(".wf-lab-panel");
    if (panel) panel.classList.remove("brief-collapsed");
  });
  const briefOpen = await page.evaluate(() => {
    const brief = document.querySelector('[data-panel="wf-brief"]');
    if (!brief) return false;
    const style = getComputedStyle(brief);
    return style.display !== "none" && !brief.hidden;
  });
  if (!briefOpen) failures.push(width + "x" + height + " job brief is not visible");
  if (!reachable(closed.canvasBottom, closed.vh, closed.scrollable)) {
    failures.push(width + "x" + height + " canvas bottom " + Math.round(closed.canvasBottom) + " is past " + closed.vh);
  }
  if (!reachable(closed.miniBottom, closed.vh, closed.scrollable)) {
    failures.push(width + "x" + height + " minimap bottom " + Math.round(closed.miniBottom) + " is past " + closed.vh);
  }
  await page.evaluate(() => document.getElementById("btn-add-step").click());
  await new Promise((resolve) => setTimeout(resolve, 200));
  const open = await measure(page);
  const pickerButtons = await page.evaluate(() => {
    const btn = document.querySelector(".wf-palette-wrap.is-open .wf-pal-btn");
    if (!btn) return { visible: false };
    const box = btn.getBoundingClientRect();
    return { visible: box.height > 8 && box.top >= 0 && box.bottom <= window.innerHeight + 1 };
  });
  if (!pickerButtons.visible) failures.push(width + "x" + height + " picker buttons are outside the viewport");
  const before = await page.evaluate(() => {
    const root = document.querySelector("#wf-visual-svg .vc-node");
    return {
      count: document.querySelectorAll("#wf-visual-svg .vc-node").length,
      rootId: root ? root.getAttribute("data-nid") : "",
    };
  });
  await page.evaluate(() => {
    const btn = document.querySelector(".wf-pal-btn");
    if (btn) btn.click();
  });
  await new Promise((resolve) => setTimeout(resolve, 350));
  const afterTap = await page.evaluate((rootId) => {
    const sheet = document.querySelector(".wf-palette-wrap");
    const nodes = [...document.querySelectorAll("#wf-visual-svg .vc-node")];
    const childEdge = [...document.querySelectorAll("#wf-visual-svg .vc-wire")].some((wire) => wire.getAttribute("data-from") === rootId);
    return {
      sheetOpen: sheet && sheet.classList.contains("is-open"),
      count: nodes.length,
      childUnderRoot: childEdge,
    };
  }, before.rootId);
  if (!(open.visible >= 150 || afterTap.sheetOpen === false)) {
    failures.push(width + "x" + height + " open palette left " + Math.round(open.visible) + "px of canvas and the picker stayed open");
  }
  if (height >= 700 && Math.round(open.visible) < 150) failures.push(width + "x" + height + " open palette left only " + Math.round(open.visible) + "px of canvas");
  if (afterTap.sheetOpen) failures.push(width + "x" + height + " picker stayed open after tap-to-add");
  if (!(afterTap.count > before.count)) failures.push(width + "x" + height + " tap-to-add did not create a child");
  if (!afterTap.childUnderRoot) failures.push(width + "x" + height + " tap-to-add did not add the child under the selected composite");
  await page.close();
  return { closed: closed, open: open, afterTap: afterTap, failures: failures };
}

async function main() {
  const puppeteer = loadPuppeteer();
  const chrome = chromePath();
  if (!chrome) throw new Error("Chrome is required for the phone layout self-check");
  const server = await serve();
  const base = "http://127.0.0.1:" + server.address().port + "/index.html";
  const browser = await puppeteer.launch({ executablePath: chrome, headless: "new", args: ["--no-sandbox", "--disable-gpu"] });
  const failures = [];
  const report = {};
  try {
    for (const size of [[390, 700], [390, 610], [390, 844]]) {
      const result = await checkViewport(browser, base, size[0], size[1]);
      report[size[0] + "x" + size[1]] = result;
      result.failures.forEach((line) => failures.push(line));
    }
  } finally {
    await browser.close();
    server.close();
  }
  if (failures.length) {
    failures.forEach((line) => console.error(line));
    throw new Error("phone layout self-check failed");
  }
  console.log("phone layout self-check ok");
  console.log(JSON.stringify(report));
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
  });
}

module.exports = { main: main };
