import { useEffect, useMemo, useState } from "react";
import { formatBytes } from "../lib/format";
import type { Asset, MediaLibrary } from "../types";
import { Icon } from "./Icon";

interface Props {
  open: boolean;
  target: string | null;
  library: MediaLibrary | null;
  loading: boolean;
  onClose: () => void;
  onRefresh: () => void;
  onPick: (asset: Asset) => void;
}

const titles: Record<string, { title: string; hint: string }> = {
  refs: { title: "Choose a reference", hint: "Existing Tela inputs and earlier outputs can be added to any open reference slot." },
  firstFrame: { title: "Choose the opening frame", hint: "Only still images can pin a keyframe." },
  lastFrame: { title: "Choose the closing frame", hint: "Only still images can pin a keyframe." },
  canvas: { title: "Choose a canvas", hint: "Pick an existing still for masking or inpainting." },
  mask: { title: "Choose a mask", hint: "Mask images use white for redraw and black for preserve." },
  input: { title: "Choose media from Tela", hint: "Pick an existing still or clip to continue or upscale." }
};

export function GalleryModal({ open, target, library, loading, onClose, onRefresh, onPick }: Props) {
  const [folder, setFolder] = useState<"input" | "output">("input");
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (!open) return;
    setFolder("input"); setQuery("");
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open || !target) return null;
  const meta = titles[target] ?? { title: "Choose from Tela library", hint: "Existing files stay where they are — Tela reads them in place." };
  const onlyImages = ["firstFrame", "lastFrame", "canvas", "mask"].includes(target);
  const group = library?.[folder];
  const items = (group?.items ?? []).filter((item) => (!onlyImages || item.kind === "image") && item.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="modal-backdrop gallery-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="gallery-modal" role="dialog" aria-modal="true" aria-label="Tela media library">
        <div className="modal-top">
          <div><span className="eyebrow accent"><span /> TELA MEDIA LIBRARY</span><h2>{meta.title}</h2><p>{meta.hint}</p></div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close media library"><Icon name="X" size={17} /></button>
        </div>
        <div className="gallery-tools">
          <div className="segmented gallery-tabs">
            <button type="button" className={folder === "input" ? "active" : ""} onClick={() => setFolder("input")}><Icon name="FolderOpen" size={13} /> Inputs <span>{library?.input.items.length ?? 0}</span></button>
            <button type="button" className={folder === "output" ? "active" : ""} onClick={() => setFolder("output")}><Icon name="Images" size={13} /> Outputs <span>{library?.output.items.length ?? 0}</span></button>
          </div>
          <div className="gallery-search"><Icon name="Search" size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Filter ${folder} files…`} aria-label="Filter library files" />{query && <button type="button" onClick={() => setQuery("")} aria-label="Clear filter"><Icon name="X" size={12} /></button>}</div>
          <button type="button" className="gallery-refresh" onClick={onRefresh} disabled={loading} title="Rescan configured folders"><Icon name="RefreshCw" size={14} className={loading ? "spin" : ""} /><span>Rescan</span></button>
        </div>
        <div className="gallery-path"><span className={`signal-dot ${group?.exists ? "on" : ""}`} /><code>{group?.path || (folder === "input" ? "Tela input directory is not configured" : "Tela output directory is not configured")}</code>{group && <small>{group.exists ? `${items.length} selectable${onlyImages ? " images" : " files"}` : "folder not found"}</small>}</div>
        <div className="gallery-content">
          {loading && <div className="gallery-empty"><Icon name="LoaderCircle" size={25} className="spin" /><h3>Reading {folder} folder…</h3></div>}
          {!loading && items.length === 0 && (
            <div className="gallery-empty"><span className="empty-glyph small"><Icon name="FolderOpen" size={25} strokeWidth={1.2} /></span><h3>{group?.exists ? "No matching files here yet." : "That folder isn’t available on this machine."}</h3><p>{group?.exists ? "Drop images or clips into the folder, then press Rescan. Only PNG, JPEG, WebP, GIF, MP4, MOV and WebM are listed." : "Open Connect and point the input or output library at the folder Tela actually uses. On Colab this is often /content/tela/input and /content/tela/output."}</p><button type="button" className="secondary-button" onClick={() => window.dispatchEvent(new CustomEvent("compac:open-connect"))}><Icon name="Settings2" size={13} /> Configure folders</button></div>
          )}
          {!loading && items.length > 0 && (
            <div className="gallery-grid">
              {items.map((item) => (
                <button key={item.id} type="button" className="gallery-item" onClick={() => onPick(item)} title={`Use ${item.name}`}>
                  <span className="gallery-thumb">{item.kind === "image" ? <img src={item.url} alt="" loading="lazy" /> : <video src={item.url} muted playsInline preload="metadata" />}<span className="gallery-kind"><Icon name={item.kind === "video" ? "Film" : "ImageIcon"} size={11} />{item.kind}</span><span className="gallery-pick"><Icon name="Check" size={13} /> SELECT</span></span>
                  <span className="gallery-meta"><b>{item.name}</b><small>{formatBytes(item.size)} · {item.relativePath !== item.name ? item.relativePath : folder}</small></span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="gallery-foot"><span><Icon name="Info" size={13} /> Files are referenced in place, never copied. Outputs refresh from Tela’s output directory.</span>{library?.demo && <em>PREVIEW FIXTURE · SAMPLE FILES</em>}</div>
      </div>
    </div>
  );
}
