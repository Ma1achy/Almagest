import type { RendererSession } from '../session/renderer-session';
import type { Digicam } from './digicam';
import { proofTable, type TourResult } from '../app/measure/proof';
import { QUESTIONS, TOLERANCES } from '../app/measure/proof-picture';
import { TOUR, runTour } from '../app/measure/proof-tour';

const css = `
#proof-tour {position:fixed; inset:12px 12px auto auto; width:min(355px,92vw); max-height:calc(100dvh - 26px);
  margin:0; padding:0; color:#e2edf6; background:#09111cee; border:1px solid #43556b; border-radius:10px;
  font:14px/1.45 system-ui,sans-serif; color-scheme:dark; overflow:auto; overscroll-behavior:contain; user-select:text}
#proof-tour::backdrop {background:transparent}
#proof-tour header {background:#101d2e; position:sticky; top:0; padding:10px 14px}
#proof-tour h2 {font:600 17px/1.5 system-ui; margin:0 0 8px}
#proof-tour button {color:inherit; font:inherit; cursor:pointer; background:#223550; padding:4px 9px; border:0; border-radius:4px; margin-right:6px}
#proof-tour button:hover,#proof-tour button:focus-visible {background:#344e6d}
#proof-tour button:disabled {cursor:default; opacity:.66}
#proof-tour section {padding:4px 12px 10px}
#proof-tour h3 {color:#a6c6e0; margin:9px 0 6px; font-size:13px; font-weight:500; letter-spacing:.07em}
#proof-tour section button {display:flex; width:100%; justify-content:space-between; gap:6px; text-align:left; padding:6px 3px; background:transparent; border-top:1px solid #253547}
#proof-tour section button:hover {color:#90d8ff}
#proof-tour small,#proof-tour output {display:block; font-size:12px; overflow-wrap:anywhere; padding:4px 0 7px; color:#afc2d5}
#proof-tour output {color:#addefa; padding:6px 0 0}
#proof-tour b {font-weight:550; color:#ffcf8c}
#proof-tour b[data-state=fail] {color:#ff8f88}
#proof-tour b[data-state=pass] {color:#8ae3bf}
#proof-tour textarea {width:100%; height:7em}
#proof-tour canvas {display:block;width:100%;max-width:100%;height:auto}
#proof-tour details {font-size:12px;overflow-wrap:anywhere;white-space:pre-line}
#proof-tour summary {cursor:pointer}
#proof-tour [hidden] {display:none}
@media(max-width:600px) {#proof-tour {inset:auto 3vw 1vh; max-height:42dvh}}
`;

