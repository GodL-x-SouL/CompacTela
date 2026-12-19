import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
}

interface Props {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  /** Optional minimum popup width for compact controls in a multi-column grid. */
  panelWidth?: number;
}

/**
 * A compact, fully keyboard-operable listbox themed like the rest of the
 * studio. The popup is portalled and fixed-positioned so scrolling rails and
 * overflow containers never clip it. No native <select> is rendered.
 */
export function SelectMenu({ value, options, onChange, ariaLabel, disabled, className = "", panelWidth }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState({ top: 0, left: 0, width: 0, maxHeight: 260 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));
  const selected = options[selectedIndex] ?? options[0];

  function measure() {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const estimated = Math.min(300, options.length * (options.some((option) => option.hint) ? 43 : 32) + 8);
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const placeAbove = below < Math.min(estimated, 150) && above > below;
    const desired = panelWidth ?? (options.some((option) => option.hint) ? 284 : 238);
    const width = Math.min(Math.max(rect.width, desired), window.innerWidth - 16);
    // Left-side controls open from their left edge; controls near the right
    // edge anchor the popup to the trigger's right edge. Grid columns therefore
    // produce equally wide, aligned panels instead of drifting or clamping.
    let left = rect.left + width > window.innerWidth - 8 ? rect.right - width : rect.left;
    left = Math.min(Math.max(8, left), Math.max(8, window.innerWidth - width - 8));
    setPosition({
      top: placeAbove ? Math.max(8, rect.top - Math.min(estimated, above) - 5) : rect.bottom + 5,
      left,
      width,
      maxHeight: Math.max(130, Math.min(300, placeAbove ? above - 5 : below - 5))
    });
  }

  useLayoutEffect(() => { if (open) measure(); }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onViewport = () => measure();
    document.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("resize", onViewport);
    window.addEventListener("scroll", onViewport, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("resize", onViewport);
      window.removeEventListener("scroll", onViewport, true);
    };
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function choose(index: number) {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    setOpen(false);
    triggerRef.current?.focus();
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (event.key === "Escape") { if (open) { event.preventDefault(); event.stopPropagation(); setOpen(false); } return; }
    if (!open && ["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
      event.preventDefault(); setActive(selectedIndex); setOpen(true); return;
    }
    if (!open) return;
    if (event.key === "ArrowDown") { event.preventDefault(); setActive((i) => (i + 1) % options.length); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive((i) => (i - 1 + options.length) % options.length); }
    else if (event.key === "Home") { event.preventDefault(); setActive(0); }
    else if (event.key === "End") { event.preventDefault(); setActive(options.length - 1); }
    else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); choose(active); }
    else if (event.key === "Tab") setOpen(false);
  }

  return (
    <>
      <button ref={triggerRef} type="button" disabled={disabled} className={`custom-select-trigger ${open ? "open" : ""} ${className}`} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined} aria-label={ariaLabel} onClick={() => { setActive(selectedIndex); setOpen((v) => !v); }} onKeyDown={onKeyDown}>
        <span className="custom-select-value">{selected?.label ?? "No options"}</span>
        <Icon name="ChevronDown" size={13} />
      </button>
      {open && createPortal(
        <div ref={panelRef} id={listId} role="listbox" aria-label={ariaLabel} className="custom-select-panel" style={{ top: position.top, left: position.left, width: position.width, maxHeight: position.maxHeight }}>
          {options.map((option, index) => (
            <button key={option.value} type="button" role="option" aria-selected={option.value === value} data-active={index === active ? "true" : undefined} className={`custom-select-option ${option.value === value ? "selected" : ""} ${index === active ? "active" : ""}`} onPointerEnter={() => setActive(index)} onClick={() => choose(index)}>
              <span className="option-check">{option.value === value && <Icon name="Check" size={12} />}</span>
              <span className="option-copy"><b>{option.label}</b>{option.hint && <small>{option.hint}</small>}</span>
            </button>
          ))}
        </div>, document.body)}
    </>
  );
}
