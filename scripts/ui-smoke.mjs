import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, ".compac-tela", "previews");
fs.mkdirSync(out, { recursive: true });
const executablePath = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const browser = await chromium.launch({ executablePath, headless: true });
const errors = [];
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
page.on("pageerror", (err) => errors.push(err.message));
await page.goto("http://127.0.0.1:8787", { waitUntil: "domcontentloaded" });
await page.waitForSelector(".brand-word");
await page.waitForTimeout(700);

const report = {};
report.title = await page.title();
report.modes = await page.locator(".mode-card").count();
report.nav = await page.locator(".side-nav button").allTextContents();
report.layout = await page.evaluate(() => {
  const rect = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), display: getComputedStyle(el).display }; };
  const styles = (sel, prop) => { const el = document.querySelector(sel); return el ? getComputedStyle(el)[prop] : null; };
  return {
    viewport: [innerWidth, innerHeight], bodyBg: styles("body", "backgroundColor"), text: styles("body", "color"),
    topbar: rect(".topbar"), sidebar: rect(".sidebar-shell"), main: rect(".main-content"), inspector: rect(".inspector"),
    stage: rect(".stage-frame"), composer: rect(".composer-panel"), radius: styles(".render-button", "borderRadius"),
    cardRadius: styles(".mode-card", "borderRadius"), bodyOverflowX: document.documentElement.scrollWidth > innerWidth,
    mainScrollable: document.querySelector(".main-content").scrollHeight > document.querySelector(".main-content").clientHeight,
    inspectorScrollable: document.querySelector(".inspector-scroll").scrollHeight > document.querySelector(".inspector-scroll").clientHeight,
    mainOverflow: (() => { const m = document.querySelector(".main-content"); return m.scrollWidth > m.clientWidth; })(),
    fonts: [getComputedStyle(document.querySelector(".brand-word em")).fontFamily, getComputedStyle(document.querySelector(".brand-word b")).fontFamily, getComputedStyle(document.querySelector(".mode-hint")).fontFamily],
    nativeSelects: document.querySelectorAll("select").length,
    customSelects: document.querySelectorAll(".custom-select-trigger").length,
    modeHintItalic: getComputedStyle(document.querySelector(".mode-hint")).fontStyle,
    filmPerfsDisplay: getComputedStyle(document.querySelector(".film-perfs") || document.querySelector(".idle-frame") || document.body).display,
    sessionsBorderBottom: getComputedStyle(document.querySelector(".session-section")).borderBottomWidth,
    telemetrySvgLabel: document.querySelector(".hud-spark")?.getAttribute("aria-label"),
    accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim(),
    favicon: document.querySelector('link[rel="icon"]')?.getAttribute("href"),
    scrollbarStyles: Object.fromEntries(["html", ".main-content", ".inspector-scroll"].map((sel) => [sel, getComputedStyle(document.querySelector(sel)).scrollbarWidth]))
  };
});
await page.screenshot({ path: path.join(out, "studio-desktop.png") });

// Native selects are gone; opening a control shows the portalled themed listbox.
const trigger = page.locator(".inspector .custom-select-trigger").first();
await trigger.scrollIntoViewIfNeeded();
await trigger.click();
await page.waitForSelector(".custom-select-panel");
report.dropdown = { options: await page.locator(".custom-select-option").count(), role: await page.locator(".custom-select-panel").getAttribute("role"), radius: await page.locator(".custom-select-panel").evaluate((el) => getComputedStyle(el).borderRadius) };
await page.screenshot({ path: path.join(out, "dropdown-desktop.png") });
await page.keyboard.press("End");
await page.keyboard.press("Home");
await page.keyboard.press("Escape");
report.dropdownClosedWithEscape = (await page.locator(".custom-select-panel").count()) === 0;

