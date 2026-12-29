import { wearShare } from '../../../built/kit/exposure';
import { build, explainFit } from '../../../built/kit/build';
import type { Fitting } from '../../../built/kit/parts';
import { powerBalance } from '../../../built/kit/power';
import type { Stuff } from '../../../../core/physics/matter/substances/tables/numbers';
import { byName, draw } from '../../../../core/random/chain';
import { broken, failed, succeeded } from '../../../../core/result';
import type { Answer, PlaceAsked } from '../../../../universe/address/faces';
import { YEAR_STEPS } from '../../../../universe/time/clock';
import type { Machine, MachineJob } from '../../../built/made/gives';
import { machinePicture } from './picture';
import { evaluateNumber, frames, kin, things, weigh } from './thing';

export interface MachineMaterials { stuff(asked: { id: string }): Answer<Stuff> }

export function runMachine(seed: number, asked: PlaceAsked, job: MachineJob, substances: MachineMaterials): Answer<Machine> {
  const { hand, gravityMS2, densityKgM3, flowMS, inputW, usefulW, state, condition } = job;
  if (asked.moment < job.built) return failed({ kind: 'nothing-there', address: asked.address, what: 'the machine before it was built' });
  const { abandoned } = job;
  if (state === 'left' && abandoned === undefined) {
    return failed({ kind: 'part-not-in-yet', what: 'the date this machine was left' });
  }
  const balance = powerBalance(usefulW, { inputW }, inputW, inputW);
  const running = state !== 'left' && state !== 'broken' && inputW > 0;
  if (![gravityMS2, densityKgM3, flowMS, inputW, usefulW, condition, hand.forceN, hand.gripM,
    hand.breadthM, hand.reachM, hand.heightM, hand.massKg, hand.digits, hand.arms].every(value => Number.isFinite(value) && value >= 0)
    || hand.breadthM <= 0 || hand.heightM <= 0 || !Number.isSafeInteger(hand.digits) || !Number.isSafeInteger(hand.arms)
    || (abandoned !== undefined && (abandoned < job.built || abandoned > asked.moment || state !== 'left'))
    || !balance.ok || condition > 1 || (!running && inputW > 0)) {
    return failed({ kind: 'outside-law', law: 'machine work', says: 'Give a valid load, material condition and power budget for this machine.' });
  }
  const variants = things().filter(base => base.made === 'built' && base.level <= job.craftLevel && base.need === job.need &&
    (job.design === undefined || job.design === base.id) && (base.hands ?? 0) <= hand.arms &&
    (base.rests !== 'held' || hand.gripM > 0 && hand.forceN > 0) && !base.bent);
  if (!variants.length) return failed({ kind: 'part-not-in-yet', what: 'a buildable machine for ' + job.need });
  const own = byName(seed, 'individual', asked.address);
  const supplied = (base: typeof variants[number]) =>
    [...new Set([...Object.values(base.parts).map(part => part.stuff), ...(base.links ?? []).map(link => link.stuff)])];
  const suitable = variants.filter(base => supplied(base).every(name => Object.hasOwn(job.materials, name)));
  if (!suitable.length) return failed({ kind: 'part-not-in-yet', what: 'available substances for ' + job.need });
  const base = suitable[Math.floor(draw(own, 'machine.design') * suitable.length)]!;
  const machine = kin(base, own);
  const materials: Record<string, string> = {};
  const density: Record<string, number> = {};
  for (const name of supplied(machine)) {
    const id = job.materials[name]!;
    const substance = substances.stuff({ id });
    if (!substance.ok) return substance;
    materials[name] = id;
    density[name] = substance.value.density.value;
  }
  const environment = { hand: hand.breadthM, grip: hand.gripM, force: hand.forceN, arms: hand.arms, digits: hand.digits,
    reach: hand.reachM, high: hand.heightM, mass: hand.massKg, g: gravityMS2, rho: densityKgM3, flow: flowMS };
  const fresh = weigh(machine, { environment }, name => density[name] ?? broken('a machine part has no substance: ' + name));
  const diameterM = Math.hypot(...fresh.box.hi.map((high, i) => high - fresh.box.lo[i]!));
  const elapsed = asked.moment - job.built;
  const pose = { environment, elapsed: running ? elapsed : 0n, state,
    years: abandoned === undefined ? 0 : Number(asked.moment - abandoned) / Number(YEAR_STEPS) };
  const { e, F } = frames(machine, pose);
  const sound = running ? machine.sound?.map(beat => ({
    sound: beat.what, periodS: evaluateNumber(beat.per, e), frequencyHz: evaluateNumber(beat.f, e),
    durationS: beat.long, loudness: beat.loud, phase: beat.phase,
  })) : undefined;
  const fittings = Object.entries(machine.parts).map(([id, part]): Fitting => ({
    id, count: F[id]!.length, role: part.load ? 'frame' : 'tool', materialId: materials[part.stuff],
    shape: F[id], needs: {}, gives: {},
  }));
  fittings.push({ id: machine.id, role: 'tool', count: 1, needs: { shaftW: usefulW }, gives: {}, sound, massKg: fresh.kg,
      foundation: base.rests === 'held' ? { kind: 'held', diameterM, reachM: hand.reachM,
        grip: { forceN: hand.forceN, hands: base.hands ?? 1, gravityMS2 } } : undefined },
    { id: machine.id + '/supply', role: 'drive', count: 1, needs: {}, gives: { shaftW: usefulW }, rejectedW: balance.value.heatW });
  const fitted = build(fittings, { built: job.built, moment: asked.moment, stocks: new Set(Object.values(materials)) });
  if (!fitted.ok) return failed({ kind: 'outside-law', law: fitted.error.kind === 'refused-support' ? fitted.error.law : 'machine fittings',
    says: explainFit(fitted.error) });
  return succeeded({
    design: base.id, seed: own, variant: machine.id, massKg: fitted.value.massKg, powerW: inputW, workW: fitted.value.workW,
    heatW: fitted.value.heatW, wear: wearShare(condition), state, materials, parts: F, sound: fitted.value.sound,
    at: spot => machinePicture(machine, pose, diameterM / 2, spot),
  });
}
