import type { SoundScene } from '../../engine/sound/room/faces';
import { heard } from '../../core/workers/spawn';
import { heardNow } from '../../engine/sound/heard-now';
import { SoundStage } from '../../engine/sound/stage';
import { UniverseClock, type Moment } from '../../universe/time/clock';
import { usage } from '../verbs.mjs';

interface Live { readonly stage: SoundStage; readonly scene: SoundScene; readonly stop: AbortController; says?: string }
const playing: { live?: Live } = {};
const REAL_TIME = 1, PRESSES = ['pointerdown', 'keydown'] as const;

export async function quiet() {
  const { live } = playing;
  playing.live = undefined;
  live?.stop.abort();
  await live?.stage.close();
  return { state: 'silent' };
}
export async function soundLive(scene: SoundScene, start: Moment) {
  await quiet();
  const live: Live = playing.live = { stage: new SoundStage(), scene, stop: new AbortController() }, { signal } = live.stop;
  const press = async () => { const opened = await live.stage.press(); live.says = opened.ok ? undefined : opened.error.says; };
  for (const kind of PRESSES) addEventListener(kind, () => { heard(press(), 'The sound did not start'); }, { signal });
  document.addEventListener('visibilitychange', () => { heard(live.stage.hide(document.hidden), 'The sound did not rest or wake with the page'); }, { signal });
  const clock = new UniverseClock(start);
  let at = performance.now();
  const frame = () => {
    if (signal.aborted) return;
    const wall = performance.now();
    clock.pass((wall - at) / 1000, REAL_TIME);
    at = wall;
    live.stage.update(scene, clock.now, REAL_TIME);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return soundNow();
}
export function soundNow() {
  const live = playing.live ?? usage('Nothing plays. Start with sound live NAME');
  const { state, meter, fault } = live.stage;
  return { state, waitsFor: state === 'silent' ? 'a press on the page' : null, noCard: live.says ?? null, fault: fault ?? null, meter: meter ?? null, ...heardNow(live.scene) };
}