// Precision & runtime is a 2 x 2 matrix.
report.precisionGrid = await page.locator(".precision-grid").evaluate((grid) => ({ columns: getComputedStyle(grid).gridTemplateColumns.split(" ").length, children: Array.from(grid.children).map((child) => { const r = child.getBoundingClientRect(); return { label: child.querySelector(".field-label")?.firstChild?.textContent, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) }; }) }));
report.precisionPanels = [];
const precisionTriggers = page.locator(".precision-grid .custom-select-trigger");
for (let i = 0; i < await precisionTriggers.count(); i++) {
  const item = precisionTriggers.nth(i);
  await item.scrollIntoViewIfNeeded();
  await item.click();
  await page.waitForSelector(".custom-select-panel");
  report.precisionPanels.push({ label: await item.getAttribute("aria-label"), trigger: await item.boundingBox(), panel: await page.locator(".custom-select-panel").boundingBox(), rows: await page.locator(".custom-select-option").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height))) });
  if (i === 1) await page.screenshot({ path: path.join(out, "precision-dropdown-desktop.png") });
  await page.keyboard.press("Escape");
}

// Telemetry sparkline must be driven by actual history rather than a fixed decorative path.
const firstGraph = await page.locator(".hud-spark .spark-line").getAttribute("d");
await page.waitForTimeout(1700);
const secondGraph = await page.locator(".hud-spark .spark-line").getAttribute("d");
report.telemetryGraph = { first: firstGraph, second: secondGraph, changed: firstGraph !== secondGraph, ariaLabel: await page.locator(".hud-spark").getAttribute("aria-label") };

// Existing Tela input/output library picker.
await page.locator(".library-inline").first().scrollIntoViewIfNeeded();
await page.locator(".library-inline").first().click();
await page.waitForSelector(".gallery-modal");
report.gallery = { items: await page.locator(".gallery-item").count(), inputsPath: await page.locator(".gallery-path code").textContent() };
await page.screenshot({ path: path.join(out, "library-picker-desktop.png") });
await page.locator(".gallery-tabs button", { hasText: "Outputs" }).click();
report.gallery.outputs = await page.locator(".gallery-item").count();
await page.locator(".gallery-tabs button", { hasText: "Inputs" }).click();
await page.locator(".gallery-item").first().click();
await page.waitForTimeout(300);
report.gallery.selectedReference = await page.locator(".reference-tile.filled").count();

// Walk every primary category and ensure its requested capabilities are visible.
await page.getByRole("tab", { name: /Stills/ }).click();
await page.waitForTimeout(250);
const imageModes = await page.locator(".mode-card").allTextContents();
await page.screenshot({ path: path.join(out, "studio-stills.png") });
await page.locator(".mode-card", { hasText: "Ideogram 4.6 · Inpaint" }).click();
await page.waitForTimeout(250);
report.inpaintControls = { canvas: await page.locator(".field-heading > span", { hasText: "CANVAS" }).count(), mask: await page.locator(".field-heading > span", { hasText: "MASK" }).count(), denoise: await page.getByText("Denoise strength").count() };
await page.getByRole("tab", { name: /Finishing/ }).click();
await page.waitForTimeout(200);
const toolModes = await page.locator(".mode-card").allTextContents();
report.imageModes = imageModes; report.toolModes = toolModes;

// Archive, recipes, log drawer, connection dialog.
await page.locator(".side-nav button", { hasText: "Library" }).click();
await page.waitForSelector(".library-grid");
report.libraryCards = await page.locator(".library-card").count();
await page.screenshot({ path: path.join(out, "library-desktop.png"), fullPage: false });
await page.locator(".side-nav button", { hasText: "Recipes" }).click();
await page.waitForSelector(".recipe-grid");
report.recipes = await page.locator(".recipe-card").count();
await page.screenshot({ path: path.join(out, "recipes-desktop.png"), fullPage: false });
await page.locator(".top-action", { hasText: "Logs" }).click();
await page.waitForSelector(".log-drawer");
await page.screenshot({ path: path.join(out, "logs-desktop.png"), fullPage: false });
report.logLines = await page.locator(".terminal-line").count();
await page.keyboard.press("Escape");
await page.locator(".top-action", { hasText: "Connect" }).click();
await page.waitForSelector(".connect-modal");
report.connectHeading = await page.locator(".connect-modal h2").textContent();
await page.screenshot({ path: path.join(out, "connect-desktop.png"), fullPage: false });
await page.keyboard.press("Escape");

