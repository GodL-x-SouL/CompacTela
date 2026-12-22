import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import modeData from "../shared/modes.json";
import { Sidebar } from "./components/Sidebar";
import { Topbar } from "./components/Topbar";
import { ModePicker } from "./components/ModePicker";
import { Stage } from "./components/Stage";
import { Composer } from "./components/Composer";
import { Inspector } from "./components/Inspector";
import { LibraryView, RecipesView } from "./components/Views";
import { ConnectModal, LogDrawer } from "./components/Overlays";
import { GalleryModal } from "./components/GalleryModal";
import { Icon } from "./components/Icon";
import { api, preferredModel } from "./lib/api";
import { defaultForm, recipes } from "./data/studio";
import type { Asset, Catalog, Category, FormState, Health, Job, MediaLibrary, ModeDefinition, Telemetry, Toast, ViewName, WarmStatus } from "./types";

const modes = modeData as ModeDefinition[];

export function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [library, setLibrary] = useState<MediaLibrary | null>(null);
  const [galleryTarget, setGalleryTarget] = useState<string | null>(null);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [telemetry, setTelemetry] = useState<Telemetry | null>(null);
  const [warm, setWarm] = useState<WarmStatus | null>(null);
  const [history, setHistory] = useState<Telemetry[]>([]);
  const [view, setView] = useState<ViewName>("studio");
  const [category, setCategory] = useState<Category>("video");
  const [modeId, setModeId] = useState("ref2va");
  const [form, setForm] = useState<FormState>(() => defaultForm(modes.find((m) => m.id === "ref2va")!));
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [connectOpen, setConnectOpen] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [logJobId, setLogJobId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const initializedSelection = useRef(false);
  const toastId = useRef(0);
  const mode = useMemo(() => modes.find((m) => m.id === modeId) ?? modes[0], [modeId]);
  const selectedJob = useMemo(() => jobs.find((j) => j.id === selectedJobId) ?? null, [jobs, selectedJobId]);
  const busy = jobs.some((j) => j.status === "running");
  const logJob = useMemo(() => jobs.find((j) => j.id === logJobId) ?? jobs.find((j) => j.id === selectedJobId) ?? jobs.find((j) => j.status === "running") ?? jobs[0] ?? null, [jobs, logJobId, selectedJobId]);

  const pushToast = useCallback((tone: Toast["tone"], title: string, detail?: string) => {
    const id = ++toastId.current;
    setToasts((list) => [...list.slice(-3), { id, tone, title, detail }]);
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), tone === "error" ? 6500 : 4200);
  }, []);

  useEffect(() => {
    let live = true;
    Promise.all([api.health(), api.catalog(), api.jobs(), api.telemetry(), api.library(), api.warm()]).then(([h, c, j, t, lib, w]) => {
      if (!live) return;
      setHealth(h); setCatalog(c); setJobs(j); setTelemetry(t.current); setHistory(t.history || []); setLibrary(lib); setWarm(w);
      setForm((prev) => ({
        ...prev,
        modelPath: prev.modelPath || preferredModel(c.models, mode.modelRole),
        textEncoderPath: prev.textEncoderPath || preferredModel(c.models, "text")
      }));
      if (!initializedSelection.current) {
        initializedSelection.current = true;
        if (j.length) setSelectedJobId((j.find((job) => job.status === "running") ?? j[0]).id);
      }
    }).catch((error) => pushToast("error", "Studio API didn’t answer", error instanceof Error ? error.message : "Start the local server and refresh."));
    return () => { live = false; };
  }, [mode.modelRole, pushToast]);

  useEffect(() => {
    const source = new EventSource("/api/events");
    source.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === "jobs") {
          setJobs(data.jobs);
          if (!initializedSelection.current && data.jobs.length) {
            initializedSelection.current = true;
            setSelectedJobId(data.jobs.find((j: Job) => j.status === "running")?.id ?? data.jobs[0].id);
          }
        } else if (data.type === "job-log") {
          setJobs((prev) => prev.map((j) => j.id === data.id ? { ...j, log: data.lines, progress: data.progress ?? j.progress } : j));
        } else if (data.type === "telemetry") {
          setTelemetry(data.telemetry);
          setHistory((prev) => [...prev.slice(-59), data.telemetry]);
        } else if (data.type === "health") setHealth(data.health);
        else if (data.type === "warm") setWarm(data.warm);
        else if (data.type === "hello" && data.telemetry) setTelemetry(data.telemetry);
      } catch { /* ignore malformed event */ }
    };
    return () => source.close();
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const open = () => setConnectOpen(true);
    window.addEventListener("compac:open-connect", open);
    return () => window.removeEventListener("compac:open-connect", open);
  }, []);

  function refreshModels() {
    Promise.all([api.health(), api.catalog()]).then(([h, c]) => {
      setHealth(h); setCatalog(c);
      pushToast("success", `${c.models.length} model asset${c.models.length === 1 ? "" : "s"} discovered`, c.exists ? c.root : "Model root does not exist yet — configure it in Connect.");
    }).catch((e) => pushToast("error", "Could not refresh models", e.message));
  }

  function selectMode(id: string) {
    const next = modes.find((m) => m.id === id);
    if (!next) return;
    setModeId(id); setCategory(next.category);
    const fresh = defaultForm(next);
    fresh.vramBudget = form.vramBudget; fresh.ramBudget = form.ramBudget; fresh.memoryPreset = form.memoryPreset; fresh.autoBudget = form.autoBudget;
    fresh.modelPath = preferredModel(catalog?.models ?? [], next.modelRole);
    fresh.textEncoderPath = preferredModel(catalog?.models ?? [], "text");
    setForm(fresh);
    if (view !== "studio") setView("studio");
    setSelectedJobId(null);
  }

  function selectCategory(next: Category) {
    setCategory(next);
    if (mode.category !== next) selectMode(modes.find((m) => m.category === next)!.id);
  }

  function newGeneration() {
    const fresh = defaultForm(mode);
    fresh.vramBudget = form.vramBudget; fresh.ramBudget = form.ramBudget; fresh.memoryPreset = form.memoryPreset; fresh.autoBudget = form.autoBudget;
    fresh.modelPath = preferredModel(catalog?.models ?? [], mode.modelRole);
    fresh.textEncoderPath = preferredModel(catalog?.models ?? [], "text");
    setForm(fresh); setSelectedJobId(null); setView("studio"); setSidebarOpen(false);
  }

  function selectJob(job: Job) {
    setSelectedJobId(job.id); setView("studio"); setSidebarOpen(false);
    const jobMode = modes.find((m) => m.id === job.mode);
    if (jobMode) setCategory(jobMode.category);
  }

  function addOrUpdateJob(job: Job, front = false) {
    setJobs((prev) => prev.some((j) => j.id === job.id) ? prev.map((j) => j.id === job.id ? job : j) : front ? [job, ...prev] : [...prev, job]);
  }

  function validate(): string | null {
    if (mode.id !== "upscale" && mode.requiresPrompt && !form.prompt.trim()) return "Write a short brief first — the prompt is the direction.";
    if (mode.id !== "upscale" && !form.modelPath && health?.connected) return "Choose a diffusion checkpoint in Parameters → Model. If the list is empty, refresh models or point Connect at your model folder.";
    if ((mode.id === "ref2va" || mode.id === "h3_edit" || mode.id === "ideogram_edit") && form.refs.length < (mode.refsMin ?? 1)) return `Add at least ${mode.refsMin ?? 1} reference image${(mode.refsMin ?? 1) > 1 ? "s" : ""} to the tray.`;
    if (mode.id === "i2v" && !form.firstFrame) return "Add a first-frame image for I2V.";
    if (mode.id === "fl2va" && (!form.firstFrame || !form.lastFrame)) return "FL2VA needs both an opening and a closing frame.";
    if (mode.id === "extend" && !form.input) return "Upload the clip you want to continue.";
    if (mode.id === "upscale" && !form.input) return "Upload an image or clip to upscale.";
    if (mode.id === "ideogram_inpaint" && (!form.canvas || !form.mask)) return "Inpainting needs both a canvas and a mask image.";
    if (!health?.connected) return health?.detail || "Tela is offline. Open Connect to locate its executable, or use preview mode for visual checks only.";
    return null;
  }

  async function submit() {
    const problem = validate();
    if (problem) { pushToast("error", "One more thing before we render", problem); return; }
    setSubmitting(true);
    try {
      const { refs, firstFrame, lastFrame, input, canvas, mask, memoryPreset: _mp, ...settings } = form;
      const payload = {
        mode: mode.id, prompt: form.prompt, modelPath: form.modelPath, textEncoderPath: form.textEncoderPath, imageVaePath: form.imageVaePath,
        refs, firstFrame, lastFrame, input, canvas, mask, settings: { ...settings, steps: mode.category === "video" || mode.category === "image" ? form.steps : form.steps }
      };
      const job = await api.createJob(payload);
      addOrUpdateJob(job, true);
      setSelectedJobId(job.id); setView("studio");
      pushToast("success", health?.demo ? "Preview run queued" : busy ? "Added to the queue" : "Tela is on it", health?.demo ? "Preview fixture only — simulated progress, no GPU inference." : `${mode.label} · ${form.width}×${form.height} · ${form.frames} frames`);
    } catch (error) { pushToast("error", "Tela did not accept the job", error instanceof Error ? error.message : "Check parameters and engine connection."); }
    finally { setSubmitting(false); }
  }

  function reuseJob(job: Job) {
    const next = modes.find((m) => m.id === job.mode);
    if (!next) return;
    const fresh = defaultForm(next);
    const merged: FormState = { ...fresh, ...(job.settings || {}), prompt: job.prompt, modelPath: job.modelPath || fresh.modelPath, refs: job.refs || [], firstFrame: fresh.firstFrame, lastFrame: fresh.lastFrame, input: fresh.input, canvas: fresh.canvas, mask: fresh.mask };
    merged.windowing = { ...fresh.windowing, ...(job.settings?.windowing || {}) };
    merged.modelPath ||= preferredModel(catalog?.models ?? [], next.modelRole);
    merged.textEncoderPath ||= preferredModel(catalog?.models ?? [], "text");
    setModeId(next.id); setCategory(next.category); setForm(merged); setView("studio"); setSelectedJobId(null); setSidebarOpen(false);
    pushToast("info", "Settings loaded into the studio", job.refs?.length ? "Your uploaded references were kept. Re-add them if this is a seeded preview record." : "Review references and press render when ready.");
  }

  function useRecipe(id: string) {
    const recipe = recipes.find((r) => r.id === id);
    if (!recipe) return;
    const next = modes.find((m) => m.id === recipe.mode);
    if (!next) return;
    const fresh = defaultForm(next);
    const merged: FormState = { ...fresh, ...(recipe.patch || {}), prompt: recipe.prompt, vramBudget: form.vramBudget, ramBudget: (recipe.patch?.ramBudget ?? fresh.ramBudget), memoryPreset: recipe.patch?.memoryPreset ?? form.memoryPreset };
    if (recipe.patch?.windowing) merged.windowing = { ...fresh.windowing, ...recipe.patch.windowing };
    merged.modelPath = preferredModel(catalog?.models ?? [], next.modelRole);
    merged.textEncoderPath = preferredModel(catalog?.models ?? [], "text");
    setModeId(next.id); setCategory(next.category); setForm(merged); setView("studio"); setSelectedJobId(null);
    pushToast("success", "Recipe loaded", `${next.label} · now add your own references or render the demo brief.`);
  }

  async function cancelJob(job: Job) {
    try { const updated = await api.cancelJob(job.id); addOrUpdateJob({ ...job, ...updated }); pushToast("info", "Stopping the render", "Tela is cleaning up its partial output."); }
    catch (error) { pushToast("error", "Could not stop the run", error instanceof Error ? error.message : undefined); }
  }
  async function parkWarm() {
    try {
      const next = await api.parkWarm(); setWarm(next);
      pushToast("success", "GPU memory parked", "The warm Tela process stays alive. Its next Ideogram render restores the parked DiT from host memory; the text encoder remains demand-loaded.");
    } catch (error) { pushToast("error", "Could not park warm VRAM", error instanceof Error ? error.message : undefined); }
  }
  async function stopWarm() {
    try {
      const next = await api.stopWarm(); setWarm(next);
      pushToast("info", "Warm engine stopped", "Its GPU process was released. A new Ideogram render will start a fresh warm engine.");
    } catch (error) { pushToast("error", "Could not stop the warm engine", error instanceof Error ? error.message : undefined); }
  }
  async function lockStudio() {
    try { await api.logout(); } catch { /* cookie may already be expired */ }
    window.location.replace("/auth");
  }
  async function deleteJob(job: Job) {
    try { await api.removeJob(job.id); setJobs((prev) => prev.filter((j) => j.id !== job.id)); if (selectedJobId === job.id) setSelectedJobId(null); pushToast("info", "Removed from library"); }
    catch (error) { pushToast("error", "Could not remove this artifact", error instanceof Error ? error.message : undefined); }
  }
  function openLogs(job?: Job) { if (job) setLogJobId(job.id); setLogsOpen(true); }

  async function refreshLibrary() {
    setLibraryLoading(true);
    try { setLibrary(await api.library()); }
    catch (error) { pushToast("error", "Could not read the Tela media folders", error instanceof Error ? error.message : undefined); }
    finally { setLibraryLoading(false); }
  }
  function openLibrary(target: string) { setGalleryTarget(target); void refreshLibrary(); }
  function pickFromLibrary(asset: Asset) {
    const target = galleryTarget;
    if (!target) return;
    if (target === "refs") {
      setForm((prev) => {
        if (prev.refs.length >= (mode.refsMax ?? 4)) { pushToast("info", "Reference tray is full", `Remove a reference first — this mode accepts ${mode.refsMax ?? 4}.`); return prev; }
        return { ...prev, refs: [...prev.refs, { ...asset, id: `${asset.id}-${Date.now()}` }] };
      });
    } else {
      setForm((prev) => ({ ...prev, [target]: asset }));
    }
    setGalleryTarget(null);
  }

  function onNewKey(event: KeyboardEvent) {
    const target = event.target as HTMLElement | null;
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    if (event.key.toLowerCase() === "n" && !event.metaKey && !event.ctrlKey && !event.altKey) { event.preventDefault(); newGeneration(); }
  }
  useEffect(() => { window.addEventListener("keydown", onNewKey); return () => window.removeEventListener("keydown", onNewKey); });

  const contextLabel = view === "studio" ? mode.family : view === "library" ? "Archive / local artifacts" : "Field notes / recipes";

  return (
    <div className="app-shell">
      <Topbar health={health} contextLabel={contextLabel} onMenu={() => setSidebarOpen(true)} onConnect={() => setConnectOpen(true)} onLogs={() => openLogs()} onInspector={() => setInspectorOpen((v) => !v)} authEnabled={health?.authEnabled} onLogout={lockStudio} />
      <div className="app-body">
        <div className={`sidebar-shell ${sidebarOpen ? "open" : ""}`}><Sidebar view={view} jobs={jobs} telemetry={telemetry} history={history} health={health} warm={warm} activeJobId={selectedJobId} onView={(next) => { setView(next); setSidebarOpen(false); }} onNew={newGeneration} onSelectJob={selectJob} onOpenConnect={() => setConnectOpen(true)} onParkWarm={parkWarm} onStopWarm={stopWarm} /></div>
        {sidebarOpen && <button type="button" className="drawer-scrim" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
        <main className={`main-content view-${view}`}>
          {view === "studio" && (
            <div className="studio-column">
              <ModePicker modes={modes} category={category} modeId={modeId} onCategory={selectCategory} onMode={selectMode} />
              <Stage job={selectedJob} mode={selectedJob ? modes.find((m) => m.id === selectedJob.mode) ?? mode : mode} now={now} telemetry={telemetry} onReuse={reuseJob} onLogs={openLogs} onCancel={cancelJob} onDelete={deleteJob} />
              <Composer mode={mode} form={form} setForm={setForm} health={health} busy={busy} submitting={submitting} onSubmit={submit} onToast={pushToast} onOpenLibrary={openLibrary} />
              <footer className="studio-footer"><span><b>CompacTela</b> is an independent, local-first interface for <a href="https://github.com/sfumato-ai/tela" target="_blank" rel="noreferrer">sfumato-ai/tela</a>.</span><span>YOUR PROMPTS, FRAMES &amp; WEIGHTS STAY ON THIS MACHINE.</span></footer>
            </div>
          )}
          {view === "library" && <LibraryView jobs={jobs} modes={modes} onOpen={selectJob} onReuse={reuseJob} onDelete={deleteJob} onNew={newGeneration} />}
          {view === "recipes" && <RecipesView modes={modes} onUse={useRecipe} />}
        </main>
        {view === "studio" && <>
          {inspectorOpen && <button type="button" className="inspector-scrim" aria-label="Close parameters" onClick={() => setInspectorOpen(false)} />}
          <Inspector mode={mode} form={form} setForm={setForm} catalog={catalog} health={health} open={inspectorOpen} onClose={() => setInspectorOpen(false)} onReset={() => { const fresh = defaultForm(mode); fresh.vramBudget = form.vramBudget; fresh.ramBudget = form.ramBudget; fresh.memoryPreset = form.memoryPreset; fresh.modelPath = preferredModel(catalog?.models ?? [], mode.modelRole); fresh.textEncoderPath = preferredModel(catalog?.models ?? [], "text"); setForm(fresh); pushToast("info", "Parameters reset", "Memory choices were kept."); }} onRefreshModels={refreshModels} />
        </>}
      </div>
      <ConnectModal open={connectOpen} health={health} catalog={catalog} warm={warm} onClose={() => setConnectOpen(false)} onSaved={(h, c, w) => { setHealth(h); setCatalog(c); if (w) setWarm(w); setForm((prev) => ({ ...prev, modelPath: preferredModel(c.models, mode.modelRole), textEncoderPath: preferredModel(c.models, "text") })); pushToast(h.connected ? "success" : "info", h.connected ? "Tela linked" : "Settings saved — engine still offline", h.connected ? h.version : h.detail); }} />
      <GalleryModal open={galleryTarget !== null} target={galleryTarget} library={library} loading={libraryLoading} onClose={() => setGalleryTarget(null)} onRefresh={() => void refreshLibrary()} onPick={pickFromLibrary} />
      <LogDrawer open={logsOpen} job={logJob} now={now} onClose={() => setLogsOpen(false)} />
      <div className="toast-stack" aria-live="polite">{toasts.map((toast) => <div key={toast.id} className={`toast ${toast.tone}`}><span className="toast-icon"><Icon name={toast.tone === "error" ? "TriangleAlert" : toast.tone === "success" ? "Check" : "Info"} size={16} /></span><div><b>{toast.title}</b>{toast.detail && <p>{toast.detail}</p>}</div><button type="button" onClick={() => setToasts((l) => l.filter((t) => t.id !== toast.id))} aria-label="Dismiss notification"><Icon name="X" size={13} /></button></div>)}</div>
    </div>
  );
}
