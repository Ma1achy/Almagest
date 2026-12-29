import { scene } from './nebular/craft/region';
const s = scene() as any, g = [...new Set(s.clusters.map((c: any) => c.gather).filter((x: any) => x))] as any[];
g.sort((a, b) => b.reach - a.reach);
console.log('clouds', g.length); for (const x of [...g.slice(0, 12), g[g.length >> 1]]) console.log('reach', x.reach.toFixed(0), 'R', x.radius.toFixed(0), 'from', x.from.toFixed(0), 'mass', x.mass.toExponential(1), 'column', x.column.toFixed(0), 'r kpc', (Math.hypot(x.at[0], x.at[1]) * s.gas.kpcPerUnit).toFixed(1), 'pull', x.pull.toFixed(1));
const v = g.map(x => x.reach).sort((a, b) => a - b); console.log('16/50/84/95 %', [.16, .5, .84, .95].map(p => v[Math.floor(p * v.length)].toFixed(0)).join(' '));