// Return to studio and create a fixture job through the actual UI.
await page.locator(".side-nav button", { hasText: "Studio" }).click();
await page.locator(".new-run-button").click();
await page.waitForSelector(".idle-frame");
report.idleHeadline = await page.locator(".idle-copy h1").textContent();
await page.screenshot({ path: path.join(out, "studio-idle.png"), fullPage: false });
report.idleDecor = await page.evaluate(() => {
  const hidden = (selector) => { const el = document.querySelector(selector); return el ? getComputedStyle(el).display === "none" : true; };
  return { filmPerforationsHidden: hidden(".idle-frame .film-perfs"), orbitRingsHidden: hidden(".idle-frame .idle-orbit"), crosshairsHidden: hidden(".idle-frame .idle-crosshair"), cornerBracketsHidden: hidden(".idle-frame .frame-corners"), initialBoxes: document.querySelectorAll(".idle-frame .idle-sun").length, idleArtChildren: document.querySelector(".idle-frame .idle-art")?.children.length, background: getComputedStyle(document.querySelector(".idle-frame")).backgroundImage.slice(0, 60) };
});
await page.getByRole("tab", { name: /Motion/ }).click();
await page.waitForTimeout(250);
await page.locator(".mode-card", { hasText: "Text to Video" }).click();
await page.waitForTimeout(250);
await page.locator(".render-button").click();
await page.waitForSelector(".working-frame");
await page.waitForTimeout(4300);
report.runningReadout = await page.locator(".work-progress-head").textContent();
report.runningSidebar = await page.locator(".hud-state").textContent();
report.composerHintEmpty = (await page.locator(".composer-hint").textContent()).includes("⌘") === false;
await page.screenshot({ path: path.join(out, "studio-running.png"), fullPage: false });

