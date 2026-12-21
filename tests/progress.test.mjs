import test from "node:test";
import assert from "node:assert/strict";
import { advanceProgress, estimateProgress } from "../server/progress.mjs";

const make = (mode = "ref2va", settings = {}) => ({ mode, settings: { steps: 6, audioMode: "generate", ...settings }, progress: { phase: "loading", percent: 2, label: "Loading weights", indeterminate: true } });

test("windowed Ref2VA reports honest, monotonic sampling through joint polish and finalisation", () => {
  const job = make();
  const lines = [
    "schedule source=--steps + --shift steps=6 shift=12/3 s0=(1.0000,1.0000)",
    "context_window mode=explicit total_t=107 (362f) W=57 (192f) S=50 O=7 windows=2 rope=local blend=warmup:4:5 seq_steps=4/6 carry=2(5f)",
    "  .:=#   sfumato - tela v0.5.25  ready in 59.3 s",
    "window_step phase=seq window=1/2 step=1/6 ms=273307.2",
    "window_step phase=seq window=1/2 step=2/6 ms=298110.5",
    "window_step phase=seq window=1/2 step=3/6 ms=198801.2",
    "window_step phase=seq window=1/2 step=4/6 ms=199195.1",
    "window_step phase=seq window=2/2 step=1/6 ms=297258.7",
    "window_step phase=seq window=2/2 step=2/6 ms=298390.3",
    "window_step phase=seq window=2/2 step=3/6 ms=197653.3",
    "window_step phase=seq window=2/2 step=4/6 ms=198957.8",
    "window_step phase=joint step=5/6 windows=2 ms=396229.3 seam_l1_mean=0.3199",
    "window_step phase=joint step=6/6 windows=2 ms=397332.8 seam_l1_mean=0.2383",
    "video_vae loaded ViT3DDecoder file=minimax_h3_video_vae_int8_convrot.safetensors prec=int8",
    "decode video_vae: minimax_h3_video_vae_int8_convrot.safetensors (ViT3DDecoder int8)",
    "render · render · 15.1 s at 0.98 MP · 3245.3 s (DiT 2757.3 · encode 180.4 · decode 242.7 · other 64.9)",
    "[tela:perf] qkv_chunk=ON streamed_blocks=27/50 peak_vram=13.06GiB total=3245.26s",
  ];
  let previous = -1;
  const seen = [];
  for (const line of lines) {
    if (advanceProgress(job, line)) {
      seen.push({ ...job.progress });
      const p = job.progress;
      if (p.phase === "sampling" && p.indeterminate === false || ["polishing", "decoding", "finalizing"].includes(p.phase)) {
        assert.ok(p.percent >= previous, `percent went backwards at ${p.label}: ${previous} → ${p.percent}`);
        previous = p.percent;
      }
    }
  }
  assert.equal(seen[0].label, "Weights loaded · sampling");
  assert.equal(seen[0].phase, "sampling");
  assert.equal(seen[0].indeterminate, true);
  const seq = seen.filter((p) => p.phase === "sampling" && !p.indeterminate);
  assert.equal(seq.length, 8);
  assert.equal(seq[0].label, "Sampling · window 1/2 · step 1 of 6");
  assert.equal(seq[7].label, "Sampling · window 2/2 · step 4 of 6");
  assert.deepEqual(seq.map((p) => p.percent), [19, 28, 36, 45, 54, 63, 71, 80]);
  const joint = seen.filter((p) => p.phase === "polishing");
  assert.deepEqual(joint.map((p) => [p.percent, p.label]), [[86, "Joint polish · 2 windows · step 5 of 6"], [92, "Joint polish · 2 windows · step 6 of 6"]]);
  const decode = seen.find((p) => p.phase === "decoding");
  assert.equal(decode.label, "Decoding video + audio");
  assert.equal(decode.percent, 94);
  const finalizing = seen.find((p) => p.phase === "finalizing");
  assert.equal(finalizing.label, "Finalising container");
  assert.equal(finalizing.percent, 98);
});

test("single-pass sampling stays indeterminate until real decode and finalisation events", () => {
  const job = make("t2va", { audioMode: "none" });
  advanceProgress(job, "  .:=#   sfumato - tela v0.5.25  ready in 50.8 s");
  assert.equal(job.progress.phase, "sampling");
  assert.equal(job.progress.indeterminate, true);
  advanceProgress(job, "decode video_vae: minimax_h3_video_vae_int8_convrot.safetensors");
  assert.equal(job.progress.label, "Decoding video");
  assert.equal(job.progress.indeterminate, true);
  advanceProgress(job, "render · render · 5.2 s at 0.40 MP · 441.1 s");
  assert.equal(job.progress.phase, "finalizing");
  assert.equal(job.progress.percent, 98);
});

test("still modes use image-specific progress wording", () => {
  const job = make("ideogram_t2i", { audioMode: "none" });
  advanceProgress(job, "decode image_vae: flux2-vae");
  assert.equal(job.progress.label, "Decoding pixels");
  advanceProgress(job, "[tela:perf] peak_vram=9.7GiB total=18.6s");
  assert.equal(job.progress.label, "Finalising image");
  assert.equal(job.progress.percent, 98);
});

test("Ideogram Edit estimates its way out of Loading weights instead of stalling for the whole run", () => {
  const startedAt = 1_000_000;
  const job = { ...make("ideogram_edit", { steps: 12, width: 1024, height: 1024 }), status: "running", startedAt };
  const seen = [];
  for (const offset of [500, 2500, 10000, 20000, 35000, 41000, 45000, 50000]) {
    const changed = estimateProgress(job, startedAt + offset);
    if (changed) seen.push({ at: offset / 1000, ...job.progress });
  }
  assert.deepEqual(seen.map((p) => p.phase), ["loading", "encoding", "sampling", "sampling", "sampling", "decoding", "decoding"]);
  assert.equal(seen[0].label, "Loading weights");
  assert.match(seen[1].label, /Encoding prompt \+ references · est\./);
  assert.match(seen[2].label, /Sampling · step 2 of 12 · est\./);
  assert.match(seen[3].label, /Sampling · step 5 of 12 · est\./);
  assert.match(seen[4].label, /Sampling · step 11 of 12 · est\./);
  assert.match(seen[5].label, /Decoding pixels · est\./);
  assert.equal(seen[6].indeterminate, true);
  const estimates = seen.filter((p) => p.phase !== "loading").map((p) => p.percent);
  assert.deepEqual(estimates, [...estimates].sort((a, b) => a - b));
  // Native finalisation always wins and the estimator never overwrites it.
  assert.equal(advanceProgress(job, "[tela:perf] peak_vram=10.2GiB total=61.4s"), true);
  assert.equal(job.progress.phase, "finalizing");
  assert.equal(job.progress.percent, 98);
  assert.equal(job._progressSource, "native");
  assert.equal(estimateProgress(job, startedAt + 90000), false);
  assert.equal(job.progress.label, "Finalising image");
});

test("Ideogram estimator ignores other model families and leaves the real H3 path untouched", () => {
  const h3 = { ...make("ref2va"), status: "running", startedAt: Date.now() - 10000 };
  assert.equal(estimateProgress(h3, Date.now()), false);
  assert.equal(h3.progress.label, "Loading weights");
});
