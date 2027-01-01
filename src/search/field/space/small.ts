import type { Vector3 } from '../../../core/physics/light/sunlight';
import { cometNow } from '../../../makers/cosmos/small-bodies/comet-now';
import { patches, sampleEquirect } from '../../../makers/cosmos/small-bodies/comet';
import { longOver, reach } from '../../../makers/cosmos/small-bodies/form';
import { beltSummary, ringPiecesSummary, smallBodyOf } from '../../../makers/cosmos/small-bodies/population';
import { pullForSmall, slopeAgainstPull } from '../../../makers/cosmos/small-bodies/pull';
import { isSmallBody, gravity, shortestDay } from '../../../universe/systems/record';
import { entries, log, share, withScience } from '../../field.ts';
import type { FieldSite } from '../site';

const body = entries('planet', 'body', 'one small body', 'one form record', 'smallBodyOf → form and stuff');
const surface = entries('ground', 'ground', 'body shape direction', 'polyhedron gravity and form', 'smallBodyOf → reach and pullForSmall');
const belt = entries('system', 'belt', 'one belt', 'power-law population', 'beltSummary → belt members');

const smallOf = (s: FieldSite) => {
  const b = s.body();
  return b && isSmallBody(b) ? smallBodyOf(s.system()!, b) : null;
};

const comaOfSite = (s: FieldSite) => {
  const b = s.body();
  return b && b.kind === 'comet' && isSmallBody(b) ? cometNow(s.system()!, b, s.time) : undefined;
};

const slopeOfSite = (s: FieldSite) => {
  const desc = smallOf(s);
  const dir = s.point.dir;
  if (!desc || !dir) return null;
  const pull = pullForSmall(desc.small, desc.form);
  return slopeAgainstPull(d => desc.small.radiusM * reach(desc.form, d), pull, dir as Vector3);
};

const band = (s: FieldSite) => s.system()!.belts.find(b => b.id === s.address.belt);

export const smallBodyFields = withScience([
  body('generation', 'smallSort', 'Small-body shape class', 'kind', s => smallOf(s)?.form.sort, ['planet.radius', 'planet.day']),
  body('chemistry', 'smallStuff', 'Small-body mineral class', 'class', s => smallOf(s)?.stuff, ['planet.mean']),
  body('physics', 'elongation', 'Length over least width', 'ratio', s => {
    const desc = smallOf(s);
    return desc ? longOver(desc.form) : null;
  }, ['planet.smallSort', 'planet.day']),
  body('physics', 'spinRatio', 'Spin period over rubble-pile barrier', 'ratio', s => {
    const desc = smallOf(s);
    return desc ? desc.small.dayS / shortestDay(desc.small.massKg, desc.small.radiusM) : null;
  }, ['planet.day', 'planet.mass', 'planet.radius']),
  body('generation', 'blocks', 'Surface boulder cover', 'share', s => smallOf(s)?.form.blocks, ['planet.radius', 'planet.smallSort'], share),
  body('chemistry', 'openIce', 'Comet open-ice surface share', 'share', s => comaOfSite(s)?.openIceShare, ['planet.smallStuff'], share),
  body('physics', 'comaRate', 'Comet volatile outgassing rate', 'kg/s', s => comaOfSite(s)?.gasKgS, ['planet.openIce', 'planet.light'], log),
  body('physics', 'comaDustRate', 'Comet dust production rate', 'kg/s', s => comaOfSite(s)?.dustKgS, ['planet.comaRate'], log),
  body('physics', 'comaDepth', 'Coma vertical dust optical depth at 0.55 µm', 'ratio', s => comaOfSite(s)?.opticalDepth, ['planet.comaDustRate'], log),
  body('physics', 'comaStandoff', 'Comet sunward dust standoff distance', 'm', s => comaOfSite(s)?.tails.standoffM, ['planet.light'], log),
  surface('physics', 'reach', 'Surface radius along direction', 'm', s => {
    const b = s.body(), dir = s.point.dir;
    if (!b || !dir) return null;
    const desc = smallOf(s);
    return desc ? desc.small.radiusM * reach(desc.form, dir as Vector3) : b.radius;
  }, ['planet.radius'], log),
  surface('physics', 'pull', 'Effective local gravity on body shape', 'm/s²', s => slopeOfSite(s)?.pullMs2 ?? (s.body() && gravity(s.body()!)), ['planet.mass', 'planet.day', 'ground.reach'], log),
  surface('physics', 'pullTilt', 'Angle between local gravity up and radial vector', 'deg', s => {
    const info = slopeOfSite(s);
    return info ? info.tiltRad * 180 / Math.PI : null;
  }, ['ground.pull']),
  surface('physics', 'pullSlope', 'Surface slope measured against local gravity', 'deg', s => {
    const info = slopeOfSite(s);
    return info ? info.slopeRad * 180 / Math.PI : null;
  }, ['ground.pull', 'ground.reach']),
  surface('chemistry', 'comaIce', 'Comet open-ice activity weight at direction', 'share', s => {
    const act = comaOfSite(s), desc = smallOf(s), dir = s.point.dir;
    if (!act || !desc || !dir) return null;
    return sampleEquirect(patches({ seed: desc.small.seed, share: act.openIceShare }).near, dir as Vector3);
  }, ['planet.openIce'], share),
  surface('physics', 'comaFlux', 'Local comet water-ice sublimation flux', 'kg/(m²·s)', s => {
    const act = comaOfSite(s), desc = smallOf(s), dir = s.point.dir;
    if (!act || !desc || !dir) return null;
    const iceW = sampleEquirect(patches({ seed: desc.small.seed, share: act.openIceShare }).near, dir as Vector3);
    return iceW * act.waterKgM2S;
  }, ['ground.comaIce', 'planet.light'], log),
  belt('generation', 'beltBodies', 'Bodies wider than 300 m in the belt', 'count', s => {
    const b = band(s);
    return b ? beltSummary(s.system()!, b).count : null;
  }, ['system.beltMass']),
  belt('physics', 'beltArea', 'Total cross-section area of belt bodies', 'm²', s => {
    const b = band(s);
    return b ? beltSummary(s.system()!, b).totalAreaM2 : null;
  }, ['system.beltBodies'], log),
  belt('physics', 'beltLargest', 'Radius of its largest unnamed body', 'm', s => {
    const b = band(s);
    return b ? beltSummary(s.system()!, b).largestM : null;
  }, ['system.beltMass'], log),
  body('generation', 'ringPieces', 'Pieces of its ring wider than 40 m', 'count', s => {
    const found = s.body()?.ring && ringPiecesSummary(s.body()!);
    return found && found.ok ? found.value.count : null;
  }, ['planet.depth'], log),
], { geology: 'smallSort blocks reach pullTilt pullSlope' });
