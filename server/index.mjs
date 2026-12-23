import express from "express";
import multer from "multer";
import { execFile, spawn } from "node:child_process";
import { randomUUID, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildRenderCommand, clampNumber, inferPrecision, modeById, modes, snapFramesUp } from "./engine.mjs";
import { DemoEngine } from "./demo.mjs";
import { advanceProgress } from "./progress.mjs";
import { inspectLoraRoles } from "./lora.mjs";
import { WarmEngine, warmSupports, warmProfile } from "./warm.mjs";
import { AuthGate } from "./auth.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const DATA_DIR = path.resolve(process.env.COMPAC_DATA_DIR || path.join(ROOT, ".compac-tela"));
const DEMO = ["1", "true", "yes"].includes(String(process.env.COMPAC_DEMO || "").toLowerCase());
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "127.0.0.1";
const CONFIG_PATH = path.join(DATA_DIR, "config.json");
const JOBS_PATH = path.join(DATA_DIR, "jobs.json");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
for (const dir of [DATA_DIR, UPLOADS_DIR, path.join(DATA_DIR, "cache")]) fs.mkdirSync(dir, { recursive: true });

function defaultConfig() {
  const colabRoot = "/content/tela";
  const colab = process.platform !== "win32" && fs.existsSync(colabRoot);
  return {
    telaBin: process.env.TELA_BIN || "tela",
    modelRoot: process.env.TELA_MODELS || path.join(os.homedir(), ".tela", "models"),
    inputDir: process.env.TELA_INPUT || (colab ? path.join(colabRoot, "input") : path.join(DATA_DIR, "inputs")),
    outputDir: process.env.TELA_OUTPUT || (colab ? path.join(colabRoot, "output") : path.join(DATA_DIR, "outputs")),
    spillDir: path.join(DATA_DIR, "spill"),
    warmMode: process.env.COMPAC_WARM !== "0"
  };
}

function loadJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; }
}

let config = { ...defaultConfig(), ...loadJson(CONFIG_PATH, {}) };
for (const dir of [config.outputDir, config.spillDir]) fs.mkdirSync(dir, { recursive: true });

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", "loopback");

// Capture verifier material once, then remove it from the environment inherited
// by Tela/cloudflared or any other child process. Plaintext passwords are never
// written to config, job history or logs.
const auth = new AuthGate({
  verifier: process.env.COMPAC_AUTH_PASSWORD_HASH || "",
  password: process.env.COMPAC_AUTH_PASSWORD_HASH ? "" : process.env.COMPAC_AUTH_PASSWORD || "",
  ttlMs: clampNumber(process.env.COMPAC_AUTH_TTL_HOURS, 12, 1, 168) * 60 * 60 * 1000,
  iframeCookies: process.env.COMPAC_IFRAME_COOKIES === "1"
});
delete process.env.COMPAC_AUTH_PASSWORD;
delete process.env.COMPAC_AUTH_PASSWORD_HASH;
const iframeEntryKey = process.env.COMPAC_IFRAME_KEY || "";
delete process.env.COMPAC_IFRAME_KEY;
const AUTH_PAGE_DIR = path.join(ROOT, "public");

function authPageHeaders(res, html = false) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (html) {
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  }
}

// The ONLY public application surface is the standalone sign-in page and its
// two static assets. No React chunk, API payload, SSE stream or media is served
// before the session check below.
app.get("/auth", (req, res) => {
  if (!auth.enabled || auth.authenticated(req)) return res.redirect(302, "/");
  authPageHeaders(res, true);
  res.sendFile(path.join(AUTH_PAGE_DIR, "auth.html"), { cacheControl: false });
});
app.get("/auth.css", (_req, res) => { authPageHeaders(res); res.type("text/css").sendFile(path.join(AUTH_PAGE_DIR, "auth.css"), { cacheControl: false }); });
app.get("/auth.js", (_req, res) => { authPageHeaders(res); res.type("application/javascript").sendFile(path.join(AUTH_PAGE_DIR, "auth.js"), { cacheControl: false }); });
app.get("/favicon.svg", (_req, res) => { authPageHeaders(res); res.type("image/svg+xml").sendFile(path.join(AUTH_PAGE_DIR, "favicon.svg"), { cacheControl: false }); });
app.get("/api/auth/status", (req, res) => {
  authPageHeaders(res);
  res.json({ enabled: auth.enabled, authenticated: auth.enabled ? auth.authenticated(req) : true, ttlHours: Math.round((auth.ttlMs / 3600000) * 100) / 100 });
});
// When a public tunnel and the Colab iframe share one protected backend, the
// iframe entry uses a per-launch capability URL that exists only in kernelside
// memory. It exchanges that key for a normal opaque session cookie and redirects
// to "/". Tunnel visitors do not know this key and still need the password.
app.get("/colab-enter/:key", (req, res) => {
  authPageHeaders(res);
  if (!auth.enabled || !iframeEntryKey) return res.status(404).end();
  const supplied = Buffer.from(String(req.params.key || ""));
  const expected = Buffer.from(iframeEntryKey);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return res.status(404).end();
  const token = auth.issueSession();
  res.setHeader("Set-Cookie", auth.cookie(req, token));
  res.redirect(302, "/");
});
app.post("/api/auth/login", express.json({ limit: "8kb" }), (req, res) => {
  authPageHeaders(res);
  if (!auth.enabled) return res.json({ ok: true, authEnabled: false });
  const key = String(req.headers["cf-connecting-ip"] || req.ip || req.socket.remoteAddress || "unknown").slice(0, 160);
  const retry = auth.retryAfter(key);
  if (retry > 0) {
    res.setHeader("Retry-After", String(retry));
    return res.status(429).json({ error: `Too many attempts. Try again in ${retry} seconds.`, retryAfter: retry });
  }
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!password || !auth.verify(req.body.password, auth.verifier)) {
    auth.recordFailure(key);
    return res.status(401).json({ error: "Incorrect password." });
  }
  auth.clearFailures(key);
  const token = auth.issueSession();
  res.setHeader("Set-Cookie", auth.cookie(req, token));
  res.json({ ok: true });
});

