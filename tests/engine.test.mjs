import test from "node:test";
import assert from "node:assert/strict";
import { buildRenderCommand, inferPrecision, modes, quantForTextEncoder, snapFramesUp } from "../server/engine.mjs";

const paths = { outputPath: "/tmp/out.mp4", spillDir: "/tmp/spill" };
const base = { prompt: "A quiet cinematic scene.", modelPath: "/models/dit.safetensors", settings: { width: 1344, height: 768, frames: 362, steps: 6, sampler: "euler", cfg: 1, seed: 42, vramBudget: 14, ramBudget: 8, windowing: { mode: "auto" } } };
const flagValue = (args, flag) => { const i = args.indexOf(flag); return i < 0 ? undefined : args[i + 1]; };

test("mode catalog covers H3 video, stills, Ideogram and upscaling", () => {
  assert.equal(modes.length, 11);
  assert.deepEqual([...new Set(modes.map((m) => m.category))], ["video", "image", "tools"]);
  assert.deepEqual(modes.filter((m) => m.category === "video").map((m) => m.id), ["ref2va", "t2va", "i2v", "fl2va", "extend"]);
  assert.deepEqual(modes.filter((m) => m.id.startsWith("ideogram")).map((m) => m.id), ["ideogram_t2i", "ideogram_edit", "ideogram_inpaint"]);
  assert.deepEqual(modes.filter((m) => m.id.startsWith("h3_")).map((m) => m.id), ["h3_t2i", "h3_edit"]);
});

test("Ref2VA INT8 long clip uses T4-tuned windows, budgets and multi-reference tags", () => {
  const job = { ...base, mode: "ref2va", modelPath: "/models/Sulphur3_realism_int8_convrot.safetensors", textEncoderPath: "/models/qwen_int4.safetensors", settings: { ...base.settings, ramBudget: 9, negativePrompt: "" }, refs: [{ path: "/uploads/man.png" }, { path: "/uploads/woman.png" }, { path: "/uploads/house.png", scope: "w0" }, { path: "/uploads/inside.png", scope: "w1" }] };
  const args = buildRenderCommand(job, paths);
  assert.equal(args[0], "render");
  assert.ok(args.includes("text=w4a8"));
  assert.ok(args.includes("dit=int8"));
  assert.equal(flagValue(args, "--size"), "1344x768");
  assert.equal(flagValue(args, "--frames"), "362");
  assert.equal(flagValue(args, "--steps"), "6");
  assert.equal(flagValue(args, "--sampler"), "euler");
  assert.equal(flagValue(args, "--lora"), "none");
  assert.equal(flagValue(args, "--vram-budget"), "14gb");
  assert.equal(flagValue(args, "--ram-budget"), "9gb");
  assert.equal(flagValue(args, "--window-frames"), "192");
  assert.equal(flagValue(args, "--window-overlap"), "22");
  assert.equal(flagValue(args, "--window-blend"), "warmup:4:5");
  assert.equal(flagValue(args, "--window-rope"), "local");
  assert.deepEqual(args.filter((_, i) => args[i - 1] === "--ref"), ["/uploads/man.png:0.92mp", "/uploads/woman.png:0.92mp", "/uploads/house.png:0.92mp:w0", "/uploads/inside.png:0.92mp:w1"]);
});

test("short clips do not get window flags", () => {
  const args = buildRenderCommand({ ...base, mode: "t2va", settings: { ...base.settings, frames: 124 } }, paths);
  assert.equal(args.includes("--window-frames"), false);
  assert.equal(flagValue(args, "--audio"), "generate");
  assert.ok(args.includes("--spark"));
});

test("FL2VA and I2V attach their frame endpoints without ref slots", () => {
  const first = { path: "/u/first.png" }, last = { path: "/u/last.png" };
  const both = buildRenderCommand({ ...base, mode: "fl2va", modelPath: "/models/minimax_h3_fl2va_pruned_int8_convrot.safetensors", firstFrame: first, lastFrame: last }, paths);
  assert.equal(flagValue(both, "--first-frame"), first.path);
  assert.equal(flagValue(both, "--last-frame"), last.path);
  assert.ok(both.includes("dit=int8"));
  assert.equal(both.includes("--ref"), false);
  const i2v = buildRenderCommand({ ...base, mode: "i2v", firstFrame: first }, { ...paths, outputPath: "/tmp/i2v.mp4" });
  assert.equal(flagValue(i2v, "--first-frame"), first.path);
  assert.equal(i2v.includes("--last-frame"), false);
});

test("extend upload maps to --extend", () => {
  const args = buildRenderCommand({ ...base, mode: "extend", input: { path: "/u/clip.mp4" } }, paths);
  assert.equal(flagValue(args, "--extend"), "/u/clip.mp4");
});

test("H3 Image T2I selects image VAE and no references", () => {
  const args = buildRenderCommand({ ...base, mode: "h3_t2i", modelPath: "/models/minimax-h3-image-int4.safetensors", prompt: "Editorial portrait.", settings: { ...base.settings, width: 1024, height: 1024, frames: 1 } }, { ...paths, outputPath: "/tmp/still.png" });
  assert.ok(args.includes("dit=w4a8"));
  assert.equal(flagValue(args, "--image-vae"), "auto");
  assert.equal(flagValue(args, "--lora"), "none");
  assert.equal(flagValue(args, "--size"), "1024x1024");
  assert.equal(args.includes("--frames"), false);
  assert.equal(args.includes("--audio"), false);
});

