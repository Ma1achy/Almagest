import { heard } from '../core/workers/spawn';
import { nextTurn } from '../core/workers/turn';
import type { BareSession } from '../session/index';

// source: OURS, the code that a first press would wait for, the likeliest press first
const parts = (session: BareSession): readonly (() => Promise<unknown>)[] => [
  () => import('../session/flight/travel'),
  () => session.faces(),
  () => import('../ui/flight/address'),
  () => import('../kinds/land/planet/requests'),
  () => import('../engine/simulate/solid/face'),
  () => import('../search/find/verb'),
  () => import('../engine/sound/addressed'),
  () => import('../session/map/face'),
  () => import('../ui/commands/console-history'),
  () => import('../ui/picture/replay.gpu'),
  () => import('../names/picture/doors/codec'),
];

const nextQuiet = () => new Promise<void>(done => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(() => { done(); });
  else heard(nextTurn().then(done), 'The next turn of the page did not come');
});

export function loadInQuiet(session: BareSession) {
  heard((async () => {
    for (const part of parts(session)) { await nextQuiet(); await part(); }
  })(), 'Code for later could not be loaded ahead');
}
