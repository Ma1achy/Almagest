import { expect, it } from 'vitest';
import { able, runNative } from '../../../../helpers/native';
import { viewByName } from '../../../../../../src/engine/render/views/debug/views.dev';
import { formOf } from '../../../../../../src/engine/render/views/view-forms.dev';
import { sampleCode } from '../../../../../../src/engine/render/matter/surface/shader';
import { surfaceChannels } from '../../../../../../src/engine/render/matter/surface/channels';
import { MatterTable } from '../../../../../../src/engine/render/matter/table';
import { plugs } from '../../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../../src/session/plug/faces';
import type { VerbAsk } from '../../../../../../src/session/plug/contract';
import type { MaterialRow } from '../../../../../../src/core/physics/matter/types';
import { NONE as how } from '../../../../../../src/universe/common';
import { valueOf } from '../../../../names/value';
import { NONE } from '../../../../../../src/core/physics/matter/types';

const bands = { channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]] as [number, number][][], z: 0 };
function openCard(id: typeof surfaceChannels[number]) {
  const owner = plugs.find(p => p.views?.some(card => card.id === id))!;
  const card = owner.views!.find(card => card.id === id)!;
  return { owner, card };
}

it('opens every material reading by name and identifies missing providers', () => {
  for (const [index, id] of surfaceChannels.entries()) {
    const { owner, card } = openCard(id);
    expect(viewByName(id)?.onBare, id).toEqual(formOf(owner.id, card));
    const form = formOf(owner.id, card, () => true)!;
    expect(form.waits).toBeUndefined();
    expect(form.look?.channel?.[0], id).toBe(index);
    expect(form.look?.unit, id).toBeTruthy();
    expect(form.scale, id).toBeTruthy();
    for (const lost of ['picture', 'light', 'substances'])
      expect(formOf(owner.id, card, face => face !== lost)?.waits, id).toContain(lost);
  }
});

const count = surfaceChannels.length;
const measured = [
  'roughness', 'metal', 'film', 'base-colour', 'small-shadows', 'scattering', 'share-1', 'share-2', 'share-3', 'share-4',
  'direct-light', 'shine', 'glow', 'hollows', 'wetness', 'clearness', 'grey-light', 'grey-material', 'film-layer',
  'layer-1', 'layer-2', 'layer-3', 'layer-4', 'relief-normal', 'relief-roughness',
];
const stride = count + measured.length;
const code = sampleCode() + `
@group(1) @binding(1) var<storage, read_write> numbers: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let incident = Incident(normalize(vec3f(1.0, 0.0, 0.2)), 0.005, vec3f(1, 2, 3), 0.25, vec3f(0.1), 1.0);
  let fp = select(0.0001, 1.0, id.x >= 2u);
  let n = vec3f(0, 0, 1);
  let s = surfaceSample(id.x % 2u, vec3f(0.125, 0.25, 0.0), n, n, fp, Cause(0.0, 0.5, 1.0, 0.3), select(-1.0, 7.0, id.x < 2u), incident);
  let offset = id.x * ${stride}u;
  for (var i = 0u; i < ${count}u; i++) {
    numbers[offset + i] = materialReading(s, i).w;
  }
  let at = offset + ${count}u;
  reliefSlope2 = 0.0;
  let r = unpack_material(id.x % 2u);
  let young = mat_young(r, vec3f(0.125, 0.25, 0.0), n, fp, Cause(0.0, 0.5, 1.0, 0.3));
  numbers[at + 24u] = reliefSlope2;
  let m = mat_at(id.x % 2u, vec3f(0.125, 0.25, 0.0), n, fp, Cause(0.0, 0.5, 1.0, 0.3));
  let skin = matter_skin(m);
  numbers[at] = skin.rough;
  numbers[at + 1u] = 1.0 - skin.clear;
  numbers[at + 2u] = m.film_um;
  numbers[at + 3u] = rec709_luma(skin.sent + skin.mirror);
  numbers[at + 4u] = m.shade;
  numbers[at + 5u] = rec709_luma(matter_sky(skin, incident.sky, n));
  for (var k = 0u; k < 4u; k++) {
    numbers[at + 6u + k] = m.share[k];
    numbers[at + 19u + k] = -1.0;
    if m.sub[k] != NO_ROW {
      let sub = substance_row(m.sub[k]);
      numbers[at + 19u + k] = rec709_luma(sub.sent + sub.mirror);
    }
  }
  let sunlight = matter_sun(skin, incident.sun, incident.angularRadiusRad, n);
  let direct = incident.direct * (1.0 - incident.shadow);
  numbers[at + 10u] = rec709_luma(sunlight * direct);
  var shineOnly = skin;
  shineOnly.sent = vec3f(0.0);
  numbers[at + 11u] = rec709_luma(matter_sun(shineOnly, incident.sun, incident.angularRadiusRad, n) * direct);
  let emission = matter_warm(skin, m.kelvin) + matter_lamp(m);
  numbers[at + 12u] = rec709_luma(emission);
  numbers[at + 13u] = 1.0 - skin.open;
  numbers[at + 14u] = m.wet;
  numbers[at + 15u] = rec709_luma(skin.through);
  let greySun = vec3f(rec709_luma(incident.direct)) * (1.0 - incident.shadow);
  let greySky = vec3f(rec709_luma(incident.sky));
  numbers[at + 16u] = rec709_luma(sunlight * greySun + matter_sky(skin, greySky, n) + emission);
  var card: Skin;
  card.n = n;
  card.sent = vec3f(0.18);
  card.rough = 1.0;
  card.clear = 1.0;
  card.open = 1.0;
  let plain = matter_sun(card, incident.sun, incident.angularRadiusRad, n);
  numbers[at + 17u] = rec709_luma(plain * direct + matter_sky(card, incident.sky, n));
  let film = substance_row(m.film);
  numbers[at + 18u] = rec709_luma(film.sent + film.mirror);
  numbers[at + 23u] = degrees(acos(clamp(skin.n.z, -1.0, 1.0)));
}`;

