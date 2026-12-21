import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { formatBytes, formatClock, timeAgo } from "../lib/format";
import type { Catalog, Health, Job, WarmStatus } from "../types";
import { Icon } from "./Icon";

interface ConnectProps {
  open: boolean;
  health: Health | null;
  catalog: Catalog | null;
  warm: WarmStatus | null;
  onClose: () => void;
  onSaved: (health: Health, catalog: Catalog, warm?: WarmStatus) => void;
}

export function ConnectModal({ open, health, catalog, warm, onClose, onSaved }: ConnectProps) {
  const [bin, setBin] = useState("tela");
  const [root, setRoot] = useState("");
  const [inputDir, setInputDir] = useState("");
  const [output, setOutput] = useState("");
  const [spill, setSpill] = useState("");
  const [warmMode, setWarmMode] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open || !health) return;
    setBin(health.binary || "tela"); setRoot(health.modelRoot || ""); setInputDir(health.inputDir || ""); setOutput(health.outputDir || ""); setSpill(health.spillDir || ""); setWarmMode(warm?.enabled !== false); setError("");
  }, [open, health, warm]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  async function save() {
    setSaving(true); setError("");
    try {
      const result = await api.saveConfig({ telaBin: bin, modelRoot: root, inputDir, outputDir: output, spillDir: spill, warmMode });
      onSaved(result.health, result.catalog, result.warm);
      onClose();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update connection."); }
    finally { setSaving(false); }
  }
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="connect-modal" role="dialog" aria-modal="true" aria-label="Engine connection">
        <div className="modal-top"><div><span className="eyebrow"><span /> LOCAL BRIDGE</span><h2>Connect Tela</h2></div><button className="icon-button" onClick={onClose} type="button" aria-label="Close connection dialog"><Icon name="X" size={17} /></button></div>
        <div className={`connection-card ${health?.connected ? "connected" : ""}`}>
          <div className="connection-glyph"><Icon name="Cpu" size={25} strokeWidth={1.35} /></div>
          <div><span className="eyebrow">{health?.connected ? "ENGINE REACHABLE" : "ENGINE NOT FOUND"}</span><h3>{health?.demo ? "Preview fixture active" : health?.connected ? "Tela is ready on this machine" : "Point CompacTela at the Tela executable"}</h3><p>{health?.demo ? "The interface is running with sample records, telemetry and simulated progress. No GPU work or real inference is happening in preview mode." : health?.connected ? `${health.version}. Ideogram 4.6 uses a persistent warm Tela server; other modes run through local Tela CLI processes. One GPU render at a time.` : health?.detail || "Tela CLI was not found on PATH."}</p></div>
        </div>
        {health?.demo ? (
          <div className="demo-explainer"><span>WHY AM I SEEING SAMPLE DATA?</span><p>You launched <code>npm run preview:demo</code>. Restart with <code>npm start</code> after installing the Tela binary to use real models, uploads and renders. The preview fixture never calls an engine and cannot generate real media.</p></div>
        ) : (
          <>
            <div className="form-stack">
              <label className="field"><span className="field-label">TELA EXECUTABLE <small>absolute path or command on PATH</small></span><input value={bin} onChange={(e) => setBin(e.target.value)} placeholder="tela or C:\tools\tela.exe" spellCheck={false} /></label>
              <label className="field"><span className="field-label">MODEL ROOT <small>TELA_MODELS · diffusion_models, text_encoders, vae, loras</small></span><input value={root} onChange={(e) => setRoot(e.target.value)} placeholder="~/.tela/models" spellCheck={false} /></label>
              <label className="field"><span className="field-label">INPUT MEDIA LIBRARY <small>Existing stills/clips to reuse · e.g. /content/tela/input</small></span><input value={inputDir} onChange={(e) => setInputDir(e.target.value)} placeholder="/content/tela/input" spellCheck={false} /></label>
              <div className="inline-fields two"><label className="field"><span className="field-label">OUTPUT LIBRARY <small>finished frames · also selectable in Studio</small></span><input value={output} onChange={(e) => setOutput(e.target.value)} spellCheck={false} /></label><label className="field"><span className="field-label">SPILL DIRECTORY <small>local NVMe</small></span><input value={spill} onChange={(e) => setSpill(e.target.value)} spellCheck={false} /></label></div>
              <div className="warm-setting">
                <button type="button" role="switch" aria-checked={warmMode} aria-label="Warm GPU for Ideogram 4.6" className={`toggle-row ${warmMode ? "on" : ""}`} onClick={() => setWarmMode((value) => !value)}><span className="toggle-box"><i /></span><span><b>Warm GPU for Ideogram 4.6</b><small>Persistent Tela serve with one-shot off. The DiT stays loaded across renders; the text encoder is parkable and streamed or released after each encode by Tela’s memory planner. H3 video, H3 Image and upscalers continue using CLI jobs.</small></span></button>
              </div>
            </div>
            {error && <div className="inline-error"><Icon name="TriangleAlert" size={14} />{error}</div>}
            <div className="modal-links"><a href="https://github.com/sfumato-ai/tela" target="_blank" rel="noreferrer">Tela repository <Icon name="ArrowUpRight" size={12} /></a><a href="https://github.com/GodL-x-SouL/CompacTela/releases" target="_blank" rel="noreferrer">sm_75 build release <Icon name="ArrowUpRight" size={12} /></a></div>
            <div className="modal-foot"><button className="secondary-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button compact" type="button" onClick={save} disabled={saving}>{saving ? <Icon name="LoaderCircle" size={14} className="spin" /> : <Icon name="Check" size={14} />} {saving ? "Probing engine…" : "Save & probe"}</button></div>
          </>
        )}
        <div className="modal-status-line"><span className={`signal-dot ${health?.connected ? "on" : ""}`} /><span>{health?.connected ? health.version : "waiting for executable"}</span><span>{catalog ? `${catalog.models.length} catalogued assets` : ""}</span></div>
      </div>
    </div>
  );
}

