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
