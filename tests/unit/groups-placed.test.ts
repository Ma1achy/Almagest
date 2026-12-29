import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import source from '../../src/engine/volume/shaders/stellar-field.wgsl?raw';
import { groupsPlaced, isAccepted, showcaseRegions } from '../../src/makers/galaxy/generator';
import { namedClouds } from '../../src/makers/galaxy/generator/accepted/named-clouds';
import { ALL_SCENARIOS, findScenario } from '../../src/makers/galaxy/presets';
import { generateProceduralSplats } from '../../src/makers/galaxy/procedural';
import { stellarPattern } from '../../src/engine/volume/stellar-volume';
import { youngFace } from '../../src/makers/galaxy/scene/young-map';
import { mergerProgenitorParams } from '../../src/makers/galaxy/scene/galaxy-spec';

const fn = (name: string) => { const m = source.match(new RegExp(`\\nfn ${name}\\((.*\\}\\n|[\\s\\S]*?\\n\\}\\n)`)); if (!m) throw Error(name); return m[0]; };
/** The accepted disc's own light under 100 Myr on its plane, as the march asks for it: al_disc with the map's knots and skirt. */
function discAt(pattern: Float32Array, points: readonly (readonly [number, number])[], surf: readonly (readonly number[])[]): number[] {
  const data = new Float32Array(points.flatMap(([x, y], i) => [x, y, surf[i]![0]!, surf[i]![1]!]));
  const code = `
    struct Clip { disc: vec4f, bulge: vec4f }
    struct DiscLight { thick: f32, old: f32, young: vec3f }
    const stellar_sys = 0u;
    var<private> clips: array<Clip, 1> = array<Clip, 1>(Clip(vec4f(${[8, 9, 10, 11].map(i => pattern[i]!.toFixed(6)).join()}), vec4f(1.)));
    ${fn('sheet')}${fn('al_placed')}${fn('al_disc')}
    @group(0) @binding(0) var<storage, read_write> at: array<vec4f>;
    @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) gid: vec3u) {
      let q = at[gid.x];
      let d = al_disc(vec3f(q.xy, 0.), .02, vec4f(0., q.z, q.w, 0.), vec4f(0., 0., .03, .03), vec4f(0., .03, 0., .03));
      at[gid.x] = vec4f(d.young.x + d.young.y, 0., 0., 0.);
    }`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', points.length, { 0: [data] });
  return points.map((_, i) => data[4 * i]!);
}

describe('the groups of young stars of an accepted galaxy', () => {
  it('stand at their places in an ordinary galaxy, and reach the picture there', () => {
    const { structureCtx: ctx } = generateProceduralSplats(findScenario('barred')!.params), rows = ctx.young!;
    expect(isAccepted(ctx.params)).toBe(true);
    const n = 1024, half = 8, cell = 2 * half / n, map = youngFace(rows, n, half, ctx.youngStand).light, pattern = stellarPattern(ctx, half);
    const at = (i: number, j: number) => [map[2 * (j * n + i)]!, map[2 * (j * n + i) + 1]!] as const;
    // The brightest by surface light: where the map is at its height round it, and what the disc law makes of that.
    let best = 0;
    for (let i = 0; i < rows.length / 5; i++) { const s = (k: number) => rows[5 * k + 3]! / Math.max(rows[5 * k + 2]!, cell) ** 2; if (s(i) > s(best)) best = i; }
    const u = (rows[5 * best]! + half) / cell - .5, v = (rows[5 * best + 1]! + half) / cell - .5, near: [number, number][] = [];
    for (let j = Math.round(v) - 2; j <= Math.round(v) + 2; j++) for (let i = Math.round(u) - 2; i <= Math.round(u) + 2; i++) near.push([i, j]);
    const seen = discAt(pattern, near.map(([i, j]) => [(i + .5) * cell - half, (j + .5) * cell - half] as const), near.map(([i, j]) => at(i, j)));
    const top = near[seen.indexOf(Math.max(...seen))]!;
    expect(rows.length / 5).toBeGreaterThan(1000);
    expect(Math.max(...seen)).toBeGreaterThan(0);
    expect(Math.hypot(top[0] - u, top[1] - v)).toBeLessThanOrEqual(1.5);
  });

  it('stand in dust without the 64 round clouds of those pictures', () => {
    const clouds = (starGroups?: 'placed' | 'pattern') => namedClouds(generateProceduralSplats({ ...findScenario('barred')!.params, starGroups }).structureCtx.gas!).length;
    expect(clouds()).toBe(0); expect(clouds('pattern')).toBeGreaterThan(50);
  });

  it('and its regions come from the maker of every other galaxy: more of them, each fainter', () => {
    const made = (regionMaker?: 'today' | 'showcase') => { const { hii } = generateProceduralSplats({ ...findScenario('barred')!.params, regionMaker }).structureCtx; return { n: hii!.clusters.length, each: hii!.usedQ / hii!.clusters.length }; };
    const now = made(), before = made('showcase');
    expect(now.n).toBeGreaterThan(1.8 * before.n); expect(now.each).toBeLessThan(.7 * before.each);
    const home = findScenario('milky_way')!.params;
    expect([home, { ...home, starGroups: 'placed' as const }, { ...home, starGroups: 'placed' as const, regionMaker: 'today' as const }].map(showcaseRegions)).toEqual([true, true, false]);
  });

  it('are the accepted noise in a merger and in the Milky Way, unless it asks for them, and placed in every other galaxy', () => {
    const home = findScenario('milky_way')!.params;
    expect([groupsPlaced(home), showcaseRegions(home)]).toEqual([true, true]); expect(groupsPlaced({ ...home, starGroups: 'pattern' })).toBe(false);
    for (const s of ALL_SCENARIOS) expect(groupsPlaced(s.params), s.id).toBe(!s.params.mergerActive);
    const merging = ALL_SCENARIOS.find(s => s.params.mergerActive)!.params, one = { mass: 1, type: 'spiral' } as never;
    expect(groupsPlaced(mergerProgenitorParams(merging, 0, [one, one]))).toBe(false);
    expect(discAt(stellarPattern(undefined).fill(1), [[1, 0]], [[1, 1]])).toEqual([0]);
  });
});
