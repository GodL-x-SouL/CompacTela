import { randomUUID } from "node:crypto";
import { modeById } from "./engine.mjs";

const now = Date.now();
const minute = 60_000;

const DEMO_MODELS = {
  root: "Preview fixture · no files are read in demo mode",
  exists: true,
  models: [
    { id: "h3-ref-int8", name: "Sulphur3…realism_int8_convrot.safetensors", path: "/models/diffusion_models/Sulphur3_10ErosMax_SingularityV2_TriPRISM_TurboFusion_realism_int8_convrot.safetensors", family: "h3", precision: "int8", size: 21057666992, roles: ["h3_ref", "h3_base"], directory: "diffusion_models" },
    { id: "h3-ref-w4a8", name: "minimax-h3-ref2va-int4.safetensors", path: "/models/diffusion_models/minimax-h3-ref2va-int4.safetensors", family: "h3", precision: "w4a8", size: 11773627872, roles: ["h3_ref"], directory: "diffusion_models" },
    { id: "h3-fl2va-int8", name: "minimax_h3_fl2va_pruned_int8_convrot.safetensors", path: "/models/diffusion_models/minimax_h3_fl2va_pruned_int8_convrot.safetensors", family: "h3", precision: "int8", size: 20970000000, roles: ["h3_base"], directory: "diffusion_models" },
    { id: "h3-image-int4", name: "minimax-h3-image-int4.safetensors", path: "/models/diffusion_models/minimax-h3-image-int4.safetensors", family: "h3_image", precision: "w4a8", size: 11780807000, roles: ["h3_image"], directory: "diffusion_models" },
    { id: "ideo-int8", name: "ideogram_4.6_int8_convrot.safetensors", path: "/models/diffusion_models/ideogram_4.6_int8_convrot.safetensors", family: "ideogram", precision: "int8", size: 9300000000, roles: ["ideogram"], directory: "diffusion_models" },
    { id: "qwen-int4", name: "qwen3vl_32b_minimax_h3_int4.safetensors", path: "/models/text_encoders/qwen3vl_32b_minimax_h3_int4.safetensors", family: "encoder", precision: "w4a8", size: 14725124160, roles: ["text"], directory: "text_encoders" },
    { id: "pika", name: "pika_h3_flex_ref2va_v1_bf16.safetensors", path: "/models/loras/pika_h3_flex_ref2va_v1_bf16.safetensors", family: "lora", precision: "bf16", size: 1956172304, roles: ["lora", "h3_lora"], directory: "loras" },
    { id: "ideo-lora-editorial", name: "ideogram_4.6_editorial_style_bf16.safetensors", path: "/models/loras/ideogram_4.6_editorial_style_bf16.safetensors", family: "lora", precision: "bf16", size: 241172480, roles: ["lora", "ideogram_lora"], directory: "loras" }
  ]
};

const POSTERS = {
  video: ["/showcase/house-story.jpg", "/showcase/fashion-shift.jpg", "/showcase/riverside.svg"],
  image: ["/showcase/linen-portrait.svg", "/showcase/form-cover.svg", "/showcase/object-study.svg"]
};

const BASE_SETTINGS = {
  width: 1344, height: 768, frames: 124, steps: 6, sampler: "euler", cfg: 1,
  shiftVideo: 12, shiftAudio: 3, seed: 42, vramBudget: 14, ramBudget: 8,
  spark: true, sparkTopk: 0.2, sparkWarmup: 0.2, autoBudget: false, audioMode: "generate"
};