app.use((req, res, next) => {
  if (!auth.enabled) return next();
  if (auth.authenticated(req)) {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Vary", "Cookie");
    return next();
  }
  // Browser navigations receive only the sign-in document. API/assets/SSE and
  // direct crawler requests receive an empty 401 without application content.
  if (req.method === "GET" && !req.path.startsWith("/api/") && String(req.headers.accept || "").includes("text/html")) {
    return res.redirect(302, "/auth");
  }
  return res.status(401).json({ error: "Authentication required." });
});

app.use(express.json({ limit: "4mb" }));

const sseClients = new Set();
function broadcast(payload) {
  const frame = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try { res.write(frame); } catch { sseClients.delete(res); }
  }
}

const demo = DEMO ? new DemoEngine(broadcast) : null;
const stripAnsi = (line) => String(line).replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").replace(/\r/g, "");
const formatGiB = (bytes) => `${(bytes / 1024 ** 3).toFixed(1)} GiB`;

function execCapture(file, args, timeout = 3500) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout, windowsHide: true, maxBuffer: 1024 * 1024 }, (error, stdout, stderr) => {
      resolve({ ok: !error, stdout: String(stdout || "").trim(), stderr: String(stderr || "").trim(), error });
    });
  });
}

async function probeRealEngine() {
  const probe = await execCapture(config.telaBin, ["version"], 4000);
  const raw = `${probe.stdout}\n${probe.stderr}`.trim();
  return {
    demo: false,
    connected: probe.ok,
    version: probe.ok ? raw.split("\n").pop() : "not detected",
    engineLabel: probe.ok ? raw.match(/tela\s+v?([\d.]+)/i)?.[0]?.replace(/^tela\s*/i, "TELA ") || "TELA READY" : "ENGINE OFFLINE",
    binary: config.telaBin,
    modelRoot: config.modelRoot,
    inputDir: config.inputDir,
    outputDir: config.outputDir,
    spillDir: config.spillDir,
    detail: probe.ok ? undefined : probe.error?.code === "ENOENT" ? `“${config.telaBin}” was not found on this machine. Install Tela, point the connect panel at its executable, or preview with demo data.` : (raw || String(probe.error?.message || "Probe failed")).slice(0, 240)
  };
}

let healthCache = demo ? demo.health() : null;
async function refreshHealth() {
  healthCache = demo ? demo.health() : await probeRealEngine();
  broadcast({ type: "health", health: healthCache });
  return healthCache;
}

