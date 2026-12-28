import { solarLuminosityW } from '../../../core/physics/constants';
import { failed, succeeded, unhandled, type Result } from '../../../core/result';
import {
  bareHistoryEpochs,
  drifterAtCell,
  evaluateDoublePlanet,
  momentAtAgeMyr,
  systemAt,
  type BirthStage,
  type DoublePlanetEvaluation,
  type SystemAtMoment,
  type SystemBirthAddress,
  type SystemBirthFault,
} from '../../../universe/births/face';
import { steps, type Moment } from '../../../universe/time/clock';
import type { Common } from '../../../universe/common';
import { HOME } from '../../../universe/address/home';
import { AU, EARTH_KG, EARTH_M, SUN_KG } from '../../../universe/systems/record';

const SUN_W = solarLuminosityW;

export type BirthVerbFault =
  | SystemBirthFault
  | { readonly kind: 'usage'; readonly say: string };

export interface BirthVerbRequest {
  readonly args: readonly string[];
  readonly flags?: Readonly<Record<string, string>>;
  readonly seed?: number;
  readonly how?: Common;
  readonly moment?: Moment;
  readonly address?: SystemBirthAddress | null;
}

export interface BirthVerbSummary {
  readonly address: string;
  readonly stage: BirthStage;
  readonly ageMyr: number;
  readonly settledAgeMyr: number;
  readonly bodyCount: number;
  readonly discCount: number;
  readonly activeDiscCount: number;
  readonly embryoCount: number;
  readonly ejectedCount: number;
  readonly ringCount: number;
  readonly ledger: SystemAtMoment['ledger'];
}

function summarize(s: SystemAtMoment): BirthVerbSummary {
  return {
    address: s.address,
    stage: s.stage,
    ageMyr: s.ageMyr,
    settledAgeMyr: s.settledAgeMyr,
    bodyCount: s.system.bodies.length,
    discCount: s.discs.length,
    activeDiscCount: s.discs.filter(d => d.alive).length,
    embryoCount: s.embryos.length,
    ejectedCount: s.thrownOut.filter(t => t.stateAtMoment === 'ejected').length,
    ringCount: s.rings.length,
    ledger: s.ledger,
  };
}

function explainSystemWhy(s: SystemAtMoment): readonly string[] {
  const lines: string[] = [];
  lines.push(`Stage '${s.stage}' at age ${s.ageMyr.toFixed(3)} Myr (settles by ${s.settledAgeMyr.toFixed(1)} Myr).`);
  for (const d of s.discs) {
    if (d.alive) {
      lines.push(
        `Host ${d.hostId} holds a ${d.ysoClass} disc (lifetime ${d.lifetimeMyr.toFixed(2)} Myr, FUV ${d.fuvFluxG0.toFixed(0)} G0, ${d.gaps.length} planet gap(s)${d.jet.active ? `, jet ${d.jet.launchSpeedKmPerS.toFixed(0)} km/s` : ''}${d.boiled ? `, boiled front at ${d.boiled.frontRadiusAu.toFixed(0)} AU` : ''}).`,
      );
    } else {
      lines.push(`Host ${d.hostId} has no gas disc because: ${d.noDiscReason ?? 'dispersed'} (lifetime was ${d.lifetimeMyr.toFixed(2)} Myr).`);
    }
  }
  for (const r of s.rings) {
    lines.push(
      `Body ${r.hostBodyId} has rings from '${r.cause}' (age ${r.ageMyr.toFixed(0)} Myr, ice ${(r.matter.waterIceShare * 100).toFixed(0)}%, ${r.features.length} moon resonance feature(s), plane ${r.tilt.plane}).`,
    );
  }
  for (const p of s.company.worldPairs) {
    lines.push(
      `Double world ${p.pairId}: day ${p.evaluation.mutualDayHours.toFixed(1)} h, sky width ${p.evaluation.secondarySkyDiameterDeg.toFixed(1)} deg, both habitable: ${p.evaluation.bothHabitable}.`,
    );
  }
  if (s.thrownOut.length > 0) {
    lines.push(`${s.thrownOut.length} protoplanet(s) scheduled for scattering/ejection (${s.thrownOut.filter(t => t.stateAtMoment === 'ejected').length} already unbound).`);
  }
  if (s.company.drifter) {
    const d = s.company.drifter;
    lines.push(`Rogue drifter (${d.origin}) with internal heat ${d.internalHeatWm2.toFixed(3)} W/m2, dark liquid ocean: ${d.darkLiquidOcean}, sub-ice ocean: ${d.subsurfaceIceOcean}.`);
  }
  return lines;
}

function targetMomentFor(
  address: SystemBirthAddress,
  baseMoment: Moment,
  flags: Readonly<Record<string, string>>,
  how: Common | undefined,
): Result<Moment, BirthVerbFault> {
  if (flags.ageMyr !== undefined) {
    const myr = Number(flags.ageMyr);
    if (!Number.isFinite(myr)) return failed({ kind: 'usage', say: 'Give --ageMyr a finite number in millions of years' });
    const base = systemAt(address, baseMoment, { how });
    if (!base.ok) return base;
    return succeeded(momentAtAgeMyr(base.value.birthMoment, myr));
  }
  if (flags.at !== undefined) {
    const sec = Number(flags.at);
    if (!Number.isFinite(sec)) return failed({ kind: 'usage', say: 'Give --at a finite time offset in seconds' });
    return succeeded(baseMoment + steps(sec));
  }
  return succeeded(baseMoment);
}