function titleFromPrompt(prompt, fallback) {
  const clean = String(prompt || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  if (!clean) return fallback;
  const words = clean.split(" ").slice(0, 6).join(" ");
  return words.length > 52 ? `${words.slice(0, 49)}…` : `${words}${clean.split(" ").length > 6 ? "…" : ""}`;
}

export class DemoEngine {
  constructor(broadcast) {
    this.broadcast = broadcast;
    this.jobs = [];
    this.runningId = null;
    this.timer = null;
    this.tick = 0;
    this.logoCounter = 0;
    this.seed();
  }

  health() {
    return {
      demo: true,
      connected: true,
      version: "sfumato tela 0.5.25 (preview fixture)",
      engineLabel: "TELA 0.5.25",
      mode: "preview",
      binary: "preview fixture — no executable is launched",
      modelRoot: DEMO_MODELS.root,
      inputDir: "/content/tela/input",
      outputDir: "/content/tela/output",
      spillDir: "/demo/spill"
    };
  }

  catalog() {
    return { ...DEMO_MODELS, demo: true };
  }

  library() {
    const inputs = [
      ["portrait_reference.png", "image", "/showcase/linen-portrait.svg"],
      ["house_approach.png", "image", "/showcase/riverside.svg"],
      ["FORM_cover_layout.png", "image", "/showcase/form-cover.svg"],
      ["ceramic_study.png", "image", "/showcase/object-study.svg"]
    ].map(([name, kind, url], i) => ({ id: `input:${name}`, name, path: `/content/tela/input/${name}`, url, kind, size: 1240000 + i * 93123, modifiedAt: Date.now() - i * 3600000, relativePath: name, source: "input" }));
    const outputs = [
      ["house-story-15s.jpg", "/showcase/house-story.jpg"], ["fashion-shift-480p.jpg", "/showcase/fashion-shift.jpg"],
      ["linen-portrait.svg", "/showcase/linen-portrait.svg"], ["form-cover.svg", "/showcase/form-cover.svg"]
    ].map(([name, url], i) => ({ id: `output:${name}`, name, path: `/content/tela/output/${name}`, url, kind: "image", size: 220000 + i * 31773, modifiedAt: Date.now() - i * 4200000, relativePath: name, source: "output" }));
    return { input: { path: "/content/tela/input", exists: true, items: inputs }, output: { path: "/content/tela/output", exists: true, items: outputs } };
  }

  listJobs() {
    return this.jobs;
  }

  seed() {
    const completedAt = now - 6 * minute;
    const housePrompt = "Late-afternoon cinematic lifestyle film. The man from <Picture 1> and the woman from <Picture 2>, preserving their exact faces, hair and outfits, walk hand in hand up the garden path toward the elegant house shown in <Picture 3>. || Cut inside to the same couple entering and inspecting the bright open-plan interior shown in <Picture 4>.";
    this.jobs.push({
      id: "preview-house-15s",
      demo: true,
      mode: "ref2va",
      title: "Golden hour, then inside.",
      prompt: housePrompt,
      status: "completed",
      createdAt: completedAt - 55 * minute,
      startedAt: completedAt - 55 * minute,
      endedAt: completedAt,
      elapsedMs: 3301_000,
      output: { name: "house-story-preview.jpg", url: "/showcase/house-story.jpg", kind: "video" },
      settings: { ...BASE_SETTINGS, frames: 362, ramBudget: 9, windowing: { mode: "auto" } },
      metrics: { totalSeconds: 3245.3, ditSeconds: 2757.3, decodeSeconds: 242.7, encodeSeconds: 180.4, peakVramGiB: 13.06, peakRamGiB: 10.48, windows: 2 },
      log: [
        "model checkpoint=…/Sulphur3…realism_int8_convrot.safetensors [path]",
        "context_window mode=explicit total_t=107 (362f) W=57 (192f) S=50 O=7 windows=2 rope=local blend=warmup:4:5 seq_steps=4/6 carry=2(5f)",
        "dit_load budget_mib=13374 refiner=host resident=34/50 heap_mapped_mib=12584.0",
        "dit_stream resident=23/50 streamed=27 ring=block ring_mib=739.2 arena_mib=4746.5 heap_mib=8514.0",
        "window_step phase=seq window=1/2 step=4/6 ms=199195.1",
        "window_step phase=joint step=6/6 windows=2 ms=397332.8 seam_l1_mean=0.2383",
        "[tela:perf] qkv_chunk=ON streamed_blocks=27/50 peak_vram=13.06GiB",
        "render · 15.1 s at 0.98 MP · 3245.3 s (DiT 2757.3 · encode 180.4 · decode 242.7 · other 64.9)"
      ]
    });
    this.jobs.push({
      id: "preview-fashion-480",
      demo: true,
      mode: "ref2va",
      title: "Five looks. Five seconds.",
      prompt: "High-fashion transformation film on a seamless white studio cyclorama. Her outfit changes at every second while face, posture and light stay consistent.",
      status: "completed",
      createdAt: completedAt - 140 * minute,
      startedAt: completedAt - 140 * minute,
      endedAt: completedAt - 133 * minute,
      elapsedMs: 450_000,
      output: { name: "fashion-shift-preview.jpg", url: "/showcase/fashion-shift.jpg", kind: "video" },
      settings: { ...BASE_SETTINGS, width: 864, height: 480, ramBudget: 8 },
      metrics: { totalSeconds: 441.1, ditSeconds: 305.6, decodeSeconds: 25, encodeSeconds: 57.7, peakVramGiB: 10.98, peakRamGiB: 6.29 },
      log: ["[tela:perf] qkv_chunk=ON streamed_blocks=26/50 peak_vram=10.98GiB", "render · 5.2 s at 0.40 MP · 441.1 s (DiT 305.6 · encode 57.7 · decode 25.0)"]
    });
    this.jobs.push({
      id: "preview-portrait",
      demo: true,
      mode: "h3_t2i",
      title: "The linen portrait",
      prompt: "Editorial studio portrait of a musician in sand-coloured linen, warm umber backdrop, soft window key and crisp catchlights.",
      status: "completed",
      createdAt: completedAt - 190 * minute,
      startedAt: completedAt - 190 * minute,
      endedAt: completedAt - 188 * minute,
      elapsedMs: 96_000,
      output: { name: "linen-portrait-preview.svg", url: "/showcase/linen-portrait.svg", kind: "image" },
      settings: { ...BASE_SETTINGS, width: 1024, height: 1024 },
      metrics: { totalSeconds: 91.8, ditSeconds: 58.4, peakVramGiB: 12.4, peakRamGiB: 8.6 },
      log: ["model checkpoint=…/minimax-h3-image-int4.safetensors", "render · 1.0 MP still · 91.8 s"]
    });
    this.jobs.push({
      id: "preview-form",
      demo: true,
      mode: "ideogram_t2i",
      title: "FORM — founding issue",
      prompt: "A sophisticated editorial magazine cover called FORM. Ivory Didot masthead behind a strong studio portrait, aubergine backdrop, burnt-orange cover lines.",
      status: "completed",
      createdAt: completedAt - 230 * minute,
      startedAt: completedAt - 230 * minute,
      endedAt: completedAt - 229 * minute,
      elapsedMs: 19_000,
      output: { name: "form-cover-preview.svg", url: "/showcase/form-cover.svg", kind: "image" },
      settings: { ...BASE_SETTINGS, width: 1024, height: 1024, steps: 12, sampler: "euler" },
      metrics: { totalSeconds: 18.6, ditSeconds: 4.1, peakVramGiB: 9.7, peakRamGiB: 7.8 },
      log: ["model checkpoint=…/ideogram_4.6_int8_convrot.safetensors", "render · 1024×1024 · 18.6 s"]
    });

    const running = this.makeJob({
      mode: "t2va",
      prompt: "A small brass paper boat drifts through a quiet rain-fed canal at dawn. Steam lifts from the water, amber shop lights soften in the bokeh, the camera glides low above the ripples. Gentle rain, distant church bells and warm ambient strings.",
      settings: { ...BASE_SETTINGS, width: 1344, height: 768, frames: 124, ramBudget: 8 },
      modelPath: DEMO_MODELS.models[2].path
    });
    running.title = "Brass boat, first light.";
    running.id = "preview-riverside-running";
    running.status = "running";
    running.startedAt = now - 27_000;
    running.progress = { phase: "sampling", step: 3, total: 6, percent: 48, label: "Denoising · step 3 of 6" };
    running.log = [
      "model checkpoint=…/minimax_h3_fl2va_pruned_int8_convrot.safetensors [path]",
      "model text_encoder=…/qwen3vl_32b_minimax_h3_int4.safetensors [tela]",
      "schedule source=--steps + --shift steps=6 shift=12/3",
      "dit_load budget_mib=13374 refiner=host resident=34/50",
      "attention Spark fidelity | top-k 20 % | 2 dense steps",
      "dit_stream resident=24/50 streamed=26 ring=block ring_mib=739.2",
      "still warming page cache · sparse windows armed · step 1/6",
      "step 2/6 complete · dense warm-up released",
      "step 3/6 launched · Spark attention active"
    ];
    this.jobs.unshift(running);
    this.runningId = running.id;
    this.timer = setInterval(() => this.advance(), 1000);
  }

  makeJob(payload) {
    const mode = modeById.get(payload.mode) ?? modeById.get("ref2va");
    const s = payload.settings ?? {};
    const title = payload.title || titleFromPrompt(payload.prompt, mode.id === "upscale" ? "Upscale study" : mode.label);
    return {
      id: `preview-${randomUUID().slice(0, 8)}`,
      demo: true,
      mode: mode.id,
      title,
      prompt: String(payload.prompt || ""),
      status: "queued",
      createdAt: Date.now(),
      elapsedMs: 0,
      settings: { ...BASE_SETTINGS, ...s },
      modelPath: payload.modelPath || "",
      refs: payload.refs || [],
      log: ["[preview fixture] queued — no GPU work is performed in demo mode"],
      progress: { phase: "queued", step: 0, total: s.steps || mode.defaults.steps, percent: 0, label: "Queued" }
    };
  }

  createJob(payload) {
    if (!modeById.has(payload.mode)) throw new Error("Unknown generation mode.");
    if (payload.mode !== "upscale" && !payload.modelPath) {
      // Demo stays friendly: fill the fixture checkpoint for the selected family.
      const fallback = payload.mode.startsWith("ideogram") ? DEMO_MODELS.models[4] : payload.mode.startsWith("h3_") && payload.mode !== "h3_t2i" || payload.mode === "h3_t2i" ? DEMO_MODELS.models[3] : DEMO_MODELS.models[0];
      payload.modelPath = fallback.path;
    }
    const job = this.makeJob(payload);
    this.jobs.unshift(job);
    this.broadcast({ type: "jobs", jobs: this.jobs });
    return job;
  }

  cancel(id) {
    const job = this.jobs.find((j) => j.id === id);
    if (!job || !["queued", "running"].includes(job.status)) return null;
    job.status = "cancelled";
    job.endedAt = Date.now();
    job.elapsedMs = job.startedAt ? job.endedAt - job.startedAt : 0;
    job.progress = { phase: "cancelled", step: job.progress?.step || 0, total: job.progress?.total || 6, percent: 0, label: "Stopped by you" };
    job.log.push("[preview fixture] run cancelled");
    if (this.runningId === id) this.runningId = null;
    this.broadcast({ type: "jobs", jobs: this.jobs });
    return job;
  }

  remove(id) {
    const i = this.jobs.findIndex((j) => j.id === id);
    if (i < 0 || ["running", "queued"].includes(this.jobs[i].status)) return false;
    this.jobs.splice(i, 1);
    this.broadcast({ type: "jobs", jobs: this.jobs });
    return true;
  }

  advance() {
    if (!this.runningId) {
      const next = [...this.jobs].reverse().find((j) => j.status === "queued");
      if (!next) return;
      next.status = "running";
      next.startedAt = Date.now();
      next.progress = { phase: "loading", step: 0, total: next.settings.steps || 6, percent: 4, label: "Loading weights" };
      this.runningId = next.id;
      this.tick = 0;
      this.broadcast({ type: "jobs", jobs: this.jobs });
      return;
    }
    const job = this.jobs.find((j) => j.id === this.runningId);
    if (!job) { this.runningId = null; return; }
    this.tick += 1;
    const total = job.mode === "ideogram_t2i" ? 12 : job.mode === "ideogram_edit" || job.mode === "ideogram_inpaint" ? 12 : job.mode === "upscale" ? 2 : (job.settings.steps || 6);
    job.elapsedMs = Date.now() - job.startedAt;
    if (job.progress.phase === "loading" && this.tick < 2) {
      job.progress.percent = 7;
      return;
    }
    if (job.progress.phase === "loading") {
      job.progress.phase = "sampling";
      job.log.push("ready · Spark fidelity · top-k 20%");
    }
    const runMode = modeById.get(job.mode);
    const isVideo = runMode?.output === "video";
    if (job.progress.phase === "sampling") {
      // 2.2 seconds per demo step makes the live state easy to inspect without waiting.
      if (this.tick % 2 === 0) {
        const step = Math.min(total, (job.progress.step || 0) + 1);
        job.progress.step = step;
        job.progress.label = `Denoising · step ${step} of ${total}`;
        job.progress.percent = Math.min(86, 8 + Math.round((step / total) * 78));
        job.log.push(`step ${step}/${total} · ${(800 + ((this.tick * 37) % 110)).toFixed(1)} ms/block equivalent · Spark active`);
        if (step >= total) {
          job.progress.phase = "decoding";
          job.progress.label = isVideo ? "Decoding video + audio" : job.mode === "upscale" ? "Restoring pixels" : "Decoding pixels";
          job.progress.percent = 90;
          job.log.push(isVideo ? "decode video_vae · decoding latents" : "decode pixels · decoding latents");
        }
        this.broadcast({ type: "jobs", jobs: this.jobs });
      }
      return;
    }
    if (job.progress.phase === "decoding") {
      job.progress.percent = Math.min(96, 90 + Math.floor((job.elapsedMs % 5000) / 1000));
      if (this.tick % 3 === 0) {
        job.progress = { phase: "finalizing", step: total, total, percent: 98, label: isVideo ? "Finalising container" : job.mode === "upscale" ? "Finalising output" : "Finalising image", indeterminate: false };
        job.log.push("[tela:perf · fixture] peak_vram=13.06GiB");
        this.broadcast({ type: "jobs", jobs: this.jobs });
      }
      return;
    }
    if (job.progress.phase === "finalizing") {
      const bucket = POSTERS[runMode?.output === "image" ? "image" : "video"];
      const poster = bucket[this.logoCounter++ % bucket.length];
      const ext = runMode?.output === "image" ? "png" : "mp4";
      job.status = "completed";
      job.endedAt = Date.now();
      job.elapsedMs = job.endedAt - job.startedAt;
      job.progress = { phase: "done", step: total, total, percent: 100, label: "Render complete", indeterminate: false };
      job.output = { name: `${job.mode}-preview.${ext}`, url: poster, kind: runMode?.output === "image" ? "image" : "video", demo: true };
      const dit = Math.round(job.elapsedMs * 0.82 / 100) / 10;
      job.metrics = { totalSeconds: Math.round(job.elapsedMs) / 1000 + 12.4, ditSeconds: dit, peakVramGiB: 13.06, peakRamGiB: job.settings.ramBudget >= 9 ? 10.48 : 9.4 };
      job.log.push(`render complete · ${job.output.name}`);
      this.runningId = null;
      this.broadcast({ type: "jobs", jobs: this.jobs });
    }
  }

  sampleTelemetry() {
    const running = this.jobs.find((j) => j.id === this.runningId && j.status === "running");
    const phase = Date.now() / 1000;
    const wave = (Math.sin(phase * 1.7) + Math.sin(phase * 0.63)) / 2;
    if (running) {
      const active = running.progress?.phase !== "loading";
      return {
        ts: Date.now(), demo: true,
        gpu: {
          name: "Tesla T4", architecture: "sm_75", memoryTotalMiB: 15360,
          memoryUsedMiB: active ? Math.round(13180 + wave * 185) : 4120,
          utilPct: active ? Math.round(96 + Math.min(4, wave * 5)) : 12,
          powerW: active ? Math.round((64 + wave * 5) * 10) / 10 : 29.4,
          tempC: active ? Math.round(74 + wave * 4) : 46
        },
        host: { totalGiB: 12, usedGiB: active ? Math.round((10.1 + wave * 0.35) * 10) / 10 : 4.4, cores: 2, processRssGiB: active ? 9.7 : 1.1 },
        jobId: running.id
      };
    }
    return {
      ts: Date.now(), demo: true,
      gpu: { name: "Tesla T4", architecture: "sm_75", memoryTotalMiB: 15360, memoryUsedMiB: 0, utilPct: 0, powerW: 9.8, tempC: 41 },
      host: { totalGiB: 12, usedGiB: 3.1, cores: 2, processRssGiB: 0 },
      jobId: null
    };
  }

  close() {
    if (this.timer) clearInterval(this.timer);
  }
}
