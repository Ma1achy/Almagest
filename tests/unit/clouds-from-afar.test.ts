import { afterEach, describe, expect, it } from 'vitest';
import glow from '../../src/shaders/photometric/volume/sample/glow.wgsl?raw';
import subspans from '../../src/shaders/photometric/march/subspans.wgsl?raw';
import cursor from '../../src/shaders/photometric/volume/sample/cursor.wgsl?raw';
import gas from '../../src/shaders/photometric/volume/sample/gas.wgsl?raw';
import origin from '../../src/photometric/volume/origin.ts?raw';
import host from '../../src/photometric/volume/host.ts?raw';
import volume from '../../src/photometric/dust-volume.ts?raw';
import { cameraFrame, defaultCamera } from '../../src/core/camera';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { SCENARIO_BY_ID } from '../../src/photometric/presets';
import { prepareGasMaps } from '../../src/photometric/generator/accepted/gas-maps';
import { TAU_PER_H } from '../../src/photometric/physics/dust/gas-map-parts';
import { cloudsAt } from '../../src/photometric/volume/origin';

afterEach(() => new Promise<void>(done => { setTimeout(done); }));
const galaxy = (more: object) => generateProceduralSplats({ ...SCENARIO_BY_ID.get('milky_way')!.params, ...more }).structureCtx;
/** Dust of the dense clouds in the map: tau_V times scene units^2. */
const dense = (maps: ReturnType<typeof prepareGasMaps>, k: number) => maps.rows.reduce((s, q) => s + q.clumped * 2 * Math.PI * (q.r / k) ** 2, 0) * maps.lnSpan / maps.rows.length;

describe('the giant clouds round the regions of the Milky Way with its groups placed', () => {
  it('are bodies from inside and part of the gas map from outside, with the same dust', () => {
    const ctx = galaxy({ starGroups: 'placed', regionMaker: 'showcase' }), k = ctx.gas!.kpcPerUnit, clouds = ctx.hii!.clusters.filter(c => c.cloudGas);
    const maps = prepareGasMaps(ctx.gas!, ctx, 256, 256, true), none = prepareGasMaps(ctx.gas!, { ...ctx, hii: { ...ctx.hii!, clusters: ctx.hii!.clusters.map(c => ({ ...c, cloudGas: undefined })) } }, 256, 256, true);
    expect(clouds.length).toBeGreaterThan(50);
    expect(maps.lent).toBeGreaterThan(.1);
    // What the clouds took from the map is what comes back to it.
    expect(dense(maps, k) * (1 + maps.lent) / dense(none, k)).toBeCloseTo(1, 6);
    const at = (kpc: number[]) => cloudsAt(maps.lent, kpc);
    // The three cameras of the page's check, as the renderer hands them on: from the Sun, through the disc, and seen whole, where the origin is the galaxy's middle and only the eye is far off.
    const views = { start: { ...SCENARIO_BY_ID.get('milky_way')!.camera.pose }, flight: { mode: 'fly', flyPos: [.5950021486892996, 0, .021602319836087062], flyQuat: [.5, -.5, .5, .5], fovYDeg: 40 },
      face: { mode: 'orbit', inclDeg: 0, azDeg: 93.84305381902988, paDeg: 0, zoom: .8491910888835824, sensorShortMm: 9.45, focalLength_mm: 23652.77262670653, orbitDistance: 20959.565958182608 } };
    const seen = Object.fromEntries(Object.entries(views).map(([name, v]) => {
      const { eye, origin: turn } = cameraFrame({ ...defaultCamera(756, 472), ...v } as never), kpc = [...eye].map(x => x * k);
      console.log(`dust, ${name}: eye ${Math.hypot(...kpc).toFixed(2)} kpc from the centre, ${kpc[2]!.toFixed(3)} over the plane; origin ${(Math.hypot(...turn) * k).toFixed(2)} kpc; bodies gone ${at(kpc)[1]}`);
      return [name, at(kpc)];
    }));
    expect(seen.start).toEqual([0, 0]); expect(seen.flight).toEqual([0, 0]);
    expect(seen.face![0]).toBeCloseTo(maps.lent, 6); expect(seen.face![1]).toBe(1);
    // On the way out, over the pole or along the plane, the bodies' dust and the map's add up to the same everywhere, and nothing jumps: the bodies weighed one by one.
    const bodies = clouds.reduce((s, c) => s + c.cloudGas! * TAU_PER_H * 10 ** c.logZ / (1000 * k) ** 2, 0) * maps.kept, sum = (eye: number[]) => { const [back, gone] = at(eye); return dense(maps, k) * (1 + back) + bodies * (1 - gone); };
    console.log('dust in bodies', bodies.toFixed(4), 'in the map', dense(maps, k).toFixed(4), 'in all along the plane at 8, 16, 30 kpc', [8, 16, 30].map(d => sum([d, 0, 0]).toFixed(4)).join(' '), 'over the pole at 3, 5, 10', [3, 5, 10].map(d => sum([0, 0, d]).toFixed(4)).join(' '));
    let step = 0;
    for (const way of [[1, 0, 0], [0, 0, 1], [.7, 0, .7]]) for (let d = 0; d < 30; d += .1) {
      const here = way.map(x => x * d), next = way.map(x => x * (d + .1));
      expect(sum(here) / sum([0, 0, 0])).toBeCloseTo(1, 3);
      step = Math.max(step, at(next)[1]! - at(here)[1]!);
    }
    expect(step).toBeLessThan(.06); expect(at([0, 0, 7])[1]).toBe(1); expect(at([20, 0, 0])[1]).toBe(1);
    expect(origin).toContain('out.set(cloudsAt(row(VtSysRow.afar)[0]!, eye.map(x => x * kpcPerUnit!)), 4 * (VtSysRow.afar - VtSysRow.anchor));');
    expect(host).toContain('eyes[i]!)'); expect(volume.match(/setOrigin\((this\.)?origin, /g)).toHaveLength(2);
    // The march takes both numbers from that row.
    expect(glow).toMatch(/vt_hit_add\(hits, tg, \(1\.0 - show\) \* \(1\.0 - vt_tables\[vt_systems\[sys\]\.tables\.x \+ VT_SYS_AFAR\]\.y\)/);
    expect(gas.match(/g\.clumped \+= aux\.w \* edge \* \(1\.0 \+ vt_tables\[vt_systems\[sys\]\.tables\.x \+ VT_SYS_AFAR\]\.x\)/g)).toHaveLength(2);
  }, 120000);

  it('are counted in both bounds that tell the march how much dust a stretch can hold', () => {
    expect(gas).toContain('fn vt_afar_most(sys: u32) -> f32 { return 1.0 + vt_tables[vt_systems[sys].tables.x + VT_SYS_AFAR].x; }');
    expect(cursor).toContain('span.kappa_max = kb.y * lw * vt_afar_most(span.sys[0]);');
    expect(subspans).toContain('tau_disc += (k_fast_int + k_slow_int) * phi_max * vt_afar_most(sys);');
  });

  it('stay as they were where the stars are noise', () => {
    const ctx = galaxy({ starGroups: 'pattern', regionMaker: 'showcase' });
    expect(prepareGasMaps(ctx.gas!, ctx, 256, 256, true).lent).toBe(0);
  }, 120000);
});
