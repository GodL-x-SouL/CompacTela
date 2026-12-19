import { Icon } from "./Icon";
import { formatBytes, formatClock, formatSeconds, maskPrompt } from "../lib/format";
import { formatDuration } from "../data/studio";
import type { Job, ModeDefinition, Telemetry } from "../types";

interface Props {
  job: Job | null;
  mode: ModeDefinition;
  now: number;
  telemetry: Telemetry | null;
  onReuse: (job: Job) => void;
  onLogs: (job?: Job) => void;
  onCancel: (job: Job) => void;
  onDelete: (job: Job) => void;
}

function isWorking(job: Job | null) {
  return !!job && ["running", "queued", "cancelling"].includes(job.status);
}

function IdleArtifact({ mode }: { mode: ModeDefinition }) {
  return (
    <div className="stage-frame idle-frame">
      <div className="frame-corners"><i /><i /><i /><i /></div>
      <div className="idle-meta-top"><span>SCENE 00 / UNEXPOSED</span><span>STANDBY · READY FOR DIRECTION</span></div>
      <div className="idle-art" aria-hidden="true">
        <div className="aperture-grid" />
        <div className="idle-orbit o1" /><div className="idle-orbit o2" /><div className="idle-orbit o3" />
        <div className="idle-crosshair h" /><div className="idle-crosshair v" />
        <div className="idle-sun"><span>{mode.short.slice(0, 3)}</span></div>
        <div className="idle-watermark">tela</div>
        <div className="film-perfs left">{[...Array(10)].map((_, i) => <i key={i} />)}</div>
        <div className="film-perfs right">{[...Array(10)].map((_, i) => <i key={i} />)}</div>
        <span className="coord c1">N 12° 00′ / E 03° 00′</span><span className="coord c2">EXPOSURE — WAITING</span>
      </div>
      <div className="idle-copy">
        <span className="eyebrow accent"><span /> {mode.family}</span>
        <h1>{mode.tagline}</h1>
        <p>{mode.description}</p>
        <div className="idle-facts">
          <span><i>01</i>{mode.category === "video" ? "MOTION + NATIVE AUDIO" : mode.category === "image" ? "SINGLE FRAME" : "NATIVE UPSCALER"}</span>
          <span><i>02</i>{mode.output === "video" ? "24 FPS" : "PNG MASTER"}</span>
          <span><i>03</i>{mode.acceptsRefs ? `UP TO ${mode.refsMax} REFERENCES` : "TEXT DIRECT"}</span>
        </div>
      </div>
      <div className="idle-footer"><span><Icon name="ArrowUpRight" size={13} /> Write a brief below. Press ⌘↵ to render.</span><span>COMPACTELA / H3 STUDIO</span></div>
    </div>
  );
}

