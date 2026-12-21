import type { Dispatch, ReactNode, SetStateAction } from "react";
import { Icon } from "./Icon";
import { SelectMenu } from "./SelectMenu";
import type { SelectOption } from "./SelectMenu";
import { formatDuration, memoryPresets, samplers, sizePresets, videoDurations } from "../data/studio";
import { formatBytes, precisionLabel } from "../lib/format";
import type { Catalog, FormState, Health, ModeDefinition } from "../types";

interface Props {
  mode: ModeDefinition;
  form: FormState;
  setForm: Dispatch<SetStateAction<FormState>>;
  catalog: Catalog | null;
  health: Health | null;
  open: boolean;
  onClose: () => void;
  onReset: () => void;
  onRefreshModels: () => void;
}

function Section({ index, title, note, children }: { index: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section className="inspector-section">
      <div className="inspector-section-head"><span className="index">{index}</span><h3>{title}</h3>{note && <small>{note}</small>}</div>
      {children}
    </section>
  );
}

function FieldLabel({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <div className="field"><span className="field-label">{label}{hint && <small>{hint}</small>}</span>{children}</div>;
}

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className={`toggle-row ${checked ? "on" : ""}`} onClick={() => onChange(!checked)}>
      <span className="toggle-box"><i /></span><span><b>{label}</b>{hint && <small>{hint}</small>}</span>
    </button>
  );
}

const samplerOptions: SelectOption[] = samplers.map((value) => ({ value, label: value }));
const loraModeOptions: SelectOption[] = [{ value: "branch", label: "Runtime branch" }, { value: "fold", label: "Fold at load" }];
const upscalerOptions: SelectOption[] = [
  { value: "relayvsr", label: "RelayVSR · 2×", hint: "Fastest · everyday motion" },
  { value: "relayvsr-x4", label: "RelayVSR · 4×", hint: "Large output from one pass" },
  { value: "seedvr2", label: "SeedVR2 · 3B", hint: "Balanced texture restoration" },
  { value: "seedvr2-7b", label: "SeedVR2 · 7B Sharp", hint: "Richest detail · heaviest" }
];
const windowBlendOptions: SelectOption[] = [
  { value: "warmup:4:5", label: "Warm-up 4:5" }, { value: "warmup:2:5", label: "Warm-up 2:5" },
  { value: "warmup", label: "Warm-up · auto" }, { value: "average", label: "MultiDiffusion average" },
  { value: "pin", label: "Sequential pin" }, { value: "auto", label: "Automatic" }
];
const ropeOptions: SelectOption[] = [
  { value: "local", label: "Local · resets per window" }, { value: "global", label: "Global · continuous clock" }
];
const ditOptions: SelectOption[] = [
  { value: "auto", label: "Auto", hint: "Read precision from the checkpoint" },
  { value: "int8", label: "INT8 · full fidelity", hint: "ConvRot tensorwise · recommended" },
  { value: "w4a8", label: "W4A8 · native Tela", hint: "Compact four-bit weights" },
  { value: "bf16", label: "BF16 · reference", hint: "Unquantized full precision" }
];
const textOptions: SelectOption[] = [
  { value: "auto", label: "Auto", hint: "Infer precision from the text encoder" },
  { value: "w4a8", label: "W4A8 · fastest", hint: "Recommended for T4 · lower RAM" },
  { value: "int8", label: "INT8 · full fidelity", hint: "ConvRot tensorwise text weights" },
  { value: "bf16", label: "BF16 · reference", hint: "Unquantized full precision" }
];
const vaeOptions: SelectOption[] = [
  { value: "int8", label: "INT8 · native", hint: "Fastest decode" },
  { value: "int8:bf16", label: "INT8 → BF16 blend", hint: "Mixed decode precision" },
  { value: "fp16", label: "FP16 · reference", hint: "Higher memory use" }
];
const qkvOptions: SelectOption[] = [
  { value: "auto", label: "Auto", hint: "Planner chooses from free memory" },
  { value: "off", label: "Off", hint: "Disable chunked QKV projection" },
  { value: "4096", label: "4096 rows", hint: "T4-validated chunk size" },
  { value: "2048", label: "2048 rows", hint: "Smaller working set" },
  { value: "1024", label: "1024 rows", hint: "Lowest peak memory" }
];

