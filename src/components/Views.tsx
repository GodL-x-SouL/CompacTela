import { useState } from "react";
import { recipes } from "../data/studio";
import { formatClock, formatSeconds, maskPrompt, timeAgo } from "../lib/format";
import type { Job, ModeDefinition } from "../types";
import { Icon } from "./Icon";

interface LibraryProps {
  jobs: Job[];
  modes: ModeDefinition[];
  onOpen: (job: Job) => void;
  onReuse: (job: Job) => void;
  onDelete: (job: Job) => void;
  onNew: () => void;
}

export function LibraryView({ jobs, modes, onOpen, onReuse, onDelete, onNew }: LibraryProps) {
  const [filter, setFilter] = useState<"all" | "completed" | "active" | "failed">("all");
  const shown = jobs.filter((j) => filter === "all" ? true : filter === "active" ? ["running", "queued"].includes(j.status) : filter === "failed" ? ["failed", "cancelled"].includes(j.status) : j.status === "completed");
  const counts = { all: jobs.length, completed: jobs.filter(j => j.status === "completed").length, active: jobs.filter(j => ["running", "queued"].includes(j.status)).length, failed: jobs.filter(j => ["failed", "cancelled"].includes(j.status)).length };
  return (
    <div className="page-view library-view">
      <div className="page-heading">
        <div><span className="eyebrow accent"><span /> THE ARCHIVE</span><h1>Everything you’ve <em>made.</em></h1><p>Finished frames, live renders and the settings that got you there. Every artifact stays on your machine.</p></div>
        <button type="button" className="primary-button compact" onClick={onNew}><Icon name="Plus" size={15} /> New generation</button>
      </div>
      <div className="library-toolbar"><div className="segmented wide">{(Object.keys(counts) as Array<keyof typeof counts>).map((key) => <button key={key} type="button" className={filter === key ? "active" : ""} onClick={() => setFilter(key)}>{key === "active" ? "In progress" : key}<span>{String(counts[key]).padStart(2, "0")}</span></button>)}</div><span className="library-count">{shown.length} {shown.length === 1 ? "artifact" : "artifacts"}</span></div>
      {shown.length === 0 ? (
        <div className="empty-library"><div className="empty-glyph"><Icon name="Aperture" size={35} strokeWidth={1} /></div><h3>{filter === "all" ? "A quiet archive, for now." : `Nothing ${filter === "active" ? "in progress" : filter}.`}</h3><p>Your renders will collect here as soon as Tela starts working.</p><button type="button" className="secondary-button" onClick={onNew}><Icon name="Plus" size={14} /> Compose the first frame</button></div>
      ) : (
        <div className="library-grid">
          {shown.map((job) => {
            const mode = modes.find((m) => m.id === job.mode);
            const visual = job.output?.url;
            const isImage = job.output?.kind === "image" || job.demo || /\.(svg|jpe?g|png|webp)$/i.test(visual || "");
            return (
              <article key={job.id} className={`library-card status-${job.status} ${job.id === "preview-house-15s" ? "featured" : ""}`}>
                <button type="button" className="library-visual" onClick={() => onOpen(job)} aria-label={`Open ${job.title}`}>
                  {visual && isImage && <img src={visual} alt="" />}
                  {visual && !isImage && <video src={visual} muted loop playsInline preload="metadata" />}
                  {!visual && <div className={`library-placeholder art-${mode?.category || "image"}`}><Icon name={mode?.icon || "Aperture"} size={42} strokeWidth={0.9} /><span>{mode?.short}</span></div>}
                  <div className="library-visual-top"><span className={`status-badge ${job.status}`}>{job.status === "running" && <span className="pulse-dot" />}{job.status}</span><span className="mode-stamp">{mode?.short || job.mode.toUpperCase()}</span></div>
                  {job.demo && <span className="fixture-ribbon">PREVIEW FIXTURE</span>}
                  {job.status === "completed" && <span className="play-hint"><Icon name={job.output?.kind === "video" ? "Play" : "ArrowUpRight"} size={17} /></span>}
                </button>
                <div className="library-copy">
                  <h3>{job.title}</h3>
                  <p>{maskPrompt(job.prompt).slice(0, 115)}{job.prompt.length > 115 ? "…" : ""}</p>
                  <div className="library-meta"><span>{job.settings?.width ?? mode?.defaults.width}×{job.settings?.height ?? mode?.defaults.height}</span><i>·</i><span>{job.settings?.frames ? `${job.settings.frames} f` : "still"}</span><i>·</i><span>{job.metrics?.totalSeconds ? formatSeconds(job.metrics.totalSeconds) : job.status === "completed" ? formatClock(job.elapsedMs) : timeAgo(job.createdAt)}</span></div>
                  <div className="library-actions"><button type="button" className="text-action" onClick={() => onOpen(job)}><Icon name="MonitorPlay" size={13} /> Open run</button><button type="button" className="text-action" onClick={() => onReuse(job)}><Icon name="RotateCcw" size={12} /> Reuse</button><button type="button" className="text-action icon-only" onClick={() => onDelete(job)} aria-label="Remove artifact"><Icon name="Trash2" size={13} /></button></div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface RecipesProps {
  modes: ModeDefinition[];
  onUse: (recipeId: string) => void;
}

export function RecipesView({ modes, onUse }: RecipesProps) {
  const [filter, setFilter] = useState<"all" | "video" | "image">("all");
  const shown = recipes.filter((r) => filter === "all" || modes.find((m) => m.id === r.mode)?.category === filter);
  return (
    <div className="page-view recipes-view">
      <div className="page-heading">
        <div><span className="eyebrow accent"><span /> FIELD NOTES</span><h1>Starting points with <em>taste.</em></h1><p>Curated briefs and tuned settings from real T4 validation runs. Load one into the studio, swap your own references, then make it yours.</p></div>
        <div className="recipe-stamp"><span>VOL. 01</span><b>08</b><small>STUDIES</small></div>
      </div>
      <div className="library-toolbar"><div className="segmented wide">{(['all', 'video', 'image'] as const).map((v) => <button key={v} type="button" className={filter === v ? "active" : ""} onClick={() => setFilter(v)}>{v === "all" ? "All studies" : v === "video" ? "Motion" : "Stills"}<span>{v === "all" ? recipes.length : recipes.filter(r => modes.find(m => m.id === r.mode)?.category === v).length}</span></button>)}</div><span className="library-count">Prompts included</span></div>
      <div className="recipe-grid">
        {shown.map((recipe, i) => {
          const mode = modes.find((m) => m.id === recipe.mode);
          return (
            <article key={recipe.id} className={`recipe-card ${recipe.art}`}>
              <button type="button" className="recipe-art" onClick={() => onUse(recipe.id)} aria-label={`Use recipe ${recipe.title}`}>
                <div className="recipe-art-lines"><i /><i /><i /></div>
                <span className="recipe-number">{String(i + 1).padStart(2, "0")}</span>
                <span className="recipe-art-word">{recipe.id === "form" ? "FORM" : recipe.id === "boat" ? "drift" : recipe.id === "runway" ? "morph" : recipe.id === "relax" ? "keep" : recipe.id === "linen" ? "study" : recipe.id === "breathe" ? "inhale" : recipe.id === "vanish" ? "erase" : "arrive"}</span>
                <span className="recipe-badge"><Icon name={mode?.icon || "Sparkles"} size={13} />{recipe.badge}</span>
                <span className="recipe-arrow"><Icon name="ArrowUpRight" size={20} /></span>
              </button>
              <div className="recipe-copy"><span className="eyebrow">{recipe.kicker}</span><h2>{recipe.title}</h2><p>{recipe.note}</p><div className="recipe-foot"><span>{mode?.output === "video" ? "MOTION + AUDIO" : "STILL"}</span><button type="button" onClick={() => onUse(recipe.id)}>Use this brief <Icon name="ArrowUpRight" size={13} /></button></div></div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
