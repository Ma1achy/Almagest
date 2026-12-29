import { heard } from '../core/spawn';
import { viewByName } from '../engine/debug-views';
import { selectView } from '../engine/view-choice';
import { bareView, viewOptions } from './bare-views';
import type { BareSession } from '../session/bare/session';

export function bareControls(session: BareSession, canvas: HTMLCanvasElement, query: URLSearchParams) {
  const bar = document.querySelector('nav')!, message = document.createElement('span'), key = document.createElement('ul'), { debug } = session;
  const fields = query.get('field');
  // The register is large: it comes with the first field asked for.
  if (fields) void import('../search/field-list').then(({ chooseFields }) => { debug.fields = chooseFields(fields); session.markDirty(); })
    .catch((error: unknown) => { message.textContent = String(error); });
  canvas.addEventListener('pointermove', event => {
    if (!debug.fields) return;
    debug.fields = { ...debug.fields, pointer: [event.offsetX * devicePixelRatio, event.offsetY * devicePixelRatio] };
    session.markDirty();
  });

  const list = document.createElement('select');
  list.setAttribute('aria-label', 'View');
  for (const { id, label, drawn } of viewOptions()) {
    const option = new Option(label, id);
    option.disabled = !drawn;
    list.add(option);
  }
  let asked = '';
  const show = (name: string) => {
    const view = bareView(name);
    if (!view) { message.textContent = viewByName(name)!.label + ': not in yet'; return; }
    selectView(session, view.id);
    list.value = asked = view.id;
  };
  show('bare');
  const wanted = query.get('view') ?? query.get('cells');
  if (wanted) show(wanted);
  debug.fillCells = query.get('fill') === '1';
  list.onchange = () => { show(list.value); };
  bar.append(list);

  const button = (label: string, press: () => void) => {
    const made = document.createElement('button');
    made.textContent = label;
    made.onclick = () => { press(); session.markDirty(); };
    bar.append(made);
    return made;
  };
  button('Fill', () => { debug.fillCells = !debug.fillCells; });
  button('Axes', () => { debug.showAxesAndDustBox = !debug.showAxesAndDustBox; });
  button('Uncapped', () => { session.uncapped = !session.uncapped; });
  button('Memory', () => { session.flat?.measureMemory(); });
  button('Inspect', () => { heard(import('./bare-inspect').then(m => m.toggleInspect()), 'The panel did not open'); });
  button('Agent', () => { heard(import('./agent-tab').then(m => m.shareTab()), 'The agent door did not open'); });
  bar.append(message);
  document.body.append(key);
  return { bar, message, button, key, view: () => viewByName(asked)! };
}
