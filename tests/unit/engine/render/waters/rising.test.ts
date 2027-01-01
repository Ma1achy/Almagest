import { expect, it } from 'vitest';
import { arrivalStep } from '../../../../../src/engine/run/level/passing';
import { seenKey } from '../../../../../src/engine/render/waters/part';
import { able } from '../../../helpers/native';
import { findWater } from './found';
import { height, strand, width, type Coast } from './strand';

const half = (h: number) => (h >> 15 ? -1 : 1) * ((h >> 10) & 31 ? 2 ** (((h >> 10) & 31) - 15) * (1 + (h & 1023) / 1024) : 2 ** -24 * (h & 1023));
const NAMES = ['tilt along', 'tilt across', 'roughness', 'height', 'foam', 'fresh foam', 'plume', 'lace'] as const;
const FRAME = arrivalStep(1 / 60, 0);

it.runIf(able)('lets the waves rise over the even sea by the step of every arrival', async () => {
  const lay = await strand(), coasts: Record<string, Coast> = {
    'open sea': { shores: 0, upM: 3, windMS: 8, seconds: 0 }, surf: { shores: 1, upM: 3, windMS: 6, seconds: 33.1 }, sand: { shores: 1, upM: 6, windMS: 4, seconds: 40, raised: true } };
  for (const [name, coast] of Object.entries(coasts)) {
    const { scene, view } = lay(coast);
    const look = (rise: number | 'even') => {
      findWater(scene, view, undefined, rise);
      const volume = scene.customVolumes[0]!, floats = Float32Array.from(volume.kept!.find(({ key }) => key === seenKey(volume.frame))!.data), words = new Uint32Array(floats.buffer), both = (at: number) => [half(words[at]! & 65535), half(words[at]! >>> 16)];
      return Array.from({ length: width * height }, (_, i) => ({ there: floats[8 * i] !== 0, tells: [...both(8 * i + 1), ...both(8 * i + 2), ...both(8 * i + 6), both(8 * i + 7)[0]!, both(8 * i + 3)[0]!] }));
    };
    const even = look('even'), none = look(0), whole = look(1);
    expect(none.map(({ there }) => there), `${name}: where the water is`).toEqual(even.map(({ there }) => there));
    NAMES.forEach((what, k) => expect(Math.max(...none.map((p, i) => Math.abs(p.tells[k]! - even[i]!.tells[k]!))), `${name}: ${what} as the waves begin`).toBeLessThan(2e-3));
    let before = even;
    for (let rise = FRAME, step = 0; step < 24; step++, rise = Math.min(1, rise + FRAME)) {
      if (step > 3 && step < 20) continue;
      if (step === 20) before = look(rise - FRAME);
      const now = look(rise), both = now.flatMap((p, i) => p.there && before[i]!.there && whole[i]!.there && even[i]!.there ? [i] : []);
      NAMES.forEach((what, k) => {
        const mean = (a: typeof now, b: typeof now) => both.reduce((sum, i) => sum + Math.abs(a[i]!.tells[k]! - b[i]!.tells[k]!), 0) / both.length;
        const way = mean(whole, even), now2 = mean(now, before);
        // source: OURS, what goes by the square of the rise moves twice as fast at its end
        expect(now2, `${name}: ${what} in frame ${step}`).toBeLessThanOrEqual(2.2 * FRAME * way + 1e-4);
      });
      before = now;
    }
  }
}, 180000);
