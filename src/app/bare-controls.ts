import { selectView } from '../engine/view-choice';
import { viewByName, views } from '../engine/debug-views';
import type { BareSession } from '../session/bare/session';

/** What this page can draw, out of the one list of views: marks, and the cells of the tree. */
const drawn = views.filter(v => v.bare || v.channel);

export function bareControls(session: BareSession, canvas: HTMLCanvasElement, query: URLSearchParams) {
  const bar = document.querySelector('nav')!, message = document.createElement('span'), { debug } = session;
  const show = (name: string) => {
    const view = viewByName(name);
    if (!view || !drawn.includes(view)) throw Error('Choose ' + drawn.map(v => v.id).join(', '));
    selectView(session, view.id);
  };
  const asked = query.get('view') ?? query.get('cells');
  if (asked) show(asked);
  debug.fillCells = query.get('fill') === '1';

  const list = document.createElement('select');
  list.setAttribute('aria-label', 'View');
  for (const { id, label } of drawn) list.add(new Option(label, id));
  list.value = asked ? viewByName(asked)!.id : 'bare';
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

  const bodies = document.createElement('select'), land = document.createElement('button'), leave = document.createElement('button');
  bodies.setAttribute('aria-label', 'Go to');
  land.textContent = 'Land';
  leave.textContent = 'Galaxy';
  const refresh = () => {
    const { travel } = session;
    bodies.hidden = leave.hidden = !travel;
    land.hidden = !travel?.target;
    land.disabled = !travel?.land;
    message.textContent = !travel ? 'Double-click a star' : travel.target && !travel.land ? 'Ground not in yet' : '';
  };
  bodies.onchange = () => { session.travel?.go(bodies.value); refresh(); };
  land.onclick = () => {
    message.textContent = 'Waiting for ground';
    session.travel?.landHere();
  };
  const listBodies = () => {
    const { travel } = session;
    if (!travel) return;
    travel.landed = () => { message.textContent = 'Ground'; };
    bodies.replaceChildren(new Option('System', ''));
    for (const body of travel.targets) bodies.add(new Option(body.name, body.id));
    refresh();
  };
  leave.onclick = () => { session.leave(); refresh(); };
  canvas.ondblclick = async event => {
    if (session.travel) return;
    message.textContent = 'Opening system';
    try {
      if (!await session.visitStar(event.offsetX * devicePixelRatio, event.offsetY * devicePixelRatio)) {
        message.textContent = 'No star here';
        return;
      }
      listBodies();
    } catch (error) {
      message.textContent = String(error);
    }
  };
  bar.append(bodies, land, leave, message);
  refresh();
}
