// node tools/measure/first-forms.mjs FILE... [--all] : what `tools/cli/twin/forms.mjs` or `light-picture holds arrived` told of arrivals, as one table by kind, worst first; fails where a kind comes later than its bound and is not on the list
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import notMet from './first-forms.json' with { type: 'json' };

// source: ESTIMATE, the owner's word is "basically instantly"; one second at 60 frames a second, to be made tighter
export const BOUND_MS = 1000, FRAMES_PER_SECOND = 60;

const all = (...names) => RegExp(`^(?:${names.join('|')})`);
// source: MEASURED, the names that holdsOf gives of real frames in the twin (1 January 2027); `makers` are the jobs whose end lets the kind stand
export const KINDS = {
  sky: { held: /^air(?: w\w+ \w+)? (?!block (?:cloud|sky|billow))/, makers: all('planet-air/'), places: ['meadow', 'alpine-valley', 'storm-day', 'bone-shore', 'motion-deer', 'craft-launch', 'settlement-village'] },
  clouds: { held: /block (?:cloud|sky|billow)/, makers: all('cloud-volumes/', 'planet/(?:weather|pages|lumps)'), places: ['storm-day'] },
  ground: { held: /^ground$/, makers: all('planet/(?:preview|patch)'), places: ['meadow', 'alpine-valley', 'storm-day', 'bone-shore', 'motion-deer', 'craft-launch', 'settlement-village'] },
  soils: { seen: all('planet/relief'), makers: all('planet/relief'), places: ['meadow', 'alpine-valley', 'bone-shore', 'motion-deer'] },
  water: { held: /^(?:laid )?water\b/, makers: all('waters/', 'planet/(?:sea|sheet|shore|light|river)'), places: ['storm-day', 'bone-shore'] },
  stones: { held: /^thing (?:loose-stones|stones|ground-pieces|laid-things|crag|rock|hanging|thrown|floating)/, makers: all('place/', 'loose-stones/', 'stones/', 'laid', 'rock'), places: ['alpine-valley'] },
  grass: { held: /^thing (?:herb|fern)/, makers: all('place/', 'herb/', 'fern/'), places: ['meadow'] },
  'trees near': { held: /^thing (?:tree|beech-wood)/, makers: all('place/', 'tree/', 'beech-wood/'), places: ['meadow'] },
  'trees far': { held: /^thing far-wood/, makers: all('place/', 'far-wood/'), places: ['meadow'] },
  animals: { held: /^thing (?:animal|red-deer|small|alien-animal|sea-life|ossar)/, makers: all('place/', 'animal/', 'red-deer/', 'small'), places: ['motion-deer'] },
  buildings: { held: /^thing (?:works|laid-building|town|settlement)/, makers: all('place/', 'settle', 'works/', 'laid-building/'), places: ['settlement-village'] },
  craft: { held: /^thing (?:space-ship|space-station|made-thing)/, makers: all('place/', 'space-', 'made-thing/'), places: ['craft-launch'] },
  plume: { held: /^plume /, makers: all('plume/'), places: ['craft-launch'] },
  rings: { held: /^ring-sheets /, makers: all('ring/'), places: ['bone-ring'] },
  'star disc': { held: /^(?:far light|surface) .*(?:star|sun|>[A-Z]$)/, makers: all('stellar/', 'star-light/'), places: ['star-with-worlds'] },
  'star field': { held: /^stars$/, makers: all('catalogue', 'light-picture/older', 'galaxy/'), places: ['milky-way-sun'] },
  'own galaxy': { held: /^part 1 (?!block)/, makers: all('galaxy/', 'light-picture/'), places: ['milky-way-sun', 'meadow'] },
  'other galaxies': { held: /^galaxies of the web$/, makers: all('web '), places: ['deep-field', 'meadow'] },
  nebulae: { held: /^volume .*(?:region|nebula|remnant|cloud)/, makers: all('nebul', 'light-picture/regions'), places: ['nebula-hii'] },
};

