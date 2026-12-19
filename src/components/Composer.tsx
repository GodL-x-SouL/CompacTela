import { useRef, useState } from "react";
import type { Dispatch, DragEvent, KeyboardEvent, SetStateAction } from "react";
import { api } from "../lib/api";
import { formatBytes } from "../lib/format";
import { framesToSeconds, promptIdeas } from "../data/studio";
import type { Asset, FormState, Health, ModeDefinition } from "../types";
import { Icon } from "./Icon";

interface Props {
  mode: ModeDefinition;
  form: FormState;
  setForm: Dispatch<SetStateAction<FormState>>;
  health: Health | null;
  busy: boolean;
  submitting: boolean;
  onSubmit: () => void;
  onToast: (tone: "info" | "success" | "error", title: string, detail?: string) => void;
  onOpenLibrary: (target: string) => void;
}

type AssetKey = "firstFrame" | "lastFrame" | "input" | "canvas" | "mask";

function assetKindFromMode(key: AssetKey): string {
  if (["firstFrame", "lastFrame", "canvas", "mask"].includes(key)) return "image/*";
  if (key === "input") return "image/*,video/*";
  return "image/*,video/*";
}

export function Composer({ mode, form, setForm, health, busy, submitting, onSubmit, onToast, onOpenLibrary }: Props) {
  const [uploading, setUploading] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});

  async function uploadFiles(files: File[], target: string) {
    if (!files.length) return;
    setUploading(target);
    setUploadProgress(0);
    try {
      const assets: Asset[] = [];
      for (const file of files) {
        const asset = await api.upload(file);
        assets.push(asset);
      }
      if (target === "refs") {
        setForm((prev) => {
          const room = Math.max(0, (mode.refsMax ?? 4) - prev.refs.length);
          if (assets.length > room) onToast("info", `Reference tray filled at ${mode.refsMax}`, "Extra files were skipped.");
          return { ...prev, refs: [...prev.refs, ...assets.slice(0, room)] };
        });
      } else {
        const key = target as AssetKey;
        const wantedKind = ["canvas", "mask", "firstFrame", "lastFrame"].includes(key) ? "image" : null;
        const accepted = assets.find((a) => !wantedKind || a.kind === wantedKind);
        if (!accepted) {
          onToast("error", "That file type won’t fit here", wantedKind === "image" ? "Choose a PNG, JPEG or WebP image." : "Choose an image or video.");
        } else {
          setForm((prev) => ({ ...prev, [key]: accepted }));
          if (key === "canvas" || key === "firstFrame") {
            // Canvas-ratio hints stay untouched until the user edits Output; no hidden resize is applied.
          }
        }
      }
    } catch (error) {
      onToast("error", "Upload didn’t land", error instanceof Error ? error.message : "Try again.");
    } finally {
      setUploading(null);
      setUploadProgress(0);
    }
  }

  function openPicker(key: string) { inputs.current[key]?.click(); }
  function onDrop(event: DragEvent, target: string) {
    event.preventDefault(); setDragOver(null);
    uploadFiles(Array.from(event.dataTransfer.files), target);
  }
  function handlePromptKeys(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); onSubmit(); }
  }
  const refsMax = mode.refsMax ?? 4;
  const needsInput = mode.id === "i2v" || mode.id === "fl2va" || mode.id === "extend" || mode.id === "upscale" || mode.id === "ideogram_inpaint";
  const isEditRefs = mode.id === "ref2va" || mode.id === "h3_edit" || mode.id === "ideogram_edit";
  const ideaCategory = mode.category;
  const countdown = mode.output === "video" ? `${form.frames} frames` : "single frame";

  return (
    <section className="composer-panel" aria-label="Prompt and references">
      <div className="composer-head">
        <div><span className="eyebrow"><span /> THE BRIEF</span><h2>{mode.id === "upscale" ? "Source frame" : isEditRefs ? "References & direction" : needsInput ? "Plate & direction" : "Describe the frame"}</h2></div>
        <div className="composer-head-meta"><span>{form.width}×{form.height}</span><i>·</i><span>{countdown}</span>{mode.output === "video" && <><i>·</i><span>{framesToSeconds(form.frames).toFixed(1)} s</span></>}</div>
      </div>

      {isEditRefs && (
        <div className="reference-block">
          <div className="field-heading"><span>REFERENCE TRAY</span><small>{form.refs.length} / {refsMax} · &lt;Picture n&gt; follows slot order</small><button type="button" className="library-inline" onClick={() => onOpenLibrary("refs")}><Icon name="FolderOpen" size={13} /> Choose from Tela library</button></div>
          <div className="reference-grid">
            {Array.from({ length: refsMax }).map((_, index) => {
              const asset = form.refs[index];
              const key = `slot-${index}`;
              if (asset) {
                return (
                  <div key={asset.id} className={`reference-tile filled ${uploading === "refs" ? "dimmed" : ""}`}>
                    {asset.kind === "image" ? <img src={asset.url} alt={asset.name} /> : <div className="video-ref"><Icon name="Film" size={28} /><span>VIDEO REF</span></div>}
                    <span className="ref-index"><PictureLabel n={index + 1} /></span>
                    <button type="button" className="ref-remove" aria-label={`Remove ${asset.name}`} onClick={() => setForm(prev => ({ ...prev, refs: prev.refs.filter((_, i) => i !== index) }))}><Icon name="X" size={13} /></button>
                    <span className="ref-name">{asset.name}</span>
                  </div>
                );
              }
              return (
                <button key={key} type="button" className={`reference-tile empty ${dragOver === "refs" ? "dragover" : ""} ${uploading === "refs" ? "loading" : ""}`}
                  onClick={() => openPicker("refs")} onDragOver={(e) => { e.preventDefault(); setDragOver("refs"); }} onDragLeave={() => setDragOver(null)} onDrop={(e) => onDrop(e, "refs")}>
                  {uploading === "refs" && index === form.refs.length ? <><Icon name="LoaderCircle" size={20} className="spin" /><span>UPLOADING {uploadProgress}%</span></> : <><span className="ref-plus"><Icon name="Plus" size={18} /></span><b>{mode.id === "ref2va" ? `Picture ${index + 1}` : index === 0 ? "Primary image" : `Reference ${index + 1}`}</b><small>{mode.id === "ref2va" ? ["Subject", "Subject / wardrobe", "Wardrobe / prop", "Place / mood"][index] : mode.id === "h3_edit" ? ["Canvas / subject", "Person or object", "Wardrobe / prop", "Scene / light"][index] : ["Canvas", "Style reference", "Palette / mood", "Extra"][index]}</small></>}
                </button>
              );
            })}
          </div>
          <input ref={(el) => { inputs.current.refs = el; }} className="sr-only" type="file" accept="image/*" multiple onChange={(e) => { uploadFiles(Array.from(e.target.files || []), "refs"); e.target.value = ""; }} />
        </div>
      )}

      {needsInput && (
        <div className={`plate-grid ${mode.id === "ideogram_inpaint" ? "two" : mode.id === "fl2va" ? "two" : "one"}`}>
          {(mode.id === "i2v" || mode.id === "fl2va") && (
          <SinglePlate label={mode.id === "fl2va" ? "Opening frame" : "First frame"} hint="The moment before motion" asset={form.firstFrame} accept="image/*" uploading={uploading === "firstFrame"} drag={dragOver === "firstFrame"} onLibrary={() => onOpenLibrary("firstFrame")}
              onPick={() => openPicker("firstFrame")} onClear={() => setForm(p => ({ ...p, firstFrame: null }))} onDrop={(e) => onDrop(e, "firstFrame")} onDrag={() => setDragOver("firstFrame")} onLeave={() => setDragOver(null)} />
          )}
          {mode.id === "fl2va" && (
            <SinglePlate label="Closing frame" hint="Where the journey lands" asset={form.lastFrame} accept="image/*" uploading={uploading === "lastFrame"} drag={dragOver === "lastFrame"} onLibrary={() => onOpenLibrary("lastFrame")}
              onPick={() => openPicker("lastFrame")} onClear={() => setForm(p => ({ ...p, lastFrame: null }))} onDrop={(e) => onDrop(e, "lastFrame")} onDrag={() => setDragOver("lastFrame")} onLeave={() => setDragOver(null)} />
          )}
          {(mode.id === "extend" || mode.id === "upscale") && (
            <SinglePlate label={mode.id === "extend" ? "Source clip" : "Source image or clip"} hint={mode.id === "extend" ? "MP4 / MOV · H3 can inherit its tail" : "PNG, JPEG, WebP, MP4 or MOV"} asset={form.input} accept={assetKindFromMode("input")} wide uploading={uploading === "input"} drag={dragOver === "input"} onLibrary={() => onOpenLibrary("input")}
              onPick={() => openPicker("input")} onClear={() => setForm(p => ({ ...p, input: null }))} onDrop={(e) => onDrop(e, "input")} onDrag={() => setDragOver("input")} onLeave={() => setDragOver(null)} />
          )}
          {mode.id === "ideogram_inpaint" && (
            <>
              <SinglePlate label="Canvas" hint="The original image to preserve" asset={form.canvas} accept="image/*" uploading={uploading === "canvas"} drag={dragOver === "canvas"} onPick={() => openPicker("canvas")} onClear={() => setForm(p => ({ ...p, canvas: null }))} onDrop={(e) => onDrop(e, "canvas")} onDrag={() => setDragOver("canvas")} onLeave={() => setDragOver(null)} onLibrary={() => onOpenLibrary("canvas")} />
              <SinglePlate label="Mask" hint="White = redraw · black = preserve" asset={form.mask} accept="image/*" uploading={uploading === "mask"} drag={dragOver === "mask"} onPick={() => openPicker("mask")} onClear={() => setForm(p => ({ ...p, mask: null }))} onDrop={(e) => onDrop(e, "mask")} onDrag={() => setDragOver("mask")} onLeave={() => setDragOver(null)} onLibrary={() => onOpenLibrary("mask")} />
            </>
          )}
          {(["firstFrame", "lastFrame", "input", "canvas", "mask"] as AssetKey[]).map((key) => <input key={key} ref={(el) => { inputs.current[key] = el; }} className="sr-only" type="file" accept={assetKindFromMode(key)} onChange={(e) => { uploadFiles(Array.from(e.target.files || []), key); e.target.value = ""; }} />)}
        </div>
      )}

      {mode.id !== "upscale" && (
        <div className="prompt-block">
          <div className="prompt-label"><label htmlFor="prompt">PROMPT</label><span>PLAIN LANGUAGE · <b>&lt;Picture n&gt;</b> BINDS A REFERENCE</span></div>
          <textarea id="prompt" value={form.prompt} onChange={(e) => setForm(prev => ({ ...prev, prompt: e.target.value }))} onKeyDown={handlePromptKeys} placeholder={mode.placeholder} spellCheck rows={mode.id === "ref2va" ? 4 : 3} />
          <div className="prompt-foot">
            <div className="idea-chips">{promptIdeas[ideaCategory].slice(0, 3).map((idea) => <button key={idea} type="button" onClick={() => setForm(prev => ({ ...prev, prompt: idea }))}>{idea}</button>)}</div>
            <span className="char-count">{form.prompt.trim().length} chars</span>
          </div>
        </div>
      )}

      {mode.id === "upscale" && (
        <div className="prompt-block upscale-note"><div className="field-heading"><span>NO PROMPT REQUIRED</span><small>Upscalers restore and enlarge existing pixels. Tela preserves the original frame rate and audio.</small></div></div>
      )}

      <div className="composer-foot">
        <div className="composer-hint">
          {!health?.connected ? <><Icon name="Info" size={14} /><span>Tela is offline. <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("compac:open-connect"))}>Connect the engine</button> to render for real.</span></> : busy ? <em>Another frame is on the GPU — new work joins the queue.</em> : null}
        </div>
        <button type="button" className="render-button" disabled={submitting || uploading !== null} onClick={onSubmit}>
          {submitting ? <Icon name="LoaderCircle" size={17} className="spin" /> : <Icon name={mode.category === "video" ? "Clapperboard" : mode.category === "image" ? "Aperture" : "Maximize2"} size={17} />}
          <span>{submitting ? "Sending to Tela…" : busy ? "Queue another" : mode.output === "video" ? "Render motion" : mode.output === "image" ? "Render still" : "Start upscale"}</span>
          <Icon name="ArrowUpRight" size={16} />
        </button>
      </div>
    </section>
  );
}

