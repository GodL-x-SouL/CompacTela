import { Icon } from "./Icon";
import { formatBytes, formatClock, maskPrompt, precisionLabel, timeAgo } from "../lib/format";
import type { Health, Job, Telemetry, ViewName, WarmStatus } from "../types";

interface Props {
  view: ViewName;
  jobs: Job[];
  telemetry: Telemetry | null;
  health: Health | null;
  warm: WarmStatus | null;
  history: Telemetry[];
  activeJobId: string | null;
  onView: (view: ViewName) => void;
  onNew: () => void;
  onSelectJob: (job: Job) => void;
  onOpenConnect: () => void;
  onParkWarm: () => void;
  onStopWarm: () => void;
}

function statusLabel(job: Job) {
  if (job.status === "running") return job.progress?.label || "rendering";
  if (job.status === "queued") return "waiting";
  return job.status;
}

function utilPath(history: Telemetry[]) {
  const samples = history.slice(-32).map((sample) => sample.gpu?.utilPct).filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (samples.length === 0) return { line: "M0,46 L128,46", area: "M0,46 L128,46 L128,48 L0,48 Z", points: [] as Array<[number, number]> };
  const plotted = samples.length === 1 ? [samples[0], samples[0]] : samples;
  const points = plotted.map((value, index) => [Number(((index / (plotted.length - 1)) * 128).toFixed(2)), Number((46 - Math.max(0, Math.min(100, value)) * 0.42).toFixed(2))] as [number, number]);
  const line = points.map(([x, y], index) => `${index ? "L" : "M"}${x},${y}`).join(" ");
  return { line, area: `${line} L128,48 L0,48 Z`, points };
}

function warmPresentation(w: WarmStatus | null) {
  if (!w) return { label: "…", detail: "Checking warm-engine status", te: "", dit: "" };
  if (!w.enabled || w.status === "disabled") return { label: "OFF", detail: "Warm mode is disabled. Ideogram jobs use the one-shot CLI path.", te: "", dit: "" };
  if (w.preview) return { label: "PREVIEW", detail: "Fixture status. In real mode Tela serve keeps the Ideogram engine alive between renders.", te: "", dit: "" };
  const ms = w.lastRenderMs != null ? `${(w.lastRenderMs / 1000).toFixed(1)} s` : "—";
  const residency = w.residency;
  const te = w.status === "parked" ? "parked" : residency?.auxResident ? `retained · ${residency.auxTier || "host"}` : (residency?.auxEvictions || w.textEvictions) ? "released after encode" : "Tela-managed · parkable";
  const dit = w.status === "parked" ? "parked to host" : w.status === "rendering" ? "warm · active" : "warm in process";
  switch (w.status) {
    case "starting": return { label: "LOADING", detail: `Starting Tela serve · ${w.model || "Ideogram 4.6"}`, te: "Tela planner", dit: "loading" };
    case "rendering": return { label: "RUNNING", detail: `Warm render #${w.renderCount + 1} · same loaded process`, te, dit };
    case "parked": return { label: "PARKED", detail: "VRAM reclaimed on demand · process stays alive for restore", te, dit };
    case "ready": return { label: "READY", detail: `DiT stays loaded · ${w.renderCount} warm render${w.renderCount === 1 ? "" : "s"} · last ${ms}`, te, dit };
    case "stopping": return { label: "STOPPING", detail: "Closing the persistent Tela process", te: "", dit: "" };
    case "error": return { label: "ERROR", detail: w.error || "Warm engine reported an error", te: "", dit: "" };
    default: return { label: "STANDBY", detail: "Starts on the next Ideogram render. DiT then stays loaded between runs.", te: "", dit: "" };
  }
}