function classifyModel(filePath, root) {
  const rel = path.relative(root, filePath).replaceAll("\\", "/");
  const dir = path.dirname(rel).toLowerCase();
  const name = path.basename(rel);
  const l = `${dir}/${name}`.toLowerCase();
  if (!/\.(safetensors|gguf|ckpt|pt)$/i.test(name)) return null;
  const precision = inferPrecision(name);
  let family = null;
  let roles = [];
  if (/(^|\/)(vae|vae_approx)(\/|$)/.test(dir) || /(^|[_-])vae([_.-]|$)/.test(name.toLowerCase())) return null;
  if (dir.includes("lora") || l.includes("pika_h3") || l.includes("realismslider")) { family = "lora"; roles = inspectLoraRoles(filePath); }
  else if (dir.includes("text_encoder") || /qwen3vl|qwen3-vl|text.?encoder/.test(name.toLowerCase())) { family = "encoder"; roles = ["text"]; }
  else if (/relayvsr|seedvr|upscal/.test(l)) { family = "upscaler"; roles = ["upscaler"]; }
  else if (/ideogram/.test(l)) { family = "ideogram"; roles = ["ideogram"]; }
  else if (/h3[-_ ]?image|minimax[-_ ]?h3[-_ ]?image/.test(l)) { family = "h3_image"; roles = ["h3_image"]; }
  else if (/minimax[-_ ]?h3|sulphur|tenstrip|ref2va|fl2va/.test(l)) {
    family = "h3";
    if (/ref.?2v/.test(l)) roles = ["h3_ref"];
    else if (/fl.?2v|i2v|t2v/.test(l)) roles = ["h3_base"];
    else roles = ["h3_ref", "h3_base"];
  } else return null;
  let st;
  try { st = fs.statSync(filePath); } catch { return null; }
  if (!st.isFile()) return null;
  return {
    id: rel, name, path: filePath, family, precision, size: st.size,
    roles, directory: path.dirname(rel).replaceAll("\\", "/") === "." ? "" : path.dirname(rel).replaceAll("\\", "/")
  };
}

function scanRealModels() {
  const models = [];
  const root = config.modelRoot;
  if (fs.existsSync(root)) {
    const walk = (dir, depth) => {
      if (depth > 4) return;
      let entries = [];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const entry of entries) {
        if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, depth + 1);
        else if (entry.isFile()) {
          const model = classifyModel(full, root);
          if (model) models.push(model);
        }
      }
    };
    walk(root, 0);
  }
  models.sort((a, b) => a.family.localeCompare(b.family) || a.name.localeCompare(b.name));
  return { root, exists: fs.existsSync(root), models };
}

function listCatalog() {
  return demo ? demo.catalog() : scanRealModels();
}

const MEDIA_EXTENSIONS = { image: new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]), video: new Set([".mp4", ".mov", ".webm"]) };

/** Read-only listing of existing images/videos in Tela's input and output folders. */
function scanMedia(root, scope) {
  const items = [];
  if (!root || !fs.existsSync(root)) return { path: root, exists: false, items };
  const walk = (dir, depth) => {
    if (depth > 3 || items.length >= 200) return;
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (items.length >= 200 || entry.name.startsWith(".")) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full, depth + 1); continue; }
      const ext = path.extname(entry.name).toLowerCase();
      const kind = MEDIA_EXTENSIONS.image.has(ext) ? "image" : MEDIA_EXTENSIONS.video.has(ext) ? "video" : null;
      if (!kind) continue;
      let stat;
      try { stat = fs.statSync(full); } catch { continue; }
      if (!stat.isFile() || stat.size > 1024 ** 3) continue;
      const rel = path.relative(root, full).replaceAll("\\", "/");
      items.push({ id: `${scope}:${rel}`, name: entry.name, path: path.resolve(full), url: `/api/library/file?scope=${scope}&name=${encodeURIComponent(rel)}`, kind, size: stat.size, modifiedAt: stat.mtimeMs, relativePath: rel, source: scope });
    }
  };
  walk(root, 0);
  items.sort((a, b) => b.modifiedAt - a.modifiedAt || a.relativePath.localeCompare(b.relativePath));
  return { path: root, exists: true, items };
}

function mediaLibrary() {
  if (demo) return demo.library();
  return { input: scanMedia(config.inputDir, "input"), output: scanMedia(config.outputDir, "output") };
}

// ---------------------------------------------------------------------------
// Persisted jobs + real Tela child-process runner
// ---------------------------------------------------------------------------
let jobs = [];
let activeChild = null;
let activeWarmJob = null;
let warm = null;
let latestTelemetry = null;
const telemetryHistory = [];

if (!demo) {
  const saved = loadJson(JOBS_PATH, []);
  if (Array.isArray(saved)) {
    let migrated = false;
    jobs = saved.map((job) => {
      if (!["running", "queued"].includes(job.status)) return job;
      migrated = true;
      // Older builds finalized the artifact and progress but forgot to flip
      // status from running -> completed. Recover those finished jobs so
      // existing renders reappear in Studio and Library after upgrading.
      if (job.status === "running" && job.progress?.phase === "done" && job.output?.path && fs.existsSync(job.output.path)) {
        const endedAt = job.endedAt || Date.now();
        return { ...job, status: "completed", endedAt, elapsedMs: job.elapsedMs || Math.max(0, endedAt - (job.startedAt || endedAt)), exitCode: job.exitCode ?? 0 };
      }
      const endedAt = Date.now();
      return {
        ...job, status: "failed", endedAt, elapsedMs: job.startedAt ? Math.max(0, endedAt - job.startedAt) : 0,
        error: "The CompacTela server stopped while this render was running.",
        progress: { phase: "failed", percent: 0, label: "Render interrupted", indeterminate: false },
        log: [...(job.log || []), "[compac] server restarted before completion"]
      };
    });
    if (migrated) persistJobs();
  }
}

