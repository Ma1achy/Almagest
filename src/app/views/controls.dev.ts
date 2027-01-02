import type { visitBar } from '../flight/bar';
import { listedOverlays, showOverlay } from '../../session/views/overlays.dev';
import { heard } from '../../core/workers/spawn';
import { plugView, viewByName, type View } from '../../engine/render/views/debug/views.dev';
import { selectedView, selectPlugView, selectView } from '../../engine/render/views/view-choice.dev';
import { bareView, findViews, notInYet, plugDrawsOnBare, plugNotInYet, plugViewNeeds, viewOptions } from './cards.dev';
import { limiting } from '../../engine/render/views/limits.dev';
import { setLimits } from '../../session/views/words';
import type { viewWords } from '../../session/views/view-words.dev';
import type { BareSession } from '../../session/index';
import type { ViewCard } from '../../session/plug/contract';

type RegisteredPlugView = ViewCard & Parameters<typeof plugViewNeeds>[0];

export function bareControls(session: BareSession, canvas: HTMLCanvasElement, query: URLSearchParams, flight: ReturnType<typeof visitBar>, asked?: ReturnType<typeof viewWords>) {
  const { bar, message } = flight, key = document.createElement('ul'), { debug } = session;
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
    beside.replaceChildren(new Option('Nothing beside', ''), ...options.filter(o => o.beside).map(o => new Option(o.label, o.id)));
  };
  const show = (name: string, waitIfMissing = false) => {
    const plugShow = viewNamed?.(name);
    if (plugShow) { plugShow(waitIfMissing); return; }
    const found = bareView(name);
    if (!found.ok) { message.textContent = found.error.message; return; }
    const view = found.value;
    if (!view) { message.textContent = notInYet(viewByName(name)!); return; }
    waitingView = undefined;
    message.textContent = '';
    selectView(session, view.id);
  };
  let viewNamed: ((name: string) => ((waitIfMissing: boolean) => void) | undefined) | undefined;
  let plugViewOf: ((name: string) => View | undefined) | undefined;
  let waitingView: RegisteredPlugView | undefined;
  const applyPlugView = (own: RegisteredPlugView, waitIfMissing: boolean) => {
    if (!plugDrawsOnBare(own)) { message.textContent = plugNotInYet(own); return; }
    const missingParent = plugViewNeeds(own, session.flat?.answer?.reading);
    if (missingParent) {
      if (waitIfMissing) {
        waitingView = own;
        message.textContent = `Waiting: ${missingParent}`;
      } else {
        message.textContent = missingParent;
      }
      return;
    }
    waitingView = undefined;
    message.textContent = '';
    selectPlugView(session, own);
    if (waitIfMissing) session.markDirty();
  };
  const checkWaitingView = () => {
    if (!waitingView) return;
    if (choseView || selectedView(session) !== 'none') {
      if (!choseView && message.textContent?.startsWith('Waiting: ')) message.textContent = '';
      waitingView = undefined;
      return;
    }
    applyPlugView(waitingView, true);
  };
  fill();
  const wanted = asked?.ok ? asked.value.view : '';
  if (asked && !asked.ok) message.textContent = asked.error.say;
  else if (asked?.value.said) setLimits(session.viewing, asked.value.limits);
  const known = !!wanted && !!viewByName(wanted);
  if (wanted && known) show(wanted);
  heard(import('../../session/plug/register').then(({ viewNamed: find, viewsOn }) => {
    plugViewOf = name => {
      const own = find(name);
      return own && plugView(own.system.id, own);
    };
    viewNamed = name => {
      const own = find(name);
      return own && (waitIfMissing => { applyPlugView(own, waitIfMissing); });
    };
    options = viewOptions(viewsOn(session.obs));
    fill();
    if (wanted && !known && !choseView) show(wanted, true);
  }), 'The views of the systems could not be loaded');
  debug.fillCells = query.get('fill') === '1';
  const chooseView = (name: string) => { choseView = true; waitingView = undefined; show(name); };
  list.onchange = () => { chooseView(list.value); };
  search.oninput = fill;
  search.onkeydown = event => { if (event.key === 'Enter' && list.options[0] && !list.options[0].disabled) { chooseView(list.options[0].value); fill(); } };
  beside.onchange = () => { split.hidden = !beside.value; session.markDirty(); };
  split.hidden = true;
  bar.append(search, list, strength, beside, split);
  const panel = document.createElement('details'), summary = document.createElement('summary');
  summary.textContent = 'Overlays';
  panel.append(summary);
  const switches = listedOverlays(session).map(({ name, label, shows }) => {
    const row = document.createElement('label'), toggle = document.createElement('input'), through = document.createElement('input');
    const opacity = slider(label + ' strength', '1');
    toggle.type = through.type = 'checkbox';
    through.setAttribute('aria-label', 'Draw ' + label.toLowerCase() + ' through');
    through.title = 'Draw through';
    row.title = shows;
    row.append(toggle, label, opacity, through);
    panel.append(row);
    const apply = () => {
      const result = showOverlay(session, name, toggle.checked ? Number(opacity.value) : 0, through.checked);
      if (!result.ok) message.textContent = result.error.message;
    };
    toggle.onchange = opacity.oninput = through.onchange = apply;
    return ({ strength, through: showsThrough }: ReturnType<typeof listedOverlays>[number]) => {
      toggle.checked = strength > 0;
      if (strength) opacity.value = String(strength);
      through.checked = showsThrough;
    };
  });
  bar.append(panel);
  let lastOverlays = debug.overlays;
  canvas.addEventListener('pointermove', event => {
    if (!session.look) return;
    session.look.pointer = [event.offsetX * devicePixelRatio, event.offsetY * devicePixelRatio];
    if (!session.debug.items && !limiting(session.viewing)) return;
    session.flat?.host.redraw();
    session.markDirty();
  });
  let lookFetched = false;
  const steerLook = () => {
    checkWaitingView();
    Object.assign(session.viewing, { beside: beside.value, split: Number(split.value), strength: Number(strength.value) });
    const id = selectedView(session);
    if (lookFetched || !(id !== 'none' && (viewByName(id)?.onBare || plugViewOf?.(id)?.onBare)) && !beside.value && !limiting(session.viewing)) return;
    lookFetched = true;
    heard(import('../../session/views/index.dev').then(({ BareLook }) => { session.look ??= new BareLook(session); session.markDirty(); }), 'The views could not be loaded');
  };

  const button = (label: string, press: () => void) => flight.button(label, () => { press(); session.markDirty(); });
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
  document.body.append(key);
  const fieldShown = new Option('', 'field');
  fieldShown.disabled = true;
  const view = () => {
    checkWaitingView();
    for (const show of toggles) show();
    if (lastOverlays !== debug.overlays) {
      lastOverlays = debug.overlays;
      listedOverlays(session).forEach((overlay, i) => switches[i]!(overlay));
    }
    const id = selectedView(session), names = debug.fields?.list.map(f => f.name).join(', ');
    if (names) {
      if (fieldShown.text !== names) fieldShown.text = names;
      if (fieldShown.parentNode !== list) list.prepend(fieldShown);
    } else if (fieldShown.parentNode) fieldShown.remove();
    const shown = names ? fieldShown.value : id;
    if (list.value !== shown) list.value = shown;
    return id === 'none' ? undefined : viewByName(id) ?? plugViewOf?.(id);
  };
  return { bar, message, button, key, beside, steerLook, view };
}