// source: OURS, a job asked within this time after another ended was asked because of it; longer, and the page or the frame worker stood between
const ANSWER_MS = 100;
// source: OURS, a picture of the frame worker in a busy arrival takes up to this long, and what the same maker asks next comes from the one before
const TURN_MS = 1000;
// source: OURS, what lasted less than this did not make anybody wait
const TOLD_MS = 50;

const sourceOf = ({ maker }) => maker.split('/')[0];
const named = maker => maker.replace('/', ' ');
const within = ([, , startMs, ms], fromMs, toMs) => Math.min(startMs + ms, toMs) - Math.max(startMs, fromMs);
const sums = (rows, fromMs, toMs) => {
  const by = new Map();
  for (const row of rows) { const ms = within(row, fromMs, toMs); if (ms > 0) by.set(row[1], (by.get(row[1]) ?? 0) + ms); }
  return [...by].sort((a, b) => b[1] - a[1]);
};
const list = by => by.slice(0, 3).map(([name, ms]) => `${name} ${Math.round(ms)}`).join(', ');

// source: OURS, a piece is begun when it is handed to a hand, and may lie there behind others; the lane it ended on is the one whose work ended last before it was done
function laneOf(work, { maker, begunMs, doneMs }) {
  const there = work.filter(row => row[0].startsWith('crew') && within(row, begunMs, doneMs) > 0 && row[2] + row[3] <= doneMs + TOLD_MS), own = there.filter(row => row[1] === named(maker));
  return (own.length ? own : there).reduce((last, row) => !last || row[2] + row[3] > last[2] + last[3] ? row : last, undefined)?.[0];
}

// source: OURS, backwards from the last piece of its makers that was done before a kind stood: its own work, what it lay behind, its stand in the queue beside what the hands did meanwhile, and the piece before it
export function waitedFor(spans, makers, heldMs, work = []) {
  const row = ([maker, , key, parent, askedMs, begunMs, doneMs, , workedFromMs]) => ({ maker, key, parent, askedMs, begunMs, doneMs, workedFromMs });
  const jobs = spans.map(row).filter(({ doneMs }) => doneMs <= heldMs).sort((a, b) => a.doneMs - b.doneMs), byKey = new Map(jobs.map(job => [job.key, job]));
  const last = jobs.findLast(({ maker }) => makers.test(maker)), steps = [], seen = new Set();
  const told = (why, of, ms, atMs) => { if (ms >= TOLD_MS) steps.push({ why, of, ms: Math.round(ms), atMs: Math.round(atMs) }); };
  if (!last) return steps;
  told('reply', 'the page or the frame worker', heldMs - last.doneMs, last.doneMs);
  for (let at = last; at && !seen.has(at);) {
    seen.add(at);
    const { maker, askedMs, begunMs, doneMs, workedFromMs } = at, lane = laneOf(work, at), others = lane ? sums(work.filter(row => row[0] === lane && row[1] !== named(maker)), begunMs, doneMs) : [];
    const behindMs = typeof workedFromMs === 'number' ? Math.max(0, workedFromMs - begunMs) : others.reduce((sum, [, ms]) => sum + ms, 0);
    told('work', maker, doneMs - begunMs - behindMs, begunMs + behindMs);
    told('behind', `${maker} on a hand behind ${list(others) || 'what is not told'}`, behindMs, begunMs);
    told('queue', `${maker}, while the hands did ${list(sums(work.filter(([lane]) => lane.startsWith('crew')), askedMs, begunMs)) || 'nothing that is told'}`, begunMs - askedMs, askedMs);
    const parent = byKey.get(at.parent), earlier = job => job !== at && job.doneMs <= askedMs, kin = jobs.findLast(job => earlier(job) && askedMs - job.doneMs <= TURN_MS && sourceOf(job) === sourceOf(at));
    const before = parent && parent.doneMs <= askedMs ? parent : kin ?? jobs.findLast(earlier);
    if (!before || askedMs - before.doneMs > ANSWER_MS) told('reply', `${maker} not asked yet, after ${before?.maker ?? 'the jump'}`, askedMs - (before?.doneMs ?? 0), before?.doneMs ?? 0);
    at = before && (askedMs - before.doneMs <= ANSWER_MS || before === parent || before === kin) ? before : undefined;
  }
  return steps.reverse();
}

