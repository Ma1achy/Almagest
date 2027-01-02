import type { BareSession } from '../../session/index';
import { listenKeys, listenPointer } from '../../ui/controls/browser';
import { STEP_SECONDS, Hands } from '../../ui/controls/hands';
import { Layout } from '../../ui/controls/names';
import { Profile } from '../../ui/controls/profile';
import type { visitBar } from './bar';
import { homeWorld } from './home';
import { BareSteer } from './steer';

// source: OURS, a flight over half a galaxy takes some 15 s, and its goal may still become finer after it
const HOME_WITHIN_S = 60;
const CAME = 'These changes came with the link';

export type BareHands = ReturnType<typeof bareHands>;

export function bareHands(session: BareSession, canvas: HTMLCanvasElement, { bar, message, button }: ReturnType<typeof visitBar>, muted: () => boolean) {
  const steer = new BareSteer(session);
  const hands = new Hands(Profile.read(null).profile, () => steer.mode);
  listenPointer(canvas, event => hands.say(event), { place: (x, y) => [x * devicePixelRatio, y * devicePixelRatio], thumb: () => steer.mode === 'fly' });
  listenKeys({ hands, layout: new Layout(/Mac/.test(navigator.platform)), context: () => steer.mode });

  const bodies = document.createElement('select');
  bodies.setAttribute('aria-label', 'Go to');
  bar.append(bodies);
  const say = (why: Promise<unknown> | unknown) => { void Promise.resolve(why).catch((error: unknown) => { steer.message = String(error); }); };
  button('Nearest ground', () => { steer.message = 'Looking for ground'; say(steer.nearestGround()); });
  const worldOfHome = homeWorld(session);
  const home = button('', () => {
    const to = worldOfHome(false);
    if (!to) return;
    steer.message = 'To ' + to.name;
    say(import('../../ui/flight/address').then(({ goAddress }) => goAddress(session, steer, {}, to.address, {}, HOME_WITHIN_S))
      .then(went => { steer.message = went.ok || session.travel ? '' : to.name + ' could not be reached'; }));
  });
  const land = button('Land', () => { steer.land(); });
  const fly = button('Walk', () => { steer.toggleFly(); });
  const leave = button('Galaxy', () => { steer.leave(); });
  bodies.onchange = () => { steer.go(bodies.value); };

  const came = document.createElement('span');
  bar.append(came);
  const keep = button('Keep', () => {
    say(import('./came-with').then(({ keepWhatCame }) => keepWhatCame(session)).then(kept => { steer.message = kept.ok ? 'Kept as ' + kept.value : kept.error.message; session.markDirty(); }));
  });

  let listed = '';
  const refresh = () => {
    const travel = session.travel?.stars.system ? session.travel : undefined;
    bodies.hidden = land.hidden = leave.hidden = !travel;
    fly.hidden = !travel;
    const back = worldOfHome(!steer.flying);
    home.hidden = !!travel || !back;
    if (back) home.textContent = back.name;
    came.hidden = keep.hidden = (session.kept?.store.looking ?? null) === null;
    came.textContent = CAME;
    fly.textContent = steer.walking ? 'Fly' : 'Walk';
    message.textContent = steer.message || (travel ? '' : 'Double-click a star or galaxy');
    if (!travel) { listed = ''; return; }
    const key = travel.stars.saved!.seed + '/' + travel.stars.system!.bodies.length;
    if (key !== listed) {
      listed = key;
      const grounded = new Set(travel.grounded.map(b => b.id));
      const order = [...travel.targets].sort((a, b) => Number(grounded.has(b.id)) - Number(grounded.has(a.id)));
      bodies.replaceChildren(new Option('System', ''), ...order.map(b => new Option(grounded.has(b.id) ? b.name + ' (ground)' : b.name, b.id)));
    }
    if (document.activeElement !== bodies) bodies.value = travel.target;
  };

  return {
    steer,
    frame(now: number) {
      hands.frame(now, said => { if (!session.held && !muted()) steer.take(said, STEP_SECONDS); });
      if (!session.held) steer.follow();
      steer.shown();
      if (!session.held && steer.moving) session.markDirty();
      refresh();
    },
  };
}
