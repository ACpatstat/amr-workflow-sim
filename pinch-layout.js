const http = require("http");
const fs = require("fs");
const path = require("path");

function loadPuppeteer() {
  const candidates = ["puppeteer-core", "/tmp/amr-qa/node_modules/puppeteer-core"];
  for (let i = 0; i < candidates.length; i++) {
    try { return require(candidates[i]); } catch (_) {}
  }
  throw new Error("puppeteer-core is required for the pinch self-check");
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

async function setZoom(page, target) {
  await page.evaluate((want) => {
    const label = document.getElementById("vc-zoom-label");
    const zoomIn = document.getElementById("btn-vc-zoom-in");
    const zoomOut = document.getElementById("btn-vc-zoom-out");
    for (let i = 0; i < 24; i++) {
      const now = Number(String(label.textContent || "").replace("%", ""));
      if (now === want) return;
      if (now < want) zoomIn.click();
      else zoomOut.click();
    }
  }, target);
}

async function pinchTo(page, fromPct, toPct) {
  await setZoom(page, fromPct);
  return page.evaluate(async (goal) => {
    const wrap = document.getElementById("wf-visual-wrap");
    const svg = document.getElementById("wf-visual-svg");
    const box = wrap.getBoundingClientRect();
    const midX = box.left + box.width / 2;
    const midY = box.top + Math.min(160, box.height / 2);
    const startRect = svg.getBoundingClientRect();
    const startZoom = startRect.width / svg.viewBox.baseVal.width;
    const world = {
      x: (midX - startRect.left) / startZoom,
      y: (midY - startRect.top) / startZoom,
    };
    function fire(type, id, x, y) {
      wrap.dispatchEvent(new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: id,
        pointerType: "touch",
        clientX: x,
        clientY: y,
      }));
    }
    const startHalf = 90;
    fire("pointerdown", 31, midX - startHalf, midY);
    fire("pointerdown", 32, midX + startHalf, midY);
    const shrinking = goal < Number(String(document.getElementById("vc-zoom-label").textContent).replace("%", ""));
    for (let step = 1; step <= 80; step++) {
      const half = shrinking ? Math.max(8, startHalf - step * 3) : startHalf + step * 6;
      fire("pointermove", 31, midX - half, midY);
      fire("pointermove", 32, midX + half, midY);
      const now = Number(String(document.getElementById("vc-zoom-label").textContent).replace("%", ""));
      if (shrinking ? now <= goal : now >= goal) break;
    }
    fire("pointerup", 31, midX - 20, midY);
    fire("pointerup", 32, midX + 20, midY);
    await new Promise((resolve) => setTimeout(resolve, 40));
    const endRect = svg.getBoundingClientRect();
    const endZoom = endRect.width / svg.viewBox.baseVal.width;
    const screenX = endRect.left + world.x * endZoom;
    const screenY = endRect.top + world.y * endZoom;
    return {
      from: Math.round(startZoom * 100),
      to: Number(String(document.getElementById("vc-zoom-label").textContent).replace("%", "")),
      drift: Math.hypot(screenX - midX, screenY - midY),
    };
  }, toPct);
}

