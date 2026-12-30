import type { Answer } from '../../../universe/address/faces';
import { succeeded } from '../../../core/result';
import type { FindMatch, FindRequest } from '../../../universe/address/find';
import { bodyMatch } from '../../../universe/address/find';
import { readStrangeFromFaces } from './face';

export const findStrange = (ask: FindRequest) => ask.systems(async (candidate): Promise<Answer<readonly FindMatch[]>> => {
  const { body, system } = candidate;
  if (body.kind !== 'planet' && body.kind !== 'moon') return succeeded([]);
  const reading = await readStrangeFromFaces(candidate, ask.seed, ask.take,
    { body, system, imaginedLand: ask.how.systems?.['strange-body.imaginedLand'] });
  if (!reading.ok) return reading;
  const { chemistry, orbitKind, story, weather, shape, landforms, surface } = reading.value.record;
  const traits = [chemistry, orbitKind, story, weather, shape.kind, landforms.kind, surface.solvent].map(value => value.replaceAll('-', ' '));
  const common = chemistry === 'silicate' && orbitKind === 'single' && story === 'quiet' && weather === 'temperate' && shape.kind === 'sphere';
  return succeeded((ask.trait ? traits.includes(ask.trait) : !common) ? [bodyMatch(candidate, traits.join(', ') + '.')] : []);
});
