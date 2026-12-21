import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { clampNumber } from "./engine.mjs";

export const WARM_MODES = new Set(["ideogram_t2i", "ideogram_edit", "ideogram_inpaint"]);

export function warmSupports(jobOrMode) {
  return WARM_MODES.has(typeof jobOrMode === "string" ? jobOrMode : jobOrMode?.mode);
}

/**
 * Tela serve is pinned to one engine profile. Reusing the same process (and
 * thus the same loaded DiT + optional adapter) is what turns later Ideogram
 * renders into warm runs. Text encoder residency is intentionally left to
 * Tela's non-one-shot planner: it can retain it on host, stream layers from
 * RAM/spill and park it between encodes without destroying the warm DiT.
 */
export function warmProfile(job) {
  const s = job?.settings || {};
  const checkpoint = path.resolve(String(job?.modelPath || ""));
  const lora = s.loraPath && s.loraPath !== "none"
    ? `${path.resolve(String(s.loraPath))}:${clampNumber(s.loraStrength, 1, -10, 10)}:${s.loraMode === "branch" ? "branch" : "fold"}`
    : "";
  return {
    checkpoint,
    lora,
    vramGb: s.autoBudget ? 0 : clampNumber(s.vramBudget, 14, 2, 180),
    ramGb: s.autoBudget ? 0 : clampNumber(s.ramBudget, 8, 2, 256),
    oneShot: false
  };
}

export function buildWarmServeArgs(p, config, port, workDir) {
  const args = [
    "serve", "--listen", `127.0.0.1:${port}`, "--allow-local-paths", "--max-body-mb", "512",
    "--work-dir", workDir, "--log-format", "text",
    "--checkpoint", p.checkpoint, "--one-shot", "off", "--spill-dir", config.spillDir
  ];
  if (p.vramGb) args.push("--vram-budget", `${p.vramGb}gb`);
  if (p.ramGb) args.push("--ram-budget", `${p.ramGb}gb`);
  if (p.lora) args.push("--lora", p.lora);
  return args;
}

