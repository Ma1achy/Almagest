import type { Block } from '../../../../../src/app/measure/bench/compare.dev';
import { turns, type Turn } from '../../../../../src/app/measure/bench/compare.dev';
import type { Probe } from '../../../../../src/app/measure/frame/contention.dev';
import { chance } from '../../../../../src/app/measure/frame/stats.dev';

export interface Machine {
    b?: number;
    noise?: number;
    drift?: number;
    blockNoise?: number;
    other?: { every: number; holds: number } | null;
    load?: number;
    step?: number;
    frame?: number;
}
export function madeUpChip(m: Machine, seed: number) {
  const next = chance(seed), gauss = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  let now = 1000 * next(), phase = next();
  const work = (ms: number) => {
    const { other } = m; let left = ms * (m.load ?? 1) * (1 + (m.drift ?? 0) * now / 60000), t = now;
    if (!other) t += left;
    else {
      const { every, holds } = other, free = every - holds, shift = phase * every; let n = Math.floor((t + shift) / every), start = n * every - shift;
      for (;;) {
        t = Math.max(t, start + holds); const room = Math.max(0, start + every - t);
        if (left <= room) { t += left; break; }
        left -= room; n++; start = n * every - shift; t = start; if (free <= 0) throw Error('no time left for us');
      }
    }
    const step = m.step ?? 0, took = t - now; now = t;
    return step ? Math.round(took / step) * step : took;
  };
  const scene = Array.from({ length: 60 }, (_, i) => (m.frame ?? 12) * (1 + .3 * Math.sin(i / 7) + (i % 20 === 0 ? .6 : 0)));
  const block = (t: Turn): Block => {
    now += t.restMs; const own = 1 + (m.blockNoise ?? 0) * gauss();
    return { group: t.group, arm: t.arm, costs: scene.map(ms => work(ms * own * (t.arm === 'B' ? m.b ?? 1 : 1) * Math.max(.2, 1 + (m.noise ?? .03) * gauss()))) };
  };
  const probe = (): Probe => ({ at: now, ms: Array.from({ length: 9 }, () => work(2 * (1 + .02 * gauss()))) });
  return { run: (groups: number) => { const probes = [probe()], blocks: Block[] = []; for (const t of turns(groups, seed)) { blocks.push(block(t)); if (blocks.length % 4 === 0) probes.push(probe()); } return { blocks, probes }; } };
}
