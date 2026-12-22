import { Icon } from "./Icon";
import type { Health } from "../types";

interface Props {
  health: Health | null;
  contextLabel: string;
  onMenu: () => void;
  onConnect: () => void;
  onLogs: () => void;
  onInspector: () => void;
  authEnabled?: boolean;
  onLogout?: () => void;
}

export function Topbar({ health, contextLabel, onMenu, onConnect, onLogs, onInspector, authEnabled, onLogout }: Props) {
  return (
    <header className="topbar">
      <div className="brand-wrap">
        <button className="mobile-menu" type="button" onClick={onMenu} aria-label="Open navigation"><Icon name="Menu" size={19} /></button>
        <a className="brand" href="#studio" aria-label="CompacTela home">
          <svg className="brand-mark" viewBox="0 0 34 34" aria-hidden="true">
            <rect x="1" y="1" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <path d="M8 24V10h13M8 17h10M11 24h15V10" fill="none" stroke="currentColor" strokeWidth="1.7" />
            <rect x="22" y="7" width="7" height="7" fill="var(--accent)" />
          </svg>
          <span className="brand-word"><b>compac</b><em>tela</em></span>
        </a>
      </div>
      <div className="topbar-context">
        <span className="local-chip"><span className={`signal-dot ${health?.connected ? "on" : ""}`} />LOCAL ENGINE</span>
        <span className="context-divider">/</span>
        <span className="context-model">{contextLabel}</span>
        {health?.demo && <span className="preview-chip">PREVIEW FIXTURE</span>}
      </div>
      <div className="topbar-actions">
        <button className="top-action primary-ghost" type="button" onClick={onConnect} aria-label="Connect Tela engine">
          <Icon name="Terminal" size={15} /><span>Connect</span>
          <i className={`connection-light ${health?.connected ? "on" : ""}`} />
        </button>
        <button className="top-action" type="button" onClick={onLogs} aria-label="Open run logs"><Icon name="Terminal" size={15} /><span>Logs</span></button>
        <button className="top-action" type="button" onClick={onInspector} aria-label="Open parameters"><Icon name="SlidersHorizontal" size={15} /><span>Params</span></button>
        {authEnabled && <button className="top-action" type="button" onClick={onLogout} aria-label="Sign out and lock studio"><Icon name="LogOut" size={15} /><span>Lock</span></button>}
      </div>
    </header>
  );
}
