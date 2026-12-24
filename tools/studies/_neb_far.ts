// Where the gas of each cloud comes from, against a disc of the column round it.
import { scene } from '../nebular/craft/region';
const s = scene() as any, k = s.gas.kpcPerUnit, g = [...new Set(s.clusters.map((c: any) => c.gather).filter((x: any) => x))] as any[];
g.sort((a, b) => b.mass - a.mass);
const all = (r: number, phi: number) => ['H2', 'HI', 'cold', 'warm', 'WNM', 'CNM'].reduce((t, p) => { try { const v = s.gas.sigma(p, r, phi); return t + (v > 0 ? v : 0); } catch { return t; } }, 0);
console.log('phases', ['H2', 'HI', 'cold', 'warm'].map(p => { try { return p + ' ' + s.gas.sigma(p, 8, 0); } catch (e) { return p + ' none'; } }).join(', '));
const rows = g.map(x => {
  const px = x.at[0] * k * 1000, py = x.at[1] * k * 1000; let m = 0; const N = 400;
  // Mean column of the disc in the circle the gas came from.
  for (let i = 0; i < N; i++) { const q = x.from * Math.sqrt((i + .5) / N), a = 2.39996 * i, X = px + q * Math.cos(a), Y = py + q * Math.sin(a); m += all(Math.hypot(X, Y) / 1000, Math.atan2(Y, X)) / N; }
  return { x, m, disc: Math.sqrt(x.mass / Math.PI / m) };
});
for (const { x, m, disc } of [...rows.slice(0, 12), rows[rows.length >> 1]!]) console.log('mass', x.mass.toExponential(1), 'r kpc', (Math.hypot(x.at[0], x.at[1]) * k).toFixed(1), 'cloud R', x.radius.toFixed(0), 'column', x.column.toFixed(0), 'from', x.from.toFixed(0), 'reach', x.reach.toFixed(0), 'disc column', m.toFixed(1), 'disc needs', disc.toFixed(0), 'from/needs', (x.from / disc).toFixed(2));
for (const [a, b] of [[0, 1e6], [1e6, 5e6], [5e6, 1e9]]) { const v = rows.filter(r => r.x.mass >= a! && r.x.mass < b!), q = (f: (r: any) => number) => { const w = v.map(f).sort((x, y) => x - y); return [.16, .5, .84].map(p => w[Math.floor(p * w.length)]!.toFixed(2)).join('/'); }; console.log('mass', a, b, 'n', v.length, 'from', q(r => r.x.from), 'needs', q(r => r.disc), 'ratio', q(r => r.x.from / r.disc), 'reach/needs', q(r => r.x.reach / r.disc)); }
