import { heard } from '../../core/workers/spawn';
import { viewByName } from '../../engine/render/views/debug/views.dev';
import { selectedView, selectView } from '../../engine/render/views/view-choice.dev';
import { bareView, findViews, notInYet, viewOptions } from './cards.dev';
import { limiting } from '../../engine/render/views/limits.dev';
import { setLimits } from '../../session/views/words';
import type { viewWords } from '../../session/views/view-words.dev';
import type { BareSession } from '../../session/index';

export function bareControls(session: BareSession, canvas: HTMLCanvasElement, query: URLSearchParams, asked?: ReturnType<typeof viewWords>) {
  const bar = document.querySelector('nav')!, message = document.createElement('span'), key = document.createElement('ul'), { debug } = session;
  const fields = query.get('field');
  let choseView = false;
  if (fields) void import('../../ui/commands/fields.dev').then(({ showFields }) => {
    if (choseView) return;
    const result = showFields(session, fields);
    if (!result.ok) { message.textContent = result.error.message; return; }
    session.markDirty();
  })
    .catch((error: unknown) => { message.textContent = String(error); });
  canvas.addEventListener('pointermove', event => {
    if (!debug.fields) return;
    debug.fields = { ...debug.fields, pointer: [event.offsetX * devicePixelRatio, event.offsetY * devicePixelRatio] };
    session.markDirty();
  });

  let options = viewOptions();
  const pickerOf = (label: string) => {
    const made = document.createElement('select');
    made.setAttribute('aria-label', label);
    return made;
  };
  const list = pickerOf('View'), beside = pickerOf('View beside'), search = document.createElement('input');
  search.type = 'search';
  search.placeholder = 'Find a view';
  search.setAttribute('aria-label', 'Find a view');
  const slider = (label: string, value: string) => {
    const made = document.createElement('input');
    made.type = 'range';
    made.min = '0'; made.max = '1'; made.step = '0.01';
    made.value = value;
    made.title = label;
    made.setAttribute('aria-label', label);
    made.oninput = () => { session.markDirty(); };
    return made;
  };
  const split = slider('Where the two views meet', '0.5'), strength = slider('View over the picture', '1');
  const fill = () => {
    const found = findViews(options, search.value), now = selectedView(session);
    list.replaceChildren(...found.map(({ id, label, drawn }) => {
      const option = new Option(label, id);
      option.disabled = !drawn;
      return option;
    }));
    list.value = now;
    beside.replaceChildren(new Option('Nothing beside', ''), ...options.filter(o => viewByName(o.id)?.onBare?.look).map(o => new Option(o.label, o.id)));
  };
  const show = (name: string) => {
    if (viewNamed?.(name)) { viewNamed(name)!(); return; }
    const found = bareView(name);
    if (!found.ok) { message.textContent = found.error.message; return; }
    const view = found.value;
    if (!view) { message.textContent = notInYet(viewByName(name)!); return; }
    message.textContent = '';
    selectView(session, view.id);
  };
  let viewNamed: ((name: string) => (() => void) | undefined) | undefined;
  selectView(session, 'bare');
  fill();
  const wanted = asked?.ok ? asked.value.view : '';
  if (asked && !asked.ok) message.textContent = asked.error.say;
  else if (asked?.value.said) setLimits(session.viewing, asked.value.limits);
  const known = !!wanted && !!viewByName(wanted);
  if (wanted && known) show(wanted);
  heard(import('../../session/plug/register').then(({ viewNamed: find, viewsOn }) => {
    viewNamed = name => {
      const own = find(name);
      return own && (() => { selectView(session, 'bare'); session.debug.system = own.id; session.markDirty(); });
    };
    options = viewOptions(viewsOn(session.obs));
    fill();
    if (wanted && !known && !choseView) show(wanted);
  }), 'The views of the systems could not be loaded');
  debug.fillCells = query.get('fill') === '1';
  const chooseView = (name: string) => { choseView = true; show(name); };
  list.onchange = () => { chooseView(list.value); };
  search.oninput = fill;
  search.onkeydown = event => { if (event.key === 'Enter' && list.options[0] && !list.options[0].disabled) { chooseView(list.options[0].value); fill(); } };
  beside.onchange = () => { split.hidden = !beside.value; session.markDirty(); };
  split.hidden = true;
  bar.append(search, list, strength, beside, split);
  canvas.addEventListener('pointermove', event => {
    if (!session.look) return;
    session.look.pointer = [event.offsetX * devicePixelRatio, event.offsetY * devicePixelRatio];
    if (!session.debug.items && !limiting(session.viewing)) return;
    session.flat?.host.redraw();
    session.markDirty();
  });
  let lookFetched = false;
  const steerLook = () => {
    Object.assign(session.viewing, { beside: beside.value, split: Number(split.value), strength: Number(strength.value) });
    if (lookFetched || !viewByName(selectedView(session))?.onBare && !beside.value && !limiting(session.viewing)) return;
    lookFetched = true;
    heard(import('../../session/views/index.dev').then(({ BareLook }) => { session.look = new BareLook(session); session.markDirty(); }), 'The views could not be loaded');
  };

  const button = (label: string, press: () => void) => {
    const made = document.createElement('button');
    made.textContent = label;
    made.onclick = () => { press(); session.markDirty(); };
    bar.append(made);
    return made;
  };
  const toggles: (() => void)[] = [];
  const toggle = (label: string, isOn: () => boolean, press: () => void) => {
    const made = button(label, press);
    toggles.push(() => { const on = String(isOn()); if (made.ariaPressed !== on) made.ariaPressed = on; });
  };
  toggle('Fill', () => !!debug.fillCells, () => { debug.fillCells = !debug.fillCells; });
  toggle('Axes', () => !!debug.showAxesAndDustBox, () => { debug.showAxesAndDustBox = !debug.showAxesAndDustBox; });
  toggle('Far galaxies', () => !!debug.allFar, () => { debug.allFar = !debug.allFar; });
  toggle('Uncapped', () => session.uncapped, () => { session.uncapped = !session.uncapped; });
  button('Memory', () => { session.flat?.measureMemory(); });
  button('Inspect', () => { heard(import('./inspect.dev').then(m => m.toggleInspect()), 'The panel did not open'); });
  button('Agent', () => { heard(import('../agent-tab.dev').then(m => m.shareTab()), 'The agent door did not open'); });
  bar.append(message);
  document.body.append(key);
  const fieldShown = new Option('', 'field');
  fieldShown.disabled = true;
  const view = () => {
    for (const show of toggles) show();
    const id = selectedView(session), names = debug.fields?.list.map(f => f.name).join(', ');
    if (names) {
      if (fieldShown.text !== names) fieldShown.text = names;
      if (fieldShown.parentNode !== list) list.prepend(fieldShown);
    } else if (fieldShown.parentNode) fieldShown.remove();
    const shown = names ? fieldShown.value : id;
    if (list.value !== shown) list.value = shown;
    return viewByName(id) ?? viewByName('bare')!;
  };
  return { bar, message, button, key, beside, steerLook, view };
}