export function Inspector({ mode, form, setForm, catalog, health, open, onClose, onReset, onRefreshModels }: Props) {
  const patch = (value: Partial<FormState>) => setForm((prev) => ({ ...prev, ...value }));
  const isVideo = mode.output === "video";
  const isH3Video = isVideo;
  const isH3Image = mode.id === "h3_t2i" || mode.id === "h3_edit";
  const isH3 = isH3Video || isH3Image;
  const isIdeogram = mode.id.startsWith("ideogram");
  const models = catalog?.models ?? [];
  const checkpoints = models.filter((m) => m.roles.includes(mode.modelRole));
  const encoders = models.filter((m) => m.roles.includes("text"));
  const loras = models.filter((m) => m.roles.includes("lora"));
  const h3Loras = loras.filter((m) => m.roles.includes("h3_lora") || m.roles.includes("generic_lora") || m.roles.length === 1);
  const ideogramLoras = loras.filter((m) => m.roles.includes("ideogram_lora") || m.roles.includes("generic_lora") || m.roles.length === 1);
  const selectedModel = checkpoints.find((m) => m.path === form.modelPath);
  const sizes = sizePresets[isVideo ? "video" : "image"];
  const chosenPreset = memoryPresets.find((p) => p.id === form.memoryPreset);
  const checkpointOptions: SelectOption[] = checkpoints.length
    ? checkpoints.map((m) => ({ value: m.path, label: `${m.name} · ${precisionLabel(m.precision)}`, hint: formatBytes(m.size) }))
    : [{ value: "", label: "No compatible model found", hint: "Refresh or configure model root" }];
  const encoderOptions: SelectOption[] = [
    { value: "", label: "Auto · installed encoder", hint: "Let Tela select the best match" },
    ...encoders.map((m) => ({ value: m.path, label: `${m.name} · ${precisionLabel(m.precision)}`, hint: formatBytes(m.size) }))
  ];
  const loraOptions: SelectOption[] = [
    { value: "none", label: "None · baked or base checkpoint", hint: "Recommended for fused checkpoints" },
    ...h3Loras.map((m) => ({ value: m.path, label: m.name, hint: formatBytes(m.size) }))
  ];
  const ideogramLoraOptions: SelectOption[] = [
    { value: "none", label: "None · base checkpoint", hint: "No adapter applied" },
    ...ideogramLoras.map((m) => ({ value: m.path, label: m.name, hint: `${formatBytes(m.size)} · ${m.roles.includes("generic_lora") ? "detected LoRA" : "Ideogram 4.6"}` }))
  ];

  function chooseMemory(id: string) {
    const preset = memoryPresets.find((p) => p.id === id);
    if (!preset) return;
    patch({ memoryPreset: preset.id, autoBudget: preset.id === "auto", vramBudget: preset.vram || form.vramBudget, ramBudget: preset.ram || form.ramBudget });
  }
  function adjustVram(value: number) { patch({ vramBudget: value, autoBudget: false, memoryPreset: "custom" }); }
  function adjustRam(value: number) { patch({ ramBudget: value, autoBudget: false, memoryPreset: "custom" }); }
  const vramPct = Math.min(100, (form.vramBudget / 15) * 100);
  const ramPct = Math.min(100, (form.ramBudget / 12) * 100);
  const steps = Math.max(1, form.steps);

  return (
    <aside className={`inspector ${open ? "open" : ""}`} aria-label="Render parameters">
      <div className="inspector-head">
        <div><span className="eyebrow"><span /> RENDER SETUP</span><h2>Parameters</h2></div>
        <div className="inspector-head-actions"><button type="button" title="Reset to mode defaults" onClick={onReset}><Icon name="RotateCcw" size={15} /></button><button type="button" title="Close parameters" className="inspector-close" onClick={onClose}><Icon name="X" size={17} /></button></div>
      </div>
      <div className="inspector-scroll">
        <Section index="01" title="Model" note={catalog?.demo ? "fixture catalog" : health?.connected ? "auto-discovered" : "engine offline"}>
          {mode.id !== "upscale" ? <>
            <FieldLabel label={mode.modelRole === "ideogram" ? "Ideogram checkpoint" : mode.modelRole === "h3_image" ? "H3 Image checkpoint" : "Diffusion checkpoint"} hint={selectedModel ? formatBytes(selectedModel.size) : undefined}>
              <SelectMenu ariaLabel="Diffusion checkpoint" value={form.modelPath} options={checkpointOptions} onChange={(modelPath) => patch({ modelPath })} />
            </FieldLabel>
            {selectedModel && <div className="model-ticket"><span className={`precision precision-${selectedModel.precision}`}>{precisionLabel(selectedModel.precision)}</span><div><b>{selectedModel.name}</b><small>{selectedModel.directory || "models"}/{selectedModel.name}</small></div></div>}
            {isH3 && <>
              <FieldLabel label="Text encoder" hint="W4A8 is fastest on T4">
                <SelectMenu ariaLabel="Text encoder" value={form.textEncoderPath} options={encoderOptions} onChange={(textEncoderPath) => patch({ textEncoderPath })} />
              </FieldLabel>
              {isH3Video && <FieldLabel label="Styling adapter" hint="Optional">
                <SelectMenu ariaLabel="Styling adapter" value={form.loraPath} options={loraOptions} onChange={(loraPath) => patch({ loraPath })} />
              </FieldLabel>}
              {isH3Video && form.loraPath !== "none" && <div className="inline-fields two"><FieldLabel label="Strength"><input type="number" min={-10} max={10} step={0.05} value={form.loraStrength} onChange={(e) => patch({ loraStrength: Number(e.target.value) })} /></FieldLabel><FieldLabel label="Attachment"><SelectMenu ariaLabel="LoRA attachment" value={form.loraMode} options={loraModeOptions} onChange={(value) => patch({ loraMode: value as FormState["loraMode"] })} /></FieldLabel></div>}
              {isH3Image && <FieldLabel label="Image VAE"><SelectMenu ariaLabel="Image VAE" value={form.imageVaePath} options={[{ value: "", label: "Auto · Tela picks image VAE" }]} onChange={(imageVaePath) => patch({ imageVaePath })} /></FieldLabel>}
            </>}
            {isIdeogram && <>
              <FieldLabel label="LoRA adapter" hint="Optional · Ideogram 4.6">
                <SelectMenu ariaLabel="Ideogram LoRA adapter" value={form.loraPath} options={ideogramLoraOptions} onChange={(loraPath) => patch({ loraPath })} />
              </FieldLabel>
              {form.loraPath !== "none" && <>
                <div className="range-field lora-strength">
                  <div><span>LoRA strength</span><b>{form.loraStrength > 0 ? "+" : ""}{form.loraStrength.toFixed(2)}</b></div>
                  <input type="range" aria-label="Ideogram LoRA strength" min={-5} max={5} step={0.05} value={form.loraStrength} onChange={(e) => patch({ loraStrength: Number(e.target.value) })} />
                  <small>0.00 mutes the adapter · 1.00 applies its trained strength.</small>
                </div>
                <FieldLabel label="LoRA application" hint="Tela v0.5.25">
                  <div className="segmented lora-placement" role="group" aria-label="Ideogram LoRA application">
                    <button type="button" className={form.loraMode === "fold" ? "active" : ""} onClick={() => patch({ loraMode: "fold" })}>Fold at load</button>
                    <button type="button" className={form.loraMode === "branch" ? "active" : ""} onClick={() => patch({ loraMode: "branch" })}>Runtime branch</button>
                  </div>
                </FieldLabel>
                <p className="field-note small">Tela maps Ideogram adapters onto fused QKV, output, FFN and modulation weights. <b>Fold</b> merges them once at load; <b>branch</b> evaluates the adapter each step.</p>
              </>}
            </>}
          </> : <>
            <FieldLabel label="Restoration engine">
              <SelectMenu ariaLabel="Restoration engine" value={form.upscaler} options={upscalerOptions} onChange={(value) => patch({ upscaler: value as FormState["upscaler"] })} />
            </FieldLabel>
            <p className="field-note">Tela finds upscaler weights in its own model directory. Images return PNG; clips return MP4 with original audio and frame rate.</p>
          </>}
          <button type="button" className="text-action" onClick={onRefreshModels}><Icon name="RefreshCw" size={12} /> Refresh discovered models</button>
        </Section>

        {mode.id !== "upscale" && <>
          <Section index="02" title={isVideo ? "Motion & frame" : "Canvas"} note={isVideo ? "24 fps" : "PNG master"}>
            <div className="preset-grid cols-2">
              {sizes.map((s) => <button type="button" key={s.label} className={form.width === s.width && form.height === s.height ? "active" : ""} onClick={() => patch({ width: s.width, height: s.height })}><b>{s.label}</b><small>{s.note}</small></button>)}
            </div>
            <div className="inline-fields three"><FieldLabel label="Width"><input type="number" min={256} max={2048} step={32} value={form.width} onChange={(e) => patch({ width: Number(e.target.value) })} /></FieldLabel><span className="times">×</span><FieldLabel label="Height"><input type="number" min={256} max={2048} step={32} value={form.height} onChange={(e) => patch({ height: Number(e.target.value) })} /></FieldLabel></div>
            {isVideo && <>
              <div className="duration-head"><span className="field-label">DURATION <small>H3 grid · 17k + 5 frames</small></span><b>{formatDuration(form.frames)} <small>/ {form.frames} f</small></b></div>
              <div className="duration-grid">{videoDurations.map((d) => <button type="button" key={d.frames} className={form.frames === d.frames ? "active" : ""} onClick={() => patch({ frames: d.frames })}>{d.label}</button>)}</div>
              <div className="frame-slider-row"><span>Custom</span><input type="range" min={1} max={40} step={1} value={Math.max(1, videoDurations.findIndex(d => d.frames === form.frames) + 1)} onChange={(e) => { const idx = Number(e.target.value) - 1; const frames = idx < 0 ? 39 : idx >= videoDurations.length ? 651 : videoDurations[idx].frames; patch({ frames }); }} /><b>{form.frames} f</b></div>
            </>}
          </Section>

          <Section index="03" title="Sampling" note={isIdeogram ? "Ideogram 4.6" : "flow matching"}>
            <div className="inline-fields three"><FieldLabel label="Steps"><input type="number" min={1} max={100} value={form.steps} onChange={(e) => patch({ steps: Math.max(1, Number(e.target.value)) })} /></FieldLabel><FieldLabel label="CFG"><input type="number" min={0} max={30} step={0.1} value={form.cfg} onChange={(e) => patch({ cfg: Number(e.target.value) })} /></FieldLabel><FieldLabel label="Seed"><input type="number" min={0} max={4294967295} value={form.seed} onChange={(e) => patch({ seed: Math.max(0, Math.round(Number(e.target.value))) })} /></FieldLabel></div>
            <div className="inline-fields two">
              <FieldLabel label="Sampler"><SelectMenu ariaLabel="Sampler" value={form.sampler} options={samplerOptions} onChange={(sampler) => patch({ sampler })} /></FieldLabel>
              {isVideo && <div className="seed-action"><button type="button" onClick={() => patch({ seed: Math.floor(Math.random() * 4294967295) })}><Icon name="Sparkles" size={13} /> New seed</button></div>}
            </div>
            {isVideo && <div className="inline-fields two"><FieldLabel label="Video shift" hint="sigma"><input type="number" min={0.1} max={100} step={0.5} value={form.shiftVideo} onChange={(e) => patch({ shiftVideo: Number(e.target.value) })} /></FieldLabel><FieldLabel label="Audio shift" hint="sigma"><input type="number" min={0.1} max={100} step={0.5} value={form.shiftAudio} onChange={(e) => patch({ shiftAudio: Number(e.target.value) })} /></FieldLabel></div>}
            {isVideo && <Toggle checked={form.audioMode === "generate"} onChange={(v) => patch({ audioMode: v ? "generate" : "none" })} label="Native audio" hint="Joint video + stereo sound in one model pass" />}
            {mode.id === "ideogram_edit" && <Toggle checked={form.snapback} onChange={(v) => patch({ snapback: v })} label="Snapback lock" hint="Keep untouched background pixels exact" />}
            {mode.id === "ideogram_inpaint" && <>
              <div className="range-field"><div><span>Denoise strength</span><b>{form.denoise.toFixed(2)}</b></div><input type="range" min={0.05} max={1} step={0.05} value={form.denoise} onChange={(e) => patch({ denoise: Number(e.target.value) })} /><small>Lower values stay closer to the original canvas.</small></div>
              <div className="range-field"><div><span>Mask feather</span><b>{form.maskFeather} px</b></div><input type="range" min={0} max={64} step={1} value={form.maskFeather} onChange={(e) => patch({ maskFeather: Number(e.target.value) })} /></div>
              <Toggle checked={form.invertMask} onChange={(v) => patch({ invertMask: v })} label="Invert mask" hint="Redraw black areas instead of white" />
            </>}
            {isIdeogram && <FieldLabel label="Negative prompt" hint="leave empty for distilled models"><textarea className="negative-prompt" rows={2} value={form.negativePrompt} onChange={(e) => patch({ negativePrompt: e.target.value })} placeholder="Avoid: blur, warped lettering, extra fingers…" /></FieldLabel>}
          </Section>
        </>}

        <Section index={mode.id === "upscale" ? "02" : "04"} title="Memory" note={health?.demo ? "preview values" : "T4 tuned"}>
          <div className="memory-presets">{memoryPresets.map((p) => <button type="button" key={p.id} className={`${form.memoryPreset === p.id ? "active" : ""} tone-${p.tone}`} onClick={() => chooseMemory(p.id)}><span>{p.label}</span>{p.id === "t4-safe" && <em>SAFE</em>}{p.id === "t4-max" && <em>HOT</em>}<small>{p.id === "auto" ? "planner decides" : `${p.vram} GB VRAM · ${p.ram} GB RAM`}</small></button>)}</div>
          <div className={`budget-note ${form.memoryPreset === "t4-max" ? "warn" : ""}`}><Icon name={form.memoryPreset === "t4-max" ? "TriangleAlert" : "Info"} size={14} /><span>{chosenPreset?.note || "Custom allocation. Leave roughly 1.5 GB GPU and 1–2 GiB host memory unallocated for driver and decoder headroom."}</span></div>
          <div className={`budget-row ${form.autoBudget ? "disabled" : ""}`}>
            <div><span>VRAM CEILING</span><b>{form.autoBudget ? "AUTO" : `${form.vramBudget} GB`}</b></div>
            <div className="budget-bar"><i style={{ width: `${form.autoBudget ? 0 : vramPct}%` }} /><span className="budget-marker" style={{ left: `${(14 / 15) * 100}%` }} title="Validated T4 ceiling: 14 GB" /></div>
            <input type="range" min={3} max={15} step={0.5} value={form.vramBudget || 12} disabled={form.autoBudget} onChange={(e) => adjustVram(Number(e.target.value))} aria-label="VRAM budget in gigabytes" />
            <small>Physical T4: 15,360 MiB. Tested floor-to-ceiling allocation: <b>14 GB requested → 13,374 MiB usable plan</b>.</small>
          </div>
          <div className={`budget-row ram ${form.autoBudget ? "disabled" : ""}`}>
            <div><span>HOST RAM CEILING</span><b>{form.autoBudget ? "AUTO" : `${form.ramBudget} GB`}</b></div>
            <div className="budget-bar cool"><i style={{ width: `${form.autoBudget ? 0 : ramPct}%` }} /><span className="budget-marker" style={{ left: `${(8 / 12) * 100}%` }} title="Conservative 8 GB ceiling" /></div>
            <input type="range" min={5} max={11} step={0.5} value={form.ramBudget || 8} disabled={form.autoBudget} onChange={(e) => adjustRam(Number(e.target.value))} aria-label="Host RAM budget in gigabytes" />
            <small>{form.ramBudget >= 9 ? <><b className="warn-text">Aggressive.</b> The real 15 s run peaked at 10.48 GiB process RSS with 9 GB planned. Choose 8 GB if your runtime enforces exactly 10 GB usable.</> : <>Measured at 8 GB planned: 7.56 GiB RSS on 768p INT8. More host headroom; NVMe streams the remainder.</>}</small>
          </div>
        </Section>

        <details className="advanced-panel" open={isH3Video}>
          <summary><span><Icon name="Settings2" size={15} /> Engine tuning</span><small>{isH3Video ? "Spark · windows · cache" : "precision · codecs"}</small><Icon name="ChevronDown" size={14} /></summary>
          <div className="advanced-body">
            {isH3Video && <>
              <div className="tuning-group">
                <div className="tuning-title"><Icon name="Zap" size={14} /><span>Spark sparse attention</span><Toggle checked={form.spark} onChange={(v) => patch({ spark: v })} label="" /></div>
                {form.spark && <div className="tuning-grid"><div className="range-field"><div><span>Top-k budget</span><b>{Math.round(form.sparkTopk * 100)}%</b></div><input type="range" min={0.1} max={0.5} step={0.05} value={form.sparkTopk} onChange={(e) => patch({ sparkTopk: Number(e.target.value) })} /></div><div className="range-field"><div><span>Dense warm-up</span><b>{Math.ceil(steps * form.sparkWarmup)} of {steps} steps</b></div><input type="range" min={0} max={0.5} step={0.1} value={form.sparkWarmup} onChange={(e) => patch({ sparkWarmup: Number(e.target.value) })} /></div></div>}
                <small className="tuning-hint">Tela defaults: top-k 20%, two dense warm-up steps at six steps. Leave these untouched for maximum fidelity.</small>
              </div>
              <div className="tuning-group">
                <div className="tuning-title"><Icon name="Layers3" size={14} /><span>Long-clip windowing</span></div>
                <div className="segmented">{["auto", "off", "custom"].map((v) => <button type="button" key={v} className={form.windowing.mode === v ? "active" : ""} onClick={() => patch({ windowing: { ...form.windowing, mode: v as FormState["windowing"]["mode"] } })}>{v === "off" ? "Single pass" : v}</button>)}</div>
                {form.windowing.mode === "auto" && <p className="field-note small">Clips longer than 192 frames switch to <b>192-frame windows · overlap 22 · warm-up 4:5 · local RoPE · two windows at 15 s</b>. Shorter clips run single-pass.</p>}
                {form.windowing.mode === "custom" && <><div className="inline-fields two"><FieldLabel label="Window frames"><input type="number" min={39} max={651} step={1} value={form.windowing.frames} onChange={(e) => patch({ windowing: { ...form.windowing, frames: Number(e.target.value) } })} /></FieldLabel><FieldLabel label="Overlap frames"><input type="number" min={0} max={200} value={form.windowing.overlap} onChange={(e) => patch({ windowing: { ...form.windowing, overlap: Number(e.target.value) } })} /></FieldLabel></div><div className="inline-fields two"><FieldLabel label="Blend"><SelectMenu ariaLabel="Window blend" value={form.windowing.blend} options={windowBlendOptions} onChange={(blend) => patch({ windowing: { ...form.windowing, blend } })} /></FieldLabel><FieldLabel label="RoPE"><SelectMenu ariaLabel="Window RoPE" value={form.windowing.rope} options={ropeOptions} onChange={(rope) => patch({ windowing: { ...form.windowing, rope: rope as "local" | "global" } })} /></FieldLabel></div></>}
                {form.windowing.mode === "off" && form.frames > 192 && <p className="field-note small warn-text">Single-pass at {form.frames} frames may auto-window or exhaust GPU memory depending on budget.</p>}
              </div>
            </>}
            <div className="tuning-group">
              <div className="tuning-title"><Icon name="Gauge" size={14} /><span>{isH3 ? "Precision & runtime" : "Runtime"}</span></div>
              <div className="precision-grid">
                {isH3 && <FieldLabel label="DiT precision"><SelectMenu panelWidth={300} ariaLabel="DiT precision" value={form.ditQuant} options={ditOptions} onChange={(ditQuant) => patch({ ditQuant: ditQuant as FormState["ditQuant"] })} /></FieldLabel>}
                {isH3 && <FieldLabel label="Text precision"><SelectMenu panelWidth={300} ariaLabel="Text precision" value={form.textQuant} options={textOptions} onChange={(textQuant) => patch({ textQuant: textQuant as FormState["textQuant"] })} /></FieldLabel>}
                {isH3Video && <FieldLabel label="VAE decode"><SelectMenu panelWidth={300} ariaLabel="VAE decode precision" value={form.vaePrecision} options={vaeOptions} onChange={(vaePrecision) => patch({ vaePrecision: vaePrecision as FormState["vaePrecision"] })} /></FieldLabel>}
                {isH3Video && <FieldLabel label="QKV chunk"><SelectMenu panelWidth={300} ariaLabel="QKV chunk" value={form.qkvChunk} options={qkvOptions} onChange={(qkvChunk) => patch({ qkvChunk: qkvChunk as FormState["qkvChunk"] })} /></FieldLabel>}
              </div>
              <p className="field-note small">Leave precision and QKV chunk on auto. Tela selected <b>4096-row QKV, one head group and 23/50 resident blocks</b> for the 15-second INT8 run.</p>
            </div>
          </div>
        </details>
      </div>
      <div className="inspector-foot"><span className={`signal-dot ${health?.connected ? "on" : ""}`} /><span>{health?.connected ? health.demo ? "Preview planner · sample values" : "Tela binary reachable" : "No engine connected"}</span><i>{form.autoBudget ? "AUTO MEMORY" : `${form.vramBudget}G / ${form.ramBudget}G`}</i></div>
    </aside>
  );
}
