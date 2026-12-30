/** The light law of the old Moon ground (cloud/ground-real, draw.rs): the same text for the ground and for the stones on it, and asked for by that ground alone. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { lawOf } from '../../../../../../src/makers/land/planet-sites/made/index';

it('has one law for the soil and its stones', () => { expect(readFileSync(new URL('./page/laws.wgsl', import.meta.url), 'utf8')).toContain(readFileSync('src/engine/render/matter/airless-law.wgsl', 'utf8').replace(/^\/\/.*\n/gm, '').replace('airless_law(', 'land_airless(')); });
it('is asked for by the Moon\'s ground alone', () => { expect(lawOf({ place: { maker: 'moon' } }).surge).toBe(-1); expect(lawOf({ place: { maker: 'mars' } }).surge).toBe(0); expect(lawOf({}).surge).toBe(0); expect(lawOf({ made: 'mars' }).surge).toBe(0.9); });
