import { Icon } from "./Icon";
import { categoryMeta } from "../data/studio";
import type { Category, ModeDefinition } from "../types";

interface Props {
  modes: ModeDefinition[];
  category: Category;
  modeId: string;
  onCategory: (category: Category) => void;
  onMode: (id: string) => void;
}

export function ModePicker({ modes, category, modeId, onCategory, onMode }: Props) {
  const visible = modes.filter((m) => m.category === category);
  const cats: Category[] = ["video", "image", "tools"];
  return (
    <section className="mode-deck" aria-label="Generation mode">
      <div className="mode-deck-top">
        <div className="category-tabs" role="tablist">
          {cats.map((cat) => (
            <button key={cat} role="tab" aria-selected={cat === category} type="button" className={cat === category ? "active" : ""} onClick={() => onCategory(cat)}>
              <span className="cat-index">{categoryMeta[cat].index}</span>
              {categoryMeta[cat].label}
              <small>{String(modes.filter(m => m.category === cat).length).padStart(2, "0")}</small>
            </button>
          ))}
        </div>
        <span className="mode-hint">{categoryMeta[category].hint}</span>
      </div>
      <div className={`mode-grid mode-count-${visible.length}`}>
        {visible.map((mode) => (
          <button key={mode.id} type="button" className={`mode-card ${mode.id === modeId ? "active" : ""}`} onClick={() => onMode(mode.id)}>
            <span className="mode-icon"><Icon name={mode.icon} size={19} strokeWidth={1.45} /></span>
            <span className="mode-copy">
              <b>{mode.label}</b>
              <small>{mode.family.replace("MiniMax-H3 · ", "H3 · ").replace("MiniMax-H3-Image", "H3 Image").replace("Ideogram 4.6 dev", "Ideogram 4.6")}</small>
            </span>
            {mode.id === modeId && <span className="mode-active-mark"><span />ACTIVE</span>}
          </button>
        ))}
      </div>
    </section>
  );
}