warm = demo ? null : new WarmEngine(() => config, {
  dataDir: DATA_DIR,
  onState: (snapshot) => handleWarmState(snapshot),
  onLine: (line) => handleWarmLine(line)
});

function warmSnapshot() {
  if (demo) return {
    enabled: true, supported: true, preview: true, status: "preview", active: false, busy: false, oneShot: false,
    model: "ideogram_4.6_int8_convrot.safetensors", lora: null, gpu: "Tesla T4", vramFreeMb: 0, vramTotalMb: 15360,
    renderCount: 0, readyMs: null, lastRenderMs: null, residency: null, error: null
  };
  return warm.snapshot();
}

function handleWarmLine(line) {
  const job = activeWarmJob;
  if (!job || job.status !== "running") return;
  job.log.push(line);
  if (job.log.length > 1800) job.log.splice(0, job.log.length - 1800);
  advanceProgress(job, line);
  broadcast({ type: "job-log", id: job.id, lines: job.log.slice(-80), progress: job.progress });
}

function handleWarmState(snapshot) {
  broadcast({ type: "warm", warm: snapshot });
  const job = activeWarmJob;
  if (!job || snapshot.status !== "rendering" || snapshot.activeJobId !== job.id) return;
  // This transition is emitted only after Tela accepted the HTTP render.
  // v0.5.25 does not publish Ideogram step/VAE percentages on the image API,
  // so keep the bar indeterminate instead of guessing phase durations.
  if (job.progress?.phase === "inference") return;
  job.progress = { phase: "inference", percent: 0, label: "Ideogram inference · Tela running", indeterminate: true };
  job.log.push("[compac] warm request accepted · elapsed time is live; per-step image telemetry is not exposed by Tela v0.5.25");
  broadcast({ type: "job-log", id: job.id, lines: job.log.slice(-80), progress: job.progress });
  broadcast({ type: "jobs", jobs });
}

function persistJobs() {
  if (demo) return;
  try {
    fs.writeFileSync(JOBS_PATH + ".tmp", JSON.stringify(jobs.map((j) => ({ ...j, log: (j.log || []).slice(-400) })), null, 2));
    fs.renameSync(JOBS_PATH + ".tmp", JOBS_PATH);
  } catch (error) { console.warn("[compac] could not persist jobs:", error.message); }
}

function slug(value) {
  return String(value || "render").toLowerCase().replace(/<[^>]+>/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 34) || "render";
}

function makeJob(payload) {
  const mode = modeById.get(payload.mode);
  if (!mode) throw new Error(`Unknown mode: ${payload.mode}`);
  if (!payload.settings || typeof payload.settings !== "object") throw new Error("Render settings are missing.");
  const id = randomUUID().slice(0, 8);
  const frames = clampNumber(payload.settings.frames, mode.defaults.frames, 5, 651, true);
  const s = { ...payload.settings, frames, width: clampNumber(payload.settings.width, mode.defaults.width, 256, 2048, true), height: clampNumber(payload.settings.height, mode.defaults.height, 256, 2048, true), steps: clampNumber(payload.settings.steps, mode.defaults.steps, 1, 100, true), seed: clampNumber(payload.settings.seed, 42, 0, 4294967295, true) };
  let ext = mode.output === "video" ? "mp4" : "png";
  if (mode.id === "upscale") ext = /\.(png|jpe?g|webp)$/i.test(payload.input?.name || payload.input?.path || "") ? "png" : "mp4";
  const outputName = `${slug(payload.prompt || payload.input?.name || mode.short)}-${id}.${ext}`;
  const paths = { outputPath: path.join(config.outputDir, outputName), spillDir: config.spillDir };
  const normalized = {
    mode: mode.id, prompt: String(payload.prompt || ""), modelPath: payload.modelPath || "",
    textEncoderPath: payload.textEncoderPath || "", imageVaePath: payload.imageVaePath || "",
    refs: (payload.refs || []).filter((r) => r?.path), firstFrame: payload.firstFrame?.path ? payload.firstFrame : null,
    lastFrame: payload.lastFrame?.path ? payload.lastFrame : null, input: payload.input?.path ? payload.input : null,
    canvas: payload.canvas?.path ? payload.canvas : null, mask: payload.mask?.path ? payload.mask : null, settings: s
  };
  const command = buildRenderCommand(normalized, paths);
  const title = payload.title || String(payload.prompt || payload.input?.name || mode.label).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 72) || mode.label;
  return {
    id, mode: mode.id, title, prompt: normalized.prompt, status: "queued", createdAt: Date.now(),
    elapsedMs: 0, settings: s, modelPath: normalized.modelPath, textEncoderPath: normalized.textEncoderPath, refs: normalized.refs,
    canvas: normalized.canvas, mask: normalized.mask, warmCapable: warmSupports(mode.id),
    output: { name: outputName, path: paths.outputPath, kind: mode.output === "video" || ext === "mp4" ? "video" : "image", url: `/api/outputs/${encodeURIComponent(outputName)}` },
    command, log: [], progress: { phase: "queued", percent: 0, label: "Waiting for the GPU", indeterminate: true }
  };
}

