import type { AnswerFault, Take } from '../../../universe/address/faces';
import { askSpectrum } from './inspect/spectrum';
import type { LightFault } from '../../../core/physics/light/spectrum/fault';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Moment } from '../../../universe/time/clock';
import type { Common } from '../../../universe/common';
import { TWELVE_BANDS, bandAroundUm, bandByName, bandFromEv, bandFromHz, bandFromUm, type SpectralBand } from '../../../core/physics/light/spectrum/bands';
import { keepEnergy } from './energy';
import { sayLightFault, takes, type ResolveOptions } from './face';
import { inspectPointerSpectrum } from './inspect/pointer';
import { twelveBandRow, showcaseTwelveBands, familyTwelveBandMatrix } from './inspect/matrix';

export type VerbAnswerFault = { readonly kind: 'usage'; readonly say: string };

export type SpectrumFault = AnswerFault | VerbAnswerFault;
export type SpectrumAsk = LightVerbAsk & { readonly take: Take };

export interface LightVerbAsk {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly seed: number;
  readonly how?: Common;
  readonly moment: Moment;
  readonly address: string | null;
}

export function parseBandFlag(flagText: string | undefined): Result< readonly SpectralBand[], LightFault> {
  if (!flagText || !flagText.trim()) return succeeded(TWELVE_BANDS);
  const spec = flagText.trim().toLowerCase();
  if (spec.includes(',')) {
    const bands = [];
    for (const item of spec.split(',')) {
      if (!item.trim()) return failed({ kind: 'invalid-address', address: spec, why: 'choose a band after each comma' });
      const selected = parseBandFlag(item);
      if (!selected.ok) return selected;
      bands.push(...selected.value);
    }
    return succeeded(bands);
  }
  if (spec.endsWith('um')) {
    const nums = spec.slice(0, -2).split('..').map(Number);
    if (nums.length === 2) {
      const b = bandFromUm(nums[0]!, nums[1]!, spec);
      return b.ok ? succeeded([b.value]) : b;
    }
    const b = bandAroundUm(Number(spec.slice(0, -2)), 0.28, spec);
    return b.ok ? succeeded([b.value]) : b;
  }
  if (spec.endsWith('ev')) {
    const nums = spec.slice(0, -2).split('..').map(Number);
    if (nums.length === 2) {
      const b = bandFromEv(nums[0]!, nums[1]!, spec);
      return b.ok ? succeeded([b.value]) : b;
    }
  }
  if (spec.endsWith('hz')) {
    const nums = spec.slice(0, -2).split('..').map(Number);
    if (nums.length === 2) {
      const b = bandFromHz(nums[0]!, nums[1]!, spec);
      return b.ok ? succeeded([b.value]) : b;
    }
  }
  const byName = bandByName(spec);
  return byName.ok ? succeeded([byName.value]) : byName;
}

export async function askLightVerb(ask: LightVerbAsk | SpectrumAsk): Promise<Result<unknown, SpectrumFault>> {
  if ('take' in ask) {
    const bands = parseBandFlag(ask.flags.band);
    if (!bands.ok) return failed({ kind: 'usage', say: sayLightFault(bands.error) });
    return askSpectrum(ask, bands.value);
  }
  const [action = 'showcase', targetArg] = ask.args;
  const target = targetArg ?? ask.address ?? 'sample:galaxy:milky_way';
  const opts: ResolveOptions = { seed: ask.seed, how: ask.how };

  if (action === 'showcase' || action === 'twelve') {
    if (targetArg) {
      const row = twelveBandRow(targetArg, ask.moment, opts);
      return row.ok ? succeeded(row.value) : failed({ kind: 'usage', say: sayLightFault(row.error) });
    }
    const show = showcaseTwelveBands(ask.seed, ask.moment);
    return show.ok ? succeeded(show.value) : failed({ kind: 'usage', say: sayLightFault(show.error) });
  }

  if (action === 'pointer' || action === 'at') {
    const bands = parseBandFlag(ask.flags.band);
    if (!bands.ok) return failed({ kind: 'usage', say: sayLightFault(bands.error) });
    const rep = inspectPointerSpectrum(target, ask.moment, bands.value, opts);
    return rep.ok ? succeeded(rep.value) : failed({ kind: 'usage', say: sayLightFault(rep.error) });
  }

  if (action === 'takes') {
    const bands = parseBandFlag(ask.flags.band);
    if (!bands.ok) return failed({ kind: 'usage', say: sayLightFault(bands.error) });
    const list = [];
    for (const b of bands.value) {
      const t = takes(target, ask.moment, b, opts);
      if (!t.ok) return failed({ kind: 'usage', say: sayLightFault(t.error) });
      list.push(t.value);
    }
    return succeeded({ address: target, takes: list });
  }

  if (action === 'balance') {
    const inc = TWELVE_BANDS.map(b => ({ band: b, incidentWatts: b.id === 'visible' ? 1000 : 0 }));
    const bal = keepEnergy(target, inc, { ...opts, moment: ask.moment });
    return bal.ok ? succeeded(bal.value) : failed({ kind: 'usage', say: sayLightFault(bal.error) });
  }

  if (action === 'matrix') {
    const mat = familyTwelveBandMatrix(ask.moment, ask.seed);
    return mat.ok ? succeeded({ count: mat.value.length, cells: mat.value }) : failed({ kind: 'usage', say: sayLightFault(mat.error) });
  }

  return failed({
    kind: 'usage',
    say: 'Use spectrum [showcase|twelve|pointer|takes|balance|matrix] [address] [--band NAME|LO..HIum]',
  });
}
