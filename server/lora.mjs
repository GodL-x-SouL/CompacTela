import fs from "node:fs";
import path from "node:path";

/**
 * Best-effort adapter family detection for the Parameters dropdowns.
 * Known names are classified immediately. For generically named CivitAI
 * downloads we read the safetensors header (keys + __metadata__) without
 * loading any tensor data, then fall back to "generic" so it remains
 * selectable in both H3 and Ideogram lists.
 */
export function inspectLoraRoles(filePath) {
  const base = path.basename(filePath).toLowerCase();
  if (/ideogram/.test(base)) return ["lora", "ideogram_lora"];
  if (/(pika[_-]?h3|minimax[_-]?h3|h3[_-]?(flex|turbo|lora)|fl2v.*turbo|ref2v.*lora|h3.*lora)/.test(base)) return ["lora", "h3_lora"];
  let header = null;
  let fd;
  try {
    fd = fs.openSync(filePath, "r");
    const prefix = Buffer.allocUnsafe(8);
    if (fs.readSync(fd, prefix, 0, 8, 0) < 8) return ["lora", "generic_lora"];
    const length = Number(prefix.readBigUInt64LE(0));
    if (!Number.isFinite(length) || length < 2 || length > 128 * 1024 * 1024) return ["lora", "generic_lora"];
    const body = Buffer.allocUnsafe(length);
    if (fs.readSync(fd, body, 0, length, 8) < length) return ["lora", "generic_lora"];
    header = JSON.parse(body.toString("utf8"));
  } catch {
    return ["lora", "generic_lora"];
  } finally {
    if (fd !== undefined) { try { fs.closeSync(fd); } catch { /* ignore */ } }
  }
  if (!header || typeof header !== "object") return ["lora", "generic_lora"];
  const metadata = JSON.stringify(header.__metadata__ || {}).toLowerCase();
  if (/ideogram/.test(metadata)) return ["lora", "ideogram_lora"];
  if (/minimax[^"]*h3|ref2va|fl2va|minimax.?h3/.test(metadata)) return ["lora", "h3_lora"];
  const keys = Object.keys(header).filter((key) => key !== "__metadata__").slice(0, 6000);
  const normalized = keys.join("\n").toLowerCase().replaceAll("_", ".");
  // Signatures handled by Tela's Ideogram LoRA policy.
  if (/\.adaln\.modulation|\.llm\.cond\.proj|\.ref\.latent\.proj|\.t\.embedding\.mlp\.|\.feed\.forward\.w13|\.layers\.\d+\.attention\./.test(normalized)) {
    return ["lora", "ideogram_lora"];
  }
  return ["lora", "generic_lora"];
}