test("H3 edit attaches up to four resized references", () => {
  const refs = ["a", "b", "c", "d"].map((n) => ({ path: `/u/${n}.png` }));
  const args = buildRenderCommand({ ...base, mode: "h3_edit", refs, settings: { ...base.settings, frames: 1 } }, { ...paths, outputPath: "/tmp/edit.png" });
  assert.deepEqual(args.filter((_, i) => args[i - 1] === "--ref"), ["/u/a.png:0.92mp", "/u/b.png:0.92mp", "/u/c.png:0.92mp", "/u/d.png:0.92mp"]);
});

test("Ideogram edit maps snapback, inpaint maps canvas/mask modifiers and negative prompt", () => {
  const edit = buildRenderCommand({ ...base, mode: "ideogram_edit", modelPath: "/models/ideogram_4.6_int8_convrot.safetensors", refs: [{ path: "/u/a.png" }], settings: { ...base.settings, frames: 1, snapback: false, negativePrompt: "blurry type" } }, { ...paths, outputPath: "/tmp/e.png" });
  assert.equal(flagValue(edit, "--snapback"), "off");
  assert.equal(flagValue(edit, "--prompt-neg"), "blurry type");
  assert.ok(edit.includes("/u/a.png"));
  assert.equal(edit.some((x) => x.startsWith("dit=") || x.startsWith("text=")), false);
  const inpaint = buildRenderCommand({ ...base, mode: "ideogram_inpaint", modelPath: "/models/ideogram.safetensors", canvas: { path: "/u/photo.png" }, mask: { path: "/u/mask.png" }, settings: { ...base.settings, frames: 1, maskFeather: 20, invertMask: true, denoise: 0.8 } }, { ...paths, outputPath: "/tmp/i.png" });
  assert.equal(flagValue(inpaint, "--canvas"), "/u/photo.png");
  assert.equal(flagValue(inpaint, "--mask"), "/u/mask.png:invert:feather=20");
  assert.equal(flagValue(inpaint, "--denoise"), "0.8");
});

test("Ideogram 4.6 LoRA maps strength and fold/branch placement for every still mode", () => {
  for (const mode of ["ideogram_t2i", "ideogram_edit", "ideogram_inpaint"]) {
    const refs = mode === "ideogram_edit" ? [{ path: "/u/a.png" }] : [];
    const job = {
      ...base, mode, modelPath: "/models/ideogram_4.6_int8_convrot.safetensors", refs,
      canvas: mode === "ideogram_inpaint" ? { path: "/u/photo.png" } : null,
      mask: mode === "ideogram_inpaint" ? { path: "/u/mask.png" } : null,
      settings: { ...base.settings, frames: 1, steps: 12, loraPath: "/models/loras/ideogram_editorial_style.safetensors", loraStrength: 0.85, loraMode: "fold" }
    };
    let args = buildRenderCommand(job, { ...paths, outputPath: "/tmp/ideogram.png" });
    assert.equal(flagValue(args, "--lora"), "/models/loras/ideogram_editorial_style.safetensors:0.85:fold");
    args = buildRenderCommand({ ...job, settings: { ...job.settings, loraStrength: 0.6, loraMode: "branch" } }, { ...paths, outputPath: "/tmp/ideogram.png" });
    assert.equal(flagValue(args, "--lora"), "/models/loras/ideogram_editorial_style.safetensors:0.6:branch");
    // Out-of-range values are clamped, default placement is zero-overhead fold.
    args = buildRenderCommand({ ...job, settings: { ...job.settings, loraStrength: 99, loraMode: undefined } }, { ...paths, outputPath: "/tmp/ideogram.png" });
    assert.equal(flagValue(args, "--lora"), "/models/loras/ideogram_editorial_style.safetensors:10:fold");
    // No adapter selected => no --lora flag for Ideogram.
    args = buildRenderCommand({ ...job, settings: { ...job.settings, loraPath: "none" } }, { ...paths, outputPath: "/tmp/ideogram.png" });
    assert.equal(args.includes("--lora"), false);
  }
});

test("upscale mode uses -i and --upscaler without checkpoint or prompt", () => {
  const args = buildRenderCommand({ mode: "upscale", input: { path: "/u/old.mp4", name: "old.mp4" }, settings: { upscaler: "seedvr2", vramBudget: 12, ramBudget: 8 } }, { ...paths, outputPath: "/tmp/up.mp4" });
  assert.equal(args[0], "render");
  assert.equal(flagValue(args, "-i"), "/u/old.mp4");
  assert.equal(flagValue(args, "--upscaler"), "seedvr2");
  assert.equal(args.includes("--checkpoint"), false);
});

test("missing requirements fail clearly", () => {
  assert.throws(() => buildRenderCommand({ ...base, mode: "ref2va", prompt: " ", refs: [{ path: "/u/a.png" }] }, paths), /prompt is required/i);
  assert.throws(() => buildRenderCommand({ ...base, mode: "ref2va", refs: [] }, paths), /needs at least 1 reference/i);
  assert.throws(() => buildRenderCommand({ ...base, mode: "fl2va", firstFrame: { path: "/u/a.png" } }, paths), /last-frame image/i);
  assert.throws(() => buildRenderCommand({ ...base, mode: "unknown" }, paths), /Unknown generation mode/);
});

test("precision inference and frame snapping", () => {
  assert.equal(inferPrecision("Sulphur3_realism_int8_convrot.safetensors"), "int8");
  assert.equal(inferPrecision("minimax-h3-ref2va-int4.safetensors"), "w4a8");
  assert.equal(inferPrecision("foo_nvfp4.safetensors"), "nvfp4");
  assert.equal(quantForTextEncoder("qwen3vl_32b_minimax_h3_int4.safetensors"), "w4a8");
  assert.equal(snapFramesUp(360), 362);
  assert.equal(snapFramesUp(120), 124);
  assert.equal(snapFramesUp(73), 73);
});
