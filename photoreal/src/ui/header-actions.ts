import { exportSplatsToDotSplat, exportSplatsToPly } from '../photometric/export';
import type { RendererSession } from '../session/renderer-session';
import type { ViewerHistory } from './history';
import { downloadBlob } from './capture';

export function installHeader(session: RendererSession, history: ViewerHistory, save: () => void) {
  const host = document.querySelector<HTMLElement>('#header-actions')!;
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  status.className = 'feedback';
  host.append(status);
  let timer = 0;
  function report(message: string) {
    status.textContent = message;
    clearTimeout(timer);
    timer = window.setTimeout(() => { status.textContent = ''; }, 2400);
  }
  async function share() {
    window.history.replaceState(null, '', history.hash());
    try {
      await navigator.clipboard.writeText(location.href);
      report('Link copied');
    } catch {
      report('Copy the link from the address bar');
    }
  }
  function icon(id: string, label: string, shortcut: string, path: string, action: () => void) {
    const button = document.createElement('button');
    button.id = id;
    button.className = 'icon-btn';
    button.ariaLabel = label;
    button.title = shortcut ? label + ' (' + shortcut + ')' : label;
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
    button.onclick = action;
    host.append(button);
    return button;
  }
  icon('undo', 'Undo', 'Ctrl/⌘ Z', 'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6v2', history.undo);
  icon('redo', 'Redo', 'Ctrl/⌘ Shift Z', 'M15 5l5 5-5 5m5-5H10a6 6 0 0 0-6 6v2', history.redo);
  icon('copyLink', 'Copy permalink', 'Shift C', 'M10 14l4-4m-6 1-3 3a4 4 0 0 0 6 6l3-3m-4-10 3-3a4 4 0 0 1 6 6l-3 3', share);
  icon('savePng', 'Save PNG', 'Shift P', 'M3 7h5l2-3h4l2 3h5v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0', save);
  const menu = document.createElement('div');
  menu.className = 'exports';
  menu.hidden = true;
  const toggle = icon('export', 'Export', '', 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4', () => show(menu.hidden));
  function show(open: boolean) {
    menu.hidden = !open;
    toggle.ariaExpanded = String(open);
    if (open) menu.querySelector('button')?.focus();
  }
  show(false);
  for (const format of ['ply', 'splat']) {
    const button = document.createElement('button');
    button.id = format === 'ply' ? 'savePly' : 'saveSplat';
    button.textContent = 'Export ' + format.toUpperCase();
    button.onclick = () => {
      show(false);
      toggle.focus();
      const data = session.renderer.splatBuffers;
      if (!data) return report('Scene data unavailable');
      const encode = format === 'ply' ? exportSplatsToPly : exportSplatsToDotSplat;
      downloadBlob(encode(data.splats, data.count), `galaxy-jepa-s0-v4-${session.params.seed}.${format}`, 'application/octet-stream');
    };
    menu.append(button);
  }
  host.append(menu);
  const dismiss = (e: Event) => {
    if (!menu.hidden && !menu.contains(e.target as Node) && !toggle.contains(e.target as Node)) show(false);
  };
  document.addEventListener('pointerdown', dismiss);
  document.addEventListener('focusin', dismiss);
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !menu.hidden) { show(false); toggle.focus(); }
    if (e.repeat || e.altKey || document.querySelector('dialog[open]') ||
        (e.target instanceof HTMLInputElement && ['number', 'search'].includes(e.target.type))) return;
    if (e.metaKey || e.ctrlKey) {
      if (e.code !== 'KeyZ') return;
      e.preventDefault();
      if (e.shiftKey) history.redo();
      else history.undo();
    } else if (e.shiftKey && e.code === 'KeyC') void share();
    else if (e.shiftKey && e.code === 'KeyP') save();
  });
}
