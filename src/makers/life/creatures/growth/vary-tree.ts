import { cos, sin } from '../../../../core/math/det';
import type { Vec3 } from './types';

export interface TreeVaryFrame {
  readonly R: number;
  readonly H: number;
}

export type TreeLean = readonly [number, number];

function smoothStep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// source: exp/grown-worlds 7b83c1389 src/flora/vary.ts — 24-bit integer hash matching WGSL vary.wgsl
export function treeChance(treeNumber: number, index: number): number {
  return (((treeNumber * (2 * index + 3) + 7919 * index) % 65521) * 251 + 4093) % 65521 / 65521;
}

// source: Murmur3-style 32-bit avalanche mixer mapping any individual seed to stem number 1..65535 (0 reserved for unvaried original)
export function treeNumberOf(id: number): number {
  let x = id >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
  return ((x ^ (x >>> 15)) >>> 0) % 65535 + 1;
}

export function treeLeafDensity(treeNumber: number): number {
  return treeNumber ? 0.76 + 0.24 * treeChance(treeNumber, 1) : 1;
}

export function treeTopless(treeNumber: number): boolean {
  return treeNumber > 0 && treeChance(treeNumber, 13) < 1 / 300;
}

function complexMul(a: readonly [number, number], b: readonly [number, number]): [number, number] {
  return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
}

export function treeTurnAtHeightRad(treeNumber: number, zM: number, frame: TreeVaryFrame): number {
  return treeNumber ? 0.5 * (treeChance(treeNumber, 2) - 0.5) * Math.min(1.2, Math.max(0, zM / Math.max(0.05, frame.H))) : 0;
}

// source: exp/grown-worlds 7b83c1389 src/flora/vary.ts — stem stays fixed while boughs swing, lift and vary in reach smoothly around and up the crown
export function varyTreePoint(p: Vec3, treeNumber: number, frame: TreeVaryFrame, lean: TreeLean = [0, 0]): [number, number, number] {
  if (!treeNumber && lean[0] === 0 && lean[1] === 0) return [p[0], p[1], p[2]];
  const heightM = Math.max(0.05, frame.H);
  const radiusM = Math.max(frame.R, 0.15 * heightM);
  const h = Math.min(1.2, Math.max(0, p[2] / heightM));
  if (!treeNumber) {
    return [p[0] + lean[0] * heightM * h * h, p[1] + lean[1] * heightM * h * h, p[2]];
  }
  const r = Math.hypot(p[0], p[1]);
  const one: [number, number] = r > 1e-6 ? [p[0] / r, p[1] / r] : [1, 0];
  const two = complexMul(one, one);
  const three = complexMul(two, one);
  const five = complexMul(three, two);
  const out = smoothStep(0.03, 0.35, r / radiusM);
  const tau = 2 * Math.PI;
  const wave = (harmonic: readonly [number, number], slot: number, upFreq: number) => {
    const angle = tau * treeChance(treeNumber, slot) + upFreq * h;
    return harmonic[0] * cos(angle) + harmonic[1] * sin(angle);
  };
  const reach = 1 + out * (0.08 * (treeChance(treeNumber, 3) - 0.5) + 0.05 * wave(one, 4, 1.5) + 0.07 * wave(three, 5, -6) + 0.09 * wave(five, 6, 9));
  const swing = treeTurnAtHeightRad(treeNumber, p[2], frame) + out * (0.12 * wave(two, 7, 5) + 0.13 * wave(five, 8, -8));
  const c = cos(swing);
  const s = sin(swing);
  const lift = r * out * smoothStep(0.06, 0.25, h) * (0.12 * (treeChance(treeNumber, 9) - 0.5) + 0.1 * wave(two, 10, -4) + 0.11 * wave(five, 11, 7));
  const x = p[0] * reach;
  const y = p[1] * reach;
  return [
    x * c - y * s + lean[0] * heightM * h * h,
    x * s + y * c + lean[1] * heightM * h * h,
    p[2] * (1 + 0.2 * (treeChance(treeNumber, 12) - 0.5)) + lift,
  ];
}

export function treeYieldsToLean(form: string): number {
  return form === 'whorl' ? 0.12 : 1;
}
