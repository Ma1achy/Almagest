import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { darkKey, darkSettings } from '../../../src/engine/camera/observe/dark-matter-look';
import { KEY_WIDTH, keyDots, keyLength, keyZoom, type Key } from '../../../src/engine/camera/observe/key';
import { numbersKey, numbersSettings, NUMBERS } from '../../../src/engine/camera/observe/numbers';
import { senseKey } from '../../../src/engine/camera/senses/legend';
import { measure } from '../../../src/ui/screen';
import { png } from './rig';

const shot = (k: Key, name: string) => { const d = keyDots(k), dir = process.env.SHEETS; if (dir) { mkdirSync(dir, { recursive: true }); writeFileSync(`${dir}/key-${name}.png`, png(d, [20, 16, 30], 3)); } return d; };
it('writes the key of every view in the letters of the interface, with room for all of it', () => {
  const keys: Record<string, Key> = {
    dark: darkKey(darkSettings({}), .4, true), clumps: darkKey(darkSettings({ darkMatterQuantity: 'squared' }), .4, false), change: darkKey(darkSettings({ darkMatterQuantity: 'contrast' }), .4, false), web: darkKey(darkSettings({ darkMatterRange: 'web' }), 90, false),
    laser: senseKey('laser', [1, 1000], null), sound: senseKey('sound', [1, 1000], null), warmth: senseKey('heat', [-20, 60], null), silent: senseKey('no air', [1, 1000], null),
  };
  for (const of of Object.keys(NUMBERS)) { const s = numbersSettings({ numbers: of } as Parameters<typeof numbersSettings>[0]); if (s) keys[of] = numbersKey(s, .4); }
  const mix = numbersSettings({ numbers: 'mix' } as Parameters<typeof numbersSettings>[0]); if (mix) keys.mix = numbersKey(mix, .4);
  expect(Object.keys(keys).length).toBeGreaterThan(12);
  for (const [name, k] of Object.entries(keys)) {
    const d = shot(k, name); expect(d.h).toBeLessThan(120);
    for (const t of [k.title, ...[k.under ?? []].flat(), k.last]) if (t) expect(measure(t), `${name}: ${t}`).toBeLessThanOrEqual(KEY_WIDTH - 7);
    for (const s of k.strips ?? []) if (s.name) expect(measure(s.name), `${name}: ${s.name}`).toBeLessThanOrEqual(KEY_WIDTH - 7);
    for (const s of k.strips ?? []) if (s.text) expect(measure(s.text), `${name}: ${s.text}`).toBeLessThanOrEqual(KEY_WIDTH - 164);
  }
});
it('has the length round, and dots as large as those of the interface', () => {
  expect(keyLength(.4)).toEqual({ dots: 50, text: '20 kpc' }); expect(keyLength(90)).toEqual({ dots: 5000 / 90, text: '5 Mpc' }); expect(keyLength(.004)!.text).toBe('200 pc');
  expect([450, 900, 1080, 1800, 200].map(keyZoom)).toEqual([1, 2, 2, 4, 1]);
});