it.runIf(able)('reads every channel of seeded stone and metal near and far in the table shader', async () => {
  const owner = plugs.find(p => p.id === 'stuffs')!, stuff = owner.verbs!.find(v => v.name === 'stuff')!;
  const seed = 42, take = facesFor(plugs, { seed, how })(owner);
  const recipes = await Promise.all(['granite', 'worn steel'].map(async name => {
    const ask: VerbAsk = { args: ['recipe', name], flags: {}, moment: 0n, address: '', seed, how, take };
    return (valueOf(await stuff.answer(ask)) as { recipe: MaterialRow }).recipe;
  }));
  const table = new MatterTable();
  recipes.forEach(row => table.add(row));
  const numbers = runNative(code, [table.words(bands), new Float32Array(4 * stride)], 4);
  for (let i = 0; i < 4; i++) {
    const row = recipes[i % 2]!;
    const values = Object.fromEntries(surfaceChannels.map(name => {
      const { owner, card } = openCard(name);
      const slot = formOf(owner.id, card, () => true)!.look!.channel![0];
      return [name, numbers[stride * i + slot]!];
    }));
    for (const name of surfaceChannels) expect(Number.isFinite(values[name]), name).toBe(true);
    const expected = numbers.subarray(i * stride + count, (i + 1) * stride);
    expect(measured.map(name => values[name])).toEqual([...expected]);
    expect(values.family).toBe(row.family);
    expect(values.pattern).toBe(row.form);
    expect(values.height).toBeCloseTo(row.reliefM, 4);
    expect(values.cause).toBe(i < 2 ? 7 : -1);
    expect(values['surface-age']).toBeCloseTo(.3);
    expect(values.shadow).toBe(.25);
    expect(values['shape-normal']).toBeCloseTo(0);
    expect(values['relief-normal']).toBeCloseTo(values['normal-difference']!);
    expect(values['grain-size']).toBeCloseTo(i % 2 ? row.own[7]! : row.piece.length, 4);
    expect(values['grain-pixels']).toBeCloseTo(values['grain-size']! / (i >= 2 ? 1 : .0001), 3);
    expect(values['direct-light']).toBeGreaterThanOrEqual(values.shine!);
    expect(values.roughness).toBeGreaterThan(0);
    expect(values.metal).toBeGreaterThanOrEqual(0);
    expect(values['base-colour']).toBeGreaterThan(0);
    expect(values['grey-light']).toBeGreaterThan(0);
    expect(values['grey-material']).toBeGreaterThan(0);
    expect(values.scattering).toBeGreaterThan(0);
    expect(values.glow).toBe(0);
    expect(values.clearness).toBe(0);
    expect(values.wetness).toBe(0);
    expect(values.hollows).toBe(0);
    expect(values['small-shadows']).toBeGreaterThan(0);
    expect(values.film).toBeGreaterThanOrEqual(0);
    expect(values['film-layer']).toBeGreaterThan(0);
    expect(values['relief-roughness']).toBeGreaterThanOrEqual(0);
    let sum = 0;
    row.sub.forEach((sub, k) => {
      sum += values['share-' + (k + 1)]!;
      expect(values['layer-' + (k + 1)]! >= 0).toBe(sub !== NONE);
    });
    expect(sum).toBeCloseTo(1);
  }
});
