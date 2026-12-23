// Milky Way rotation curve with the old and the corrected halo, against published measurements.
// npx vite-node tools/objects/dark-matter/curve.ts > curve.svg
import { GalaxyPotential } from '../../../src/photometric/physics/potential';
import { galaxyInput } from '../../../src/photometric/physics/galaxy-model';
import { G } from '../../../src/photometric/physics/units';
import { findScenario } from '../../../src/photometric/presets';

const params = findScenario('milky_way').params;
const old = new GalaxyPotential(galaxyInput(params, true));
const now = new GalaxyPotential(galaxyInput({ ...params, haloModel: 'contracted' }, true));
const X = (r: number) => 110+1440*Math.log(r/2)/Math.log(300/2), Y = (v: number) => 780-(v-80)*4;
const line = (f: (r: number) => number, style: string) => {
  let d = '';
  for (let i = 0; i <= 200; i++) { const r = 2*150**(i/200); d += `${i ? 'L' : 'M'}${X(r).toFixed(1)} ${Y(f(r)).toFixed(1)}`; }
  return `<path d="${d}" fill="none" ${style.includes('stroke-width') ? '' : 'stroke-width="3"'} ${style}/>`;
};
const text = (x: number, y: number, t: string, more = '') => `<text x="${x}" y="${y}" fill="#191919" ${more}>${t}</text>`;
const muted = 'fill="#666666" font-size="19"';
// Eilers et al. 2019 (1810.09466): v = 229.0 - 1.7 (R - 8.122), systematic 2 to 5 %. Drawn at 3 %.
const eilers = (r: number) => 229-1.7*(r-8.122);
const band = [5.3, 10, 15, 20, 24.8];
const area = [...band.map(r => [r, 1.03]), ...band.slice().reverse().map(r => [r, .97])]
  .map(([r, k], i) => `${i ? 'L' : 'M'}${X(r!).toFixed(1)} ${Y(eilers(r!)*k!).toFixed(1)}`).join('')+'Z';
// Mass inside a radius, as a speed. Vasiliev 2019; 2001.02651; Shen et al. 2022; Correa Magnus & Vasiliev 2022; 2001.02651.
const masses = [[50, .54, .11, .08], [64, .58, .15, .14], [100, .69, .05, .04], [105, .75, .1, .1], [273, 1.43, .35, .32]];
const speed = (r: number, m: number) => Math.sqrt(G*m*1e12/r);
console.log(`<svg xmlns="http://www.w3.org/2000/svg" width="1640" height="900" viewBox="0 0 1640 900" font-family="system-ui, sans-serif" font-size="21">
<rect width="1640" height="900" fill="#ffffff"/>
${text(60, 46, 'Milky Way rotation curve before and after the halo correction', 'font-size="28" font-weight="600"')}
<text x="60" y="78" ${muted}>Circular speed in km/s against distance from the centre in kpc (logarithmic)</text>
${[80, 120, 160, 200, 240].map(v => `<path d="M110 ${Y(v)}H1550" stroke="#e4e3df"/><text x="96" y="${Y(v)+6}" text-anchor="end" ${muted}>${v}</text>`).join('')}
${[2, 5, 10, 20, 50, 100, 200].map(r => `<text x="${X(r)}" y="812" text-anchor="middle" ${muted}>${r}</text>`).join('')}
<path d="${area}" fill="#c9c8c3" opacity=".65"/>
${line(r => old.circularSpeed(r), 'stroke="#f47230"')}
${line(r => now.circularSpeed(r), 'stroke="#257de0"')}
${line(r => Math.sqrt(now.halo.circularSpeed(r)**2), 'stroke="#257de0" stroke-dasharray="4 7" stroke-width="2"')}
${masses.map(([r, m, up, down]) => `<path d="M${X(r!)} ${Y(speed(r!, m!+up!))}V${Y(speed(r!, m!-down!))}" stroke="#191919" stroke-width="2"/><circle cx="${X(r!)}" cy="${Y(speed(r!, m!))}" r="6" fill="#191919" stroke="#ffffff" stroke-width="2"/>`).join('')}
${text(X(2.1), Y(now.circularSpeed(2.1))-16, 'After: 1.0e12 suns, contracted')}
${text(X(2.1), Y(old.circularSpeed(2.1))+42, 'Before: 1.7e12 suns, Hernquist')}
${text(X(2.1), Y(now.halo.circularSpeed(2.1))+44, 'After: dark matter alone')}
<text x="${X(9)}" y="${Y(243)}" ${muted}>Grey: Gaia and APOGEE stars (Eilers et al. 2019), 3 %</text>
<text x="${X(29)}" y="${Y(105)}" ${muted}>Black: mass from clusters, streams and satellites</text>
<text x="60" y="866" ${muted}>Eilers et al. 2019 is its published straight-line fit. Mass points: Vasiliev 2019, arXiv 2001.02651, Shen et al. 2022, Correa Magnus &amp; Vasiliev 2022,</text>
<text x="60" y="890" ${muted}>read from search summaries, not the papers. Lower masses from recent Gaia curve fits are not shown.</text>
</svg>`);