const THINGS = /^things: /;
// source: OURS, what is waited for before a job is asked stands in no queue and is told by core/tape/waits.ts
const beforeQueue = (waits, of, untilMs) => !of ? [] : waits.filter(({ what, fromMs }) => of.test(what) && fromMs < untilMs)
  .map(({ what, fromMs, toMs = untilMs }) => ({ why: 'unasked', of: what, ms: Math.round(Math.min(toMs, untilMs) - fromMs), atMs: Math.round(fromMs) }));

const near = (a, b) => a === undefined ? b : b === undefined ? a : Math.min(a, b);
export function arrivalOf(told) {
  const { place, firsts, waits = [], jobs = [], makers = [], spans = [] } = told, lastMs = 1000 * (told.seconds ?? 0), arrivals = [];
  for (const [kind, { held, seen, makers: own, places, waits: unqueued }] of Object.entries(KINDS)) {
    const rows = held ? (firsts.rows ?? []).filter(({ what }) => held.test(what)) : [], drawn = seen ? jobs.filter(({ maker, firstSeenMs }) => seen.test(maker) && firstSeenMs != null) : [];
    if (!rows.length && !drawn.length && !places.includes(place)) continue;
    const first = rows.reduce((best, row) => !best || row.held.ms < best.held.ms ? row : best, undefined), heldMs = near(first?.held.ms, drawn.length ? Math.min(...drawn.map(({ firstSeenMs }) => firstSeenMs)) : undefined);
    const mine = jobs.filter(({ maker }) => own.test(maker)), before = spans.filter(([maker, , , , , , doneMs]) => own.test(maker) && doneMs <= (heldMs ?? lastMs));
    const shown = rows.filter(row => row.shown).reduce((best, row) => !best || row.shown.ms < best.ms ? row.shown : best, undefined);
    arrivals.push({ kind, place, on: told.on ?? 'chip', heldMs, neverMs: heldMs === undefined ? lastMs : undefined, held: first?.held, shown,
      settledMs: Math.max(0, ...mine.map(({ lastDoneMs }) => lastDoneMs ?? 0)), waits: mine.some(({ asked, done }) => asked > done) || undefined, latePxS: makers.filter(({ maker }) => own.test(maker)).reduce((sum, { latePxS }) => sum + latePxS, 0),
      handMs: before.reduce((sum, [, , , , , begunMs, doneMs]) => sum + doneMs - begunMs, 0), steps: [...heldMs === undefined ? [] : waitedFor(spans, own, heldMs, told.work), ...beforeQueue(waits, unqueued ?? (own.test('place/') ? THINGS : undefined), heldMs ?? lastMs)] });
  }
  const known = Object.values(KINDS).filter(({ held }) => held);
  return { arrivals, unnamed: (firsts.rows ?? []).map(({ what }) => what).filter(what => !/^(?:hits of host|laid (?:solid|surface))/.test(what) && !/ block /.test(what) && !known.some(({ held }) => held.test(what))) };
}

// source: OURS, the seconds until the frame holds a form come from the lanes of the twin, and what the chip adds is the larger of its frames at 60 a second and its stamped time; the guard of this Mac makes the chip's own seconds no visitor's
export function reckonedMs(twin, chip) {
  const from = twin?.heldMs ?? chip?.heldMs;
  if (from === undefined || !chip?.shown || !chip.held) return from;
  return from + Math.max(1000 * (chip.shown.frame - chip.held.frame) / FRAMES_PER_SECOND, chip.shown.chipMs - chip.held.chipMs);
}

export function tableOf(told) {
  const read = told.map(arrivalOf), rows = new Map(), all = read.flatMap(({ arrivals }) => arrivals);
  for (const one of all) {
    const key = `${one.kind} at ${one.place}`, row = rows.get(key) ?? { kind: one.kind, place: one.place };
    rows.set(key, { ...row, [one.on]: one });
  }
  const table = [...rows.values()].map(row => ({ ...row, ms: reckonedMs(row.twin, row.chip) ?? Infinity })).sort((a, b) => b.ms - a.ms);
  return { table, unnamed: [...new Set(read.flatMap(({ unnamed }) => unnamed))] };
}

