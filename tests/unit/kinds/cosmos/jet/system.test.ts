import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser, WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { parsecM } from '../../../../../src/core/physics/constants';
import { phaseHg } from '../../../../../src/core/physics/light/phase.twin';
import { childFrame, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { DEBUG } from '../../../../../src/engine/run/config/debug-overlay';
import { VT_FLOW_BINDINGS } from '../../../../../src/engine/render/volume/bindings';
import type { Cell, WorldLevel } from '../../../../../src/engine/render/level/world';
import blackHolesPlug from '../../../../../src/kinds/cosmos/black-hole/plug';
import jetsPlug from '../../../../../src/kinds/cosmos/jet/plug';
import { FLOW_RECORD_BYTES, jetVolumePrims, packStoredFlowGpu } from '../../../../../src/kinds/cosmos/jet/picture';
import { compareHeartEpochs, createJetHistoryCache, resolveJet } from '../../../../../src/kinds/cosmos/jet/resolve';
import { flowShaderSource } from '../../../../../src/kinds/cosmos/jet/shader';
import galaxyPlug from '../../../../../src/makers/cosmos/galaxy/laws/plug';
import lightPlug from '../../../../../src/makers/shared/light/plug';
import { loadYoungStarFlow } from '../../../../../src/makers/cosmos/jets/stored-flow';
import { relativisticBeaming } from '../../../../../src/makers/cosmos/jets/synchrotron';
import agesPlug from '../../../../../src/session/ages/plug';
import { facesFor } from '../../../../../src/session/plug/faces';
import { readPlugs } from '../../../../../src/session/plug/read.mjs';
import { momentAtCosmicGyr, momentFromDeltaGyr } from '../../../../../src/universe/ages/cosmic-time';
import { stateAt } from '../../../../../src/universe/ages/face';
import { NONE } from '../../../../../src/universe/common';
import type { Spec } from '../../../../../src/universe/systems/record';
import { barePage, folderPlaces, places, read } from '../../../../../tools/checks/rules.mjs';
import { searchedTexts } from '../../../../../tools/checks/slop/comments.mjs';
import { repeatedPlaces, slopPlaces } from '../../../../../tools/checks/slop/index.mjs';
import { makeTestEye, sampleLevels } from '../../../engine/render/level/sample';
import { valueOf } from '../../../names/value';

const SEEDED_HEART = '10/24/-26/-27/0';
const ALL_PLUGS = [jetsPlug, blackHolesPlug, agesPlug, galaxyPlug, lightPlug];

describe('seeded galactic heart young vs old, young-star jets and tools', () => {
  it('resolves the same seeded galactic heart young and old with lobe growth and spectral ageing', async () => {
    const universe = { seed: 1, how: NONE };
    const take = facesFor(ALL_PLUGS, universe)(jetsPlug);
    const cache = createJetHistoryCache();
    const compared = valueOf(await compareHeartEpochs(take, universe, SEEDED_HEART, 12.84, 13.78, cache));

    expect(compared.young.domain).toBe('galactic-heart');
    expect(compared.old.domain).toBe('galactic-heart');
    expect(compared.young.causes.powerW).toBeGreaterThan(compared.old.causes.powerW);
    expect(compared.old.reachUnit).toBeGreaterThanOrEqual(compared.young.reachUnit);
    expect(compared.old.causes.ageMyr).toBeGreaterThan(compared.young.causes.ageMyr);
    expect(compared.young.causes.breakCoreGHz).toBeGreaterThan(compared.old.causes.breakCoreGHz);

    const repeat = valueOf(await resolveJet(take, universe, { address: SEEDED_HEART, moment: momentAtCosmicGyr(12.84) }));
    expect(repeat.reachUnit).toBe(compared.young.reachUnit);
    expect(repeat.causes.powerW).toBe(compared.young.causes.powerW);
    expect(repeat.causes.breakCoreGHz).toBe(compared.young.causes.breakCoreGHz);
  });

  it('resolves a young star during protostellar infall and reports nothing-there once mature', async () => {
    const universe = { seed: 1, how: NONE };
    const starSpec: Spec = { seed: 42, age: 4.5, mass: 1.1, metals: 0 };
    const starAddress = `${SEEDED_HEART}>0/0/0/0/19`;
    const youngMoment = momentFromDeltaGyr(-starSpec.age + 0.00008);
    const matureMoment = 0n;
    const fakeAges = {
      ...agesPlug,
      gives: {
        ages: {
          open: async () => ({
            async of({ address, moment }: { address: string; moment: bigint }) {
              if (address === starAddress) {
                const st = stateAt({ spec: starSpec }, moment);
                return st.ok ? { ok: true as const, value: st.value } : { ok: false as const, error: { kind: 'outside-law' as const, law: 'ages', says: st.error.kind } };
              }
              return { ok: false as const, error: { kind: 'nothing-there' as const, address, what: 'star' } };
            },
          }),
        },
      },
    };
    const take = facesFor([jetsPlug, fakeAges, galaxyPlug], universe)(jetsPlug);
    const youngJet = valueOf(await resolveJet(take, universe, { address: starAddress, moment: youngMoment }));
    expect(youngJet.domain).toBe('young-star');
    expect(youngJet.tubes).toHaveLength(2);
    expect(youngJet.storedFlow?.piece).toBe('young-star');
    expect(youngJet.causes.luminosityW).toBeGreaterThan(0);

    const mature = await resolveJet(take, universe, { address: starAddress, moment: matureMoment });
    expect(mature).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
  });

  it('answers through the jets verb (inspect, why, radio, bands, history, flow), doctor, fields and overlay view', async () => {
    const universe = { seed: 1, how: NONE };
    const take = facesFor(ALL_PLUGS, universe)(jetsPlug);
    const verb = jetsPlug.verbs![0]!;
    const peakMoment = momentAtCosmicGyr(12.84);

    const flowInfo = valueOf(await verb.answer({ ...universe, take, moment: 0n, address: null, args: ['flow'], flags: {} })) as { dims: number[]; pointCount: number };
    expect(flowInfo.dims).toEqual([768, 128, 128]);
    expect(flowInfo.pointCount).toBe(64);

    const inspected = valueOf(await verb.answer({ ...universe, take, moment: peakMoment, address: SEEDED_HEART, args: ['inspect'], flags: {} })) as { domain: string; powerW: number; pictureVolumes: number };
    expect(inspected.domain).toBe('galactic-heart');
    expect(inspected.powerW).toBeGreaterThan(1e34);
    expect(inspected.pictureVolumes).toBeGreaterThan(0);

    const why = valueOf(await verb.answer({ ...universe, take, moment: peakMoment, address: SEEDED_HEART, args: ['why'], flags: {} })) as { why: string };
    expect(why.why).toContain('Blandford-Znajek');

    const radio = valueOf(await verb.answer({ ...universe, take, moment: peakMoment, address: SEEDED_HEART, args: ['radio'], flags: {} })) as { head: { breakGHz: number }; core: { breakGHz: number } };
    expect(radio.head.breakGHz).toBeGreaterThan(radio.core.breakGHz);

    const bands = valueOf(await verb.answer({ ...universe, take, moment: peakMoment, address: SEEDED_HEART, args: ['bands'], flags: { band: 'visible,mid-ir,radio' } })) as { bands: { band: string; totalWatts: number }[] };
    expect(bands.bands.map(b => b.band)).toEqual(['visible', 'mid-ir', 'radio']);
    expect(bands.bands.find(b => b.band === 'radio')!.totalWatts).toBeGreaterThan(0);

    const history = valueOf(await verb.answer({ ...universe, take, moment: 0n, address: SEEDED_HEART, args: ['history'], flags: { young: '12.84', old: '13.78' } })) as { lobeGrowthRatio: number; breakShiftRatio: number };
    expect(history.lobeGrowthRatio).toBeGreaterThanOrEqual(1);
    expect(history.breakShiftRatio).toBeLessThan(1);

    expect(await verb.answer({ ...universe, take, moment: 0n, address: null, args: ['inspect'], flags: {} })).toMatchObject({ ok: false, error: { kind: 'usage' } });

    const health = await jetsPlug.doctor!({ ...universe, moment: peakMoment, address: SEEDED_HEART }, take);
    expect(health?.state).toBe('healthy');

    const fields = await jetsPlug.fields!.open();
    expect(fields.map(f => f.id)).toEqual(['galaxy.jetRadioFlux', 'galaxy.torusEscape']);
    const escapeSampler = valueOf(await fields[1]!.from!({ address: SEEDED_HEART, moment: peakMoment }, take));
    const sampleVal = escapeSampler({ point: { discKpc: [0, 0, 1] } } as Parameters<typeof escapeSampler>[0]);
    expect(typeof sampleVal).toBe('number');

    const frame = childFrame(universeFrame(), { kind: 'galaxy', id: SEEDED_HEART, unitPc: 1000 });
    const eye = makeTestEye(frame, [0, 120, 0], peakMoment);
    let wake = () => {};
    const waitWake = () => new Promise<void>(resolve => { wake = resolve; });
    const ready = waitWake();
    const world = await jetsPlug.world!.open({ ...universe, take, cause: () => 0, wake: () => wake() });
    const drawOverlay = (active: boolean, budget: number) => {
      const request = { ...eye, viewChanged: true, debug: { ...DEBUG, ...(active ? { system: 'jets/flow' } : {}) } };
      world.begin?.(request);
      const levels = world.levels({ request, camera: eye.camera, bodies: null });
      const galaxies: WorldLevel<Cell> = {
        here: () => [{ address: SEEDED_HEART, galaxy: { address: SEEDED_HEART, frame }, distanceM: 120 * 1000 * parsecM }],
        size: () => ({ distanceM: 120 * 1000 * parsecM, radiusM: 60 * 1000 * parsecM, errorM: 0 }),
        children: () => [],
        attached: () => Object.keys(levels),
        flat: () => {},
      };
      return sampleLevels({ roots: ['galaxies'], levels: { galaxies, ...levels } }, eye, budget);
    };
    expect(drawOverlay(false, 4).scene.lines.count).toBe(0);
    expect(drawOverlay(true, 4).scene.lines.count).toBe(0);
    await ready;
    expect(world.faults).toEqual([]);
    expect(drawOverlay(true, 4).scene.lines.count).toBeGreaterThan(20);
    expect(drawOverlay(false, 4).scene.lines.count).toBe(0);
  });

  it('executes flow.wgsl decode, bounds, Doppler, scatter, jitter and miss marching on WgslExec', () => {
    const probe = new Float32Array(13);
    const probeRecord = new Float32Array(FLOW_RECORD_BYTES / 4);
    probeRecord.set([10, 10, 10, 1], 16);
    probeRecord.set([2, 2, 2, 0], 32);
    const kernel = `${flowShaderSource()}
@group(0) @binding(0) var<storage, read_write> probe_out: array<f32>;
@compute @workgroup_size(1) fn probe_flow() {
  let dec = fl_decode_log(vec4f(0.0, 0.5, 1.0, 0.75), 4.0);
  let bounds = fl_box_bounds(vec3f(-5.0, 4.0, 4.0), vec3f(1.0, 0.0, 0.0), vec3f(10.0, 10.0, 10.0));
  let doppler = fl_doppler_factor(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 0.0, 1.0), 0.6);
  let scatter = fl_torus_scatter(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 0.0, -1.0), 1.0, 1.0, 0.0);
  let jitter = fl_pixel_jitter(vec2u(12u, 34u), 7u);
  let miss = fl_march_span(0u, vec3f(-5.0, 20.0, 4.0), vec3f(1.0, 0.0, 0.0), 0.0, 50.0, 1.0,
    vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0), vec3f(1.0), jitter);
  probe_out[0] = dec.x; probe_out[1] = dec.y; probe_out[2] = dec.z; probe_out[3] = dec.w;
  probe_out[4] = bounds.x; probe_out[5] = bounds.y;
  probe_out[6] = doppler;
  probe_out[7] = scatter;
  probe_out[8] = jitter;
  probe_out[9] = miss.light_rgb.x; probe_out[10] = miss.tau_dust;
  probe_out[11] = f32(miss.steps); probe_out[12] = f32(miss.reads);
}`;
    new WgslExec(new WgslParser().parse(kernel)).dispatchWorkgroups('probe_flow', 1, { 0: { 0: probe }, 1: { 27: probeRecord } });
    expect(probe[0]).toBe(0);
    expect(probe[1]).toBeCloseTo(0.01, 5);
    expect(probe[2]).toBeCloseTo(1, 5);
    expect(probe[3]).toBeCloseTo(0.1, 5);
    expect(probe[4]).toBeCloseTo(5, 5);
    expect(probe[5]).toBeCloseTo(15, 5);
    expect(probe[6]).toBeCloseTo(relativisticBeaming([0, 0, 1], [0, 0, 1], [1, 0, 0], 0.6).doppler, 5);
    expect(probe[7]).toBeCloseTo(Math.exp(-1) * (4 * Math.PI * phaseHg(1, 0)) + 0.22 * Math.exp(-0.3), 5);
    expect(probe[8]).toBeGreaterThanOrEqual(0);
    expect(probe[8]).toBeLessThan(1);
    expect(Array.from(probe.slice(9, 13))).toEqual([0, 0, 0, 0]);
  });

  it('validates plug card imports, WGSL shader struct/bindings, volume prim packing and repo rules', async () => {
    const plugs = await readPlugs(process.cwd());
    expect(plugs.some(p => p.id === 'jets')).toBe(true);

    const wgslCode = flowShaderSource();
    const rawWgsl = readFileSync('src/kinds/cosmos/jet/flow.wgsl', 'utf8');
    const words = JSON.parse(readFileSync('tools/checks/wgsl/words.json', 'utf8')) as {
      reserved: string[];
      legacy: string[];
      keywords: string[];
      contextual: string[];
    };
    const reserved = new Set([...words.reserved, ...words.legacy]);
    const declarations = new Set(['alias', 'const', 'fn', 'let', 'override', 'struct', 'var']);
    const stripped = rawWgsl.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    const tokens = stripped.match(/[A-Za-z_][A-Za-z0-9_]*|[{}()[\].,:;@<>+-=*/&|!]+/g) ?? [];
    const badIdentifiers: string[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const lexeme = tokens[i]!;
      const prev = tokens[i - 1];
      const next = tokens[i + 1];
      if (reserved.has(lexeme) || (words.keywords.includes(lexeme) && (declarations.has(prev ?? '') || prev === '.' || (next === ':' && !['default', 'true', 'false'].includes(lexeme))))) {
        badIdentifiers.push(lexeme);
      }
    }
    expect(badIdentifiers).toEqual([]);

    const reflect = new WgslReflect(wgslCode);
    const parsedFns = new Set(reflect.functions.map(f => f.name));
    const declaredFns = [...rawWgsl.replace(/\/\/.*$/gm, '').matchAll(/\bfn\s+(\w+)\s*\(/g)].map(m => m[1]!);
    expect(declaredFns.filter(name => !parsedFns.has(name))).toEqual([]);
    const flRec = reflect.structs.find(s => s.name === 'FlRecord');
    expect(flRec?.size).toBe(FLOW_RECORD_BYTES);
    const bindings = new Map([...reflect.storage, ...reflect.textures, ...reflect.samplers].map(b => [b.name, b.binding]));
    expect(bindings.get('fl_records')).toBe(VT_FLOW_BINDINGS.flows);
    expect(bindings.get('t_flow_vol')).toBe(VT_FLOW_BINDINGS.texture);
    expect(bindings.get('t_flow_map')).toBe(VT_FLOW_BINDINGS.map);
    expect(bindings.get('s_flow')).toBe(VT_FLOW_BINDINGS.sampler);

    const piece = valueOf(await loadYoungStarFlow());
    const packed = packStoredFlowGpu(piece);
    expect(packed.recordFloats.byteLength).toBe(FLOW_RECORD_BYTES);
    const universe = { seed: 1, how: NONE };
    const take = facesFor(ALL_PLUGS, universe)(jetsPlug);
    const rec = valueOf(await resolveJet(take, universe, { address: SEEDED_HEART, moment: momentAtCosmicGyr(12.84) }));
    const prims = jetVolumePrims(rec, [0, 0, 0], 1);
    expect(prims).toHaveLength(1);
    expect(prims[0]!.kind).toBe(6);

    const allFiles = read(process.cwd());
    const ownPrefix = (f: string) => f.startsWith('src/makers/cosmos/jets/') || f.startsWith('src/kinds/cosmos/jet/');
    const bare = barePage(allFiles);
    expect(bare.violations.filter(v => ownPrefix(v.file))).toEqual([]);
    expect(folderPlaces(allFiles).filter(v => ownPrefix(v.file))).toEqual([]);
    const ruleViolations = places(allFiles, bare).filter(v => ownPrefix(v.file));
    expect(ruleViolations).toEqual([]);

    const searched = searchedTexts(process.cwd());
    const slopViolations = [...allFiles.entries()]
      .filter(([f]) => ownPrefix(f))
      .flatMap(([f, text]) => slopPlaces(f, text, searched));
    expect(slopViolations).toEqual([]);
    expect(repeatedPlaces(allFiles).filter(v => ownPrefix(v.file))).toEqual([]);
  }, 150_000);
});
