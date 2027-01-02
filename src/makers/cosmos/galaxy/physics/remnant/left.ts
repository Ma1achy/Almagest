import * as det from '../../../../../core/math/det';
import { add } from '../../../../../core/math/vec';
import { parsecCm } from '../../../../../core/physics/constants';
import { postShockK, WR_RINGS } from '../../../../../core/physics/dynamics/remnant';
import { thingPart, WITHIN } from '../../../../../universe/address/place-key';
import { params } from '../data/params';
import { random } from '../gas/clouds';
import type { NebulaNear } from '../nebular/gives';
import { ShellKind, shellLaws, type Shell } from './shells';

export interface DeathAsk {
  readonly seed: number;
  readonly form: 'supernova-remnant' | 'wind-bubble';
  readonly massMsun: number;
  readonly ageKyr: number;
  readonly densityHCm3: number;
  readonly oxygenOh12: number;
  readonly zPc: number;
}

export function deathOf({ seed, form, progenitorMassMsun, ageMyr, densityHCm3, oxygenOh12, atPc }: NebulaNear): DeathAsk | undefined {
  if (form !== 'supernova-remnant' && form !== 'wind-bubble' || progenitorMassMsun === undefined) return;
  return { seed, form, massMsun: progenitorMassMsun, ageKyr: 1000 * (ageMyr ?? 0), densityHCm3: Math.min(30, Math.max(.03, densityHCm3 ?? 1)), oxygenOh12: oxygenOh12 ?? params.solarOH, zPc: atPc[2] };
}

const KEY = 1;
export function shellsLeftBy({ seed, form, massMsun, ageKyr, densityHCm3, oxygenOh12, zPc }: DeathAsk): Shell[] {
  const { explode, blow } = shellLaws({ seed, pc: 1, around: () => densityHCm3,
    // source: ESTIMATE, population.ts, secondary N/O scaling (~1.5 power)
    nitrogenAt: () => det.pow10((1.5 * Math.max(-.5, Math.min(.35, oxygenOh12 - params.solarOH)))) });
  if (form === 'supernova-remnant') return explode(KEY, [0, 0, zPc], massMsun, Math.max(.15, ageKyr)).shells;
  return random(seed, KEY, 30) < WR_RINGS ? blow(KEY, [0, 0, zPc]) : [];
}

// source: swept gas keeps its mass, so four times the density fills a twelfth of the radius behind a strong shock
const PRESSED = 4, THICK = 1 / 12, ELECTRONS = 1.2;
// source: Kim & Ostriker (2015), ApJ 802, 99: a front slower than about 200 km/s cools as fast as it sweeps, and its lines hold what it heats
const COOLS_KMS = 200;
function hotOf(shell: Shell, oxygenOh12: number): NebulaNear['hot'] {
  if ((shell.kind !== ShellKind.OLD && shell.kind !== ShellKind.BALMER) || shell.speed < COOLS_KMS) return;
  const warm = shell.kind === ShellKind.OLD ? 1 - shell.cover : 1, volumeCm3 = 4 * Math.PI * det.whole((shell.radiusPc * parsecCm), 3) * THICK;
  return { temperatureK: postShockK(shell.speed), emissionCm3: warm * ELECTRONS * det.whole((PRESSED * shell.n), 2) * volumeCm3, oxygenOh12 };
}
// source: Willmer (2018), ApJS 236, 47: the sun's r is 4.65 AB, 6.0e18 erg/s/Hz
const SUN_RED_ERG_S_HZ = 6.0e18;

export function shellChildren(child: NebulaNear, shells: readonly Shell[]): NebulaNear[] {
  return shells.map(shell => ({ ...child, shell, radiusPc: shell.radiusPc, address: child.address + WITHIN + thingPart(shell.id),
    atPc: add(child.atPc, [shell.centre[0], shell.centre[1], shell.centre[2] - child.atPc[2]]),
    hAlphaErgPerS: shell.ha, oIii5007ErgPerS: shell.o3, nIi6584ErgPerS: shell.n2 / (1 + 1 / 2.96), sIi6725ErgPerS: shell.s2,
    hot: hotOf(shell, child.oxygenOh12 ?? params.solarOH), synchrotronErgPerSHz: shell.synchrotron * 1e6 * SUN_RED_ERG_S_HZ }));
}
