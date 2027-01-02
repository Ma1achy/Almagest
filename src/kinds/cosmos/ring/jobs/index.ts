import { BoundedMap } from '../../../../core/memory/cache';
import { ballReflection } from '../../../../engine/simulate/light/ball-reflection';
import { succeeded } from '../../../../core/result';
import { Until } from '../../../../engine/run/jobs/queue';
import type { Sends } from '../../../../engine/simulate/light/visible-bands';
import { atOnce, inSlices } from '../../../../makers/cosmos/galaxy/slices';
import { RingBook } from '../book';
import { ringPlan, type BookAsk, type ExchangeAsk, type FinerAsk, type RungAsk } from './plan';

// source: two ring revisions, the book on the picture and its replacement
const books = new BoundedMap<string, RingBook>(2);

function* prepared(ask: BookAsk): Generator<void, RingBook> {
  const key = ringPlan.jobs.rings.key(ask), kept = books.get(key);
  if (kept) return kept;
  const book = yield* RingBook.build(ask.input);
  books.set(key, book);
  return book;
}

function* rings(ask: BookAsk) {
  const { rings: { kind, par, power, surge }, commons, sheets, scale, dust, glow } = yield* prepared(ask);
  return { rings: { kind, par, power, surge }, commons: commons.map(data => data.slice()), scale, dust, glow,
    sheets: sheets.map(({ sheet, across }) => ({ r0: sheet.r0, dr: sheet.dr, count: sheet.tau.length, across })) };
}

function* starlight(ask: RungAsk) {
  const book = yield* prepared(ask);
  return book.look(ask.sheet, ask.sun, ask.face, ask.rung).slice();
}

function* ringlets(ask: FinerAsk) {
  const book = yield* prepared(ask);
  return yield* book.finer(ask.first, ask.long, ask.across, ask.lit);
}

function* exchangeTables(ask: ExchangeAsk, sends: Sends) {
  const book = yield* prepared(ask);
  return yield* book.between(ask.sine, ask.inv, sends, ask.wideRad);
}

async function* exchange(ask: ExchangeAsk) {
  const opening = ballReflection(ask.light);
  yield new Until(opening);
  const sends = await opening;
  return sends.ok ? succeeded(yield* exchangeTables(ask, sends.value)) : sends;
}

async function runExchange(ask: ExchangeAsk) {
  const sends = await ballReflection(ask.light);
  return sends.ok ? succeeded(await inSlices(exchangeTables(ask, sends.value))) : sends;
}

export type RingPicture = ReturnType<typeof rings> extends Generator<void, infer Picture> ? Picture : never;

const plans = ringPlan.jobs;
export const ringJobs = { id: ringPlan.id, jobs: {
  rings: { ...plans.rings, steps: rings, run: (ask: BookAsk) => atOnce(rings(ask)) },
  starlight: { ...plans.starlight, steps: starlight, run: (ask: RungAsk) => atOnce(starlight(ask)) },
  ringlets: { ...plans.ringlets, steps: ringlets, run: (ask: FinerAsk) => atOnce(ringlets(ask)) },
  exchange: { ...plans.exchange, steps: exchange, run: runExchange },
} };
