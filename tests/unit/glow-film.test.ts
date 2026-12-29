/** The film of the glowing disc round a black hole (graph/looks.ts `disc-glow`): the page's shader against numbers of the study's own code (cloud/disc-volume-4, disc-volume/develop.py `curve`, contrast 1.2, deep 1.6, film 1, toe 0). */
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import films from '../../src/shaders/photometric/sky-and-lensing/films.wgsl?raw';
import { OLD_FILMS } from '../../src/graph/looks';
import { glowing, type Sphere } from '../../src/photometric/body/scene';
const LIGHT = [4.4, 2.6, 1.2, .5, .25, .09, .05, .02, .004, 9, 8.5, 8, 1, 1.3, 2.2, .18, .18, .18, 30, 24, 20, .3, .3, .2];
const SHOWN = [.910466, .787386, .45629, .427914, .165038, .027046, .045068, .00806, .00037, .960001, .955568, .950355, .632141, .701876, .815712, .18, .18, .18, .990271, .985144, .979048, .288361, .288361, .156851];
const take = (name: string) => { const i = films.indexOf(`fn ${name}(`); return films.slice(i, films.indexOf('\n}', i) + 3); };
it('shows light as the old program did, blue heat as white and faint gas as deep red', () => {
  const n = OLD_FILMS['disc-glow'].print.numbers, out = new Float32Array(LIGHT.length), code = `@group(0) @binding(0) var<storage, read> light: array<f32>; @group(0) @binding(1) var<storage, read_write> out: array<f32>;
${take('glow_film')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let i = 3u * id.x; let y = glow_film(vec3f(light[i], light[i + 1u], light[i + 2u]), vec4f(${n.map(x => x.toFixed(4)).join(', ')})); out[i] = y.x; out[i + 1u] = y.y; out[i + 2u] = y.z; }`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [LIGHT.length / 3, 1, 1], { 0: { 0: new Float32Array(LIGHT), 1: out } });
  out.forEach((x, i) => expect(x, `number ${i}`).toBeCloseTo(SHOWN[i]!, 4));
});
it('is exposed and flared as the old program was', () => { const f = OLD_FILMS['disc-glow']; expect(f.meter).toEqual({ key: 8, share: .99, all: true }); expect(f.lens.glare).toBe(.065); expect(f.lens.lobes.reduce((t, l) => t + l[1], 0)).toBeCloseTo(1, 9); });
it('prints each disc as the study did, and leaves discs alone that it printed otherwise', () => {
  const of = (state: string) => glowing([{ hole: { disc: { state } } } as unknown as Sphere]);
  expect(of('thin').film).toBe('disc-glow'); expect(of('opaque').film).toBe('disc-glow'); expect(of('thick')).toMatchObject({ film: 'disc-thick', white: 13000 }); expect(OLD_FILMS['disc-thick'].print.numbers.slice(0, 2)).toEqual([1.9, 2.6]);
  expect(of('torn')).toEqual({}); expect(of('hot')).toEqual({}); expect(glowing([])).toEqual({});
});
