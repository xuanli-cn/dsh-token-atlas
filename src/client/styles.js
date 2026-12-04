/**
 * The plugin's whole stylesheet, injected once by the client entry.
 *
 * Class names use the `tka-` prefix and only host theme tokens, so the
 * dialog follows light/dark switching without its own palette.
 */

export const STYLE = `
.tka-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.42);
  pointer-events: auto;
}
.tka-panel {
  display: flex;
  flex-direction: column;
  width: min(780px, 94vw);
  max-height: 86vh;
  overflow: hidden;
  color: var(--dsw-alias-label-primary, #f2f2f2);
  background: var(--dsw-alias-bg-layer-2, #232326);
  border: 1px solid var(--dsw-alias-border-l2, #3b3b42);
  border-radius: 14px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.45);
  outline: none;
}
.tka-head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 16px 18px 10px;
}
.tka-heading { flex: 1; min-width: 0; }
.tka-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.4;
}
.tka-title small {
  margin-left: 8px;
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-size: 11px;
  font-weight: 400;
}
.tka-path {
  margin-top: 4px;
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tka-copy {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 6px;
  border: 1px solid var(--dsw-alias-border-l2, #3b3b42);
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #c4c4cb);
  font: inherit;
  line-height: 1.4;
  white-space: nowrap;
  cursor: pointer;
}
.tka-copy:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.06)); }
.tka-copy:disabled { opacity: 0.45; cursor: default; }
.tka-copy:disabled:hover { background: transparent; }
.tka-copy-summary { padding: 3px 8px; }
.tka-tools {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
  flex: none;
}
.tka-switch {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--dsw-alias-label-secondary, #c4c4cb);
  font-size: 11px;
  cursor: pointer;
  user-select: none;
}
.tka-iconbtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #c4c4cb);
  cursor: pointer;
}
.tka-iconbtn:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.06));
  color: var(--dsw-alias-label-primary, #f2f2f2);
}
.tka-body {
  padding: 0 18px 18px;
  overflow-y: auto;
  scrollbar-width: thin;
}
.tka-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(104px, 1fr));
  gap: 8px;
  padding: 4px 0 14px;
}
.tka-cell {
  padding: 8px 10px;
  border: 1px solid var(--dsw-alias-border-l1, #333338);
  border-radius: 9px;
  background: var(--dsw-alias-bg-layer-1, #26262a);
}
.tka-cell b {
  display: block;
  font-size: 17px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.35;
}
.tka-cell span {
  display: block;
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-size: 11px;
  white-space: nowrap;
}
.tka-block {
  padding: 12px 14px;
  border: 1px solid var(--dsw-alias-border-l1, #333338);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1, #26262a);
  margin-bottom: 12px;
}
.tka-block-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}
.tka-block-head h3 {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary, #c4c4cb);
}
.tka-big {
  font-size: 24px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}
.tka-sub {
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-size: 11px;
}
.tka-bar {
  display: flex;
  width: 100%;
  height: 8px;
  margin: 10px 0 8px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--dsw-alias-bg-skeleton, rgba(255,255,255,0.06));
}
.tka-bar i { display: block; height: 100%; }
.tka-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  color: var(--dsw-alias-label-secondary, #c4c4cb);
  font-size: 11px;
}
.tka-legend span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-variant-numeric: tabular-nums;
}
.tka-legend i {
  width: 7px;
  height: 7px;
  border-radius: 2px;
}
.tka-legend em {
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-style: normal;
}
.tka-averages {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  color: var(--dsw-alias-label-secondary, #c4c4cb);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.tka-section { margin-top: 4px; }
.tka-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin: 14px 0 6px;
}
.tka-section-head h3 {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary, #c4c4cb);
}
.tka-sort {
  display: inline-flex;
  padding: 2px;
  gap: 2px;
  border: 1px solid var(--dsw-alias-border-l2, #3b3b42);
  border-radius: 7px;
}
.tka-sort button {
  padding: 2px 8px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-size: 11px;
  cursor: pointer;
}
.tka-sort button[aria-pressed="true"] {
  background: var(--dsw-alias-interactive-bg-active, rgba(255,255,255,0.1));
  color: var(--dsw-alias-label-primary, #f2f2f2);
}
.tka-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 8px 9px;
  border-radius: 8px;
  overflow: hidden;
}
.tka-row:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.05)); }
.tka-rank {
  flex: none;
  width: 18px;
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.tka-row-main { flex: 1; min-width: 0; }
.tka-row-title {
  overflow: hidden;
  font-size: 12px;
  line-height: 1.45;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.tka-row-meta {
  overflow: hidden;
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-size: 10px;
  line-height: 1.5;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.tka-row-num {
  flex: none;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.tka-row-num b { display: block; font-size: 12px; font-weight: 600; }
.tka-row-num span { display: block; color: var(--dsw-alias-label-tertiary, #9a9aa2); font-size: 10px; }
.tka-row-bar {
  position: absolute;
  left: 36px;
  right: 8px;
  bottom: 2px;
  height: 2px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-skeleton, rgba(255,255,255,0.05));
}
.tka-row-bar i { display: block; height: 100%; border-radius: inherit; background: var(--dsw-alias-brand-primary); }
.tka-empty {
  padding: 10px 8px;
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-size: 11px;
}
.tka-subagent {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  border-radius: 8px;
}
.tka-subagent:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.05)); }
.tka-tag {
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--dsw-alias-interactive-bg-active, rgba(255,255,255,0.1));
  color: var(--dsw-alias-label-secondary, #c4c4cb);
  font-size: 10px;
}
.tka-error, .tka-loading {
  padding: 26px 6px;
  color: var(--dsw-alias-label-secondary, #c4c4cb);
  font-size: 12px;
  text-align: center;
}
.tka-error button {
  margin-left: 10px;
  padding: 3px 10px;
  border: 1px solid var(--dsw-alias-border-l2, #3b3b42);
  border-radius: 7px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.tka-warnings {
  margin-top: 12px;
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-size: 10px;
  line-height: 1.6;
}
.tka-warnings b {
  display: block;
  margin-bottom: 2px;
  color: var(--dsw-alias-state-warn-primary, #d9a441);
  font-weight: 600;
}
.tka-badge {
  flex: none;
  margin-left: 4px;
  color: var(--dsw-alias-label-tertiary, #9a9aa2);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.01em;
  white-space: nowrap;
}
.tka-pending {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--dsw-alias-state-warn-primary, #d9a441);
  font-size: 10px;
}
`