// Compact viewport: mobile menu and params drawer.
await fetch("http://127.0.0.1:8787/api/jobs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: "t2va", prompt: "A slow camera glide above a glassy lake at dawn with soft ambient sound.", settings: { width: 864, height: 480, frames: 124, steps: 6, sampler: "euler", cfg: 1, seed: 42, vramBudget: 14, ramBudget: 8 } }) });
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
mobile.on("console", (msg) => { if (msg.type() === "error") errors.push(`mobile: ${msg.text()}`); });
mobile.on("pageerror", (err) => errors.push(`mobile: ${err.message}`));
await mobile.goto("http://127.0.0.1:8787", { waitUntil: "domcontentloaded" });
await mobile.waitForSelector(".brand-word");
await mobile.waitForSelector(".working-frame");
await mobile.waitForTimeout(500);
report.mobile = await mobile.evaluate(() => ({ innerWidth, scrollWidth: document.documentElement.scrollWidth, bodyScrollWidth: document.body.scrollWidth, brand: document.querySelector(".brand-word").textContent, stage: Math.round(document.querySelector(".stage-frame").getBoundingClientRect().width), topbar: Math.round(document.querySelector(".topbar").getBoundingClientRect().height), inspectorTransform: getComputedStyle(document.querySelector(".inspector")).transform }));
report.mobileRun = await mobile.evaluate(() => {
  const r = (sel) => { const el = document.querySelector(sel); const b = el?.getBoundingClientRect(); return b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) } : null; };
  const actions = r(".topbar-actions"), buttons = [...document.querySelectorAll(".topbar-actions .top-action")].map((el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), right: Math.round(b.right), w: Math.round(b.width), label: el.getAttribute("aria-label") }; });
  const frame = r(".working-frame"), stop = r(".stop-button"), log = document.querySelector(".work-log");
  const logLines = log ? [...log.children].filter((el) => getComputedStyle(el).display !== "none").map((el) => { const b = el.getBoundingClientRect(); return { text: el.textContent, h: Math.round(b.height), w: Math.round(b.width), flexShrink: getComputedStyle(el).flexShrink, lineHeight: getComputedStyle(el).lineHeight, fontSize: getComputedStyle(log).fontSize }; }) : [];
  return { viewportWidth: innerWidth, headerActions: actions, headerButtons: buttons, actionsAtRight: actions.right === innerWidth && buttons.every((b) => b.x >= actions.x), frame, workFoot: r(".work-foot"), stopButton: stop, stopRightGap: frame.right - stop.right, stopBottomGap: frame.bottom - stop.bottom, logBox: log ? { height: Math.round(log.getBoundingClientRect().height), overflow: getComputedStyle(log).overflowY, lineCount: logLines.length } : null, logLines };
});
await mobile.screenshot({ path: path.join(out, "studio-mobile.png") });
await mobile.locator(".top-action[aria-label='Open parameters']").click();
await mobile.waitForTimeout(350);
report.mobileParams = await mobile.locator(".inspector.open").count();
await mobile.screenshot({ path: path.join(out, "parameters-mobile.png") });
await mobile.locator(".inspector .seed-action button").scrollIntoViewIfNeeded();
await mobile.waitForTimeout(200);
report.mobileSampling = await mobile.evaluate(() => {
  const b = (sel) => { const r = document.querySelector(sel)?.getBoundingClientRect(); return r ? { y: Math.round(r.y), bottom: Math.round(r.bottom), h: Math.round(r.height), w: Math.round(r.width) } : null; };
  const sampler = b('.inspector .custom-select-trigger[aria-label="Sampler"]'), seed = b(".inspector .seed-action button");
  return { sampler, newSeed: seed, sameHeight: sampler?.h === seed?.h, sameBaseline: sampler && seed ? Math.abs(sampler.bottom - seed.bottom) <= 1 : false };
});
await mobile.screenshot({ path: path.join(out, "sampling-mobile.png") });
await mobile.locator(".inspector-close").click();
await mobile.locator(".mobile-menu").click();
await mobile.waitForTimeout(350);
report.mobileSidebarOpen = await mobile.locator(".sidebar-shell.open").count();
await mobile.screenshot({ path: path.join(out, "sidebar-mobile.png") });
await mobile.locator(".sidebar-shell.open button", { hasText: "Library" }).click();
await mobile.waitForTimeout(350);
report.mobileLibrary = { scrollWidth: await mobile.evaluate(() => document.documentElement.scrollWidth), cards: await mobile.locator(".library-card").count() };
await mobile.screenshot({ path: path.join(out, "library-mobile.png") });
await mobile.locator(".mobile-menu").click();
await mobile.waitForTimeout(250);
await mobile.locator(".sidebar-shell.open button", { hasText: "Recipes" }).click();
await mobile.waitForTimeout(350);
report.mobileRecipes = { scrollWidth: await mobile.evaluate(() => document.documentElement.scrollWidth), cards: await mobile.locator(".recipe-card").count() };
await mobile.screenshot({ path: path.join(out, "recipes-mobile.png") });
await mobile.locator(".mobile-menu").click();
await mobile.waitForTimeout(250);
await mobile.locator(".sidebar-shell.open button", { hasText: "Studio" }).click();
await mobile.waitForTimeout(250);
await mobile.locator(".mobile-menu").click();
await mobile.waitForTimeout(300);
await mobile.locator(".new-run-button").click();
await mobile.waitForSelector(".idle-frame");
report.mobileIdle = await mobile.evaluate(() => {
  const r = (sel) => { const el = document.querySelector(sel); const b = el?.getBoundingClientRect(); return b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) } : null; };
  const title = r(".composer-panel .field-heading > span"), hint = r(".composer-panel .field-heading > small"), lib = r(".composer-panel .library-inline");
  return { initialBoxes: document.querySelectorAll(".idle-frame .idle-sun").length, artChildren: document.querySelector(".idle-art").children.length, title, hint, libraryButton: lib, libraryLeftAligned: lib.x === title.x, gapBelowHeading: lib.y - Math.max(title.bottom, hint.bottom), scrollWidth: document.documentElement.scrollWidth };
});
await mobile.screenshot({ path: path.join(out, "studio-idle-mobile.png") });

report.faviconAssets = {};
for (const asset of ["/favicon.svg", "/favicon.ico", "/apple-touch-icon.png"]) { const res = await fetch("http://127.0.0.1:8787" + asset); report.faviconAssets[asset] = { status: res.status, type: res.headers.get("content-type"), bytes: Number(res.headers.get("content-length")) }; }

report.consoleErrors = errors;
console.log(JSON.stringify(report, null, 2));
await browser.close();
if (errors.length) process.exitCode = 1;
