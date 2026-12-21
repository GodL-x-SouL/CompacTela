import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { buildWarmRequest, buildWarmServeArgs, warmProfile, warmSupports } from "../server/warm.mjs";

const flag = (args, name) => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const job = (mode = "ideogram_edit", settings = {}, extra = {}) => ({
  id: "warm-test", mode, prompt: "A precisely typeset editorial poster reading FORM.", modelPath: "/models/ideogram_4.6_int8_convrot.safetensors",
  refs: [{ path: "/models/inputs/portrait.png" }, { path: "/models/inputs/coat.png" }],
  settings: { width: 1024, height: 1408, seed: 42, steps: 12, cfg: 1, sampler: "euler", snapback: true, vramBudget: 14, ramBudget: 8, autoBudget: false, loraPath: "none", ...settings }, ...extra
});
const config = { spillDir: "/models/spill" };

test("only Ideogram still modes are routed through persistent Tela serve", () => {
  for (const mode of ["ideogram_t2i", "ideogram_edit", "ideogram_inpaint"]) assert.equal(warmSupports(mode), true);
  for (const mode of ["ref2va", "t2va", "fl2va", "h3_t2i", "h3_edit", "upscale"]) assert.equal(warmSupports(mode), false);
});

test("warm launch disables one-shot so DiT is never destroyed after encode; TE stays Tela-managed", () => {
  const p = warmProfile(job());
  assert.equal(p.oneShot, false);
  assert.equal(p.checkpoint, path.resolve("/models/ideogram_4.6_int8_convrot.safetensors"));
  const args = buildWarmServeArgs(p, config, 8766, "/data/warm-work");
  assert.equal(args[0], "serve");
  assert.equal(flag(args, "--listen"), "127.0.0.1:8766");
  assert.equal(flag(args, "--checkpoint"), p.checkpoint);
  assert.equal(flag(args, "--one-shot"), "off");
  assert.equal(args.includes("--oneshot"), false);
  assert.equal(flag(args, "--vram-budget"), "14gb");
  assert.equal(flag(args, "--ram-budget"), "8gb");
  assert.equal(flag(args, "--spill-dir"), "/models/spill");
  assert.ok(args.includes("--allow-local-paths"));
  assert.equal(args.includes("--lora"), false);
});

test("profile pins folded or branched LoRA and budgets; switching profile requires a new server", () => {
  const folded = warmProfile(job("ideogram_edit", { loraPath: "/models/loras/My Ideal.safetensors", loraStrength: 0.8, loraMode: "fold" }));
  assert.equal(folded.lora, `${path.resolve("/models/loras/My Ideal.safetensors")}:0.8:fold`);
  const args = buildWarmServeArgs(folded, config, 8766, "/data/warm-work");
  assert.equal(flag(args, "--lora"), folded.lora);
  const branched = warmProfile(job("ideogram_edit", { loraPath: "/models/loras/My Ideal.safetensors", loraStrength: 0.6, loraMode: "branch" }));
  assert.notEqual(JSON.stringify(folded), JSON.stringify(branched));
  const auto = warmProfile(job("ideogram_t2i", { autoBudget: true }));
  const autoArgs = buildWarmServeArgs(auto, config, 8766, "/data/warm-work");
  assert.equal(autoArgs.includes("--vram-budget"), false);
  assert.equal(autoArgs.includes("--ram-budget"), false);
});

test("T2I uses generations endpoint and sends only runtime values, keeping startup LoRA pinned", () => {
  const { endpoint, body } = buildWarmRequest(job("ideogram_t2i", { width: 1024, height: 1024, steps: 14, seed: 777, loraPath: "/models/loras/editorial.safetensors" }));
  assert.equal(endpoint, "/v1/images/generations");
  assert.deepEqual(body, { prompt: "A precisely typeset editorial poster reading FORM.", size: "1024x1024", seed: 777, steps: 14, cfg: 1, sampler: "euler", n: 1, response_format: "b64_json", output_format: "png" });
  assert.equal("lora" in body, false);
  assert.equal("one_shot" in body, false);
});

test("Edit and Inpaint use /v1/images/edits with the real Tela field names", () => {
  const edit = buildWarmRequest(job("ideogram_edit", { snapback: false }));
  assert.equal(edit.endpoint, "/v1/images/edits");
  assert.deepEqual(edit.body.images, ["/models/inputs/portrait.png", "/models/inputs/coat.png"]);
  assert.equal(edit.body.snapback, "off");
  assert.equal(edit.body.size, "1024x1408");
  const inpaint = buildWarmRequest(job("ideogram_inpaint", { denoise: 0.72, invertMask: true, maskFeather: 28 }, { canvas: { path: "/models/inputs/room.png" }, mask: { path: "/models/inputs/mask.png" } }));
  assert.equal(inpaint.endpoint, "/v1/images/edits");
  assert.equal(inpaint.body.canvas, "/models/inputs/room.png");
  assert.equal(inpaint.body.mask, "/models/inputs/mask.png");
  assert.equal(inpaint.body.denoise, 0.72);
  assert.equal(inpaint.body.mask_invert, true);
  assert.equal(inpaint.body.mask_feather, 28);
  assert.equal("images" in inpaint.body, false);
});

test("warm request builder rejects unsupported or incomplete jobs", () => {
  assert.throws(() => buildWarmRequest(job("ideogram_edit", {}, { refs: [] })), /at least one reference/);
  assert.throws(() => buildWarmRequest(job("ideogram_inpaint")), /canvas and mask/);
  assert.throws(() => buildWarmRequest(job("t2va")), /does not serve/);
});
