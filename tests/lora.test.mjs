import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { inspectLoraRoles } from "../server/lora.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "compac-lora-"));
function fixture(name, header) {
  const file = path.join(dir, name);
  if (header === null) { fs.writeFileSync(file, "not a safetensors file"); return file; }
  const body = Buffer.from(JSON.stringify(header));
  const length = Buffer.alloc(8); length.writeBigUInt64LE(BigInt(body.length));
  fs.writeFileSync(file, Buffer.concat([length, body]));
  return file;
}
test("LoRA classification separates known H3 and Ideogram adapters", () => {
  assert.deepEqual(inspectLoraRoles(fixture("pika_h3_flex_ref2va_v1_bf16.safetensors", {})), ["lora", "h3_lora"]);
  assert.deepEqual(inspectLoraRoles(fixture("ideogram_4.6_editorial_style_bf16.safetensors", {})), ["lora", "ideogram_lora"]);
});
test("generically named CivitAI adapters are detected from safetensors metadata or keys", () => {
  const meta = fixture("Neon Editorial.safetensors", { __metadata__: { "modelspec.architecture": "Ideogram 4.6 dev" }, "x.weight": {} });
  assert.deepEqual(inspectLoraRoles(meta), ["lora", "ideogram_lora"]);
  const kohya = fixture("Pastel Poster.safetensors", { "lora_unet_layers_0_attention_to_q.lora_A.weight": {}, "lora_unet_layers_0_attention_to_out_0.lora_B.weight": {} });
  assert.deepEqual(inspectLoraRoles(kohya), ["lora", "ideogram_lora"]);
  const diffusers = fixture("paper grain.safetensors", { "transformer.layers.12.feed_forward.w13.lora_A.weight": {} });
  assert.deepEqual(inspectLoraRoles(diffusers), ["lora", "ideogram_lora"]);
});
test("unknown or corrupt adapters stay available as generic LoRAs", () => {
  assert.deepEqual(inspectLoraRoles(fixture("Mystery Style.safetensors", { "some.unknown.key": {} })), ["lora", "generic_lora"]);
  assert.deepEqual(inspectLoraRoles(fixture("broken.safetensors", null)), ["lora", "generic_lora"]);
});
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