function WorkingStage({ job, now, telemetry, onCancel }: { job: Job; now: number; telemetry: Telemetry | null; onCancel: (job: Job) => void }) {
  const mode = job.mode;
  const elapsed = job.startedAt ? Math.max(job.elapsedMs || 0, now - job.startedAt) : job.elapsedMs || 0;
  const progress = job.progress || { phase: "queued", percent: 0, label: "Queued", indeterminate: true };
  const percent = Math.max(0, Math.min(100, progress.percent || 0));
  const lines = (job.log || []).slice(-5);
  const queued = job.status === "queued";
  const gpu = telemetry?.gpu;
  return (
    <div className="stage-frame working-frame">
      <div className="frame-corners"><i /><i /><i /><i /></div>
      <div className="work-head">
        <div className="work-status"><span className={`broadcast-dot ${job.status === "cancelling" ? "stopping" : ""}`} />{job.status === "cancelling" ? "STOPPING" : queued ? "IN THE QUEUE" : "RENDERING LIVE"}</div>
        <div className="work-id">RUN / {job.id.toUpperCase()} {job.demo && <span>PREVIEW FIXTURE</span>}</div>
      </div>
      <div className="work-body">
        <div className="work-visual" aria-hidden="true">
          <div className="work-grid" />
          <div className="latent-stack">
            {[0, 1, 2, 3, 4, 5].map((n) => <i key={n} style={{ animationDelay: `${n * -0.85}s` }} />)}
          </div>
          <div className="work-scan" />
          <div className="work-glyph"><span>tela</span><small>bare metal</small></div>
          <div className="work-coordinates"><span>LATENT 1344×768</span><span>SPARK TOP-K 20%</span></div>
        </div>
        <div className="work-readout">
          <div className="work-label"><span>LIVE OUTPUT</span><span>{queued ? "WAITING FOR GPU" : `${Math.round(gpu?.utilPct ?? 0)}% GPU`}</span></div>
          <h2>{job.title}</h2>
          <p className="work-prompt">{maskPrompt(job.prompt).slice(0, 180)}{job.prompt.length > 180 ? "…" : ""}</p>
          <div className="work-progress-head"><span>{progress.label}</span><b>{progress.indeterminate ? "··" : `${Math.round(percent)}%`}</b></div>
          <div className={`progress-track ${progress.indeterminate || queued ? "indeterminate" : ""}`}><i style={{ width: `${progress.indeterminate || queued ? 34 : percent}%` }} /></div>
          <div className="work-stats">
            <div><span>ELAPSED</span><b>{formatClock(elapsed)}</b></div>
            <div><span>VRAM NOW</span><b>{gpu ? `${(gpu.memoryUsedMiB / 1024).toFixed(1)} GB` : "—"}</b></div>
            <div><span>TEMP</span><b>{gpu?.tempC != null ? `${gpu.tempC}°C` : "—"}</b></div>
            <div><span>RUN STATE</span><b className="accent-text">{queued ? "QUEUED" : "COMPUTING"}</b></div>
          </div>
          <div className="work-log" aria-live="polite">
            {lines.length === 0 && <div className="log-empty"><span className="cursor-block" /> Attaching to Tela output…</div>}
            {lines.map((line, i) => <div key={`${line}-${i}`} className={i === lines.length - 1 ? "latest" : ""}><span>›</span>{line.replace(/^\[tela:perf[^\]]*\]\s*/, "perf · ").slice(0, 138)}</div>)}
          </div>
        </div>
      </div>
      <div className="work-foot">
        <div className="work-eq"><i /><i /><i /><i /><i /><i /><i /><i /></div>
        <span>{job.settings?.frames && job.settings.frames > 192 ? "WINDOWED WARM-UP ACTIVE · NVMe STREAMING ARMED" : "TELA ROOFLINE PLANNER · LIVE"}</span>
        <button type="button" className="stop-button" onClick={() => onCancel(job)} disabled={job.status === "cancelling"}><Icon name="SquareStop" size={13} /> {job.status === "cancelling" ? "Stopping…" : "Stop run"}</button>
      </div>
    </div>
  );
}

function FailedStage({ job, onReuse, onLogs }: { job: Job; onReuse: (job: Job) => void; onLogs: (job?: Job) => void }) {
  return (
    <div className="stage-frame failed-frame">
      <div className="frame-corners"><i /><i /><i /><i /></div>
      <div className="failed-mark"><Icon name={job.status === "cancelled" ? "Square" : "TriangleAlert"} size={28} /></div>
      <span className="eyebrow danger">{job.status === "cancelled" ? "RUN CANCELLED" : "RENDER INTERRUPTED"}</span>
      <h2>{job.status === "cancelled" ? "Stopped before the final frame." : "The engine stopped short."}</h2>
      <p>{job.status === "cancelled" ? "This run was cancelled. Your prompt and settings are intact — launch it again whenever you’re ready." : job.error || "Tela returned an error. Open the log for the complete trace."}</p>
      {job.error && <pre className="error-trace">{job.error}</pre>}
      <div className="failed-actions"><button className="secondary-button" type="button" onClick={() => onLogs(job)}><Icon name="Terminal" size={14} /> View full log</button><button className="primary-button compact" type="button" onClick={() => onReuse(job)}><Icon name="RotateCcw" size={14} /> Load settings & retry</button></div>
    </div>
  );
}

