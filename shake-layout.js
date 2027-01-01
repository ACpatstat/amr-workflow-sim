const http = require("http");
const fs = require("fs");
const path = require("path");

function loadPuppeteer() {
  const candidates = ["puppeteer-core", "/tmp/amr-qa/node_modules/puppeteer-core"];
  for (let i = 0; i < candidates.length; i++) {
    try { return require(candidates[i]); } catch (_) {}
  }
  throw new Error("puppeteer-core is required for the shake self-check");
}

function chromePath() {
  const candidates = ["/usr/bin/google-chrome", "/usr/local/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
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

async function openFixture(page) {
  await page.evaluate(() => {
    localStorage.clear();
    const card = document.querySelector('.job-card[data-job="job1"]');
    if (card) card.click();
    const start = document.getElementById("btn-start-job");
    if (start) start.click();
  });
  await new Promise((resolve) => setTimeout(resolve, 400));
  const input = await page.$("#wf-import-file");
  await input.uploadFile(path.join(__dirname, "tests", "fixtures", "qa-large-56.json"));
  await new Promise((resolve) => setTimeout(resolve, 500));
  await page.keyboard.press("Escape");
}

async function hitCount(page) {
  return page.evaluate(() => {
    const hits = window.AMRTreeCanvas.domWireHits(document.getElementById("wf-visual-svg"), 6);
    return { count: hits.length, first: hits[0] ? hits[0].text : "" };
  });
}

async function checkViewport(browser, base, width, height) {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push("pageerror " + err.message));
  page.on("console", (msg) => { if (msg.type() === "error") pageErrors.push("console.error " + msg.text()); });
  await page.setViewport({ width: width, height: height });
  await page.goto(base + "/index.html", { waitUntil: "networkidle0" });
  await openFixture(page);
  const failures = [];
  const report = [];
  const initial = await hitCount(page);
  report.push({ press: 0, hits: initial.count, first: initial.first });
  if (initial.count) failures.push(width + "x" + height + " default layout hits " + initial.first);
  for (let press = 1; press <= 20; press++) {
    const started = Date.now();
    await page.click("#btn-vc-shake");
    await new Promise((resolve) => setTimeout(resolve, 30));
    const elapsed = Date.now() - started;
    const hits = await hitCount(page);
    report.push({ press: press, hits: hits.count, first: hits.first, ms: elapsed });
    if (hits.count) failures.push(width + "x" + height + " shake " + press + " hits " + hits.first);
    if (elapsed > 700) failures.push(width + "x" + height + " shake " + press + " took " + elapsed + "ms");
  }
  pageErrors.forEach((line) => failures.push(width + "x" + height + " " + line));
  await page.close();
  return { failures: failures, report: report };
}

async function main() {
  const puppeteer = loadPuppeteer();
  const executablePath = chromePath();
  if (!executablePath) throw new Error("Chrome is required for the shake self-check");
  const server = await serve();
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await puppeteer.launch({ executablePath: executablePath, headless: "new", args: ["--no-sandbox"] });
  const failures = [];
  const report = {};
  try {
    for (const size of [[1440, 900], [390, 844]]) {
      const result = await checkViewport(browser, base, size[0], size[1]);
      report[size[0] + "x" + size[1]] = result.report;
      result.failures.forEach((line) => failures.push(line));
    }
  } finally {
    await browser.close();
    server.close();
  }
  if (failures.length) {
    failures.forEach((line) => console.error(line));
    throw new Error("shake layout self-check failed");
  }
  console.log("shake layout self-check ok");
  console.log(JSON.stringify(report));
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
  });
}
