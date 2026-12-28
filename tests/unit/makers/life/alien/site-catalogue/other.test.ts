import { expect, it } from 'vitest';
import { OTHERS } from '../../../../../../src/makers/life/alien/species/others';
import { alienScene } from '../../../../../../src/makers/life/alien/site-catalogue/index';
import '../../../../../../src/makers/life/flora/trees/all';
import old from './other.reference.json';

// source: cloud/other-life
const ENGINES: Readonly<Record<string, readonly number[]>> = { slag: [1228968, 372000], brim: [1228968], clang: [1228968, 73260], tallow: [1228968, 165168], pan: [1837594, 73260], moor: [2058000], press: [1228968] };
it.each([...OTHERS])('%s has the shapes of the old place', id => {
  const was = old[id], { scene, view } = alienScene({ id }), left = was.mesh.map((q): [number, number, number] => [q[0]!, q[1]!, q[2]!]), strange: unknown[] = [];
  for (const m of scene.mesh) { let s = 0; for (let i = 0; i < 3 * m.nv; i++) s += m.p.a[i]!; const i = left.findIndex(q => q[0] === m.nv && q[1] === m.nt && Math.abs(q[2] - s) < 0.02 + 1e-6 * m.nv + 1e-7 * Math.abs(s)); if (i < 0) strange.push([m.nv, m.nt, +s.toFixed(2)]); else left.splice(i, 1); }
expect(left.map(q => q[1]).sort((a, b) => b - a), JSON.stringify(left)).toEqual([...ENGINES[id]!]); expect(strange.length, JSON.stringify(strange)).toBe(id === 'slag' ? 1 : 0); expect(view.eye).toEqual(was.eye); expect(view.sun).toEqual(was.sun);
}, 600_000);
