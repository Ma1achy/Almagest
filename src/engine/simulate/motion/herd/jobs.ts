import { BoundedMap } from '../../../../core/memory/cache';
import { failed, succeeded } from '../../../../core/result';
import type { Shape } from '../../../../makers/life/creatures/skin/lines';
import { shapeOf } from '../../../../makers/life/creatures/skin/shape';
import { compileBody } from '../../../../makers/shared/motion/record';
import type { Answer, AnswerFault, Take, UniverseAsked } from '../../../../universe/address/faces';
import { placeParts } from '../../../../universe/address/place-key';
import { seconds } from '../../../../universe/time/clock';
import { atPlace } from '../../../run/fields/addressed';
import type { JobSource } from '../../../run/jobs/queue';
import { tileSpot } from '../../minds/inventory';
import { landHeights } from '../contact-ground';
import { HERD_BLOCK, herdPlan, type FeetAsked, type Herd, type HerdAsked, type HerdMember, type StepsAsked, type Underfoot } from './asked';
import { keepSteps, type KeptSteps } from './kept';
import { groundAlong, heightsOver } from './underfoot';

// source: ESTIMATE, a skin is grown once for a species at the age when it has its full size
const GROWN = 0.6;
// source: ESTIMATE, before its feet are set an animal's height is needed only for its distance
const STANDS_M = 32;

interface Skin { readonly shape: Shape; readonly rootM: number }

export function herdJobs(takeFor: (universe: UniverseAsked) => Take): JobSource[] {
  const skins = new BoundedMap<string, Skin>(64), trodden = new BoundedMap<string, Map<string, Answer<number>>>(16);
  async function feet({ universe, tile, body, way, frame, from, errorM }: FeetAsked): Promise<Answer<Underfoot>> {
    const ground = await atPlace(takeFor(universe), 'ground', { address: tile, moment: way.originMoment }), compiled = compileBody(body);
    if (!ground.ok) return ground;
    if (!compiled.ok) return failed({ kind: 'outside-law', law: compiled.error.kind, says: 'Cannot set the feet of ' + body.id + '.' });
    return groundAlong(way, compiled.value, seconds(BigInt(from) - way.originMoment) / way.stepS, errorM, cellM => {
      const seen = trodden.getOrMake([JSON.stringify(universe), tile, cellM].join(' '), () => new Map()), read = landHeights(ground.value, frame, cellM);
      return (xM, yM) => {
        const key = xM + ' ' + yM, known = seen.get(key) ?? read(xM, yM);
        seen.set(key, known);
        return known;
      };
    });
  }
  async function run({ universe, tile, block, spot, radiusM, most }: HerdAsked): Promise<Answer<Herd>> {
    const take = takeFor(universe), asked = { address: tile, moment: BigInt(block) * HERD_BLOCK };
    const [minds, motion, bodies, ground] = await Promise.all([atPlace(take, 'minds', asked), atPlace(take, 'motion', asked), atPlace(take, 'bodies', asked), atPlace(take, 'ground', asked)]);
    if (!minds.ok) return minds;
    if (!motion.ok) return motion;
    if (!bodies.ok) return bodies;
    if (!ground.ok) return ground;
    if (!minds.value.herds) return failed({ kind: 'part-not-in-yet', what: 'live herds' });
    const herds = await minds.value.herds();
    if (!herds.ok) return herds;
    const parts = placeParts(tile), members: HerdMember[] = [], notInYet = new Set<string>();
    if (!parts.ok || !parts.value.ground) return failed({ kind: 'outside-law', law: 'live herds', says: 'Give the address of an animal census tile.' });
    const home = tileSpot(tile, parts.value.ground, ground.value.radiusM);
    const grown = new Map<string, ReturnType<typeof bodies.value.grown>>();
    const adultOf = (species: string) => {
      const adult = grown.get(species) ?? bodies.value.grown({ species, individual: 0, ageShare: GROWN, spot: home });
      grown.set(species, adult);
      return adult;
    };
    const skinOf = (species: string): Answer<Skin> => {
      const key = [JSON.stringify(universe), tile, species].join(' '), held = skins.get(key);
      if (held) return succeeded(held);
      const adult = adultOf(species);
      if (!adult.ok) return adult;
      const compiled = compileBody(adult.value);
      if (!compiled.ok) return failed({ kind: 'part-not-in-yet', what: 'the skin of ' + species + ', ' + compiled.error.kind });
      const shape = shapeOf(adult.value, compiled.value);
      if (!shape) return failed({ kind: 'part-not-in-yet', what: 'the skin of ' + species });
      const skin = { shape, rootM: adult.value.joints[0]!.restOffsetM[2] };
      skins.set(key, skin);
      return succeeded(skin);
    };
    let broke: AnswerFault | undefined;
    const drawn = (species: string) => {
      const adult = adultOf(species);
      if (adult.ok) return true;
      if (adult.error.kind === 'part-not-in-yet') notInYet.add(species);
      else broke ??= adult.error;
      return false;
    };
    const near = herds.value.near(spot, radiusM, most, { of: drawn });
    if (!near.ok) return near;
    if (broke) return failed(broke);
    for (const { address, individual, species, doing, why } of near.value) {
      const skin = skinOf(species);
      if (!skin.ok && skin.error.kind === 'part-not-in-yet') { notInYet.add(species); continue; }
      if (!skin.ok) return skin;
      const moving = motion.value.of(address);
      if (!moving.ok) return moving;
      const { body, way, environment, wind, frame } = moving.value, { shape, rootM } = skin.value;
      if (way.kind !== 'track') return failed({ kind: 'part-not-in-yet', what: 'the way of ' + species });
      const { gravityMps2, airDensityKgM3, seed } = environment, begun = Math.floor(way.xM.length / 3), stood = landHeights(ground.value, frame, STANDS_M)(way.xM[begun]!, way.yM[begun]!);
      if (!stood.ok) return stood;
      members.push({ address, individual, doing, why, shape, size: body.joints[0]!.restWorldM[2] / rootM, body: body.record, restM: Float64Array.from(body.joints.flatMap(({ restWorldM }) => restWorldM)), way, frame, wind,
        environment: { gravityMps2, ...airDensityKgM3 !== undefined && { airDensityKgM3 }, ...seed !== undefined && { seed } }, heightM: stood.value });
    }
    return succeeded({ members, notInYet: [...notInYet] });
  }
  function steps({ address, from, errorM, body, way, environment, wind, underfoot }: StepsAsked): Answer<KeptSteps> {
    const compiled = compileBody(body);
    if (!compiled.ok) return failed({ kind: 'outside-law', law: compiled.error.kind, says: `Cannot move ${address}.` });
    return succeeded(keepSteps({ body: compiled.value, way, wind, environment: { ...environment, groundHeightM: heightsOver(underfoot) } }, BigInt(from), errorM));
  }
  return [{ ...herdPlan, jobs: { herd: { ...herdPlan.jobs.herd, run }, feet: { ...herdPlan.jobs.feet, run: feet }, steps: { ...herdPlan.jobs.steps, run: steps } } }];
}