async function pinchFromCard(page, fromPct, toPct) {
  await setZoom(page, fromPct);
  await page.evaluate(() => {
    const wrap = document.getElementById("wf-visual-wrap");
    const card = document.querySelector("#wf-visual-svg .vc-node rect");
    const box = card.getBoundingClientRect();
    const wrapBox = wrap.getBoundingClientRect();
    wrap.scrollLeft += box.left - wrapBox.left - 24;
    wrap.scrollTop += box.top - wrapBox.top - 24;
  });
  const root = await page.evaluate(() => {
    const svg = document.getElementById("wf-visual-svg");
    const card = svg.querySelector(".vc-node");
    const rect = card.querySelector("rect").getBoundingClientRect();
    const cards = [...svg.querySelectorAll(".vc-node")].map((node) => ({
      id: node.getAttribute("data-nid"),
      transform: node.getAttribute("transform"),
    }));
    const wires = [...svg.querySelectorAll(".vc-wire")].map((wire) => wire.getAttribute("data-from") + ">" + wire.getAttribute("data-to")).sort().join("|");
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      cards: cards,
      wires: wires,
      viewBox: svg.getAttribute("viewBox"),
      width: svg.style.width,
      height: svg.style.height,
    };
  });
  const client = await page.target().createCDPSession();
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: root.x, y: root.y, id: 1 }] });
  await new Promise((resolve) => setTimeout(resolve, 320));
  const box = await page.evaluate(() => {
    const wrap = document.getElementById("wf-visual-wrap").getBoundingClientRect();
    return { midX: wrap.left + wrap.width / 2, midY: wrap.top + 150 };
  });
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: root.x, y: root.y, id: 1 }, { x: root.x + 80, y: root.y, id: 2 }],
  });
  const start = await page.evaluate((card) => {
    const svg = document.getElementById("wf-visual-svg");
    const rect = svg.getBoundingClientRect();
    const zoom = rect.width / svg.viewBox.baseVal.width;
    const midX = card.x + 40;
    const midY = card.y;
    return { midX: midX, midY: midY, worldX: (midX - rect.left) / zoom, worldY: (midY - rect.top) / zoom };
  }, root);
  const shrinking = toPct < fromPct;
  for (let step = 1; step <= 80; step++) {
    const half = shrinking ? Math.max(8, 40 - step * 2) : 40 + step * 4;
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: start.midX - half, y: start.midY, id: 1 }, { x: start.midX + half, y: start.midY, id: 2 }],
    });
    const now = await page.evaluate(() => Number(String(document.getElementById("vc-zoom-label").textContent).replace("%", "")));
    if (shrinking ? now <= toPct : now >= toPct) break;
  }
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await new Promise((resolve) => setTimeout(resolve, 80));
  return page.evaluate((before, anchor) => {
    const svg = document.getElementById("wf-visual-svg");
    const rect = svg.getBoundingClientRect();
    const zoom = rect.width / svg.viewBox.baseVal.width;
    const screenX = rect.left + anchor.worldX * zoom;
    const screenY = rect.top + anchor.worldY * zoom;
    let cardMove = 0;
    before.cards.forEach((card) => {
      const node = svg.querySelector('.vc-node[data-nid="' + card.id + '"]');
      if (!node || node.getAttribute("transform") !== card.transform) cardMove = Math.max(cardMove, 1);
      if (node && node.getAttribute("transform") !== card.transform) {
        const parse = (value) => String(value || "").replace("translate(", "").replace(")", "").split(",").map(Number);
        const a = parse(card.transform);
        const b = parse(node.getAttribute("transform"));
        cardMove = Math.max(cardMove, Math.hypot((b[0] || 0) - (a[0] || 0), (b[1] || 0) - (a[1] || 0)));
      }
    });
    const wires = [...svg.querySelectorAll(".vc-wire")].map((wire) => wire.getAttribute("data-from") + ">" + wire.getAttribute("data-to")).sort().join("|");
    return {
      drift: Math.hypot(screenX - anchor.midX, screenY - anchor.midY),
      cardMove: cardMove,
      resized: svg.getAttribute("viewBox") !== before.viewBox,
      reparented: wires !== before.wires,
      zoom: document.getElementById("vc-zoom-label").textContent,
    };
  }, root, start);
}

async function main() {
  const puppeteer = loadPuppeteer();
  const executablePath = chromePath();
  if (!executablePath) throw new Error("Chrome is required for the pinch self-check");
  const server = await serve();
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await puppeteer.launch({ executablePath: executablePath, headless: "new", args: ["--no-sandbox"] });
  const page = await browser.newPage();
  const failures = [];
  page.on("pageerror", (err) => failures.push("pageerror " + err.message));
  page.on("console", (msg) => { if (msg.type() === "error") failures.push("console.error " + msg.text()); });
  try {
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.goto(base + "/index.html", { waitUntil: "networkidle0" });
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
    const squeeze = await pinchTo(page, 160, 50);
    const spread = await pinchTo(page, 50, 160);
    console.log("pinch squeeze drift " + squeeze.drift.toFixed(2) + "px zoom " + squeeze.from + " -> " + squeeze.to);
    console.log("pinch spread drift " + spread.drift.toFixed(2) + "px zoom " + spread.from + " -> " + spread.to);
    if (squeeze.to !== 50) failures.push("squeeze ended at " + squeeze.to + "%");
    if (spread.to !== 160) failures.push("spread ended at " + spread.to + "%");
    if (squeeze.drift > 5) failures.push("squeeze drift " + squeeze.drift.toFixed(2) + "px");
    if (spread.drift > 5) failures.push("spread drift " + spread.drift.toFixed(2) + "px");
    const cardSqueeze = await pinchFromCard(page, 160, 50);
    const cardSpread = await pinchFromCard(page, 50, 160);
    console.log("card pinch squeeze drift " + cardSqueeze.drift.toFixed(2) + "px card move " + cardSqueeze.cardMove.toFixed(2) + "px");
    console.log("card pinch spread drift " + cardSpread.drift.toFixed(2) + "px card move " + cardSpread.cardMove.toFixed(2) + "px");
    [cardSqueeze, cardSpread].forEach((result, index) => {
      const label = index === 0 ? "card squeeze" : "card spread";
      if (result.drift > 5) failures.push(label + " drift " + result.drift.toFixed(2) + "px");
      if (result.cardMove > 0.5) failures.push(label + " card move " + result.cardMove.toFixed(2) + "px");
      if (result.resized) failures.push(label + " resized the canvas");
      if (result.reparented) failures.push(label + " reparented a card");
    });
  } finally {
    await browser.close();
    server.close();
  }
  if (failures.length) {
    failures.forEach((line) => console.error(line));
    throw new Error("pinch layout self-check failed");
  }
  console.log("pinch layout self-check ok");
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
  });
}
