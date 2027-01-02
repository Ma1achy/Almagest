// node tools/cli/twin/arrival.mjs VIEW|"ADDRESS --FLAG=…"|"FROM --FLAG=… => TO --FLAG=…" [SECONDS] [HANDS] [SIZE] [OUT] [PROFILE] [MARKED] [STANDS] : MARKED is how many seconds before the press the place is marked and STANDS how many the page has stood by then; flies to a named view or an address on the twin's own clock and says, by kind of piece, when it was asked, begun, done and drawn
import { writeFileSync } from 'node:fs';
import { parse } from '../../../src/ui/verbs.mjs';
import { settings } from '../session/driver.mjs';
import { findShot, shotFlight, shotStart } from '../session/shots.mjs';
import { bareTwin } from './page.mjs';
import { shotFlags } from '../../../src/session/flight/shot-flags.dev.mjs';
import { pieceNames } from './piece-name.mjs';
import known from './long-pieces.json' with { type: 'json' };

async function sampled() {
  const { Session } = await import('node:inspector/promises'), session = new Session();
  session.connect();
  await session.post('Profiler.enable');
  // source: OURS, a piece of 50 ms is named from some 25 samples
  await session.post('Profiler.setSamplingInterval', { interval: 2000 });
  await session.post('Profiler.start');
  return async () => {
    // source: OURS, starting to sample a page that stands takes seconds and ending at once, so the samples are laid along the end
    const endedMs = performance.now(), { profile } = await session.post('Profiler.stop');
    return { profile, startedMs: endedMs - (profile.endTime - profile.startTime) / 1000 };
  };
}

