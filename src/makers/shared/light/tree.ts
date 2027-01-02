import { add, dot, len, scale, sub, unit } from '../../../core/math/vec';
import { phaseCs, INV_FOUR_PI } from '../../../core/physics/light/phase.twin';
import type { LightFault } from '../../../core/physics/light/spectrum/fault';
import { failed, succeeded, type Result } from '../../../core/result';
import { placeKey, placeParts, type TileAt, WHOLE_UNIVERSE } from '../../../universe/address/place-key';
import type { Vec3 } from './records';
import type { ResolvedLightSource } from './sources/records';

// source: the eight strong sources of sourcesForPlace, shared by surfaces and volumes.
export const LAMP_LIMIT = 8;

export interface LampSample {
  readonly pixelRad: number;
  readonly normal: Vec3;
  readonly toEye: Vec3;
  readonly asymmetryG: number;
}

export interface LampSum {
  count: number;
  irradianceWm2: number;
  surfaceWm2: number;
  airWm2Sr: number;
  netFluxVectorWm2: Vec3;
}

export interface LampBeam extends LampSum {
  readonly address: string;
  readonly direction: Vec3;
}

export interface LampPacket {
  readonly beams: readonly LampBeam[];
  readonly rest: LampSum;
}

interface Branch {
  address: string;
  children: Map<string, Branch>;
  own: ResolvedLightSource[];
}

export function validLampTile({ face, level, i, j }: TileAt): boolean {
  const across = 2 ** level;
  return [face, level, i, j, across].every(Number.isSafeInteger) && face >= 0 && face < 6 &&
    level >= 0 && Math.min(i, j) >= 0 && Math.max(i, j) < across;
}

export function tileLineage({ face, level, i, j }: TileAt): TileAt[] {
  const tiles: TileAt[] = [];
  for (let depth = 0; depth <= level; depth++) {
    const span = 2 ** (level - depth);
    tiles.push({ face, level: depth, i: Math.floor(i / span), j: Math.floor(j / span) });
  }
  return tiles;
}

function lineage(address: string): Result<string[], LightFault> {
  const parsed = placeParts(address);
  if (!parsed.ok || placeKey(parsed.value) !== address)
    return failed({ kind: 'invalid-address', address, why: 'Give a canonical place key for each lamp.' });
  const { galaxy, star, body, ground, thing } = parsed.value;
  const keys = [galaxy];
  if (star) keys.push(placeKey({ galaxy, star }));
  if (body) keys.push(placeKey({ galaxy, star, body }));
  if (ground) {
    if (!validLampTile(ground))
      return failed({ kind: 'invalid-address', address, why: 'Give a cube tile whose indices fit its level and safe integer precision.' });
    for (const tile of tileLineage(ground)) keys.push(placeKey({ galaxy, star, body, ground: tile }));
  }
  if (thing) keys.push(address);
  return succeeded(keys);
}

function emptySum(): LampSum {
  return { count: 0, irradianceWm2: 0, surfaceWm2: 0, airWm2Sr: 0, netFluxVectorWm2: [0, 0, 0] };
}

function include(sum: LampSum, beam: LampSum) {
  sum.count += beam.count;
  sum.irradianceWm2 += beam.irradianceWm2;
  sum.surfaceWm2 += beam.surfaceWm2;
  sum.airWm2Sr += beam.airWm2Sr;
  sum.netFluxVectorWm2 = add(sum.netFluxVectorWm2, beam.netFluxVectorWm2);
}

export function lampPacket(sources: readonly ResolvedLightSource[], sample: LampSample,
  diffuseWm2: number, up?: Vec3): Result<LampPacket, LightFault> {
  const { pixelRad, asymmetryG } = sample;
  if (!(pixelRad > 0 && pixelRad <= Math.PI && Math.abs(asymmetryG) < 1 &&
    [len(sample.normal), len(sample.toEye)].every(x => Number.isFinite(x) && x > 0)))
    return failed({ kind: 'unphysical-parameter', parameter: 'lamp sample', value: pixelRad,
      expected: 'Supply a pixel angle in (0, pi], two nonzero directions and an asymmetry between -1 and 1.' });
  const normal = unit(sample.normal), toEye = unit(sample.toEye);
  const root: Branch = { address: WHOLE_UNIVERSE, children: new Map(), own: [] };
  for (const source of sources) {
    const keys = lineage(source.viaAddress ?? source.address);
    if (!keys.ok) return keys;
    let node = root;
    for (const address of keys.value) {
      let child = node.children.get(address);
      if (!child) {
        child = { address, children: new Map(), own: [] };
        node.children.set(address, child);
      }
      node = child;
    }
    node.own.push(source);
  }

  // source: Angular separation on the unit sphere is twice the arcsine of half the chord.
  const chord = 2 * Math.sin(pixelRad / 2);
  type Cone = LampBeam & { extent: number };
  function resolve(node: Branch): Cone[] {
    const beams: Cone[] = [];
    for (const source of node.own) {
      const { direction, irradianceWm2 } = source;
      beams.push({ address: node.address, count: 1, direction, irradianceWm2, extent: 2 * Math.sin(source.angularHalfWidthRad / 2),
        surfaceWm2: irradianceWm2 * Math.max(0, dot(normal, direction)),
        airWm2Sr: irradianceWm2 * phaseCs(-dot(toEye, direction), asymmetryG),
        netFluxVectorWm2: scale(direction, irradianceWm2) });
    }
    for (const child of node.children.values()) {
      for (const beam of resolve(child)) beams.push(beam);
    }
    if (beams.length < 2 || !node.address) return beams;
    const sum = emptySum();
    for (const beam of beams) include(sum, beam);
    const direction = unit(sum.netFluxVectorWm2);
    let extent = 0;
    for (const beam of beams) {
      extent = Math.max(extent, len(sub(beam.direction, direction)) + beam.extent);
      if (extent > chord / 2) return beams;
    }
    return [{ ...sum, direction, extent, address: node.address }];
  }
  const beams = resolve(root);
  beams.sort((a, b) => b.irradianceWm2 - a.irradianceWm2 || (a.address < b.address ? -1 : a.address > b.address ? 1 : 0));
  const rest = emptySum();
  // source: Isotropic diffuse light has mean positive cosine 1/4 on the sphere, (1 + cos tilt)/4 on the upper hemisphere.
  rest.irradianceWm2 = diffuseWm2;
  rest.surfaceWm2 = diffuseWm2 * (1 + (up ? dot(normal, up) : 0)) / 4;
  rest.airWm2Sr = diffuseWm2 * INV_FOUR_PI;
  if (up) rest.netFluxVectorWm2 = scale(up, diffuseWm2 / 2);
  for (let i = LAMP_LIMIT; i < beams.length; i++) include(rest, beams[i]!);
  return succeeded({ beams: beams.slice(0, LAMP_LIMIT), rest });
}
