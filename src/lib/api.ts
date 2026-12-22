import type { Asset, Catalog, Health, Job, MediaLibrary, ModelEntry, Telemetry, WarmStatus } from "../types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) }
  });
  if (!response.ok) {
    if (response.status === 401 && typeof window !== "undefined" && window.location.pathname !== "/auth") {
      window.location.replace("/auth");
    }
    let message = `${response.status} ${response.statusText}`;
    try {
      const body = await response.json();
      if (body?.error) message = body.error;
    } catch { /* plain-text error */ }
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const api = {
  health: () => request<Health>("/api/health"),
  catalog: () => request<Catalog>("/api/models"),
  library: () => request<MediaLibrary>("/api/library"),
  jobs: () => request<Job[]>("/api/jobs"),
  telemetry: () => request<{ current: Telemetry | null; history: Telemetry[] }>("/api/telemetry"),
  warm: () => request<WarmStatus>("/api/warm"),
  parkWarm: () => request<WarmStatus>("/api/warm/free", { method: "POST" }),
  stopWarm: () => request<WarmStatus>("/api/warm/stop", { method: "POST" }),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),
  createJob: (payload: Record<string, unknown>) => request<Job>("/api/jobs", { method: "POST", body: JSON.stringify(payload) }),
  cancelJob: (id: string) => request<Job>(`/api/jobs/${encodeURIComponent(id)}/cancel`, { method: "POST" }),
  removeJob: (id: string) => request<void>(`/api/jobs/${encodeURIComponent(id)}`, { method: "DELETE" }),
  saveConfig: (config: { telaBin: string; modelRoot: string; inputDir: string; outputDir: string; spillDir: string; warmMode: boolean }) =>
    request<{ health: Health; catalog: Catalog; warm: WarmStatus }>("/api/config", { method: "PUT", body: JSON.stringify(config) }),
  async upload(file: File, onProgress?: (percent: number) => void): Promise<Asset> {
    const form = new FormData();
    form.append("file", file);
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/uploads");
      xhr.responseType = "json";
      xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100)); };
      xhr.onerror = () => reject(new Error("Upload failed — is the CompacTela API running?"));
      xhr.onload = () => {
        const body = xhr.response || {};
        if (xhr.status >= 200 && xhr.status < 300) resolve(body as Asset);
        else reject(new Error(body.error || `Upload failed (${xhr.status})`));
      };
      xhr.send(form);
    });
  }
};

export function preferredModel(models: ModelEntry[], role: string): string {
  const candidates = models.filter((m) => m.roles.includes(role));
  if (!candidates.length) return "";
  const score = (m: ModelEntry) => {
    let n = 0;
    const name = m.name.toLowerCase();
    if (role === "h3_ref") {
      if (name.includes("int4") || name.includes("w4a8")) n += 6;
      if (name.includes("ref2va")) n += 4;
      if (name.includes("pika")) n -= 2;
    } else if (role === "h3_image") {
      if (name.includes("int4") || name.includes("w4a8")) n += 5;
      if (name.includes("pruned")) n += 2;
      if (name.includes("vae")) n -= 2;
    } else if (role === "h3_base") {
      if (name.includes("fl2va")) n += 5;
      if (name.includes("int4") || name.includes("w4a8")) n += 3;
    } else if (role === "ideogram") {
      if (name.includes("ideogram")) n += 5;
      if (name.includes("4.6") || name.includes("4_6")) n += 3;
    } else if (role === "text") {
      if (m.precision === "w4a8") n += 8;
      if (name.includes("minimax")) n += 3;
    } else if (role === "lora") {
      if (name.includes("pika") && name.includes("ref2va")) n += 6;
    }
    if (m.precision === "auto") n -= 1;
    return n;
  };
  return [...candidates].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name))[0].path;
}