function PictureLabel({ n }: { n: number }) { return <>PICTURE {n}</>; }

interface PlateProps {
  label: string; hint: string; asset: Asset | null; accept: string; wide?: boolean; uploading: boolean; drag: boolean;
  onPick: () => void; onClear: () => void; onDrop: (event: DragEvent) => void; onDrag: () => void; onLeave: () => void; onLibrary: () => void;
}

function SinglePlate({ label, hint, asset, accept, wide, uploading, drag, onPick, onClear, onDrop, onDrag, onLeave, onLibrary }: PlateProps) {
  return (
    <div className={`single-plate-wrap ${wide ? "wide" : ""}`}>
      <div className="field-heading"><span>{label.toUpperCase()}</span><small>{hint}</small><button type="button" className="library-inline compact" onClick={onLibrary}><Icon name="FolderOpen" size={12} /> Tela library</button></div>
      {asset ? (
        <div className={`single-plate filled ${wide ? "wide" : ""}`}>
          {asset.kind === "image" ? <img src={asset.url} alt={asset.name} /> : <><video src={asset.url} muted playsInline /><span className="video-file-badge"><Icon name="Film" size={15} /> {asset.kind.toUpperCase()}</span></>}
          <div className="asset-caption"><b>{asset.name}</b><span>{formatBytes(asset.size)}</span></div>
          <button type="button" className="asset-remove" onClick={onClear} aria-label={`Remove ${label}`}><Icon name="X" size={14} /></button>
        </div>
      ) : (
        <button type="button" className={`single-plate empty ${drag ? "dragover" : ""} ${wide ? "wide" : ""}`} onClick={onPick} onDragOver={(e) => { e.preventDefault(); onDrag(); }} onDragLeave={onLeave} onDrop={onDrop}>
          {uploading ? <><Icon name="LoaderCircle" size={22} className="spin" /><b>Uploading…</b></> : <><span className="upload-icon"><Icon name="Upload" size={18} /></span><b>{wide ? "Drop a file or browse" : "Choose an image"}</b><small>{hint}</small></>}
        </button>
      )}
    </div>
  );
}
