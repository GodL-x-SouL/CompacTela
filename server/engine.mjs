import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const modes = JSON.parse(readFileSync(path.join(here, "..", "shared", "modes.json"), "utf8"));
export const modeById = new Map(modes.map((mode) => [mode.id, mode]));

const VIDEO_SAMPLERS = new Set(["euler", "euler_ancestral", "lcm", "res_2s", "res_multistep", "dpmpp_2m", "dpmpp_2m_sde", "er_sde", "dpmpp_3m_sde", "piflow"]);
const TEXT_QUANTS = new Set(["auto", "w4a8", "int8", "bf16", "nvfp4", "nvfp4a8"]);

export function clampNumber(value, fallback, min, max, integer = false) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const bounded = Math.min(max, Math.max(min, n));
  return integer ? Math.round(bounded) : bounded;
}

export function snapFrames(frames) {
  const n = Math.max(1, Math.round(Number(frames) || 124));
  if (n === 1) return 1;
  if (n <= 5) return 5;
  return Math.floor((n - 5) / 17) * 17 + 5;
}

export function snapFramesUp(frames) {
  const n = Math.max(1, Math.round(Number(frames) || 124));
  if (n === 1) return 1;
  if (n <= 5) return 5;
  return Math.ceil((n - 5) / 17) * 17 + 5;
}

export function inferPrecision(file = "") {
  const s = String(file).toLowerCase();
  if (s.includes("nvfp4")) return "nvfp4";
  if (s.includes("w4a8") || s.includes("int4")) return "w4a8";
  if (s.includes("int8") || s.includes("convrot")) return "int8";
  if (s.includes("bf16") || s.includes("fp16")) return "bf16";
  return "auto";
}

export function quantForTextEncoder(file = "") {
  const s = String(file).toLowerCase();
  if (s.includes("nvfp4") || s.includes("awq")) return "nvfp4a8";
  if (s.includes("int4") || s.includes("w4a8")) return "w4a8";
  if (s.includes("int8") || s.includes("convrot")) return "int8";
  if (s.includes("bf16")) return "bf16";
  return "auto";
}

function requirePath(value, label) {
  if (!value || typeof value !== "string") throw new Error(`${label} is required.`);
  return value;
}

function appendOptional(args, flag, value, fallback = undefined) {
  if (value === undefined || value === null || value === "") return;
  if (fallback !== undefined && String(value) === String(fallback)) return;
  args.push(flag, String(value));
}

/**
 * Translate a mode + form payload into an argv array for Tela. No shell is
 * involved, so prompts and paths with spaces/metacharacters remain literal.
 */
