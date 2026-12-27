/** The browser's keys, pointer and fingers on the bare page, and what the page offers of places. Fetched after the first picture. */
import type { BareSession } from '../../session/index';
import { listenKeys, listenPointer } from '../../ui/controls/browser';
import { DT, Hands } from '../../ui/controls/hands';
import { Layout } from '../../ui/controls/names';
import { Profile } from '../../ui/controls/profile';
import type { bareControls } from '../views/controls';
import { viewKey } from '../views/key';
import { PanelBox } from '../views/page';
import { Handles } from '../views/handles';
import { limiting } from '../../engine/views/limits';
import { BareSteer } from './steer';

export type BareHands = ReturnType<typeof bareHands>;

export function bareHands(session: BareSession, canvas: HTMLCanvasElement, { bar, message, button, key: list, view }: ReturnType<typeof bareControls>, muted: () => boolean) {
  const steer = new BareSteer(session);
  const hands = new Hands(Profile.read(null).profile, () => steer.mode);
  listenPointer(canvas, event => hands.say(event), { place: (x, y) => [x * devicePixelRatio, y * devicePixelRatio], thumb: () => steer.mode === 'fly' });
  listenKeys({ hands, layout: new Layout(/Mac/.test(navigator.platform)), context: () => steer.mode });

  const bodies = document.createElement('select');
  bodies.setAttribute('aria-label', 'Go to');
  bar.append(bodies);
  const say = (why: Promise<unknown> | unknown) => { void Promise.resolve(why).catch((error: unknown) => { steer.message = String(error); }); };
  button('Nearest ground', () => { steer.message = 'Looking for ground'; say(steer.nearestGround()); });
  const land = button('Land', () => { steer.land(); });
  const fly = button('Walk', () => { steer.toggleFly(); });
  const leave = button('Galaxy', () => { steer.leave(); });
  bodies.onchange = () => { steer.go(bodies.value); };

  const box = new PanelBox(), handles = new Handles(bar, session.viewing, () => { session.markDirty(); });
  let written = '';
  /** The key of the view that is on, written anew when it changes. */
  const legend = () => {
    const readings = session.look?.readings() ?? [], [main] = readings;
    box.show(main?.label ?? '', main?.panel);
    handles.show(!!main?.unit || limiting(session.viewing), session.look?.census);
    const rows = viewKey(view(), session.flat?.answer?.groundLevels, readings), text = JSON.stringify(rows);
    if (text === written) return;
    written = text;
    list.replaceChildren(...rows.map(({ label, colour }) => {
      const row = document.createElement('li'), sign = document.createElement('i');
      sign.style.background = colour ?? 'none';
      row.append(sign, label);
      return row;
    }));
  };

  let listed = '';
  const refresh = () => {
    const travel = session.travel?.stars.system ? session.travel : undefined;
    bodies.hidden = land.hidden = leave.hidden = !travel;
    fly.hidden = !travel;
    fly.textContent = steer.walking ? 'Fly' : 'Walk';
    message.textContent = steer.message || (travel ? '' : 'Double-click a star or galaxy');
    if (!travel) { listed = ''; return; }
    const key = travel.stars.saved!.seed + '/' + travel.stars.system!.bodies.length;
    if (key !== listed) {
      listed = key;
      const grounded = new Set(travel.grounded.map(b => b.id));
      // Worlds one can land on come first.
      const order = [...travel.targets].sort((a, b) => Number(grounded.has(b.id)) - Number(grounded.has(a.id)));
      bodies.replaceChildren(new Option('System', ''), ...order.map(b => new Option(grounded.has(b.id) ? b.name + ' (ground)' : b.name, b.id)));
    }
    if (document.activeElement !== bodies) bodies.value = travel.target;
  };

  return {
    steer,
    /** All steps of the hands up to this frame. */
    frame(now: number) {
      hands.frame(now, said => { if (!muted()) steer.take(said, DT); });
      if (steer.moving) session.markDirty();
      refresh();
      legend();
    },
  };
}
