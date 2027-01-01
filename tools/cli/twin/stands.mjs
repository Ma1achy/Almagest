// node tools/cli/twin/stands.mjs [SHOT…] : in the twin, turns each named shot away for two frames and back, lets its clock run and resizes its window, and names all that the picture lacks in any frame; then turns it a little and looks whether what passes comes to its end with a still eye and a standing clock
import { parse } from '../../../src/ui/verbs.mjs';
import { settings } from '../session/driver.mjs';
import { shotFlight, shotNamed, shotStart } from '../session/shots.mjs';
import { bareTwin } from './page.mjs';

// source: OURS, turns that hold the same with nothing lacking before the trial begins, and how long that and one new frame are waited for
const STEADY = 60, STEADY_MS = 600_000, FRAME_MS = 120_000, TOLD_MS = 20_000, TICKS = 60, TICK_S = '0.016666667', BACK = 20, AWAY = 4, HANDS = '2', SETTLED_S = 120, IDLE_TURNS = 200;
const RESIZED = [[1.25, 1], [1, 1]];
// source: OURS, a shot of each sort of thing, and what its picture has to hold before the trial means anything
export const STANDS = {
  'hole-thin-5': /^hits of host/, 'sun-close': /^hits of host/, 'bone-shore': /^laid water/, 'bone-town': /^thing /, 'bone-ring': /^volume .*A6/,
  'bone-cloud': /^volume .*dark-cloud/, 'nebula-hii': /^volume .*hii-region/, 'bone-galaxy': /^stars/, meadow: /^thing /, 'station-ring': /^(thing|volume) /,
};

export async function standsIn(name, { graphics, tell = () => {} } = {}) {
  const shot = shotNamed(name), start = { ...shotStart(shot), size: '320x200', hands: HANDS }, [wide, high] = start.size.split('x').map(Number);
  const twin = await bareTwin(start, settings.define, graphics), ask = words => twin.run(parse(words));
  const holds = () => ask(['light-picture', 'holds']);
  const frame = async () => {
    const { frame: before } = await holds();
    for (const until = performance.now() + FRAME_MS; performance.now() < until;) { await twin.turn(); const now = await holds(); if (now.frame > before) return now; }
    throw Error(`no new frame in ${FRAME_MS / 1000} s`);
  };
  try {
    tell('the page is open');
    const late = await twin.run(shotFlight(shot, SETTLED_S)).then(() => undefined, error => String(error.message ?? error).slice(0, 400));
    tell(late ? 'the page has not come to rest: ' + late : 'the page has come to rest');
    let stood = await holds(), same = 0, turns = 0, toldMs = 0;
    const there = () => stood.holds.some(one => (STANDS[name] ?? /./).test(one));
    for (const until = performance.now() + STEADY_MS; (same < STEADY || !there()) && performance.now() < until; turns++) {
      await twin.turn();
      const now = await holds();
      same = now.holds.join() === stood.holds.join() && !now.lacks.length ? same + 1 : 0;
      stood = now;
      if (performance.now() - toldMs > TOLD_MS) { toldMs = performance.now(); tell(`turn ${turns}, frame ${now.frame}, the same for ${same}: ${now.holds.join(', ') || 'nothing'}; lacks ${JSON.stringify(now.lacks)}${now.failure && '; ' + now.failure}`); }
    }
    const now = async words => { await ask([...words, '--within', '0.001']).catch(error => { if (!/late/i.test(String(error.message ?? error))) throw error; }); };
    const frames = async count => { for (let i = 0; i < count; i++) await frame(); };
    const trials = [
      ['away for two frames and back', async () => { await now(['turn', String(AWAY * wide)]); await frames(2); await now(['turn', String(-AWAY * wide)]); await frames(BACK); }],
      ['a clock that runs', async () => { for (let i = 0; i < TICKS; i++) await now(['time', 'step', TICK_S]); }],
      ['another window and back', async () => { for (const [x, y] of RESIZED) { twin.resize(Math.round(x * wide), Math.round(y * high)); await frames(BACK); } }],
    ];
    const comesToRest = async () => {
      await now(['turn', String(wide / 4)]);
      let { frame: last, passes } = await holds(), idle = 0;
      for (const until = performance.now() + FRAME_MS; idle < IDLE_TURNS && performance.now() < until;) {
        await twin.turn();
        const seen = await holds();
        idle = seen.frame === last ? idle + 1 : 0;
        ({ frame: last, passes } = seen);
      }
      tell(`a still eye and a standing clock: ${idle < IDLE_TURNS ? 'frames are still drawn' : 'no frame is asked for'}, ${passes ? 'and something has passed half way' : 'and nothing passes'}`);
      return { stopped: idle >= IDLE_TURNS, passes };
    };
    const lacking = [];
    for (const [when, run] of trials) {
      await ask(['light-picture', 'holds', 'watch']);
      await run();
      const { frames: tried, lacked } = await ask(['light-picture', 'holds', 'watched']);
      tell(`${when}: ${tried} frames, ${lacked.map(({ what, frames, first, last }) => `${what} in ${frames}, from ${first} to ${last}`).join('; ') || 'nothing lacking'}`);
      lacking.push({ when, frames: tried, lacked });
    }
    const still = await comesToRest();
    return { shot: name, still, turns, steady: same >= STEADY, there: there(), late, failure: stood.failure, holds: stood.holds, lacking, faults: twin.faults };
  } finally { await twin.close(); }
}

if (process.argv[1]?.endsWith('/stands.mjs')) {
  const rows = [];
  for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(STANDS)) rows.push(await standsIn(name, { tell: says => process.stderr.write(`${new Date().toISOString().slice(11, 19)} ${name}: ${says}\n`.slice(0, 900)) }).catch(error => ({ shot: name, error: String(error.stack ?? error).slice(0, 600) })));
  process.stdout.write(rows.map(row => JSON.stringify(row)).join('\n') + '\n', () => process.exit(rows.some(({ error, lacking, steady, there, still }) => error || still.stopped && still.passes || lacking.some(({ lacked }) => lacked.length) || !steady || !there) ? 1 : 0));
}
