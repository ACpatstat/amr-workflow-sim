const http = require("http");
const fs = require("fs");
const path = require("path");

function loadPuppeteer() {
  const candidates = ["puppeteer-core", "/tmp/amr-qa/node_modules/puppeteer-core"];
  for (let i = 0; i < candidates.length; i++) {
    try { return require(candidates[i]); } catch (_) {}
  }
  throw new Error("puppeteer-core is required for the zoom self-check");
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

async function openFixture(page, layout) {
  await page.evaluate(() => {
    localStorage.clear();
    document.querySelector('.job-card[data-job="job1"]').click();
    document.getElementById("btn-start-job").click();
  });
  await new Promise((resolve) => setTimeout(resolve, 400));
  const input = await page.$("#wf-import-file");
  await input.uploadFile(path.join(__dirname, "tests", "fixtures", "qa-large-56.json"));
  await new Promise((resolve) => setTimeout(resolve, 500));
  await page.keyboard.press("Escape");
  await page.evaluate((mode) => {
    const button = document.querySelector('.wf-layout-btn[data-layout="' + mode + '"]');
    if (button) button.click();
  }, layout);
  await new Promise((resolve) => setTimeout(resolve, 200));
}

async function setZoom(page, target) {
  await page.evaluate((want) => {
    const label = document.getElementById("vc-zoom-label");
    for (let i = 0; i < 30; i++) {
      const now = Number(String(label.textContent || "").replace("%", ""));
      if (now === want) return;
      if (now < want) document.getElementById("btn-vc-zoom-in").click();
      else document.getElementById("btn-vc-zoom-out").click();
    }
  }, target);
}

async function timeStep(page, label, failures, run) {
  const started = Date.now();
  await run();
  const elapsed = Date.now() - started;
  if (elapsed > 300) failures.push(label + " took " + elapsed + "ms");
  return elapsed;
}

async function checkLayout(browser, base, width, height, layout, failures, timings) {
  const page = await browser.newPage();
  page.on("pageerror", (err) => failures.push(layout + " " + width + " pageerror " + err.message));
  page.on("console", (msg) => { if (msg.type() === "error") failures.push(layout + " " + width + " console.error " + msg.text()); });
  await page.setViewport({ width: width, height: height, isMobile: width < 700, hasTouch: width < 700 });
  await page.goto(base + "/index.html", { waitUntil: "networkidle0" });
  await openFixture(page, layout);
  await setZoom(page, 160);
  const prefix = layout + " " + width + "x" + height;
  let minusMax = 0;
  while (await page.evaluate(() => Number(String(document.getElementById("vc-zoom-label").textContent).replace("%", "")) > 20)) {
    const elapsed = await timeStep(page, prefix + " minus", failures, async () => {
      await page.click("#btn-vc-zoom-out");
    });
    minusMax = Math.max(minusMax, elapsed);
  }
  timings[prefix + " minus"] = minusMax;
  await setZoom(page, 160);
  let wheelMax = 0;
  const box = await page.evaluate(() => {
    const rect = document.getElementById("wf-visual-wrap").getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + 80 };
  });
  for (let i = 0; i < 24; i++) {
    const zoom = await page.evaluate(() => Number(String(document.getElementById("vc-zoom-label").textContent).replace("%", "")));
    if (zoom <= 20) break;
    const elapsed = await timeStep(page, prefix + " wheel", failures, async () => {
      await page.mouse.move(box.x, box.y);
      await page.keyboard.down("Control");
      await page.mouse.wheel({ deltaY: 80 });
      await page.keyboard.up("Control");
    });
    wheelMax = Math.max(wheelMax, elapsed);
  }
  timings[prefix + " wheel"] = wheelMax;
  await setZoom(page, 160);
  const pinchBox = await page.evaluate(() => {
    const rect = document.getElementById("wf-visual-wrap").getBoundingClientRect();
    return { midX: rect.left + rect.width / 2, midY: rect.top + 90 };
  });
  await page.evaluate((box) => {
    const wrap = document.getElementById("wf-visual-wrap");
    function fire(type, id, x, y) {
      wrap.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: "touch", clientX: x, clientY: y }));
    }
    fire("pointerdown", 41, box.midX - 80, box.midY);
    fire("pointerdown", 42, box.midX + 80, box.midY);
  }, pinchBox);
  let pinchMax = 0;
  for (let step = 1; step <= 40; step++) {
    const zoom = await page.evaluate(() => Number(String(document.getElementById("vc-zoom-label").textContent).replace("%", "")));
    if (zoom <= 20) break;
    const half = Math.max(8, 80 - step * 2);
    const elapsed = await timeStep(page, prefix + " pinch", failures, async () => {
      await page.evaluate((box, nextHalf) => {
        const wrap = document.getElementById("wf-visual-wrap");
        function fire(type, id, x, y) {
          wrap.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: "touch", clientX: x, clientY: y }));
        }
        fire("pointermove", 41, box.midX - nextHalf, box.midY);
        fire("pointermove", 42, box.midX + nextHalf, box.midY);
      }, pinchBox, half);
    });
    pinchMax = Math.max(pinchMax, elapsed);
  }
  await page.evaluate((box) => {
    const wrap = document.getElementById("wf-visual-wrap");
    function fire(type, id, x, y) {
      wrap.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: "touch", clientX: x, clientY: y }));
    }
    fire("pointerup", 41, box.midX - 8, box.midY);
    fire("pointerup", 42, box.midX + 8, box.midY);
  }, pinchBox);
  timings[prefix + " pinch"] = pinchMax;
  timings[prefix + " fit"] = await timeStep(page, prefix + " fit", failures, async () => {
    await page.click("#btn-vc-fit");
  });
  await page.close();
}

async function main() {
  const puppeteer = loadPuppeteer();
  const executablePath = chromePath();
  if (!executablePath) throw new Error("Chrome is required for the zoom self-check");
  const server = await serve();
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await puppeteer.launch({ executablePath: executablePath, headless: "new", args: ["--no-sandbox"] });
  const failures = [];
  const timings = {};
  try {
    for (const layout of ["web", "workflow"]) {
      for (const size of [[1440, 900], [390, 844]]) {
        await checkLayout(browser, base, size[0], size[1], layout, failures, timings);
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log(JSON.stringify(timings));
  if (failures.length) {
    failures.forEach((line) => console.error(line));
    throw new Error("zoom layout self-check failed");
  }
  console.log("zoom layout self-check ok");
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
  });
}
