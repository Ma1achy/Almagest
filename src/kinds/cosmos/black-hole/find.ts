import type { Answer } from '../../../universe/address/faces';
import { succeeded } from '../../../core/result';
import type { FindReading, FindRequest } from '../../../universe/address/find';
import { bodyMatch } from '../../../universe/address/find';
import { reachRg, SHADOW_RG } from './index';
import { stellarHole } from '../../../makers/cosmos/holes/stellar';

export async function findHoles(ask: FindRequest): Promise<Answer<FindReading>> {
  const heart = await ask.at('hole-records', { address: ask.parts.galaxy, moment: ask.moment });
  if (!heart.ok && heart.error.kind !== 'nothing-there') return heart;
  const stellar = await ask.systems(candidate => succeeded(stellarHole(candidate.body) ?
    [bodyMatch(candidate, `Stellar black hole of ${candidate.body.mass.toPrecision(3)} kg.`)] : []));
  if (!stellar.ok) return stellar;
  const nucleus = heart.ok ? heart.value.holes.map(hole => ({
    address: hole.address, atPc: hole.atPc ?? [0, 0, 0] as [number, number, number],
    radiusM: (hole.disc ? reachRg(hole.disc) : SHADOW_RG) * hole.gravityRadiusM,
    why: `Galactic black hole of ${hole.massKg.toPrecision(3)} kg.`,
  })) : [];
  return succeeded({ ...stellar.value, matches: [...nucleus, ...stellar.value.matches] });
}