function finishJob(job, status, code, signal) {
  job.endedAt = Date.now();
  job.elapsedMs = job.startedAt ? Math.max(0, job.endedAt - job.startedAt) : 0;
  job.exitCode = code;
  if (job.cancelRequested) status = "cancelled";
  if (status === "completed") {
    if (!fs.existsSync(job.output.path)) {
      status = "failed";
      job.error = "Tela exited successfully but the expected output file was not created.";
    } else {
      const perf = job.log.join("\n");
      const peak = perf.match(/peak_vram=([\d.]+)GiB/i);
      const dit = perf.match(/\bdit=([\d.]+)s/);
      const enc = perf.match(/\benc=([\d.]+)s/);
      const vae = perf.match(/\bvae=([\d.]+)s/);
      const total = perf.match(/\btotal=([\d.]+)s/);
      job.metrics = { peakVramGiB: peak ? Number(peak[1]) : undefined, ditSeconds: dit ? Number(dit[1]) : undefined, encodeSeconds: enc ? Number(enc[1]) : undefined, decodeSeconds: vae ? Number(vae[1]) : undefined, totalSeconds: total ? Number(total[1]) : undefined };
      job.progress = { phase: "done", percent: 100, label: "Render complete", indeterminate: false };
    }
  }
  if (status === "failed") {
    job.error ||= job.log.filter((l) => /error|failed|out of memory|CUDA|tela:/i.test(l)).slice(-3).join(" ") || `Tela exited with code ${code ?? "unknown"}${signal ? ` (${signal})` : ""}.`;
    job.progress = { phase: "failed", percent: 0, label: "Render failed", indeterminate: false };
  }
  if (status === "cancelled") job.progress = { phase: "cancelled", percent: 0, label: "Stopped by you", indeterminate: false };
  if (status !== "completed" && job.cancelRequested && fs.existsSync(job.output.path)) { try { fs.unlinkSync(job.output.path); } catch {} }
  // This assignment is the authoritative lifecycle transition. It stops the
  // frontend elapsed clock, switches Run state to finished, renders the output
  // viewer and includes the artifact in the Library count.
  job.status = status;
  delete job._samplingHints;
  delete job._progressSource;
  persistJobs();
  broadcast({ type: "jobs", jobs });
}

function shouldUseWarm(job) {
  return Boolean(!demo && warm && config.warmMode !== false && warmSupports(job.mode));
}

function runWarmJob(job) {
  activeWarmJob = job;
  job.status = "running";
  job.startedAt = Date.now();
  job.progress = { phase: "loading", percent: 2, label: "Loading weights", indeterminate: true };
  job.log = [
    `[compac] warm engine · ${job.mode} · persistent Tela serve`,
    "[compac] one-shot=off · DiT stays loaded · text encoder is Tela-managed (parkable / host-streamed)"
  ];
  job.warm = true;
  broadcast({ type: "jobs", jobs });
  warm.render(job).then((result) => {
    if (activeWarmJob !== job) return;
    job.log.push(`[compac] warm render returned ${result.bytes} bytes in ${(result.elapsedMs / 1000).toFixed(2)}s · process kept alive`);
    activeWarmJob = null;
    finishJob(job, "completed", 0, null);
    pumpQueue();
  }).catch((error) => {
    if (activeWarmJob !== job) return;
    activeWarmJob = null;
    job.log.push(`[compac] warm render failed: ${error instanceof Error ? error.message : String(error)}`);
    finishJob(job, job.cancelRequested ? "cancelled" : "failed", -1, null);
    pumpQueue();
  });
}