export function Stage({ job, mode, now, telemetry, onReuse, onLogs, onCancel, onDelete }: Props) {
  const activeMode = job ? mode : mode;
  if (!job) {
    return (
      <section className="stage-wrap">
        <IdleArtifact mode={mode} />
        <div className="stage-caption"><span><i className="caption-line" /> {mode.family}</span><span>NO ACTIVE OUTPUT — COMPOSE BELOW</span></div>
      </section>
    );
  }
  if (isWorking(job)) {
    return (
      <section className="stage-wrap">
        {job.progress?.phase === "queued" ? <WorkingStage job={job} now={now} telemetry={telemetry} onCancel={onCancel} /> : <WorkingStage job={job} now={now} telemetry={telemetry} onCancel={onCancel} />}
        <div className="stage-caption"><span><i className="caption-line" /> {job.mode.replaceAll("_", " ")}</span><span>{job.demo ? "PREVIEW FIXTURE — NOT AN ACTUAL RENDER" : "OUTPUT ARRIVES WHEN ALL FRAMES ARE DECODED"}</span></div>
      </section>
    );
  }
  if (["failed", "cancelled"].includes(job.status)) return <section className="stage-wrap"><FailedStage job={job} onReuse={onReuse} onLogs={onLogs} /><div className="stage-caption"><span><i className="caption-line" /> RUN / {job.id}</span><span>CHECK LOGS OR ADJUST SETTINGS</span></div></section>;
  const out = job.output;
  const completedMode = mode;
  const posterOnly = job.demo || out?.kind === "image";
  return (
    <section className="stage-wrap">
      <div className="stage-frame output-frame">
        <div className="frame-corners light"><i /><i /><i /><i /></div>
        <div className="output-media">
          {out && posterOnly && <img src={out.url} alt={job.title} />}
          {out && !posterOnly && <video src={out.url} controls loop playsInline preload="metadata" />}
          {!out && <div className="missing-output">Output not available.</div>}
        </div>
        <div className="output-topline"><span className="output-stamp"><Icon name="Check" size={12} /> FINISHED / {completedMode.short}</span><span>{out?.demo ? "SHOWN AS A CONTACT-SHEET POSTER IN PREVIEW MODE" : out?.name}</span></div>
        <div className="output-bottom">
          <div><span className="eyebrow accent"><span /> {completedMode.family}</span><h2>{job.title}</h2></div>
          <div className="output-actions">
            {out && <a className="icon-button light" href={out.url} download={out.name} title="Download output"><Icon name="Download" size={16} /></a>}
            <button className="icon-button light" type="button" title="Reuse this recipe" onClick={() => onReuse(job)}><Icon name="RotateCcw" size={15} /></button>
            <button className="icon-button light" type="button" title="Open run log" onClick={() => onLogs(job)}><Icon name="Terminal" size={15} /></button>
            <button className="icon-button light danger-hover" type="button" title="Remove from library" onClick={() => onDelete(job)}><Icon name="Trash2" size={15} /></button>
          </div>
        </div>
      </div>
      <div className="result-strip">
        <div><span>RENDER TIME</span><b>{job.metrics?.totalSeconds ? formatSeconds(job.metrics.totalSeconds) : formatClock(job.elapsedMs)}</b></div>
        <div><span>DENOISER</span><b>{job.settings?.steps ?? mode.defaults.steps} steps · {job.settings?.sampler ?? mode.defaults.sampler}</b></div>
        <div><span>FRAME</span><b>{job.settings?.width ?? mode.defaults.width}×{job.settings?.height ?? mode.defaults.height}{completedMode.output === "video" ? ` · ${formatDuration(job.settings?.frames ?? mode.defaults.frames)}` : ""}</b></div>
        <div><span>PEAK VRAM</span><b>{job.metrics?.peakVramGiB ? `${job.metrics.peakVramGiB.toFixed(2)} GiB` : "—"}</b></div>
        <div><span>OUTPUT</span><b>{out ? (out.kind === "video" ? (out.demo ? "Video · preview poster" : "MP4 · H.264 + AAC") : out.demo ? "Still · preview poster" : "PNG master") : "—"}</b></div>
      </div>
      <div className="stage-caption"><span><i className="caption-line" /> {activeMode.output === "video" ? "MOTION / NATIVE AUDIO" : "STILL / PNG MASTER"}</span><span>{job.demo ? "PREVIEW FIXTURE · IMAGERY FROM EARLIER T4 VALIDATION" : "RENDERED BY TELA"}</span></div>
    </section>
  );
}
