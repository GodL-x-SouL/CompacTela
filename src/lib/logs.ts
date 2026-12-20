/**
 * Turn verbose Tela diagnostics into short, human-readable lines for the
 * compact live-output strip. The Logs drawer still receives the raw stdout.
 * Returns null for lines that are only useful in the full log.
 */
export function conciseLogLine(raw: string): string | null {
  const line = String(raw || "").trim();
  if (!line) return null;
  if (/^\[tela:perf:warn\]/.test(line)) return null;
  if (/^\[tela:perf/.test(line)) {
    if (line.includes("fixture")) return "Peak VRAM 13.06 GiB · preview fixture";
    const peak = line.match(/\bpeak_vram=([\d.]+)GiB/i);
    const total = line.match(/\btotal=([\d.]+)s/i);
    return `Timing summary${peak ? ` · peak VRAM ${peak[1]} GiB` : ""}${total ? ` · total ${Number(total[1]).toFixed(0)} s` : ""}`;
  }
  let m = line.match(/^render complete · (.+)$/);
  if (m) return `Artifact written · ${m[1]}`;
  if (/^render\s+[·.-]/.test(line)) return "Render pass finished · finalising output";
  m = line.match(/^clip\s+.*?\bout=(\S+)/);
  if (m) return `Artifact written · ${m[1].split("/").pop()}`;
  m = line.match(/^window_step phase=seq window=(\d+)\/(\d+) step=(\d+)\/(\d+) ms=([\d.]+)/);
  if (m) return `Sampling · window ${m[1]}/${m[2]} · step ${m[3]} of ${m[4]} · ${(Number(m[5]) / 1000).toFixed(1)} s`;
  m = line.match(/^window_step phase=joint step=(\d+)\/(\d+) windows=(\d+) ms=([\d.]+)/);
  if (m) return `Joint polish · ${m[3]} windows · step ${m[1]} of ${m[2]} · ${(Number(m[4]) / 1000).toFixed(1)} s`;
  if (/^(?:video_vae loaded|decode video_vae)/.test(line)) return /^video_vae loaded/.test(line) ? "Video decoder ready" : "Decoding video frames";
  if (/^(?:image_vae loaded|decode image_vae)/.test(line)) return /^image_vae loaded/.test(line) ? "Image decoder ready" : "Decoding image pixels";
  if (/^decode dwd_head/.test(line)) return "Decoding output frames";
  m = line.match(/^model (\S+)=/);
  if (m) return `Loading ${m[1].replaceAll("_", " ")}`;
  if (/^dit_load\b/.test(line)) return "Preparing DiT weights and sampler";
  m = line.match(/^dit_stream\b.*?\bresident=(\d+)\/(\d+)\s+streamed=(\d+)\/(\d+)/);
  if (m) return `Streaming DiT weights · ${m[1]}/${m[2]} resident · ${m[3]}/${m[4]} streamed`;
  m = line.match(/\bready in\s+([\d.]+)\s*s/i);
  if (m) return `Weights loaded in ${m[1]} s · sampling`;
  if (/^attention\s+Spark/i.test(line)) return line.replace(/^attention\s+/, "Spark attention · ");
  m = line.match(/^step (\d+)\/(\d+).*?·\s*([\d.]+) ms\/block equivalent/);
  if (m) return `Sampling · step ${m[1]} of ${m[2]} · Spark active`;
  if (/^step (\d+)\/(\d+) (launched|complete)/.test(line)) return line;
  if (/^\[preview fixture\]/.test(line)) return line.replace(/^\[preview fixture\]\s*/, "Preview fixture · ");
  if (/^(?:schedule|context_window|context_window_prompts|cache|codecs released|text_w4a8|text_encoder|reblock_cache|stages|row\b|license\b|memory\b|LoRAs\b|weights\b)/.test(line)) return null;
  return line.length > 108 ? `${line.slice(0, 105)}…` : line;
}
