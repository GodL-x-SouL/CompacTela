export function formatBytes(bytes = 0) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;
}

export function formatClock(milliseconds = 0) {
  const total = Math.max(0, Math.round(milliseconds / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatSeconds(seconds?: number) {
  if (!Number.isFinite(seconds)) return "—";
  if ((seconds ?? 0) >= 3600) return `${((seconds ?? 0) / 3600).toFixed(1)} h`;
  if ((seconds ?? 0) >= 60) return `${Math.floor((seconds ?? 0) / 60)}m ${Math.round((seconds ?? 0) % 60)}s`;
  return `${Math.round(seconds ?? 0)} s`;
}

export function timeAgo(timestamp: number) {
  const diff = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "yesterday" : `${days}d ago`;
}

export function cleanMarkup(text: string) {
  return text.replace(/<Picture (\d+)>/g, "Picture $1").replace(/<Video (\d+)>/g, "Video $1");
}

export function maskPrompt(text: string) {
  return cleanMarkup(text).replace(/\s+/g, " ").trim();
}

export function precisionLabel(precision: string) {
  const map: Record<string, string> = { int8: "INT8", w4a8: "W4A8", nvfp4: "NVFP4", bf16: "BF16", auto: "AUTO" };
  return map[precision] ?? precision.toUpperCase();
}
