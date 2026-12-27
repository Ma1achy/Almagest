import { resolveWgslModule } from '../../src/engine/gpu/wgsl-modules';
import { resolveShaderImports } from '../../src/engine/shader-imports';
import { skyAndLensingShaderCode, SKY_AND_LENSING_SOURCES } from '../../src/engine/light/sky/sky-and-lensing-shader';
import { wingsCode } from '../../src/engine/gpu/telescope-wings';
import { VT_MARCH_WGSL } from '../../src/engine/volume/fill';
import { marchWith } from '../../src/engine/volume/march-wgsl';
import { KS_PREP_WGSL } from '../../src/engine/volume/kernel-prep';
import { STARLIGHT_FILL_WGSL, STARLIGHT_PASS_WGSL } from '../../src/engine/volume/starlight';
import { KINDS } from '../../src/kinds';
import * as host from '../../src/engine/surface/pipes';
import { partsKey } from '../../src/engine/body/parts';
import { markedTrace } from '../../src/engine/body/pass';
import { groundTrace, listedTrace } from '../../src/engine/body/tile-code';
import { sets as visited } from '../../tests/unit/engine/trace-sets';
import { mixes, parts, smoky, tileKernels } from '../../tests/unit/engine/trace-parts';
import { withFume, fumePart } from '../../src/engine/body/fume';

const files = import.meta.glob<string>(['../../src/engine/camera/shaders/telescope*.wgsl', '../../src/engine/camera/shaders/meter-bins.wgsl',
  '../../src/engine/volume/shaders/light-planes*.wgsl', '../../src/engine/volume/shaders/dust-depths.wgsl', '../../src/engine/shaders/scene-records.wgsl'],
{ eager: true, query: '?raw', import: 'default' });
const sources = { ...SKY_AND_LENSING_SOURCES, ...Object.fromEntries(Object.entries(files).map(([path, code]) => [path.slice('../../src/'.length), code])) };
const telescope = (name: string, packed = false) => resolveWgslModule('engine/camera/shaders/telescope' + name + '.wgsl', packed ?
  { ...sources, 'engine/volume/shaders/light-planes-float.wgsl': sources['engine/volume/shaders/light-planes-packed.wgsl']! } : sources);

export function traceParts(key: string) {
  return key === 'bare' ? [] : key.split('+').map(id => {
    const part = [...parts, fumePart].find(p => p.id === id);
    if (!part) throw Error(`Choose a trace part from ${[...parts, fumePart].map(p => p.id).join(', ')}`);
    return part;
  });
}

export function* frameKernels(all = false, sets: string[] = [], combinations = false): Generator<[string, string]> {
  yield* tileKernels();
  const keys = new Set(['bare', 'star', 'living', 'living+star+rings+mist', ...sets]);
  if (all) for (const key of visited().keys()) keys.add(key || 'bare');
  for (const key of keys) {
    const on = traceParts(key);
    keys.add(partsKey(groundTrace(on)) || 'bare');
    yield ['body-' + key, listedTrace(markedTrace(on))];
  }
  if (combinations) for (const group of [mixes, smoky]) for (const [key, code] of Object.entries(group(markedTrace))) yield [key, listedTrace(code)];
  yield ['march', resolveShaderImports(marchWith(VT_MARCH_WGSL), 'engine/volume/shaders/dust-volume-march.wgsl')];
  yield ['prep', KS_PREP_WGSL];
  yield ['starlight-fill', STARLIGHT_FILL_WGSL];
  yield ['starlight', STARLIGHT_PASS_WGSL];
  yield ['display', skyAndLensingShaderCode()];
  yield ['bright', telescope('-bright')];
  yield ['pyramid', telescope('-pyramid')];
  for (const packed of [false, true]) {
    for (const name of ['', '-meter', '-split']) yield ['telescope' + name + (packed ? '-packed' : ''), telescope(name, packed)];
    yield [packed ? 'wings-packed' : 'wings', wingsCode(packed)];
  }
  for (const [id, make] of Object.entries({ ground: host.groundCode, join: host.joinCode, points: host.pointsCode,
    spots: host.spotsCode, loose: host.looseCode, draw: host.looseDrawCode, touch: host.touchCode, panes: host.panesCode, mirror: host.mirrorCode })) yield ['items-' + id, make()];
  yield ['items-join-points', host.joinCode(true)];
  yield ['items-mirror-panes', host.mirrorCode(true)];
  for (const k of all ? KINDS : KINDS.slice(0, 1)) {
    yield ['see-' + k.id, host.seeCode(k)];
    yield ['shade-' + k.id, host.shadeCode(k)];
    yield ['light-' + k.id, host.lightCode(k)];
    yield ['light-fume-' + k.id, withFume(host.lightCode(k))];
  }
}
