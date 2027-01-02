import { PI, dpow, dsin, ease5, mix } from '../../../makers/shared/motion/det';
import { splitMixChance, splitMixWander, toU64 } from './spring';

// source: Stahl (1967) resting respiratory frequency 53.5/min * M^-0.26; rosse_motion alive.rs.
export function breathRateHz(massKg: number, workShare: number): number {
  return (53.5 / 60) * dpow(Math.max(1e-6, massKg), -0.26) * (1 + 4 * workShare);
}

// source: rosse_motion alive.rs breath — asymmetric 38% inhale, 47% exhale, 15% rest.
export function breathWaveAt(phaseCycles: number, seed: bigint): number {
  const k = Math.floor(phaseCycles);
  const u = phaseCycles - k;
  const deep = 0.75 + 0.5 * splitMixChance(seed ^ 0xb2ean, toU64(k));
  const s = u < 0.38 ? ease5(u / 0.38) : u < 0.85 ? 1 - ease5((u - 0.38) / 0.47) : 0;
  return deep * (2 * s - 1) + (deep - 1);
}

// source: rosse_motion alive.rs event — irregular jittered slot timing.
export function irregularEventAt(timeS: number, meanIntervalS: number, seed: bigint): readonly [elapsedS: number, slot: bigint] {
  const k = Math.floor(timeS / meanIntervalS);
  const at = (slot: number) => (slot + 0.05 + 0.9 * splitMixChance(seed, toU64(slot))) * meanIntervalS;
  const curAt = at(k);
  if (timeS >= curAt) return [timeS - curAt, toU64(k)];
  return [timeS - at(k - 1), toU64(k - 1)];
}

// source: rosse_motion alive.rs blink — 80 ms closure, 180 ms opening, 20% double blink.
export function blinkLidAt(timeS: number, meanIntervalS: number, seed: bigint): number {
  const pulse = (ageS: number): number => {
    if (ageS < 0 || ageS > 0.26) return 0;
    return ageS < 0.08 ? ease5(ageS / 0.08) : 1 - ease5((ageS - 0.08) / 0.18);
  };
  const [ageS, slot] = irregularEventAt(timeS, meanIntervalS, seed ^ 0xe7en);
  const second = splitMixChance(seed, slot ^ 77n) < 0.2 ? pulse(ageS - 0.34) : 0;
  return Math.max(pulse(ageS), second);
}

// source: rosse_motion alive.rs gaze — fixation with saccade transition and micro-drift.
export function gazeAnglesRadAt(
  timeS: number,
  meanIntervalS: number,
  wideRad: number,
  seed: bigint,
): readonly [yawRad: number, pitchRad: number] {
  const [ageS, slot] = irregularEventAt(timeS, meanIntervalS, seed ^ 0x6a2en);
  const targetAt = (k: bigint): readonly [number, number] => {
    const k3 = BigInt.asUintN(64, k * 3n);
    return [
      wideRad * (2 * splitMixChance(seed, k3) - 1),
      0.35 * wideRad * (2 * splitMixChance(seed, k3 ^ 0x51n) - 1),
    ];
  };
  const q0 = targetAt(BigInt.asUintN(64, slot - 1n));
  const q1 = targetAt(slot);
  const far = Math.abs(q1[0] - q0[0]) + Math.abs(q1[1] - q0[1]);
  const share = ease5(ageS / (0.18 + 0.35 * far));
  return [
    mix(q0[0], q1[0], share) + 0.012 * splitMixWander(timeS * 0.7, seed ^ 5n),
    mix(q0[1], q1[1], share) + 0.01 * splitMixWander(timeS * 0.6, seed ^ 6n),
  ];
}

// source: rosse_motion alive.rs flick — irregular 1 to 3 ear flick pulses.
export function earFlickAt(timeS: number, meanIntervalS: number, seed: bigint): number {
  const [ageS, slot] = irregularEventAt(timeS, meanIntervalS, seed ^ 0xea2n);
  const count = 1 + Math.floor(splitMixChance(seed, slot ^ 9n) * 2.5);
  const durS = 0.16 * count;
  if (ageS > durS) return 0;
  const s = dsin((PI * ageS) / 0.16);
  return s * s * (1 - 0.3 * (ageS / durS));
}

// source: rosse_motion alive.rs shift — standing slow weight sway in shares of height.
export function standingShiftAt(timeS: number, seed: bigint): readonly [foreShare: number, sideShare: number] {
  return [
    0.01 * splitMixWander(timeS * 0.23, seed ^ 21n) + 0.004 * splitMixWander(timeS * 0.9, seed ^ 22n),
    0.014 * splitMixWander(timeS * 0.19, seed ^ 23n) + 0.003 * splitMixWander(timeS * 1.1, seed ^ 24n),
  ];
}
