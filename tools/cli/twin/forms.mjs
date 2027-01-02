// node tools/cli/twin/forms.mjs SHOT [SECONDS] [HANDS] : a cold jump to a named view in the twin; when each thing was first held, told as JSON for tools/measure/first-forms.mjs
import { parse } from '../../../src/ui/verbs.mjs';
import { settings } from '../session/driver.mjs';
import { findShot, shotFlight, shotStart } from '../session/shots.mjs';
import { bareTwin } from './page.mjs';

const [place, seconds = 40, hands = 6] = process.argv.slice(2), shot = findShot(place);
if (!shot) { process.stderr.write(`There is no view named ${place}\n`); process.exit(2); }

// source: OURS, a fixed sum of some .1 s on the M3 at rest, told beside the seconds since this chip runs several times slower at light load
function fixedSumMs() {
  const began = process.cpuUsage().user;
  let sum = 0;
  for (let i = 1; i < 5e7; i++) sum += 1 / i;
  return sum && Math.round((process.cpuUsage().user - began) / 1000);
}

const twin = await bareTwin({ ...shotStart(shot), hands: Number(hands), clocked: true }, settings.define), ask = async words => twin.run(parse(words));
const rest = async ms => { for (const to = twin.nowMs() + ms; twin.nowMs() < to;) await twin.turn(); };
const told = words => ask(words).catch(error => ({ error: String(error).slice(0, 300) }));
while (!(await ask(['where'])).address) await rest(500);
const sumsMs = [fixedSumMs()];
await ask(['arrival', 'start']);
await ask(['timeline', 'start']);
await ask(['light-picture', 'holds', 'arrive']);
const began = twin.nowMs(), sinceMs = () => twin.nowMs() - began, late = new Map(), unheard = [];
let went, asked;
// source: OURS, a line without the short answer gives the long one
const brief = (await told(['arrival', 'stands'])).error ? ['arrival'] : ['arrival', 'stands'];
void twin.run(shotFlight(shot, undefined, true)).then(({ preparationMs, waitedMs }) => { went = { atMs: sinceMs(), preparationMs, waitedMs }; }, error => { went = { error: String(error).slice(0, 300) }; });
while (sinceMs() < 1000 * seconds) {
  await rest(200);
  asked ??= told(brief).then(answer => {
    asked = undefined;
    if (answer.error) { unheard.push({ atMs: sinceMs(), error: answer.error }); return; }
    for (const { what } of answer.late ?? []) late.set(what, { firstMs: late.get(what)?.firstMs ?? sinceMs(), lastMs: sinceMs() });
    went && !answer.late?.length && answer.standing?.ground && (went.settledMs ??= sinceMs());
  });
  if (went?.error || went?.settledMs !== undefined && sinceMs() > went.settledMs + 2000) break;
}
const arrival = await told(['arrival']), ahead = await told(['ahead']);
sumsMs.push(fixedSumMs());
const answer = JSON.stringify({ place, on: 'twin', hands: Number(hands), seconds: sinceMs() / 1000, sumsMs, went, unheard, faults: twin.faults, firsts: await told(['light-picture', 'holds', 'arrived']),
  late: [...late].map(([what, row]) => ({ what, ...row })), jobs: arrival.rows ?? arrival.error, spans: (arrival.spans ?? []).map(({ maker, level, key, parent, askedMs, begunMs, doneMs, seenMs, workedFromMs }) => [maker, level, key, parent ?? null, ...[askedMs, begunMs, doneMs, seenMs, workedFromMs].map(ms => ms === undefined ? null : Math.round(ms))]), spansDropped: arrival.spansDropped, waits: arrival.waits, makers: ahead.makers ?? ahead.error,
  work: twin.work.filter(({ startMs, ms }) => startMs + ms >= began && ms > 20).map(({ lane, what, startMs, ms }) => [lane, what, Math.round(startMs - began), Math.round(ms)]) });
process.stdout.write(answer + '\n', () => process.exit(0));
