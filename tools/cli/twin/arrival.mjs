// node tools/cli/twin/arrival.mjs VIEW|"ADDRESS --FLAG=…" [SECONDS] [HANDS] [SIZE] [OUT] [PROFILE] : flies to a named view or an address on the twin's own clock and says, by kind of piece, when it was asked, begun, done and drawn
import { writeFileSync } from 'node:fs';
import { parse } from '../../../src/ui/verbs.mjs';
import { settings } from '../session/driver.mjs';
import { findShot, shotFlight, shotStart } from '../session/shots.mjs';
import { bareTwin } from './page.mjs';

async function sampled() {
  const { Session } = await import('node:inspector/promises'), session = new Session();
  session.connect();
  await session.post('Profiler.enable');
  await session.post('Profiler.start');
  return async () => (await session.post('Profiler.stop')).profile;
}

const [view, seconds = 60, hands = 6, size, out, profile] = process.argv.slice(2);
const shot = findShot(view), start = shot ? shotStart(shot) : { seed: '1', size: '1280x720' };
const twin = await bareTwin({ ...start, ...size && { size }, hands, clocked: true }, settings.define);
const ask = words => twin.run(parse(words));
for (let opened = false; !opened;) {
  for (const rest = twin.nowMs() + 500; twin.nowMs() < rest;) await twin.turn();
  opened = !!(await ask(['where'])).address;
}
const openedMs = twin.nowMs();
if (out) process.stderr.write(`opened after ${openedMs} ms\n`);
await ask(['arrival', 'start']);
const sampler = profile && await sampled();
const began = twin.nowMs(), trail = [], sinceS = () => +((twin.nowMs() - began) / 1000).toFixed(2);
let went, last;
void (shot ? twin.run(shotFlight(shot, undefined, true)) : ask(['go', ...view.split(' '), '--arrive'])).then(({ preparationMs, waitedMs }) => { went = { s: sinceS(), preparationMs, waitedMs }; }, error => { went = { error: String(error).slice(0, 300) }; });
while (sinceS() < seconds) {
  for (const rest = twin.nowMs() + 100; twin.nowMs() < rest;) await twin.turn();
  last = await ask(['arrival']).catch(error => ({ error: String(error).slice(0, 200) }));
  const ground = last.standing?.ground, late = (last.late ?? []).map(({ what, count }) => `${what.split('/').slice(-2).join('/')} ${count}`);
  trail.push({ s: sinceS(), ground, late, error: last.error });
  if (out) process.stderr.write(JSON.stringify(trail.at(-1)).slice(0, 400) + '\n');
  if (went && !last.error && !late.length && ground?.ready) break;
}
if (sampler) writeFileSync(profile, JSON.stringify(await sampler()));
const work = twin.work.filter(({ startMs, ms }) => startMs + ms >= began && ms > 1).map(({ lane, what, startMs, ms, waitedMs }) => [lane, what, Math.round(startMs - began), Math.round(ms), Math.round(waitedMs)]);
const answer = JSON.stringify({ view, hands, openedMs, went, faults: twin.faults, trail, work, ...last });
if (out) writeFileSync(out, answer);
process.stdout.write(out ? out + '\n' : answer, () => process.exit(0));
