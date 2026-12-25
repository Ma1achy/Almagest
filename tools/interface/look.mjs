// What is to be looked at in the real engine: Date, Map, Search, Pictures, Edit and Measure. Each step does its deeds on `window.__interface.digicam`,
// waits until the picture has come to rest, and is then photographed whole, scene and interface together, at 1440 by 900.
//   import { STEPS, perform } from './tools/interface/look.mjs'
//   for (const s of STEPS) { await page.evaluate(([f, d]) => (0, eval)('(' + f + ')')(window.__interface.digicam, d), [perform.toString(), s.do]); await rest(page); await page.screenshot({ path: s.name + '.png' }); }
// `beside`: the drawing it is judged against, in ui-ideas/D02-pages, A or B, final. tests/unit/interface/look.test.ts runs all of them without graphics.
const SYSTEM = ['scene', 'system:1719'], CLOSE = ['close'];
export const STEPS = [
  { name: '00-first', beside: 'A/P06-Start-c-First-keys', do: [], see: 'On a browser that was never here: five keys at the lower left and nothing else' },
  { name: '01-date', beside: 'A/P04-Time-d-Date', do: [SYSTEM, ['trip'], ['act', 'time'], ['act', 'time']], see: 'Year to minute, each on its line; Left and Right change it, the light on the world follows' },
  { name: '02-map-world', beside: 'A/P09-Pull-back-c-Globe', do: [CLOSE, ['act', 'orbit'], ['act', 'map'], ['trip']], see: 'The net lies on the ball, not beside it; You is where one was' },
  { name: '03-map-system', beside: 'A/P09-Pull-back-e-Between-planets', do: [['press', 'down'], ['trip'], ['press', 'right'], ['press', 'right']], see: 'Dots pass through every world; no straight lines; brackets round the chosen one' },
  { name: '04-find-near', beside: 'B/P20-Search-1-near', do: [CLOSE, ['trip'], ['act', 'find']], see: 'Brackets sit on the world that is lit' },
  { name: '05-find-planets', beside: 'B/P20-Search-7-planets', do: [['press', 'right'], ['press', 'right']], see: '' },
  { name: '06-find-galaxies', beside: 'B/P20-Search-6-galaxies', do: [['press', 'left']], see: 'Each small picture resembles its galaxy' },
  { name: '07-find-place', beside: 'B/P21-Search-places-1-coordinates', do: [['type', '12 n 30 e']], see: 'The two lines lie on the ground and cross in the brackets' },
  { name: '08-stars', beside: 'B/P20-Search-1-near', do: [CLOSE, ['scene', 'milky_way'], ['settled'], ['act', 'find'], ['rows', 5]], see: 'The worker answers in the built page; distances grow' },
  { name: '09-giant', beside: '', do: [['type', 'gas giant'], ['rows', 3], ['press', 'set'], ['trip']], see: 'One stands before a gas giant of that name' },
  { name: '10-sky', beside: 'B/P21-Search-places-5-sky', do: [CLOSE, ['scene', 'milky_way'], ['settled'], ['act', 'find'], ['type', '17h 45m 37s -28 56'], ['press', 'set'], ['trip']], see: 'The middle of the Milky Way in the middle of the picture' },
  { name: '11-taken', beside: 'A/P05-Pictures-c-Taken', do: [CLOSE, SYSTEM, ['trip'], ['act', 'camera'], ['shoot'], ['days', 365], ['shoot'], ['days', 365], ['shoot']], see: 'The small picture is what the screen shows' },
  { name: '12-strip', beside: 'A/P05-Pictures-d-Strip', do: [['press', 'down']], see: '' },
  { name: '13-when', beside: 'A/P05-Pictures-g-Then-or-now', do: [['press', 'right'], ['press', 'right'], ['press', 'set'], ['press', 'set']], see: 'The kept picture fills the window; two dates two years apart' },
  { name: '14-jump', beside: 'A/P05-Pictures-i-There', do: [['act', 'jump']], see: 'At once; the same picture as 13, with its date and Now' },
  { name: '15-now', beside: '', do: [['press', 'right']], see: 'The same place two years on' },
  { name: '16-going', beside: 'A/P05-Pictures-h-Going', do: [['away'], ['trip'], ['view', 2], ['press', 'set'], ['press', 'set'], ['part', .4]], see: 'Taken on the way: do not wait for rest. The small picture stands where it was taken' },
  { name: '17-dropped', beside: 'A/P05-Pictures-k-Found', do: [['trip'], CLOSE, ['scene', 'spiral'], ['settled'], ['drop', 2]], see: 'The file itself, with name, place and date; still in the galaxy' },
  { name: '18-found', beside: '', do: [['press', 'set'], ['trip']], see: 'The same picture as 13' },
  { name: '19-edit', beside: 'B/P30-Edit-galaxy-1-open', do: [CLOSE, ['scene', 'barred'], ['settled'], ['act', 'make'], ['press', 'set']], see: '' },
  { name: '20-gas', beside: 'B/P30-Edit-galaxy-2-more-gas', do: [['value', ['gasFraction', '0.28']], ['settled']], see: 'More blue and pink in the arms; New stars under the values' },
  { name: '21-sizes', beside: 'B/P70-Measure-galaxy-1-sizes', do: [['act', 'undo'], CLOSE, ['settled'], ['act', 'measure'], ['kind', 0]], see: 'The bar line lies along the bar and is as long; the other is as wide as the light' },
  { name: '22-worlds', beside: 'B/P72-Measure-system', do: [['act', 'measure'], SYSTEM, ['trip'], ['act', 'map'], ['trip'], ['press', 'down'], ['trip'], ['press', 'right'], ['press', 'right'], ['press', 'set'], ['trip'], ['act', 'measure'], ['kind', 0]], see: 'The line is as long as the ball is wide' },
  { name: '23-ground', beside: 'B/P71-Measure-ground-2-profile', do: [['act', 'measure'], ['scene', 'two-suns'], ['land', [20, 30, 1500]], ['trip'], ['settled'], ['act', 'measure'], ['kind', 3], ['point', [.35, .95]], ['point', [.7, .72]]], see: 'Both points on the ground; the heights are those of the hills between them' },
  { name: '24-world', beside: 'B/P40-Edit-planet-distance-1-out', do: [['act', 'measure'], SYSTEM, ['trip'], ['act', 'make'], ['press', 'set'], ['press', 'right'], ['press', 'right'], ['press', 'right']], see: 'Warmth and Year follow; the light on the ball grows weaker' },
  { name: '25-films', beside: 'A/P03-Settings-j-Films', do: [CLOSE, ['scene', 'spiral'], ['settled'], ['page', ['devices', 2]], ['settled']], see: 'Each film shows the present view; they come one by one, so allow them a minute' },
];
/** Does the deeds of one step. It stands alone, so that it can be sent to the page as text. `pause` lets the frame loop go on; a test gives its own. */
export async function perform(m, deeds, pause = ms => new Promise(done => setTimeout(done, ms))) {
  const until = async (ok, what) => { for (let i = 0; i < 1200; i++) { if (ok()) return; await pause(50); } throw Error('Waited in vain for ' + what); };
  for (const [what, x] of deeds) {
    const e = m.engine;
    m.wake();
    if (what === 'act') m.act(x);
    else if (what === 'press') { if (!m.duty()[x][1]) throw Error(`${x} does nothing here`); m.press(x); }
    else if (what === 'type') { if (m.page?.id !== 'find') throw Error('Find is not open'); m.typed(x); }
    else if (what === 'scene') e.loadScene(x);
    else if (what === 'close') { m.closePage(); if (e.mapped) m.act('map'); }
    else if (what === 'away') e.go(e.targets().filter(t => t.kind !== 'Star').at(-1).id);
    else if (what === 'trip') { await until(() => !e.trip, 'the end of the flight'); await pause(200); }
    else if (what === 'part') { if (!e.trip) throw Error('No flight'); await until(() => !e.trip || e.trip.u >= x, 'the way'); }
    else if (what === 'settled') await pause(1500);
    else if (what === 'rows') await until(() => m.rows().filter(r => r.sign).length >= x, 'answers');
    else if (what === 'days') e.toDate(e.unix() + x * 864e5);
    else if (what === 'shoot') { const n = m.pictures.length; let failed; m.shoot().catch(q => { failed = q; }); await until(() => failed || m.pictures.length > n && !m.taking, 'the picture'); if (failed) throw failed; }
    else if (what === 'view') m.view(m.pictures[x], false);
    else if (what === 'drop') await m.photos.drop(m.pictures[x].file);
    else if (what === 'value') { const r = m.rows().find(q => q.id === x[0]); if (!r?.type?.(x[1])) throw Error('No value ' + x[0]); m.touch(); }
    else if (what === 'page') m.open(x[0], { tab: x[1] });
    else if (what === 'kind') m.measureBy(x);
    else if (what === 'land') e.land(...x);
    else if (what === 'point') { const n = m.measure.points.length, c = e.session.camera; m.point([x[0] * c.width, x[1] * c.height]); if (m.measure.points.length === n) throw Error('Nothing under that point'); }
    else throw Error('Unknown: ' + what);
  }
}