export function openProof(menu: Digicam, session: RendererSession) {
  const canvas = document.getElementById('galaxy-canvas') as HTMLCanvasElement | null;
  if (!menu.engine || !canvas || document.getElementById('proof-tour')) return;
  menu.menu?.leave();
  menu.console.close();
  menu.rest();
  const panel = document.createElement('dialog');
  panel.id = 'proof-tour';
  panel.setAttribute('aria-label', 'Engine proof');
  const add = <K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, text = '') => {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  };
  add(panel, 'style', css);
  const header = add(panel, 'header');
  add(header, 'h2', 'Engine proof');
  const all = add(header, 'button', 'Run all'), copy = add(header, 'button', 'Copy table'), close = add(header, 'button', 'Close');
  const note = add(header, 'output', 'Choose a check or run the whole tour.');
  const table = add(header, 'textarea');
  table.readOnly = true;
  table.hidden = copy.disabled = true;
  const list = add(panel, 'section'), buttons = [all];
  const results = new Map<string, TourResult>();
  const show = new Map<string, (state: string, text: string, sources?: string[]) => void>();
  let grid: HTMLCanvasElement;
  let task: AbortController | undefined;
  let back: (() => void) | undefined;
  async function run(only?: string) {
    if (task) return;
    const controller = task = new AbortController();
    if (!only || only === 'lens') grid.hidden = true;
    table.hidden = true;
    close.textContent = 'Stop';
    buttons.forEach(b => { b.disabled = true; });
    for (const item of TOUR) if (!only || item.id === only) {
      results.delete(item.id);
      show.get(item.id)!('', '');
    }
    copy.disabled = !results.size;
    try {
      const rows = await runTour(session, canvas!, { only, signal: task.signal, note: text => { note.textContent = text; },
        grid(picture) {
          grid.width = picture.width;
          grid.height = picture.height;
          const context = grid.getContext('2d')!;
          const image = context.createImageData(grid.width, grid.height);
          image.data.set(picture.data);
          context.putImageData(image, 0, 0);
          grid.hidden = false;
        },
        review: () => new Promise<void>(resolve => {
          close.textContent = 'Back';
          back = resolve;
          controller.signal.addEventListener('abort', resolve.bind(null, undefined), { once: true });
        }),
        result(row) {
          results.set(row.id, row);
          show.get(row.id)!(row.status, row.measured, row.sources);
          note.textContent = row.name + ' · ' + row.status;
          copy.disabled = false;
        } });
      const count = (key: string) => rows.filter(row => row.status === key).length;
      note.textContent = `${count('pass')} passed · ${count('fail')} failed · ${count('missing')} missing · ${count('cannot judge')} cannot judge · ${count('not in yet')} not in yet`;
    } catch (e) {
      note.textContent = task.signal.aborted ? 'Stopped' : String(e);
    } finally {
      task = undefined;
      back = undefined;
      close.textContent = 'Close';
      buttons.forEach(b => { b.disabled = false; });
    }
  }
  const start = (only?: string) => menu.heard(run(only), 'The proof stopped');
  for (const [i, item] of TOUR.entries()) {
    if (!i) add(list, 'h3', 'Foundations');
    if (item.id === 'dust') {
      add(list, 'h3', 'Rendering');
      add(list, 'small', QUESTIONS.join(' · ') + '. ' + TOLERANCES);
    }
    const button = add(list, 'button', (i + 1) + '. ' + item.name);
    button.title = item.debug;
    buttons.push(button);
    const state = add(button, 'b'), detail = add(list, 'small');
    if (item.id === 'lens') {
      grid = add(list, 'canvas');
      grid.setAttribute('aria-label', item.debug);
      grid.hidden = true;
    }
    const provenance = add(list, 'details');
    show.set(item.id, (key, text, sources = []) => {
      provenance.replaceChildren();
      const extra = sources.filter(source => source !== text);
      provenance.hidden = !extra.length;
      if (extra.length) {
        add(provenance, 'summary', 'Sources');
        add(provenance, 'small', extra.join('\n'));
      }
      state.dataset.state = state.textContent = key;
      detail.textContent = text;
      detail.hidden = !text;
    });
    if (typeof item.view === 'object') show.get(item.id)!('not in yet', item.view.unavailable);
    else show.get(item.id)!('', item.id === 'lens' ? item.debug : '');
    button.onclick = () => start(item.id);
  }
  all.onclick = () => start();
  copy.onclick = () => {
    table.value = proofTable(TOUR.flatMap(p => results.get(p.id) ?? []));
    menu.heard((async () => {
      table.hidden = !!await menu.out.copyText?.(table.value);
      if (!table.hidden) table.select();
      note.textContent = table.hidden ? 'Table copied' : 'Select and copy the table.';
    })(), 'Could not copy the table');
  };
  close.onclick = () => back ? back() : task ? task.abort() : panel.close();
  panel.oncancel = e => { if (task) { e.preventDefault(); close.click(); } };
  panel.onclose = () => { task?.abort(); panel.remove(); menu.touch(); };
  for (const type of ['keydown', 'keyup', 'pointerdown', 'wheel']) panel.addEventListener(type, e => e.stopPropagation());
  document.body.append(panel);
  panel.showModal();
}