// source: OURS, the list may only shrink: a kind that meets its bound everywhere must leave it
export function judged(table, list = notMet) {
  const over = new Set(table.filter(({ ms }) => ms > BOUND_MS).map(({ kind }) => kind)), measured = new Set(table.map(({ kind }) => kind));
  return { red: [...over].filter(kind => !list.includes(kind)), met: list.filter(kind => measured.has(kind) && !over.has(kind)), unmeasured: Object.keys(KINDS).filter(kind => !measured.has(kind)) };
}

const s = ms => ms === undefined ? '-' : ms === Infinity ? 'never' : (ms / 1000).toFixed(1);
const sumBy = (steps, why) => steps.filter(step => step.why === why).reduce((sum, { ms }) => sum + ms, 0);
export const longestOf = steps => steps.reduce((most, step) => !most || step.ms > most.ms ? step : most, undefined);
function said({ kind, place, ms, twin, chip }) {
  const one = twin ?? chip, most = longestOf(one.steps);
  return [kind, place, one.heldMs === undefined ? `not in ${s(one.neverMs)}` : s(ms), s(one.settledMs) + (one.waits ? '+' : ''), one.latePxS.toFixed(0), s(one.handMs), ...['unasked', 'queue', 'behind', 'work', 'reply'].map(why => s(sumBy(one.steps, why))),
    chip?.shown ? `${chip.shown.frame} / ${chip.shown.chipMs.toFixed(0)}` : '-', most ? `${most.why}: ${most.of}, ${s(most.ms)} s from ${s(most.atMs)}` : '-'];
}

function main(args) {
  const told = args.filter(arg => !arg.startsWith('--')).map(file => JSON.parse(readFileSync(file, 'utf8'))), { table, unnamed } = tableOf(told), every = args.includes('--all');
  const worst = every ? table : [...Map.groupBy(table, ({ kind }) => kind).values()].map(([first]) => first);
  const lines = [['kind', every ? 'place' : 'worst at', 'first s', 'settled s', 'px.s late', 'hands s', 'unasked s', 'queue s', 'behind s', 'work s', 'reply s', 'chip frames / ms', 'longest wait'], ...worst.map(said)], wide = lines[0].map((_, i) => Math.max(...lines.map(line => String(line[i]).length)));
  for (const line of lines) process.stdout.write(line.map((cell, i) => String(cell).padEnd(wide[i])).join('  ').trimEnd() + '\n');
  process.stdout.write(`Seconds of the twin are processor time on its lanes, beside a fixed sum of ${told.flatMap(({ sumsMs = [] }) => sumsMs).join(', ')} ms. ${table.some(({ chip }) => chip) ? `The chip's part is reckoned at ${FRAMES_PER_SECOND} frames a second.` : 'Nothing here was drawn on a chip.'}\n`);
  for (const { place, went, waits = [] } of told) {
    const jump = waits.filter(({ what }) => what.startsWith('jump: '));
    if (jump.length || went?.preparationMs) process.stdout.write(`${place}: the eye left after ${s(went?.preparationMs)} s${jump.length ? '; ' + jump.map(({ what, fromMs, toMs }) => `${what.slice(6)} ${toMs === undefined ? 'never' : s(toMs - fromMs)}`).join(', ') : ''}\n`);
  }
  if (unnamed.length) process.stdout.write(`Held and of no kind here: ${unnamed.join('; ')}\n`);
  const { red, met, unmeasured } = judged(table);
  if (red.length) process.stdout.write(`Later than ${s(BOUND_MS)} s and not on the list: ${red.join(', ')}\n`);
  if (met.length) process.stdout.write(`In time everywhere; take off the list: ${met.join(', ')}\n`);
  if (unmeasured.length) process.stdout.write(`Not measured: ${unmeasured.join(', ')}\n`);
  return red.length || met.length ? 1 : 0;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main(process.argv.slice(2));
