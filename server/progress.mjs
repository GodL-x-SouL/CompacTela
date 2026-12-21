import { modeById } from "./engine.mjs";

const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));

/**
 * Translate real Tela log lines into a monotonic, user-facing render phase.
 * This is deliberately based only on events Tela actually emits. When a model
 * has no per-step stdout progress, the sampling bar stays honestly
 * indeterminate instead of inventing a percentage.
 */
export function advanceProgress(job, line) {
  const mode = modeById.get(job.mode);
  const previous = job.progress || {};
  const hints = job._samplingHints || (job._samplingHints = {});
  let changed = false;
  const set = (next) => {
    job.progress = next;
    job._progressSource = "native";
    changed = true;
  };

  const schedule = line.match(/\bschedule\b.*\bsteps=(\d+)\b/);
  if (schedule) hints.totalSteps = Number(schedule[1]);
  // Windowed H3 announces its sequential steps and window count before sampling.
  const context = line.match(/\bcontext_window\b.*\bwindows=(\d+)\b.*\bseq_steps=(\d+)\/(\d+)\b/);
  if (context) {
    hints.windows = Number(context[1]);
    hints.seqSteps = Number(context[2]);
    hints.totalSteps = Number(context[3]);
  }

  if (/\bready in\b/i.test(line)) {
    if (previous.phase !== "sampling" && previous.phase !== "polishing") {
      set({ phase: "sampling", percent: 10, step: 0, total: hints.totalSteps || job.settings?.steps || 6, label: "Weights loaded · sampling", indeterminate: true });
    }
    return changed;
  }

  // Joint MultiDiffusion polish follows the per-window warm-up steps.
  const joint = line.match(/\bwindow_step phase=joint step=(\d+)\/(\d+)\b/);
  if (joint) {
    const step = Number(joint[1]);
    const total = Number(joint[2]);
    const seqSteps = hints.seqSteps || previous.seqSteps || Math.max(0, step - 1);
    const totalJoint = Math.max(1, total - seqSteps);
    const doneJoint = clamp(step - seqSteps, 1, totalJoint);
    const windows = Number((line.match(/\bwindows=(\d+)/) || [])[1] || hints.windows || 0);
    set({
      phase: "polishing", percent: Math.round(80 + (doneJoint / totalJoint) * 12), step, total,
      seqSteps, windows: windows || undefined, indeterminate: false,
      label: windows > 1 ? `Joint polish · ${windows} windows · step ${step} of ${total}` : `Joint polish · step ${step} of ${total}`
    });
    return changed;
  }

  // Ref2VA long clips emit one line per finished sampling step per window.
  const windowed = line.match(/\bwindow_step phase=seq window=(\d+)\/(\d+) step=(\d+)\/(\d+)\b/);
  if (windowed) {
    const window = Number(windowed[1]);
    const windowCount = Number(windowed[2]);
    const step = Number(windowed[3]);
    const total = Number(windowed[4]);
    const seqSteps = hints.seqSteps || Math.max(step, 1);
    const allWindows = Math.max(windowCount, hints.windows || windowCount, 1);
    // Progress across the whole sequential warm-up, never reset per window.
    const done = (window - 1) * seqSteps + Math.min(step, seqSteps);
    const overall = clamp(done / Math.max(1, allWindows * seqSteps), 0, 1);
    set({
      phase: "sampling", percent: Math.round(10 + overall * 70), step, total, seqSteps, window, windowCount,
      indeterminate: false,
      label: allWindows > 1 ? `Sampling · window ${window}/${allWindows} · step ${step} of ${total}` : `Sampling · step ${step} of ${total}`
    });
    return changed;
  }

  if (/\b(?:video_vae loaded|decode video_vae|image_vae loaded|decode image_vae|decode dwd_head)\b/i.test(line)) {
    const image = mode?.output === "image" || mode?.id === "upscale";
    const label = image ? (mode?.id === "upscale" ? "Restoring pixels" : "Decoding pixels") : job.settings?.audioMode === "none" ? "Decoding video" : "Decoding video + audio";
    set({ ...previous, phase: "decoding", percent: 94, label, indeterminate: true });
    return changed;
  }

  // Tela prints its timing summary right before muxing the final container.
  if (/^\[tela:perf\]/.test(line) || /^render\s+/.test(line)) {
    const label = mode?.output === "video" ? "Finalising container" : mode?.id === "upscale" ? "Finalising output" : "Finalising image";
    set({ ...previous, phase: "finalizing", percent: 98, label, indeterminate: false });
    return changed;
  }
  return changed;
}

/**
 * Ideogram 4.6 v0.5.25 emits its real stage callbacks only to the terminal
 * preview HUD, not to stdout when the HUD is off. With no per-step lines the
 * UI used to sit on "Loading weights" for the whole render. This estimator
 * mirrors Tela's documented Ideogram pipeline (encode prompt/refs -> diffusion
 * steps -> VAE decode) and is explicitly labelled estimated in the UI. The
 * instant real [tela:perf] / render / decode lines arrive they override it.
 */
export function estimateProgress(job, now = Date.now()) {
  if (!job || job.status !== "running" || !String(job.mode || "").startsWith("ideogram") || job._progressSource === "native") return false;
  const elapsed = Math.max(0, now - (job.startedAt || now)) / 1000;
  const steps = Math.max(1, Number(job.settings?.steps) || 12);
  const megapixels = Math.max(0.25, ((Number(job.settings?.width) || 1024) * (Number(job.settings?.height) || 1024)) / 1_048_576);
  // Conservative T4 wall-time model: mostly DiT sampling, plus text/ref encode
  // and Flux.2 decode. It only shapes the visual fallback until native events.
  const loadSeconds = 1.8;
  const encodeSeconds = Math.min(16, Math.max(3.5, 3 + megapixels * 2.4));
  const sampleSeconds = Math.min(180, Math.max(10, steps * (1.25 + megapixels * 1.45)));
  const decodeSeconds = Math.max(2.8, 1.8 + megapixels * 2.1);
  let next;
  if (elapsed < loadSeconds) {
    next = { phase: "loading", percent: Math.min(7, Math.round(2 + elapsed * 2.8)), label: "Loading weights", indeterminate: true };
  } else if (elapsed < loadSeconds + encodeSeconds) {
    const t = (elapsed - loadSeconds) / encodeSeconds;
    next = { phase: "encoding", percent: Math.round(8 + t * 16), label: "Encoding prompt + references · est.", indeterminate: false };
  } else if (elapsed < loadSeconds + encodeSeconds + sampleSeconds) {
    const t = (elapsed - loadSeconds - encodeSeconds) / sampleSeconds;
    const step = Math.min(steps, Math.floor(t * steps) + 1);
    next = { phase: "sampling", percent: Math.round(24 + t * 64), step, total: steps, label: `Sampling · step ${step} of ${steps} · est.`, indeterminate: false };
  } else {
    const t = Math.min(1, (elapsed - loadSeconds - encodeSeconds - sampleSeconds) / decodeSeconds);
    next = { phase: "decoding", percent: Math.round(88 + t * 6), step: steps, total: steps, label: "Decoding pixels · est.", indeterminate: t >= 1 };
  }
  const previous = job.progress || {};
  if (previous.phase === next.phase && previous.label === next.label && previous.percent === next.percent && previous.indeterminate === next.indeterminate) return false;
  job.progress = next;
  job._progressSource = "estimate";
  return true;
}
