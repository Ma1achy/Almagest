import { expect, it } from 'vitest';
import { LOOKS, lookUniform } from '../../../../../src/engine/render/camera/graph/looks';
import type { OldFilmId } from '../../../../../src/engine/run/config/films';
import { newTone, screenOf } from './world-film';

const code = `${newTone()}\nfn coupled_shown(light: vec3f, at: vec2f) -> vec3f { return film_developed(light, look); }`;
const shown = (film: OldFilmId, light: readonly number[]) => screenOf(code, 'coupled_shown', lookUniform({ ...LOOKS.world, film }, 270, 1), new Float32Array(156).fill(1), [{ light: light.map(x => x / 1.4e5), at: [1, 1] }])[0]!;

// source: cloud/disc-volume-4 disc-volume/develop.py `curve` with toe 0 and film 1, run over these colours
it.each([
  ['disc-volume', [.5, .2, .03], [.42791, .11409, .00336]],
  ['disc-volume', [.05, .01, .001], [.04507, .00214, .00003]],
  ['disc-volume', [8, 6, 4], [.95421, .92304, .8463]],
  ['disc-volume-thick', [.2, .3, .5], [.21146, .36684, .60463]],
  ['disc-volume-thick', [.5, .2, .03], [.60463, .01628, 0]],
] as const)('develops %s as the original did: %j', (film, light, wanted) => {
  shown(film, light).forEach((x, c) => { expect(Math.abs(x - wanted[c]!)).toBeLessThan(2e-4); });
});

// source: cloud/compact-look-4 compact-look/scenes3.py `film3` run over these colours
it.each([[[.18, .18, .18], [.17798, .17798, .17798]], [[.5, .2, .1], [.66702, .18423, .0233]], [[4, 1, .5], [1, .53574, .46361]], [[.02, .03, .08], [.00553, .01135, .04043]], [[30, 30, 40], [.89735, .89735, 1]]] as const)('prints a nebula as the original did: %j', (light, wanted) => {
  shown('nebula-print', light).forEach((x, c) => { expect(Math.abs(x - wanted[c]!)).toBeLessThan(3e-4); });
});