export function Sidebar({ view, jobs, telemetry, history, health, warm, activeJobId, onView, onNew, onSelectJob, onOpenConnect, onParkWarm, onStopWarm }: Props) {
  const active = jobs.some((job) => job.status === "running");
  const gpu = telemetry?.gpu;
  const host = telemetry?.host;
  const usedPct = gpu?.memoryTotalMiB ? Math.min(100, (gpu.memoryUsedMiB / gpu.memoryTotalMiB) * 100) : 0;
  const hostPct = host?.totalGiB ? Math.min(100, (host.usedGiB / host.totalGiB) * 100) : 0;
  const engineState = !health?.connected ? "offline" : active ? "generating" : "ready";
  const graph = utilPath(history.length ? history : telemetry?.gpu ? [telemetry] : []);
  const warmInfo = warmPresentation(warm);

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <button className="new-run-button" onClick={onNew} type="button">
          <span className="new-run-plus"><Icon name="Plus" size={17} strokeWidth={1.7} /></span>
          <span>New generation</span>
          <kbd>N</kbd>
        </button>
        <nav className="side-nav" aria-label="Studio navigation">
          <button className={view === "studio" ? "active" : ""} onClick={() => onView("studio")} type="button">
            <Icon name="Layers3" size={15} /><span>Studio</span><small>01</small>
          </button>
          <button className={view === "library" ? "active" : ""} onClick={() => onView("library")} type="button">
            <Icon name="Library" size={15} /><span>Library</span><small>{String(jobs.filter(j => j.status === "completed").length).padStart(2, "0")}</small>
          </button>
          <button className={view === "recipes" ? "active" : ""} onClick={() => onView("recipes")} type="button">
            <Icon name="Sparkles" size={15} /><span>Recipes</span><small>08</small>
          </button>
        </nav>
      </div>

      <div className="session-section">
        <div className="section-caption"><span>Sessions</span><span>{jobs.length ? `${jobs.length} logged` : "empty"}</span></div>
        <div className="session-list">
          {jobs.length === 0 && (
            <div className="empty-sessions"><span className="tiny-square" />No renders yet. Your first frame starts here.</div>
          )}
          {jobs.map((job) => {
            const mode = job.mode.replaceAll("_", " ").toUpperCase();
            const selected = job.id === activeJobId;
            return (
              <button key={job.id} type="button" onClick={() => onSelectJob(job)} className={`session-row status-${job.status} ${selected ? "selected" : ""}`}>
                <span className="session-rail">
                  {job.status === "running" ? <span className="equalizer"><i /><i /><i /><i /></span> : job.status === "completed" ? <Icon name="Check" size={12} /> : job.status === "queued" ? <Icon name="Clock3" size={12} /> : <Icon name="X" size={12} />}
                </span>
                <span className="session-copy">
                  <span className="session-title">{job.title || maskPrompt(job.prompt).slice(0, 42)}</span>
                  <span className="session-meta"><b>{mode}</b><span>·</span><span>{job.status === "running" ? statusLabel(job) : job.status === "completed" ? formatClock(job.elapsedMs) : timeAgo(job.createdAt)}</span></span>
                </span>
                {job.demo && <span className="fixture-mark">P</span>}
              </button>
            );
          })}
        </div>
      </div>

      <div className="telemetry">
        <div className="hud-head">
          <div className="hud-label"><span className={`live-dot ${engineState}`} />ENGINE TELEMETRY</div>
          <div className="hud-state">{active ? <><Icon name="LoaderCircle" size={11} className="spin" /> live</> : health?.connected ? "idle" : "offline"}</div>
        </div>
        <div className="hud-primary">
          <div>
            <div className="hud-kicker">{gpu ? "GPU UTILIZATION" : "ENGINE LINK"}</div>
            <div className="hud-number">{gpu ? <>{Math.round(gpu.utilPct)}<small>%</small></> : <span className="hud-offline">{health?.connected === false ? "—" : "…"}</span>}</div>
          </div>
          <svg className={`hud-spark ${active ? "is-live" : ""}`} viewBox="0 0 128 48" role="img" aria-label={`Recent GPU utilisation history from telemetry: ${graph.points.map((p) => Math.round((46 - p[1]) / 0.42)).join(", ") || "no GPU samples yet"}`}>
            <defs><linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f76f4d" stopOpacity=".28" /><stop offset="100%" stopColor="#f76f4d" stopOpacity="0" /></linearGradient></defs>
            {graph.points.length > 1 && <><path className={active ? "spark-area active" : "spark-area"} d={graph.area} fill="url(#sparkFill)" /><path className={active ? "spark-line active" : "spark-line"} d={graph.line} /></>}
            {graph.points.length <= 1 && <path className="spark-line idle-line" d={graph.line} />}
            {graph.points.length > 0 && <rect className="spark-last" x={Math.max(0, graph.points[graph.points.length - 1][0] - 2)} y={graph.points[graph.points.length - 1][1] - 2} width="4" height="4" />}
          </svg>
        </div>
        <div className="meter-row"><span>VRAM</span><div className="meter"><i style={{ width: `${gpu ? Math.max(2, usedPct) : 0}%` }} /></div><b>{gpu ? `${(gpu.memoryUsedMiB / 1024).toFixed(1)} / ${(gpu.memoryTotalMiB / 1024).toFixed(1)} GB` : "not detected"}</b></div>
        <div className="meter-row"><span>HOST</span><div className="meter cool"><i style={{ width: `${host ? Math.max(2, hostPct) : 0}%` }} /></div><b>{host ? `${host.usedGiB.toFixed(1)} / ${host.totalGiB.toFixed(1)} GiB` : "—"}</b></div>
        <div className="telemetry-grid">
          <div><span>POWER</span><b>{gpu?.powerW != null ? `${gpu.powerW.toFixed(0)} W` : "—"}</b></div>
          <div><span>TEMP</span><b>{gpu?.tempC != null ? `${gpu.tempC}°C` : "—"}</b></div>
          <div><span>THREADS</span><b>{host?.cores ?? "—"} CPU</b></div>
        </div>
        <div className="engine-strip">
          <div className={`engine-badge ${health?.connected ? "on" : ""}`}><Icon name="Cpu" size={14} /></div>
          <div><b>{health?.engineLabel || (health?.connected ? "TELA READY" : "ENGINE OFFLINE")}</b><span>{gpu?.name ? `${gpu.name}${gpu.architecture ? ` · ${gpu.architecture}` : ""}` : health?.connected ? "No NVIDIA telemetry on this host" : "Click Connect to locate Tela"}</span></div>
          <button type="button" onClick={onOpenConnect} aria-label="Open engine connection"><Icon name="ChevronRight" size={15} /></button>
        </div>
        <div className={`warm-panel warm-${warm?.status || "off"}`} aria-label="Warm Tela engine">
          <div className="warm-head"><span className="warm-dot" /><b>WARM GPU</b><em>{warmInfo.label}</em>{warm?.active && warm.vramFreeMb != null && <small>{Math.round(warm.vramFreeMb / 1024)}G free</small>}</div>
          <p title={warmInfo.detail}>{warmInfo.detail}</p>
          {warm?.active && warmInfo.dit && <div className="warm-memory"><span>DiT <b>{warmInfo.dit}</b></span><i>·</i><span>TE <b>{warmInfo.te}</b></span></div>}
          {warm && warm.enabled && !warm.preview && <div className="warm-actions">
            <button type="button" onClick={onParkWarm} disabled={warm.status !== "ready"} title="Park VRAM on demand; the warm process and restoreable weights stay alive"><Icon name="Eraser" size={11} /> Park VRAM</button>
            <button type="button" onClick={onStopWarm} disabled={!warm.active || warm.busy} title="Release the persistent GPU process"><Icon name="SquareStop" size={10} /> Stop warm</button>
          </div>}
          {warm?.error && <div className="warm-error">{warm.error}</div>}
        </div>
        {telemetry?.demo && <div className="fixture-note">PREVIEW FIXTURE · LIVE VALUES ARE SAMPLE DATA</div>}
        <div className="hud-foot"><span>{jobs.some(j => j.status === "completed") ? `${jobs.filter(j => j.status === "completed").length} renders in library` : "awaiting first render"}</span><span>v0.1</span></div>
      </div>
    </aside>
  );
}
