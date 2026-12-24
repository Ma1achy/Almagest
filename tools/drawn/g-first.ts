import { galaxy, type Eye } from './galaxy';
import { compose, drawGalaxy, kit, MODES, toneError } from './draw-galaxy';
import { writePng } from './files';
const [out, incl = '35', preset = 'spiral', seed = '7', modes = 'ink,chalk', az = '0.6'] = process.argv.slice(2);
const e: Eye = { incl: +incl * Math.PI / 180, az: +az, dist: 14, focal: 2300, w: 1100, h: 1000 }; let t = performance.now(); const lap = (s: string) => { console.log(s, (performance.now() - t).toFixed(0), 'ms'); t = performance.now(); };
const g = galaxy(preset!, +seed!, 160000), K = kit(); lap('galaxy');
for (const id of modes!.split(',')) { const m = MODES[id.replace('+', '') as 'ink'], r = drawGalaxy(g, e, m, K, { colour: id.endsWith('+') }); if (id === modes!.split(',')[0]) { const grey = new Uint8Array(3 * e.w * e.h); r.L.forEach((v, i) => grey.fill(Math.round(255 * v), 3 * i, 3 * i + 3)); writePng(`${out}/light-${incl}.png`, e.w, e.h, grey); }
  writePng(`${out}/${preset}-${incl}-${id}.png`, e.w, e.h, compose(r.page, m, K.tex)); console.log('  kept', r.kept, 'tone', toneError(r.page, r.cover).toFixed(3)); lap(id); }
