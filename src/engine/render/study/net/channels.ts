import data from './map.json';
import buildSrc from './build.wgsl?raw';
import { power } from '../debris/map';
import type { StudyBuild, Vector3 } from '../types';

export const NET_BUILD_WGSL = buildSrc;
export const NET_N = 1800;
export type NetName = keyof typeof data;
export function netShape(o: { count: number; split: number; age: number }) {
  const a = Math.sqrt(4 * Math.PI / o.count), g = Math.min(1, Math.max(0, o.age));
  return { a, b: a / Math.sqrt(o.split), full: 0.34 * Math.min(1, (1 - Math.exp(-2.6 * g)) / 0.92), late: Math.max(0, Math.min(1, (o.age - 0.5) / 0.5)) };
}
// source: cloud/compact-look-4 compact-look/web.py (crab_light, crab_xray)
const VISIBLE = 1.3e36 * (1 - .38), HARD = 4e37, WHOLE = { fill: .593, ring: .0246, skin: .0533 } as const, SHOCK = .082, AXIS: Vector3 = [-.33879, -.10941, -.93448];
function wind(brightness: number, pcPerUnit: number): StudyBuild['channels'] {
  const unit = brightness * pcPerUnit ** 2, seen = (at: [number, number][]) => at.reduce((s, [um, e]) => s + (um > .39 && um < .7 ? e : 0), 0), soft = VISIBLE / (WHOLE.fill + 2.4 * WHOLE.ring + .22 * WHOLE.skin) / unit, hard = HARD / (.03 * WHOLE.fill + 16 * WHOLE.ring) / unit;
  const make = (name: string, slope: number, low: number, high: number) => {
    const a = power(slope, 30, .1), b = power(-.1, 1.24e-2, 4.1e-5), A = low * soft / seen(a), B = high * hard, all = A + B;
    return { name, at: [...a.map(([um, e]) => [um, e * A / all] as [number, number]), ...(B ? b : []).map(([um, e]) => [um, e * B / all] as [number, number])], strength: all };
  };
  return [make('Wind, aged', .2, 1, 0), make('Wind, fresh', .8, 1, .03), make('Shock ring, torus and jets', .8, 2.4, 16)];
}
export function net(name: NetName, glow = false): StudyBuild {
  const o = data[name], s = netShape(o);
  const brightness = 6e34 / o.level, pcPerUnit = 1.7;
  return { kind: 'net', seed: 0, steps: 128, reach: 1.45 * Math.sqrt(1.35), pcPerUnit, brightness, own: Float32Array.of(s.a, s.b, s.full, s.late, 0, 0, 1, o.stretch, ...glow ? [1, 1, SHOCK, 12, ...AXIS, 0] : []),
    channels: [{ name: 'Low ions', at: [[.6583, .35], [.6548, .12], [.6563, .28], [.6716, .12], [.6731, .13]], strength: 1 }, { name: 'High ions', at: [[.5007, .749], [.4959, .251]], strength: 1 }, ...glow ? wind(brightness, pcPerUnit) : []],
    view: o.view as Vector3, up: o.up as Vector3, right: o.right as Vector3, half: o.half, net: name };
}