interface LogProps {
  open: boolean;
  job: Job | null;
  now: number;
  onClose: () => void;
}

export function LogDrawer({ open, job, now, onClose }: LogProps) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  useEffect(() => { setCopied(false); }, [job?.id, open]);
  if (!open) return null;
  const live = job && ["running", "cancelling"].includes(job.status);
  const elapsed = job ? live && job.startedAt ? Math.max(job.elapsedMs || 0, now - job.startedAt) : job.elapsedMs || 0 : 0;
  const lines = job?.log?.length ? job.log : ["No output captured yet.", "Tela streams its stdout and stderr here while a job is running."];
  const command = job?.command?.length ? job.command.map((p) => /[\s"'|]/.test(p) ? JSON.stringify(p) : p).join(" ") : "Command preview becomes available when a real Tela job is queued.";
  async function copy() {
    try { await navigator.clipboard.writeText(job?.command?.length ? command : lines.join("\n")); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* clipboard unavailable */ }
  }
  return (
    <div className="drawer-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="log-drawer" role="dialog" aria-modal="true" aria-label="Run logs">
        <div className="terminal-chrome"><div className="window-squares"><i /><i /><i /></div><span>run.log {job ? `— ${job.title}` : "— engine output"}</span><button type="button" onClick={onClose} aria-label="Close logs"><Icon name="X" size={16} /></button></div>
        <div className="terminal-meta"><div><span>RUN</span><b>{job?.id || "none selected"}</b></div><div><span>STATE</span><b className={job ? `state-${job.status}` : ""}>{job?.status || "no job"}</b></div><div><span>ELAPSED</span><b>{job ? formatClock(elapsed) : "—"}</b></div><div><span>RECORDED</span><b>{job ? timeAgo(job.createdAt) : "—"}</b></div></div>
        <div className="command-box"><div className="command-head"><span>$ TELA COMMAND</span><button type="button" onClick={copy}><Icon name={copied ? "Check" : "Copy"} size={12} /> {copied ? "Copied" : "Copy"}</button></div><code>{command}</code></div>
        <div className="terminal-output" aria-live="polite">
          <div className="terminal-prompt"><span>tela</span><i>›</i> {job ? job.mode.replaceAll("_", " ") : "awaiting a run"}</div>
          {lines.map((line, i) => {
            const cls = /error|failed|out of memory|killed/i.test(line) ? "err" : /^\[tela:perf|^render |^clip |^ready in|peak_vram|complete/i.test(line) ? "ok" : /^window_step|^step /i.test(line) ? "hot" : "";
            return <div className={`terminal-line ${cls}`} key={i}><span>{String(i + 1).padStart(3, "0")}</span><code>{line}</code></div>;
          })}
          {job && ["running", "queued", "cancelling"].includes(job.status) && <div className="terminal-cursor"><span className="cursor-block" /> following live output</div>}
        </div>
        <div className="terminal-foot"><span>{job?.demo ? "PREVIEW FIXTURE LOG · SAMPLE DATA" : "REAL PROCESS OUTPUT · CAPTURED BY COMPACTELA"}</span><span>{lines.length} lines</span></div>
      </aside>
    </div>
  );
}
