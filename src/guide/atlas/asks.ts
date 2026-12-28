import type { Ask, World } from './record';
import { fig } from '../../makers/life/alien/body-plans/num';
export const footing = (w: World): Ask['on'] => w.body.kind === 'built' ? 'built' : ['planet', 'moon', 'small'].includes(w.body.kind) ? (w.look.land.kind === 'clouds' ? 'cloud' : 'ground') : w.body.kind === 'giant' ? 'cloud' : 'none';
const COLD = new Set(['ice', 'snow', 'frost', 'blueice', 'blackice', 'pinksnow', 'cream']), HOT = new Set(['blackred', 'fire', 'metalcap', 'whitehot', 'cracked']), WINDY = new Set(['dunes', 'ridges', 'waves', 'isles', 'steps']), SOFT = new Set(['leaf', 'moss', 'soil', 'copper', 'silt', 'shallow', 'purple', 'teal', 'blood']);
export function asks(w: World): World['asks'] { const on = footing(w), r: World['asks'] = {}, g = w.look.ground, thin = w.air.p < 1e-3;
  r.ground = { on, ...(COLD.has(g) ? { T: [-270, 5] as [number, number] } : HOT.has(g) ? { T: [300, 9999] as [number, number] } : SOFT.has(g) ? { T: [-15, 60] as [number, number] } : {}), ...(!thin && (WINDY.has(w.look.land.kind) || SOFT.has(g)) ? { p: [0.005, 200] as [number, number] } : {}) };
  if (r.ground.T) r.ground.T = [Math.min(r.ground.T[0], fig(w.T - 5)), Math.max(r.ground.T[1], fig(w.T + 5))];
  if (w.life) r.life = { on: on === 'built' ? 'ground' : on, p: thin ?   [0, w.life.stand < 0.05 ? 5 : 0.01] : [fig(w.air.p / 8), fig(w.air.p * 8)] };
  if (w.people) r.people = w.people.state === 'gone' ? { on } : { on, T: [fig(w.T - 30), fig(w.T + 30)], p: thin ? [0, 0.01] : [fig(w.air.p / 4), fig(w.air.p * 4)] };
  return r; }
export function unfit(a: Ask | undefined, w: World): string | null { if (!a) return null; const on = footing(w); if (a.on !== on && !(a.on === 'ground' && on === 'built')) return `needs ${a.on}, finds ${on}`; if (a.T && (w.T < a.T[0] || w.T > a.T[1])) return `needs ${a.T[0]} to ${a.T[1]} C, finds ${w.T}`; if (a.p && (w.air.p < a.p[0] || w.air.p > a.p[1])) return `needs ${a.p[0]} to ${a.p[1]} bar, finds ${w.air.p}`; return null; }
