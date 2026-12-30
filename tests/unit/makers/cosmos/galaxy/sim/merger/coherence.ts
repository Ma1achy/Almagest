import { it } from 'vitest';
import { PRESETS, emitScene, emit, temporal, expectCoherence } from './measure';

export function checkTimes() {
  it.each([6, 10, 14, 18, 22])('is temporally coherent at mTime %d: persistent ids, no jumps, no blinking', (t) => {
    const r = temporal(emit(t - 0.035), emit(t), emit(t + 0.035));
    console.log(`mTime ${t}: speed99 ${r.speed99?.toFixed(3)}, acc99 ${r.acc99?.toFixed(3)} per frame, ` +
      `|d log amp|99 ${r.amp99?.toFixed(3)}, turn99 ${r.turn99?.toFixed(1)} deg`);
    expectCoherence(r);
  });

  it.each(PRESETS.slice(1).flatMap((id) => [16, 20, 23].map((t) => [id, t] as const)))(
    'is temporally coherent late in the %s timeline (mTime %d)', (id, t) => {
      const r = temporal(emitScene(id, t - 0.035), emitScene(id, t), emitScene(id, t + 0.035));
      console.log(`${id} mTime ${t}: speed99 ${r.speed99?.toFixed(3)}, acc99 ${r.acc99?.toFixed(3)}, ` +
        `|d log amp|99 ${r.amp99?.toFixed(3)}, turn99 ${r.turn99?.toFixed(1)} deg`);
      expectCoherence(r);
    });
}