const [asking, seconds = 60, hands = 6, size, out, profile, markedS, standsS = 0] = process.argv.slice(2);
const way = asking.split(' => '), view = way.pop(), shot = findShot(view), start = shot ? shotStart(shot) : { seed: '1', size: '1280x720' };
const twin = await bareTwin({ ...start, ...size && { size }, hands, clocked: true }, settings.define);
const ask = words => twin.run(parse(words));
for (let opened = false; !opened;) {
  for (const rest = twin.nowMs() + 500; twin.nowMs() < rest;) await twin.turn();
  opened = !!(await ask(['where'])).address;
}
const openedMs = twin.nowMs();
if (out) process.stderr.write(`opened after ${openedMs} ms\n`);
for (const from of way) {
  let there;
  ask(['go', ...from.split(' '), '--arrive']).then(() => { there = true; }, error => { throw error; });
  while (!there) await twin.turn();
  for (const rest = twin.nowMs() + 3000; twin.nowMs() < rest;) await twin.turn();
}
for (const rest = twin.nowMs() + 1000 * standsS; twin.nowMs() < rest;) await twin.turn();
if (markedS) {
  const { address, flags } = shot ? { address: shot.address, flags: Object.entries(shotFlags(shot, {})).map(([name, value]) => `--${name}=${value}`) } : { address: view.split(' ')[0], flags: view.split(' ').slice(1) };
  await ask(['expect', address, ...flags]);
  for (const rest = twin.nowMs() + 1000 * markedS; twin.nowMs() < rest;) await twin.turn();
}
await ask(['arrival', 'start']);
await ask(['timeline', 'start']);
const sampler = await sampled();
const began = twin.nowMs(), trail = [], sinceS = () => +((twin.nowMs() - began) / 1000).toFixed(2);
const feet = [];
let went, last, groundS, coarseS, settledS, movedS, from, asked;
const placed = ({ body, flyPos, lookDirection }) => JSON.stringify([body, flyPos, lookDirection]);
from = placed(await ask(['where']));
void (shot ? twin.run(shotFlight(shot, undefined, true)) : ask(['go', ...view.split(' '), '--arrive'])).then(({ preparationMs, waitedMs }) => { went = { s: sinceS(), preparationMs, waitedMs }; }, error => { went = { error: String(error).slice(0, 300) }; });
while (sinceS() < seconds) {
  for (const rest = twin.nowMs() + 100; twin.nowMs() < rest;) await twin.turn();
  const where = await ask(['where']);
  if (placed(where) !== from) movedS ??= sinceS();
  asked ??= ask(['arrival', 'stands']).catch(error => ({ error: String(error).slice(0, 200) })).then(told => { last = told.error ? { ...last, error: told.error } : told; asked = undefined; });
  if (asked && !last) { trail.push({ s: sinceS(), where }); continue; }
  const ground = last.standing?.ground, late = (last.late ?? []).map(({ what, count }) => `${what.split('/').slice(-2).join('/')} ${count}`);
  if (ground?.coarse || ground?.ready) groundS ??= sinceS();
  if (ground?.ready + ground?.coarse > 0 && !ground.missing) coarseS ??= sinceS();
  const stood = Object.values(last.grounds ?? {});
  if (groundS && !stood.some(({ bare, pages }) => bare || pages.form)) settledS ??= sinceS(); else settledS = undefined;
  const under = stood.map(({ feet }) => feet).filter(Boolean).sort((a, b) => a.overM - b.overM)[0];
  if (groundS && went && under) feet.push(under);
  trail.push({ s: sinceS(), where, ground, feet: under, stages: stood.map(({ pages, bare }) => ({ ...pages, bare })), late, error: last.error });
  if (out) process.stderr.write(JSON.stringify(trail.at(-1)).slice(0, 400) + '\n');
  if (went && !last.error && !late.length && ground?.ready) break;
}
const { profile: samples, startedMs: sampledMs } = await sampler();
if (profile) writeFileSync(profile, JSON.stringify(samples));
last = { ...last, ...await ask(['arrival']).catch(error => ({ error: String(error).slice(0, 200) })) };
const work = twin.work.filter(({ startMs, ms }) => startMs + ms >= began - 1000 * (markedS ?? 0) && ms > 1).map(({ lane, what, startMs, ms, waitedMs }) => [lane, what, Math.round(startMs - began), Math.round(ms), Math.round(waitedMs)]);
const most = (key, to) => feet.length ? +Math.max(...feet.map(row => Math.abs(row[key] - to[key]))).toFixed(3) : undefined, end = feet.at(-1);
// source: OURS, one long piece may be a pause of the engine that runs the twin, and three are the piece's own
const long = (last.longPieces ?? []).filter(({ times }) => times >= 3).map(({ what }) => what);
const newLong = long.filter(what => !known.frameWorker.includes(what)), shorter = known.frameWorker.filter(what => !long.includes(what));
if (newLong.length) process.stderr.write(`Pieces of the frame worker over 8 ms that are not on the list: ${newLong.join(', ')}\n`);
if (shorter.length) process.stderr.write(`On the list and short in this arrival: ${shorter.join(', ')}\n`);
// source: W3C Long Tasks, 50 ms: whatever holds the page's own thread for longer is felt as a halt
const HALT_MS = 50, halts = twin.work.filter(({ lane, ms, startMs }) => lane === 'page' && ms > HALT_MS && startMs >= began).sort((a, b) => b.ms - a.ms);
const names = pieceNames(samples, sampledMs, halts.map(({ wallMs }) => wallMs));
const pageHalts = halts.map(({ startMs, ms }, i) => ({ what: names[i], s: +((startMs - began) / 1000).toFixed(2), ms: Math.round(ms) })), newHalts = pageHalts.filter(({ what }) => !known.page.includes(what));
if (newHalts.length) process.stderr.write(`The page's own thread stood for more than ${HALT_MS} ms: ${newHalts.map(({ what, ms }) => `${what} ${ms} ms`).join(', ')}\n`);
// source: OURS, whoever stands on ground may not be moved by it, nor stand under it, in any picture from the first on
const MOST_MOVED_M = 1, near = end && end.overM < 1000, movesM = most('heightM', end), floatsM = most('overM', end);
const moved = near && (movesM > MOST_MOVED_M || floatsM > MOST_MOVED_M);
if (moved) process.stderr.write(`The ground under the eye moved by ${movesM} m and the eye over it by ${floatsM} m, more than ${MOST_MOVED_M} m\n`);
const answer = JSON.stringify({ view, pageHalts, markedS: markedS && +markedS, standsS: +standsS, newLong, movesM, floatsM, hands, openedMs, movedS, groundS, coarseS, settledS, went, faults: twin.faults, trail, work, ...last });
if (out) writeFileSync(out, answer);
process.stdout.write(out ? out + '\n' : answer, () => process.exit(newLong.length || newHalts.length || last.told?.length || moved ? 1 : 0));
