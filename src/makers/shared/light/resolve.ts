import { BoundedMap } from '../../../core/memory/cache';
import { failed, succeeded, type Result } from '../../../core/result';
import { openCatalogue } from '../../../universe/catalogue';
import type { Moment } from '../../../universe/time/clock';
import { NONE, type Common } from '../../../universe/common';
import type { Address, GalaxyRecord } from '../../../universe/interface';
import { nowIn } from '../../../universe/time/now';
import { drawnParams } from '../../cosmos/galaxy/catalogue/census-drawn';
import type { LightFault } from '../../../core/physics/light/spectrum/fault';
import type { LightAddress, PhysicalLightRecord } from './records';
import { resolveSample } from './samples/records';

export interface ResolveOptions {
  readonly seed?: number;
  readonly how?: Common;
}

const CATALOGUE_CACHE = new BoundedMap<number, ReturnType<typeof openCatalogue>>(8);

function catalogueFor(seed: number): ReturnType<typeof openCatalogue> {
  return CATALOGUE_CACHE.getOrMake(seed, () => openCatalogue({ seed }));
}

export function galaxyRecordOf(address: string, { galaxy, nucleus }: GalaxyRecord): PhysicalLightRecord {
  return {
    kind: 'the-web',
    address,
    target: 'galaxy',
    galaxyParams: drawnParams(galaxy),
    stellarMassMsun: galaxy.stars,
    haloMassMsun: galaxy.halo,
    sfrMsunYr: galaxy.sfr,
    activeNucleusErgS: nucleus,
    redshiftZ: galaxy.z,
  };
}

function parseHaloAddress(spec: string): Address | null {
  const n = spec.split('/').map(Number);
  return n.length > 4 && n.length < 10 && n.every(Number.isSafeInteger) && n[0]! > 5 && n[0]! < 13 ? { level: n[0]!, cell: [n[1]!, n[2]!, n[3]!], path: n.slice(4) } : null;
}

export function resolveLightAddress(
  address: LightAddress,
  moment: Moment,
  options: ResolveOptions = {},
): Result<PhysicalLightRecord, LightFault> {
  if (typeof address !== 'string') {
    if (!address || typeof address.address !== 'string' || !address.address.trim()) {
      return failed({ kind: 'invalid-address', address: String(address), why: 'record address must be non-empty' });
    }
    return succeeded(address);
  }

  const trimmed = address.trim();
  const seed = options.seed ?? 1;
  const how = options.how ?? NONE;
  if (trimmed === 'first-light') return succeeded({ kind: 'first-light', address: trimmed, areaM2: 1 });
  if (trimmed.startsWith('sample:')) return resolveSample(trimmed, moment, seed, how);
  if (!trimmed.startsWith('galaxy:')) {
    return failed({ kind: 'invalid-address', address, why: 'use galaxy:LEVEL/X/Y/Z/SLOT, first-light, a record, or sample:KIND:NAME' });
  }
  const halo = parseHaloAddress(trimmed.slice('galaxy:'.length));
  if (!halo) return failed({ kind: 'invalid-address', address, why: 'a galaxy is galaxy:LEVEL/X/Y/Z/SLOT with LEVEL 6 to 12' });
  const found = catalogueFor(seed).recordNow(halo, nowIn(how, moment).eta);
  if (!found.ok) return failed({ kind: 'unknown-target', address: trimmed, missing: `galaxy (${found.error.message})` });
  return succeeded(galaxyRecordOf(trimmed, found.value));
}