/** Translate a normalized CompacTela Ideogram job to Tela's HTTP image API. */
export function buildWarmRequest(job) {
  if (!warmSupports(job)) throw new Error(`Warm mode does not serve ${job?.mode}.`);
  const s = job.settings || {};
  const width = clampNumber(s.width, 1024, 256, 4096, true);
  const height = clampNumber(s.height, 1024, 256, 4096, true);
  const body = {
    prompt: String(job.prompt || ""),
    size: `${width}x${height}`,
    seed: clampNumber(s.seed, 42, 0, 4294967295, true),
    steps: clampNumber(s.steps, 12, 1, 100, true),
    cfg: clampNumber(s.cfg, 1, 0, 30),
    sampler: s.sampler || "euler",
    n: 1, response_format: "b64_json", output_format: "png"
  };
  const refs = (job.refs || []).map((ref) => ref?.path).filter(Boolean);
  if (job.mode === "ideogram_t2i") return { endpoint: "/v1/images/generations", body };
  if (job.mode === "ideogram_edit") {
    if (!refs.length) throw new Error("Ideogram Edit needs at least one reference image.");
    return { endpoint: "/v1/images/edits", body: { ...body, images: refs, snapback: s.snapback === false ? "off" : "on" } };
  }
  if (!job.canvas?.path || !job.mask?.path) throw new Error("Ideogram Inpaint needs both canvas and mask.");
  const inpaint = { ...body, canvas: job.canvas.path, mask: job.mask.path, denoise: clampNumber(s.denoise, 0.9, 0.01, 1) };
  if (s.invertMask) inpaint.mask_invert = true;
  const feather = clampNumber(s.maskFeather, 12, 0, 256, true);
  if (feather > 0) inpaint.mask_feather = feather;
  return { endpoint: "/v1/images/edits", body: inpaint };
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const errorWithCode = (message, statusCode = 500) => Object.assign(new Error(message), { statusCode });

/**
 * Owns one persistent `tela serve --one-shot off` child for Ideogram 4.6.
 * The engine stays alive between HTTP requests; Tela's planner keeps loaded
 * weights and manages DiT heap parking / TE eviction and streaming itself.
 */
export class WarmEngine {
  constructor(getConfig, { dataDir, onState = () => {}, onLine = () => {} } = {}) {
    this.getConfig = getConfig;
    this.dataDir = dataDir;
    this.onState = onState;
    this.onLine = onLine;
    this.child = null;
    this.status = "off";
    this.profile = null;
    this.profileKey = null;
    this.port = null;
    this.busy = false;
    this.abort = null;
    this.activeJobId = null;
    this.startedAt = null;
    this.readyMs = null;
    this.lastRenderMs = null;
    this.lastUsedAt = null;
    this.renderCount = 0;
    this.error = null;
    this.info = null;
    this.recentLines = [];
    this.lastJobId = null;
  }

  enabled() { return this.getConfig().warmMode !== false; }

  snapshot() {
    const residency = this.info?.residency || null;
    const perf = this.info?.perf || null;
    return {
      enabled: this.enabled(), supported: true, preview: false, status: this.enabled() ? this.status : "disabled",
      active: Boolean(this.child), busy: this.busy, activeJobId: this.activeJobId, lastJobId: this.lastJobId,
      model: this.profile ? path.basename(this.profile.checkpoint) : null,
      checkpoint: this.profile?.checkpoint || null, lora: this.profile?.lora || null,
      oneShot: false, pid: this.child?.pid || null, port: this.port, startedAt: this.startedAt, readyMs: this.readyMs,
      lastRenderMs: this.lastRenderMs, lastUsedAt: this.lastUsedAt, renderCount: this.renderCount,
      gpu: this.info?.gpu || null, vramFreeMb: this.info?.vram_free_mb ?? null, vramTotalMb: this.info?.vram_total_mb ?? null,
      serverRenders: this.info?.renders ?? null,
      residency: residency ? {
        hasAuxStages: Boolean(residency.has_aux_stages), auxResident: Boolean(residency.aux_resident), auxTier: residency.aux_tier || "",
        hostResidentBytes: residency.host_resident_bytes || 0, spillBytes: residency.spill_bytes || 0,
        auxEvictions: residency.aux_evictions || 0, heapParks: residency.heap_parks || 0, degradedReason: residency.degraded_reason || ""
      } : null,
      textEvictions: perf?.text_evictions ?? 0,
      error: this.error
    };
  }

  emit() { try { this.onState(this.snapshot()); } catch { /* listener must never break engine */ } }

  async refreshHealth() {
    if (!this.child || !this.port) return;
    const child = this.child;
    try {
      const res = await fetch(`http://127.0.0.1:${this.port}/health`, { signal: AbortSignal.timeout(1800) });
      if (!res.ok) return;
      const info = await res.json();
      if (this.child === child) { this.info = info; this.emit(); }
    } catch { /* health is advisory */ }
  }

  line(raw) {
    const line = String(raw || "").replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").trimEnd();
    if (!line.trim()) return;
    this.recentLines.push(line);
    if (this.recentLines.length > 60) this.recentLines.splice(0, this.recentLines.length - 60);
    this.onLine(line);
  }

  attach(stream) {
    stream.setEncoding("utf8");
    let pending = "";
    stream.on("data", (chunk) => {
      pending += chunk;
      const lines = pending.split(/\r\n|\n|\r/);
      pending = lines.pop() ?? "";
      for (const line of lines) this.line(line);
    });
    stream.on("end", () => { if (pending.trim()) { this.line(pending); pending = ""; } });
  }

  async start(profile, profileKey, jobId) {
    const config = this.getConfig();
    const port = await freePort();
    const workDir = path.join(this.dataDir, "tela-warm-work");
    fs.mkdirSync(workDir, { recursive: true });
    fs.mkdirSync(config.spillDir, { recursive: true });
    const args = buildWarmServeArgs(profile, config, port, workDir);
    this.profile = profile; this.profileKey = profileKey; this.port = port; this.status = "starting";
    this.startedAt = Date.now(); this.readyMs = null; this.error = null; this.info = null; this.recentLines = [];
    this.lastJobId = jobId || this.lastJobId;
    this.emit();
    const child = spawn(config.telaBin, args, { cwd: config.outputDir, env: { ...process.env, TELA_MODELS: config.modelRoot, TELA_CACHE: path.join(this.dataDir, "cache"), TELA_SPILL_DIR: config.spillDir }, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    this.child = child;
    let spawnError = null;
    child.on("error", (error) => { spawnError = error; this.line(`[warm] process error: ${error.message}`); });
    child.on("exit", (code, signal) => {
      if (this.child !== child) return;
      this.child = null;
      if (this.status !== "stopping" && this.status !== "off") {
        this.status = "error";
        this.error = `Warm Tela server exited (${signal || code}).`;
        this.busy = false; this.abort = null;
        this.emit();
      }
    });
    this.attach(child.stdout); this.attach(child.stderr);
    const deadline = Date.now() + clampNumber(process.env.COMPAC_WARM_START_TIMEOUT_MS, 600000, 5000, 3600000, true);
    try {
      while (Date.now() < deadline) {
        if (spawnError) throw spawnError;
        if (this.child !== child) throw new Error(this.recentLines.slice(-3).join(" ") || "Warm Tela server stopped during startup.");
        try {
          const res = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(1200) });
          const info = await res.json();
          if (res.ok && info.ready) {
            if (this.child === child) {
              this.status = "ready"; this.readyMs = Date.now() - this.startedAt; this.info = info;
              this.lastUsedAt = Date.now(); this.emit();
            }
            return;
          }
        } catch { /* still loading weights */ }
        await delay(350);
      }
      throw new Error("Warm Tela server did not become ready before the startup timeout.");
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
      this.status = "error"; this.emit();
      await this.stop("startup failed");
      this.status = "error"; this.error = error instanceof Error ? error.message : String(error); this.emit();
      throw errorWithCode(this.error, 503);
    }
  }

  async ensure(job) {
    const profile = warmProfile(job), key = JSON.stringify(profile);
    if (this.child && this.profileKey === key && ["ready", "parked"].includes(this.status)) return profile;
    if (this.child) await this.stop("model profile changed");
    await this.start(profile, key, job.id);
    return profile;
  }

  async render(job) {
    if (this.busy) throw errorWithCode("The warm Tela engine is already rendering another frame.", 409);
    await this.ensure(job);
    const request = buildWarmRequest(job);
    this.busy = true; this.status = "rendering"; this.activeJobId = job.id; this.lastJobId = job.id; this.lastUsedAt = Date.now(); this.error = null;
    this.emit();
    const controller = new AbortController();
    this.abort = controller;
    const started = Date.now();
    try {
      const res = await fetch(`http://127.0.0.1:${this.port}${request.endpoint}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request.body), signal: controller.signal
      });
      const text = await res.text();
      let data = null;
      try { data = JSON.parse(text); } catch { /* handled below */ }
      if (!res.ok) {
        const message = data?.error?.message || data?.error || text.slice(0, 500) || `HTTP ${res.status}`;
        throw errorWithCode(String(message), res.status >= 400 && res.status < 500 ? 400 : 502);
      }
      const encoded = data?.data?.[0]?.b64_json;
      if (typeof encoded !== "string" || !encoded) throw errorWithCode("Tela returned no image payload.", 502);
      const buffer = Buffer.from(encoded, "base64");
      if (buffer.length < 8) throw errorWithCode("Tela returned an empty image.", 502);
      fs.mkdirSync(path.dirname(job.output.path), { recursive: true });
      const tmp = job.output.path + ".warm-part";
      fs.writeFileSync(tmp, buffer);
      fs.renameSync(tmp, job.output.path);
      this.lastRenderMs = Date.now() - started;
      this.renderCount += 1; this.lastUsedAt = Date.now();
      if (this.status === "rendering") this.status = "ready";
      return { bytes: buffer.length, elapsedMs: this.lastRenderMs, width: data?.size || null, renderCount: this.renderCount };
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
      throw error;
    } finally {
      if (this.abort === controller) this.abort = null;
      if (this.busy) { this.busy = false; this.activeJobId = null; if (this.status === "rendering") this.status = this.child ? "ready" : "error"; this.emit(); }
      if (this.child) void this.refreshHealth();
    }
  }

  async free() {
    if (!this.child || !["ready", "parked"].includes(this.status)) throw errorWithCode("No ready warm engine to park. Run an Ideogram render first.", 409);
    if (this.busy) throw errorWithCode("Wait for the active render to finish before parking VRAM.", 409);
    const res = await fetch(`http://127.0.0.1:${this.port}/free`, { method: "POST", signal: AbortSignal.timeout(15000) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw errorWithCode(data?.error?.message || data?.error || "Tela could not park VRAM.", 502);
    this.status = "parked"; this.lastUsedAt = Date.now();
    if (this.info) this.info = { ...this.info, vram_free_mb: data.vram_free_mb ?? this.info.vram_free_mb };
    await this.refreshHealth();
    this.emit();
    return this.snapshot();
  }

  async stop(reason = "stopped") {
    const child = this.child;
    if (!child) { this.status = "off"; this.emit(); return; }
    this.status = "stopping"; this.error = null; this.emit();
    try { this.abort?.abort(); } catch { /* ignore */ }
    const exited = new Promise((resolve) => child.once("exit", resolve));
    try { child.kill("SIGTERM"); } catch { /* ignore */ }
    await Promise.race([exited, delay(4500)]);
    if (child.exitCode === null && child.signalCode === null) { try { child.kill("SIGKILL"); } catch { /* ignore */ } await Promise.race([exited, delay(500)]); }
    if (this.child === child) this.child = null;
    this.busy = false; this.abort = null; this.activeJobId = null; this.profile = null; this.profileKey = null; this.port = null; this.info = null;
    this.status = "off"; this.error = reason === "stopped" ? null : null; this.emit();
  }
}