function parseDoubleAction(args: readonly string[]): Result<DoublePlanetEvaluation, BirthVerbFault> {
  const m1 = args[0] !== undefined ? Number(args[0]) : 1;
  const m2 = args[1] !== undefined ? Number(args[1]) : 1;
  const sepKm = args[2] !== undefined ? Number(args[2]) : 60000;
  const starSuns = args[3] !== undefined ? Number(args[3]) : 1;
  const orbitAu = args[4] !== undefined ? Number(args[4]) : 1;
  const modeArg = args[5];
  const binSepAu = args[6] !== undefined ? Number(args[6]) : undefined;
  const star2Suns = args[7] !== undefined ? Number(args[7]) : undefined;

  if (![m1, m2, sepKm, starSuns, orbitAu].every(x => Number.isFinite(x) && x > 0)) {
    return failed({ kind: 'usage', say: 'Use births double [m1Earths m2Earths separationKm starSuns orbitAu]' });
  }
  const mode = modeArg === 'circumbinary' || modeArg === 'circumstellar' ? modeArg : 'single';
  const r1 = (m1 ** 0.27) * EARTH_M;
  const r2 = (m2 ** 0.27) * EARTH_M;
  const lumWatts = (starSuns ** 3.8 + (mode === 'circumbinary' && star2Suns ? star2Suns ** 3.8 : 0)) * SUN_W;
  return succeeded(evaluateDoublePlanet({
    primaryMassKg: m1 * EARTH_KG,
    primaryRadiusM: r1,
    secondaryMassKg: m2 * EARTH_KG,
    secondaryRadiusM: r2,
    separationM: sepKm * 1000,
    hostStarMassKg: starSuns * SUN_KG,
    hostLuminosityWatts: lumWatts,
    heliocentricOrbitM: orbitAu * AU,
    binaryStarMode: mode,
    ...(binSepAu !== undefined ? { binaryStarSeparationM: binSepAu * AU } : {}),
    ...(star2Suns !== undefined ? { binaryStarSecondaryMassKg: star2Suns * SUN_KG } : {}),
  }));
}

export function answerBirths(req: BirthVerbRequest): Result<unknown, BirthVerbFault> {
  const action = req.args[0] ?? 'at';
  const rest = req.args.slice(1);
  const flags = req.flags ?? {};
  const baseMoment = req.moment ?? 0n;

  if (action === 'double') {
    return parseDoubleAction(rest);
  }

  if (action === 'drifter' && rest.length === 5 && rest.every(x => /^-?\d+$/.test(x))) {
    const nums = rest.map(Number);
    const cell = [nums[0]!, nums[1]!, nums[2]!, nums[3]!, nums[4]!] as const;
    return drifterAtCell(req.seed ?? 1, HOME, cell);
  }

  const address: SystemBirthAddress = rest[0] ?? req.address ?? `system:${req.seed ?? 1}`;
  const how = req.how;
  const momRes = targetMomentFor(address, baseMoment, flags, how);
  if (!momRes.ok) return momRes;

  const radiusPx = rest[1] !== undefined && action === 'levels' ? Number(rest[1]) : 24;
  const snapRes = systemAt(address, momRes.value, { radiusPx: Number.isFinite(radiusPx) && radiusPx > 0 ? radiusPx : 24, how });
  if (!snapRes.ok) {
    const fault = snapRes.error;
    switch (fault.kind) {
      case 'invalid-address':
      case 'kept-record':
      case 'no-drifter-at-cell':
        return failed(fault);
      default:
        return unhandled(fault);
    }
  }
  const s = snapRes.value;

  switch (action) {
    case 'at':
      return succeeded(summarize(s));
    case 'timeline':
      return succeeded({
        address: s.address,
        birthMoment: String(s.birthMoment),
        events: s.events,
        epochs: bareHistoryEpochs(s.birthMoment, s.discs, s.settledAgeMyr, s.matureSystem.spec.age * 1000),
      });
    case 'disc':
      return succeeded({ address: s.address, stage: s.stage, ageMyr: s.ageMyr, discs: s.discs });
    case 'rings': {
      const bodyFilter = rest[1];
      const rings = bodyFilter ? s.rings.filter(r => r.hostBodyId === bodyFilter) : s.rings;
      return succeeded({ address: s.address, rings });
    }
    case 'company':
      return succeeded({ address: s.address, company: s.company });
    case 'drifter':
      return s.company.drifter
        ? succeeded(s.company.drifter)
        : failed({ kind: 'usage', say: 'Give a drifter:... address or 5 cell integers: births drifter LEVEL X Y Z SLOT' });
    case 'levels':
      return succeeded({
        address: s.address,
        levels: s.levels.map(l => ({
          id: l.id,
          kind: l.kind,
          chosenLevel: l.chosenLevel,
          fineBlendShare: l.fineBlendShare,
          glowDustKg: l.glow.totalDustMassKg,
          bandsDustKg: l.bands.reduce((acc, b) => acc + b.dustMassKg, 0),
          piecesDustKg: l.pieces.reduce((acc, p) => acc + p.dustMassKg, 0),
          glowScatteredW: l.glow.scatteredWatts,
          bandsScatteredW: l.bands.reduce((acc, b) => acc + b.scatteredWatts, 0),
          piecesScatteredW: l.pieces.reduce((acc, p) => acc + p.scatteredWatts, 0),
        })),
      });
    case 'why':
      return succeeded({ address: s.address, stage: s.stage, reasons: explainSystemWhy(s) });
    default:
      return failed({
        kind: 'usage',
        say: 'Use births [at|timeline|disc|rings|double|company|drifter|levels|why] [address]',
      });
  }
}
