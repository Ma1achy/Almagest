import { clamp, datan2, qAxisAngle, qMul, qTurn, vAdd, vCross, vDot, vLen, vScale, vUnit, type Quat, type Vec3 } from './det';
import type { JointLimitsRad } from './record';

interface Bend { readonly axis: Vec3; readonly openRad: number; readonly closeRad: number }
export interface FoldedLimb { readonly linksM: readonly Vec3[]; readonly bends: readonly Bend[]; readonly soleM: Vec3; readonly openShare: number; readonly closeShare: number; readonly mostM: number; readonly leastM: number }

// source: src/makers/life/fauna/cast/rust/creatures/src/motion/rig.rs, Limb::new and Limb::reach: from its rest a limb opens and folds in all its joints at once by one share, each within its own range
const STRAIGHT = 0.05, SHORT_SOLE = 0.2, FLAT_SOLE = 0.5, MOST_BEND_RAD = 2.7;
const FEWEST_LINKS = 3, SHARES = 32;

function bendOf(before: Vec3, link: Vec3, { min, max }: JointLimitsRad): Bend {
  const across = vCross(vUnit(before), vUnit(link)), sine = vLen(across), bent = sine < STRAIGHT ? 0 : datan2(sine, vDot(vUnit(before), vUnit(link)));
  const sideways = vCross(vUnit(before), [1, 0, 0]);
  let axis = bent ? vScale(across, 1 / sine) : vUnit(sideways, [0, 1, 0]);
  const main = [0, 1, 2].reduce((best, k) => Math.abs(axis[k]!) > Math.abs(axis[best]!) ? k : best, 0);
  let [open, close] = axis[main]! > 0 ? [-min[main]!, max[main]!] : [max[main]!, -min[main]!];
  if (!bent && open > close) { axis = vScale(axis, -1); [open, close] = [close, open]; }
  return { axis, openRad: bent ? clamp(open, 0, bent) : Math.max(0, open), closeRad: clamp(close, 0, MOST_BEND_RAD - bent) };
}

export function foldedBy({ linksM, bends }: Pick<FoldedLimb, 'linksM' | 'bends'>, share: number): { readonly endM: Vec3; readonly turns: Quat[] } {
  let endM: Vec3 = linksM[0]!, turn: Quat = [0, 0, 0, 1];
  const turns: Quat[] = [];
  bends.forEach(({ axis, openRad, closeRad }, i) => {
    const own = qAxisAngle(axis, share < 0 ? share * openRad : share * closeRad);
    turns.push(own);
    turn = qMul(turn, own);
    endM = vAdd(endM, qTurn(linksM[i + 1]!, turn));
  });
  return { endM, turns };
}

export function foldedLimb(links: readonly Vec3[], limits: readonly JointLimitsRad[]): FoldedLimb | undefined {
  if (links.length < FEWEST_LINKS) return undefined;
  const last = links.at(-1)!, all = links.reduce((sum, link) => sum + vLen(link), 0);
  const soled = vLen(last) < SHORT_SOLE * all || Math.abs(last[2]) < FLAT_SOLE * vLen(last), linksM = soled ? links.slice(0, -1) : links;
  const bends = linksM.slice(1).map((link, i) => bendOf(linksM[i]!, link, limits[i + 1]!));
  const lengthM = (share: number) => vLen(foldedBy({ linksM, bends }, share).endM);
  const farthest = (way: -1 | 1) => {
    let reached = 0, length = lengthM(0);
    for (let i = 1; i <= SHARES; i++) {
      const next = lengthM(way * i / SHARES);
      if (way * (next - length) >= 0) break;
      reached = way * i / SHARES; length = next;
    }
    return reached;
  };
  const openShare = farthest(-1), closeShare = farthest(1);
  return { linksM, bends, soleM: soled ? last : [0, 0, 0], openShare, closeShare, mostM: lengthM(openShare), leastM: lengthM(closeShare) };
}