function pumpQueue() {
  if (demo || activeChild || activeWarmJob) return;
  const job = [...jobs].reverse().find((j) => j.status === "queued");
  if (!job) return;
  if (shouldUseWarm(job)) { runWarmJob(job); return; }
  job.status = "running";
  job.startedAt = Date.now();
  job.progress = { phase: "loading", percent: 2, label: "Loading weights", indeterminate: true };
  job.log = [];
  fs.mkdirSync(config.outputDir, { recursive: true });
  fs.mkdirSync(config.spillDir, { recursive: true });
  const env = { ...process.env, TELA_MODELS: config.modelRoot, TELA_CACHE: path.join(DATA_DIR, "cache"), TELA_SPILL_DIR: config.spillDir };
  let child;
  try {
    child = spawn(config.telaBin, job.command, { cwd: config.outputDir, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    job.log.push(`[compac] failed to launch Tela: ${error.message}`);
    finishJob(job, "failed", -1, null);
    return;
  }
  activeChild = child;
  broadcast({ type: "jobs", jobs });
  let logDirty = false;
  const emitLog = () => { if (logDirty) { logDirty = false; broadcast({ type: "job-log", id: job.id, lines: job.log.slice(-80), progress: job.progress }); } };
  const attach = (stream) => {
    let pending = "";
    stream.setEncoding("utf8");
    stream.on("data", (chunk) => {
      pending += chunk;
      const lines = pending.split(/\r\n|\n|\r/);
      pending = lines.pop() ?? "";
      for (const raw of lines) {
        const line = stripAnsi(raw).trimEnd();
        if (!line) continue;
        job.log.push(line);
        if (job.log.length > 1800) job.log.splice(0, job.log.length - 1800);
        logDirty = true;
        advanceProgress(job, line);
      }
      emitLog();
    });
    stream.on("end", () => { if (pending.trim()) { job.log.push(stripAnsi(pending).trimEnd()); logDirty = true; emitLog(); } });
  };
  attach(child.stdout); attach(child.stderr);
  child.on("error", (error) => {
    job.log.push(`[compac] process error: ${error.message}`);
    if (error.code === "ENOENT") job.log.push(`Could not execute “${config.telaBin}”. Set the Tela binary path in Connect.`);
  });
  child.on("close", (code, signal) => {
    activeChild = null;
    emitLog();
    finishJob(job, code === 0 ? "completed" : "failed", code, signal);
    pumpQueue();
  });
}

// ---------------------------------------------------------------------------
// Hardware telemetry
// ---------------------------------------------------------------------------
async function sampleRealTelemetry() {
  const query = await execCapture("nvidia-smi", ["--query-gpu=name,memory.used,memory.total,utilization.gpu,power.draw,temperature.gpu,compute_cap", "--format=csv,noheader,nounits"], 1600);
  let gpu = null;
  if (query.ok) {
    const cols = query.stdout.split("\n")[0].split(",").map((x) => x.trim());
    if (cols.length >= 6) gpu = { name: cols[0], memoryUsedMiB: Number(cols[1]) || 0, memoryTotalMiB: Number(cols[2]) || 0, utilPct: Number(cols[3]) || 0, powerW: Number(cols[4]), tempC: Number(cols[5]), architecture: cols[6] ? `sm_${cols[6].replace(".", "")}` : "" };
  }
  const running = jobs.find((j) => j.status === "running");
  return {
    ts: Date.now(), demo: false, gpu,
    host: { totalGiB: os.totalmem() / 1024 ** 3, usedGiB: (os.totalmem() - os.freemem()) / 1024 ** 3, cores: os.cpus().length, processRssGiB: process.memoryUsage().rss / 1024 ** 3, load1: os.loadavg()[0] },
    jobId: running?.id || null
  };
}

async function sampleTelemetry() {
  try {
    latestTelemetry = demo ? demo.sampleTelemetry() : await sampleRealTelemetry();
    telemetryHistory.push(latestTelemetry);
    if (telemetryHistory.length > 90) telemetryHistory.shift();
    if (!demo) {
      const running = jobs.find((j) => j.status === "running");
      if (running && latestTelemetry.gpu) running.resourceSnapshot = { gpuMemoryUsedMiB: latestTelemetry.gpu.memoryUsedMiB, gpuUtilPct: latestTelemetry.gpu.utilPct, tempC: latestTelemetry.gpu.tempC, powerW: latestTelemetry.gpu.powerW };
    }
    broadcast({ type: "telemetry", telemetry: latestTelemetry });
  } catch (error) { console.warn("[compac] telemetry:", error.message); }
}
setInterval(sampleTelemetry, 1000);
if (demo) latestTelemetry = demo.sampleTelemetry();
sampleTelemetry();
setInterval(() => { for (const res of sseClients) { try { res.write(": heartbeat\n\n"); } catch {} } }, 15000);

// ---------------------------------------------------------------------------
// HTTP API
// ---------------------------------------------------------------------------
app.post("/api/auth/logout", (req, res) => {
  auth.revoke(req);
  res.setHeader("Set-Cookie", auth.cookie(req, "", 0));
  authPageHeaders(res);
  res.status(204).end();
});
app.get("/api/health", async (_req, res) => {
  if (!healthCache || !demo) await refreshHealth();
  const bound = server.address();
  res.json({ ...healthCache, app: "CompacTela", appVersion: "0.1.0", modes: modes.length, authEnabled: auth.enabled, listen: bound && typeof bound === "object" ? { address: bound.address, port: bound.port, family: bound.family } : null, activeJobId: demo ? demo.runningId : jobs.find((j) => j.status === "running")?.id || null });
});
app.get("/api/models", (_req, res) => res.json(listCatalog()));
app.get("/api/warm", (_req, res) => res.json(warmSnapshot()));
app.post("/api/warm/free", async (_req, res) => {
  if (demo) return res.status(409).json({ error: "Warm VRAM controls are disabled in preview fixture mode." });
  try { res.json(await warm.free()); }
  catch (error) { res.status(error.statusCode || 500).json({ error: error.message }); }
});
app.post("/api/warm/stop", async (_req, res) => {
  if (demo) return res.status(409).json({ error: "Warm VRAM controls are disabled in preview fixture mode." });
  if (warm.busy) return res.status(409).json({ error: "Finish or cancel the active warm render before stopping the engine." });
  await warm.stop("stopped by user");
  res.json(warm.snapshot());
});
app.get("/api/library", (_req, res) => res.json(mediaLibrary()));
app.get("/api/library/file", (req, res) => {
  const scope = req.query.scope === "output" ? "output" : req.query.scope === "input" ? "input" : null;
  if (!scope) return res.status(400).json({ error: "Library scope must be input or output." });
  const root = path.resolve(scope === "input" ? config.inputDir : config.outputDir);
  const requested = path.resolve(root, String(req.query.name || ""));
  if (!requested.startsWith(root + path.sep)) return res.status(403).json({ error: "Path escapes the configured media folder." });
  if (!Object.values(MEDIA_EXTENSIONS).some((set) => set.has(path.extname(requested).toLowerCase()))) return res.status(400).json({ error: "Unsupported media file." });
  if (!fs.existsSync(requested) || !fs.statSync(requested).isFile()) return res.status(404).json({ error: "Media file not found." });
  res.sendFile(requested);
});
app.get("/api/jobs", (_req, res) => res.json(demo ? demo.jobs : jobs));
app.get("/api/telemetry", (_req, res) => res.json({ current: latestTelemetry, history: telemetryHistory }));
app.get("/api/events", (req, res) => {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  res.write(`data: ${JSON.stringify({ type: "hello", telemetry: latestTelemetry })}\n\n`);
  sseClients.add(res);
  req.on("close", () => sseClients.delete(res));
});

app.put("/api/config", async (req, res) => {
  if (demo) return res.status(409).json({ error: "Connection settings are disabled while the preview fixture is active." });
  const next = { ...config };
  for (const key of ["telaBin", "modelRoot", "inputDir", "outputDir", "spillDir"]) {
    if (typeof req.body?.[key] === "string" && req.body[key].trim()) next[key] = req.body[key].trim();
  }
  if (typeof req.body?.warmMode === "boolean") next.warmMode = req.body.warmMode;
  try {
    next.modelRoot = path.resolve(next.modelRoot);
    next.inputDir = path.resolve(next.inputDir);
    next.outputDir = path.resolve(next.outputDir);
    next.spillDir = path.resolve(next.spillDir);
    fs.mkdirSync(next.outputDir, { recursive: true });
    fs.mkdirSync(next.spillDir, { recursive: true });
    if (warm?.child && !warm.busy) await warm.stop("configuration changed");
    config = next;
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
    await refreshHealth();
    res.json({ health: healthCache, catalog: listCatalog(), warm: warmSnapshot() });
  } catch (error) { res.status(400).json({ error: error.message }); }
});

app.post("/api/jobs", (req, res) => {
  try {
    if (demo) return res.status(201).json(demo.createJob(req.body || {}));
    if (!healthCache?.connected) return res.status(503).json({ error: healthCache?.detail || "Tela is not connected. Configure its executable in Connect first." });
    const job = makeJob(req.body || {});
    jobs.push(job);
    persistJobs();
    broadcast({ type: "jobs", jobs });
    pumpQueue();
    res.status(201).json(job);
  } catch (error) { res.status(400).json({ error: error.message }); }
});

app.post("/api/jobs/:id/cancel", async (req, res) => {
  if (demo) { const job = demo.cancel(req.params.id); return job ? res.json(job) : res.status(404).json({ error: "Job is no longer active." }); }
  const job = jobs.find((j) => j.id === req.params.id);
  if (!job || !["queued", "running"].includes(job.status)) return res.status(404).json({ error: "Job is no longer active." });
  job.cancelRequested = true;
  if (job.status === "queued") { finishJob(job, "cancelled", null, null); return res.json(job); }
  if (activeWarmJob?.id === job.id) {
    activeWarmJob = null;
    finishJob(job, "cancelled", null, null);
    warm.stop("render cancelled").finally(() => pumpQueue());
    return res.json(job);
  }
  if (process.platform === "win32" && activeChild?.pid) execFile("taskkill", ["/pid", String(activeChild.pid), "/T", "/F"]);
  else { try { activeChild?.kill("SIGTERM"); } catch {} }
  res.json({ ...job, status: "cancelling" });
});

app.delete("/api/jobs/:id", (req, res) => {
  if (demo) return demo.remove(req.params.id) ? res.status(204).end() : res.status(409).json({ error: "Active jobs cannot be removed." });
  const i = jobs.findIndex((j) => j.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: "Job not found." });
  if (["running", "queued"].includes(jobs[i].status)) return res.status(409).json({ error: "Active jobs cannot be removed." });
  jobs.splice(i, 1); persistJobs(); broadcast({ type: "jobs", jobs }); res.status(204).end();
});

app.get("/api/outputs/:name", (req, res) => {
  const name = path.basename(req.params.name);
  const file = path.join(config.outputDir, name);
  if (!fs.existsSync(file)) return res.status(404).json({ error: "Output is no longer on disk." });
  res.sendFile(path.resolve(file));
});

const ALLOWED_UPLOADS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".mp4", ".mov", ".webm", ".wav", ".mp3", ".m4a"]);
const storage = multer.diskStorage({
  destination: UPLOADS_DIR,
  filename: (_req, file, cb) => cb(null, `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`)
});
const upload = multer({
  storage, limits: { fileSize: 250 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(ALLOWED_UPLOADS.has(path.extname(file.originalname).toLowerCase()) ? null : new Error("Unsupported file type."), ALLOWED_UPLOADS.has(path.extname(file.originalname).toLowerCase()))
});
app.post("/api/uploads", (req, res) => {
  upload.single("file")(req, res, (error) => {
    if (error) return res.status(400).json({ error: error.message });
    if (!req.file) return res.status(400).json({ error: "No file received." });
    const ext = path.extname(req.file.filename);
    const kind = /^\.(png|jpe?g|webp|gif)$/i.test(ext) ? "image" : /^\.(wav|mp3|m4a)$/i.test(ext) ? "audio" : "video";
    let originalName = req.file.originalname;
    try { originalName = Buffer.from(originalName, "latin1").toString("utf8"); } catch {}
    res.status(201).json({ id: path.parse(req.file.filename).name, name: originalName, filename: req.file.filename, url: `/api/uploads/${req.file.filename}`, path: path.resolve(req.file.path), kind, mime: req.file.mimetype, size: req.file.size });
  });
});
app.get("/api/uploads/:name", (req, res) => {
  const name = path.basename(req.params.name);
  const file = path.join(UPLOADS_DIR, name);
  if (!fs.existsSync(file)) return res.status(404).json({ error: "Upload not found." });
  res.sendFile(path.resolve(file));
});

app.use("/api", (_req, res) => res.status(404).json({ error: "API route not found." }));

if (fs.existsSync(DIST)) {
  app.use(express.static(DIST, { index: false, maxAge: "1h" }));
  app.get("*", (_req, res) => res.sendFile(path.join(DIST, "index.html")));
} else {
  app.get("/", (_req, res) => res.type("text/plain").send("CompacTela API is running. Start Vite with `npm run dev:web`, or build the UI with `npm run build`."));
}

const server = app.listen(PORT, HOST, async () => {
  await refreshHealth();
  const bound = server.address();
  const actual = bound && typeof bound === "object" ? `${bound.address}:${bound.port} (${bound.family || "TCP"})` : `${HOST}:${PORT}`;
  console.log(`\n  CompacTela ${DEMO ? "PREVIEW FIXTURE" : "studio"} → listening on ${actual}`);
  console.log(`  Engine: ${healthCache.connected ? healthCache.version : "offline"}${demo ? " (sample data only; no inference)" : ""}\n`);
});

function shutdown() {
  demo?.close();
  if (activeChild && !activeChild.killed) { try { activeChild.kill(); } catch {} }
  if (warm?.child) { try { warm.stop("shutdown").catch(() => {}); } catch {} }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 800).unref();
}
process.on("SIGINT", shutdown); process.on("SIGTERM", shutdown);
