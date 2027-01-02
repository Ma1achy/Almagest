import { visitBar } from './flight/bar';
import { loadInQuiet } from './quiet';
import { heard } from '../core/workers/spawn';
import { pictureMode } from '../engine/render/picture/mode';
import type { BareSession } from '../session/index';
import type { BareHands } from './flight/hands';
import type { bareControls } from './views/controls.dev';

export function asksForTools(query: URLSearchParams, development = import.meta.env.DEV): boolean {
  if (development || query.get('tools') === '1' || query.has('cells') || query.has('field')) return true;
  const view = query.get('view');
  return !!view && view !== 'plain' && pictureMode(view) !== 'light';
}

export function visitControls(
  session: BareSession,
  canvas: HTMLCanvasElement,
  query: URLSearchParams,
  outside: () => boolean,
  menu: () => void,
  development = import.meta.env.DEV,
) {
  let flight: ReturnType<typeof visitBar> | undefined;
  let controls: ReturnType<typeof bareControls> | undefined, hands: BareHands | undefined;
  let panel: (() => void) | undefined, legend: (() => void) | undefined;
  let readCauses: (() => void) | undefined;
  let worldControlsFrame: (() => void) | undefined;
  let noteFrame: ((made: boolean) => void) | undefined;
  let loading: Promise<void> | undefined, fetching: Promise<void> | undefined;
  const toolsAsked = asksForTools(query, development);
  async function load() {
    flight = visitBar();
    flight.button('Menu', menu);
    if (toolsAsked) await loadViews(flight);
    session.markDirty();
  }
  async function loadViews(flight: ReturnType<typeof visitBar>) {
    const name = query.get('view') ?? query.get('cells');
    heard(import('./measure/frame/late.dev').then(({ watchFrames }) => { noteFrame = watchFrames(session); }), 'Late frames are not being kept');
    if (query.get('numbers') !== '0') {
      heard(import('./views/picture.dev').then(({ barePanel }) => {
        panel = barePanel(session);
        if (session.flat?.answer) panel();
      }), 'The numbers could not be shown');
    }
    const { bareControls } = await import('./views/controls.dev');
    const asked = name ? (await import('../session/views/view-words.dev')).viewWords(name) : undefined;
    controls = bareControls(session, canvas, query, flight, asked);
    const { causesAtPointer } = await import('./views/facts.dev');
    const pointer = causesAtPointer(session, canvas);
    readCauses = pointer.frame;
    const causes = controls.button('Causes', () => { causes.setAttribute('aria-pressed', String(pointer.toggle())); });
    causes.setAttribute('aria-pressed', 'false');
    const { worldControls } = await import('./views/world.dev');
    worldControlsFrame = worldControls(session, flight);
    session.markDirty();
  }
  const enter = () => loading ??= load();
  function fetchHands() {
    if (fetching || !flight || session.flat?.numbers.firstMs == null) return;
    const bar = flight;
    fetching = import('./flight/hands').then(({ bareHands }) => { hands = bareHands(session, canvas, bar, outside); });
    heard(fetching, 'The controls could not be loaded');
    loadInQuiet(session);
    if (controls) {
      const views = controls;
      heard(import('./views/legend.dev').then(({ viewLegend }) => { legend = viewLegend(session, views); session.markDirty(); }), 'The key could not be shown');
    }
  }
  return {
    enter,
    show() { if (!loading) heard(enter(), 'The views could not be loaded'); },
    async steer() { await enter(); fetchHands(); await fetching; return hands?.steer; },
    frame(now: number) {
      hands?.frame(now);
      if (!outside()) readCauses?.();
      worldControlsFrame?.();
      legend?.();
      controls?.steerLook();
    },
    drawn(made: boolean) {
      noteFrame?.(made);
      if (made) panel?.();
      fetchHands();
    },
  };
}