export function buildRenderCommand(job, paths) {
  const mode = modeById.get(job?.mode);
  if (!mode) throw new Error(`Unknown generation mode: ${job?.mode}`);
  const s = job.settings ?? {};
  const outputPath = paths.outputPath;
  const prompt = String(job.prompt ?? "").trim();
  if (mode.requiresPrompt && !prompt) throw new Error("A prompt is required for this mode.");

  if (mode.id === "upscale") {
    const input = requirePath(job.input?.path, "An image or video to upscale");
    const engine = ["relayvsr", "relayvsr-x4", "seedvr2", "seedvr2-7b"].includes(s.upscaler) ? s.upscaler : "relayvsr";
    const args = ["render", "-i", input, "--upscaler", engine];
    if (s.vramBudget && !s.autoBudget) args.push("--vram-budget", `${s.vramBudget}gb`);
    if (s.ramBudget && !s.autoBudget) args.push("--ram-budget", `${s.ramBudget}gb`);
    args.push("--spill-dir", paths.spillDir, "--preview", "off", "-o", outputPath);
    return args;
  }

  const modelPath = requirePath(job.modelPath, "A model checkpoint");
  const family = mode.family;
  const isH3Video = ["ref2va", "t2va", "i2v", "fl2va", "extend"].includes(mode.id);
  const isH3Image = ["h3_t2i", "h3_edit"].includes(mode.id);
  const isH3 = isH3Video || isH3Image;
  const isIdeogram = ["ideogram_t2i", "ideogram_edit", "ideogram_inpaint"].includes(mode.id);
  const args = ["render", "--checkpoint", modelPath];

  if ((mode.acceptsRefs || mode.id === "ref2va") && !Array.isArray(job.refs)) {
    throw new Error("Reference images are missing.");
  }
  if (mode.acceptsRefs && (job.refs?.length ?? 0) < (mode.refsMin ?? 1)) {
    throw new Error(`This mode needs at least ${mode.refsMin ?? 1} reference${mode.refsMin > 1 ? "s" : ""}.`);
  }

  if (isH3) {
    const dit = s.ditQuant && s.ditQuant !== "auto" ? s.ditQuant : inferPrecision(modelPath);
    if (dit !== "auto") args.push("--quant", `dit=${dit}`);
    const textQuant = s.textQuant && s.textQuant !== "auto" ? s.textQuant : quantForTextEncoder(job.textEncoderPath);
    if (TEXT_QUANTS.has(textQuant) && textQuant !== "auto") args.push("--quant", `text=${textQuant}`);
    if (job.textEncoderPath) args.push("--text-encoder", job.textEncoderPath);
    if (isH3Video) {
      const vaeDec = s.vaePrecision || "int8";
      if (["int8", "int8:bf16", "fp16"].includes(vaeDec)) args.push("--quant", `vae-video-dec=${vaeDec}`);
      if (s.loraPath && s.loraPath !== "none") {
        const strength = clampNumber(s.loraStrength, 1, -10, 10);
        const placement = s.loraMode === "fold" ? "fold" : "branch";
        args.push("--lora", `${s.loraPath}:${strength}:${placement}`);
      } else {
        args.push("--lora", "none");
      }
      args.push("--audio", ["generate", "none"].includes(s.audioMode) ? s.audioMode : "generate");
    } else {
      args.push("--lora", "none", "--image-vae", job.imageVaePath || "auto");
    }
  }

  args.push("--prompt", prompt);
  if (s.negativePrompt && String(s.negativePrompt).trim()) args.push("--prompt-neg", String(s.negativePrompt).trim());
  if (mode.output === "video") {
    args.push("--size", `${clampNumber(s.width, mode.defaults.width, 256, 2048, true)}x${clampNumber(s.height, mode.defaults.height, 256, 2048, true)}`);
    args.push("--frames", String(clampNumber(s.frames, mode.defaults.frames, 5, 651, true)));
    args.push("--seed", String(clampNumber(s.seed, 42, 0, 4294967295, true)));
    args.push("--steps", String(clampNumber(s.steps, mode.defaults.steps, 1, 100, true)));
    const sampler = VIDEO_SAMPLERS.has(s.sampler) ? s.sampler : mode.defaults.sampler;
    args.push("--sampler", sampler, "--cfg", String(clampNumber(s.cfg, mode.defaults.cfg, 0, 30)), "--shift", `${clampNumber(s.shiftVideo, 12, 0.01, 100)}/${clampNumber(s.shiftAudio, 3, 0.01, 100)}`);
  } else if (mode.output === "image") {
    args.push("--size", `${clampNumber(s.width, mode.defaults.width, 256, 2048, true)}x${clampNumber(s.height, mode.defaults.height, 256, 2048, true)}`);
    args.push("--seed", String(clampNumber(s.seed, 42, 0, 4294967295, true)));
    args.push("--steps", String(clampNumber(s.steps, mode.defaults.steps, 1, 100, true)));
    if (isIdeogram || isH3Image) args.push("--cfg", String(clampNumber(s.cfg, mode.defaults.cfg, 0, 30)));
    if (VIDEO_SAMPLERS.has(s.sampler)) args.push("--sampler", s.sampler);
  }

  if (mode.id === "ref2va") {
    for (const ref of job.refs ?? []) {
      const rp = requirePath(ref.path, "Reference path");
      const isImage = /\.(png|jpe?g|webp|bmp)$/i.test(rp);
      const scope = typeof ref.scope === "string" && /^w[0-9,\-]+$/.test(ref.scope) ? `:${ref.scope}` : "";
      args.push("--ref", `${rp}${isImage ? ":0.92mp" : ""}${scope}`);
    }
  }
  if (isH3Image && mode.id === "h3_edit") {
    for (const ref of job.refs ?? []) args.push("--ref", `${requirePath(ref.path, "Reference path")}:0.92mp`);
  }
  if (mode.id === "i2v") args.push("--first-frame", requirePath(job.firstFrame?.path, "A first-frame image"));
  if (mode.id === "fl2va") {
    args.push("--first-frame", requirePath(job.firstFrame?.path, "A first-frame image"));
    args.push("--last-frame", requirePath(job.lastFrame?.path, "A last-frame image"));
  }
  if (mode.id === "extend") args.push("--extend", requirePath(job.input?.path, "A source video to continue"));

  if (isIdeogram) {
    if (s.loraPath && s.loraPath !== "none") {
      const strength = clampNumber(s.loraStrength, 1, -10, 10);
      const placement = s.loraMode === "branch" ? "branch" : "fold";
      args.push("--lora", `${s.loraPath}:${strength}:${placement}`);
    }
    if (mode.id === "ideogram_edit") {
      for (const ref of job.refs ?? []) args.push("--ref", requirePath(ref.path, "Reference path"));
      args.push("--snapback", s.snapback === false ? "off" : "on");
    }
    if (mode.id === "ideogram_inpaint") {
      args.push("--canvas", requirePath(job.canvas?.path, "A canvas image"));
      let mask = requirePath(job.mask?.path, "A mask image");
      if (s.invertMask) mask += ":invert";
      const feather = clampNumber(s.maskFeather, 12, 0, 128, true);
      if (feather > 0) mask += `:feather=${feather}`;
      args.push("--mask", mask, "--denoise", String(clampNumber(s.denoise, 0.9, 0.01, 1)));
    }
  }

  if (isH3Video) {
    if (s.spark !== false) {
      args.push("--spark", "on");
      appendOptional(args, "--spark-topk", clampNumber(s.sparkTopk, 0.2, 0.01, 0.99));
      appendOptional(args, "--spark-warmup", clampNumber(s.sparkWarmup, 0.2, 0, 1));
    } else {
      args.push("--spark", "off");
    }
    const w = s.windowing ?? {};
    const frames = clampNumber(s.frames, mode.defaults.frames, 5, 651, true);
    const windowMode = w.mode ?? "auto";
    if (windowMode === "custom" || (windowMode === "auto" && frames > 192)) {
      const wf = clampNumber(w.frames, 192, 39, 651, true);
      const ov = clampNumber(w.overlap, 22, 0, Math.max(0, wf - 39), true);
      const blend = ["warmup:4:5", "warmup:2:5", "warmup", "average", "pin", "auto"].includes(w.blend) ? w.blend : "warmup:4:5";
      args.push("--window-frames", String(wf), "--window-overlap", String(ov), "--window-blend", blend, "--window-rope", w.rope === "global" ? "global" : "local");
    }
  }

  if ((s.qkvChunk ?? "auto") !== "auto" && isH3Video) args.push("--qkv-chunk", String(s.qkvChunk));
  if (!s.autoBudget) {
    args.push("--vram-budget", `${clampNumber(s.vramBudget, 12, 2, 180)}gb`);
    args.push("--ram-budget", `${clampNumber(s.ramBudget, 8, 2, 256)}gb`);
  }
  args.push("--spill-dir", paths.spillDir, "--preview", "off", "-o", outputPath);
  return args;
}

export function describeMode(modeId) {
  const mode = modeById.get(modeId);
  if (!mode) return modeId;
  return `${mode.family} · ${mode.output === "video" ? "motion" : "still"}`;
}
