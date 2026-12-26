import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function flightJob(args) {
  const options = { width: 1920, height: 1080, fps: 30, magnitude: 11, from: 0, to: undefined };
  for (const arg of args) {
    if (arg === '--live') { options.live = true; continue; }
    const match = /^--(width|height|fps|magnitude|from|to|sample)=(.+)$/.exec(arg);
    if (!match) throw Error('Use --width=N --height=N --fps=N --magnitude=N --from=N --to=N --sample=N or --live');
    const [, key, raw] = match, value = Number(raw);
    const least = key === 'from' || key === 'to' ? 0 : 1;
    if (!Number.isFinite(value) || key !== 'magnitude' && (!Number.isSafeInteger(value) || value < least))
      throw Error(`Choose a valid number for ${key}`);
    options[key] = value;
  }
  if (options.to < options.from) throw Error('End the flight at or after the first frame');
  if (options.sample === 1) throw Error('Sample at least the first and last frames');
  if (options.live && (options.sample || options.from || options.to !== undefined))
    throw Error('Use --live for the whole path without frame selection');
  const { width, height, ...universe } = options;
  return { id: 'universe', width, height, universe };
}

export function flightQuery(options) {
  return options.live ? '?flight=1&uncapped=1' : '?bare=1&flight=capture';
}

export async function watchFlight(page) {
  await page.waitForFunction(() => {
    const s = window.__galaxySession;
    if (s.flightError) throw Error(s.flightError);
    const f = s.flight;
    return f && f.ready() && f.row?.frame === f.last;
  }, null, { timeout: 0 });
  return page.evaluate(() => {
    const { flight, renderer } = window.__galaxySession;
    const { framesPerSecond, worstMs, p99Ms } = renderer.flat.numbers;
    return { framesPerSecond, worstMs, p99Ms, row: flight.row };
  });
}

const wait = { timeout: 300000 };
export async function recordFlight(page, width, height, options, dir) {
  const last = await page.evaluate(async ({ width, height, fps }) => {
    const session = window.__galaxySession;
    if (!session?.bareFlight) throw Error('Bare flight capture not in yet');
    window.flight = await session.bareFlight(width, height, fps);
    return window.flight.last;
  }, { width, height, fps: options.fps });
  await page.waitForFunction(() => window.flight.ready(), null, { timeout: 0 });
  const { from, to = last } = options;
  if (to > last || from > last) throw Error(`The last frame is ${last}`);
  if (dir) writeFileSync(join(dir, 'frames.jsonl'), '');
  const { sample } = options;
  if (sample > to - from + 1) throw Error('Choose no more samples than there are frames');
  for (let k = 0; k < (sample ?? to + 1); k++) {
    const i = sample ? from + Math.round(k * (to - from) / (sample - 1)) : k;
    await page.evaluate(n => window.flight.move(n), i);
    await page.waitForFunction(() => window.flight.ready(), null, { timeout: 0 });
    if (!dir || i < from) continue;
    const { png, row } = await page.evaluate(() => window.flight.read());
    writeFileSync(join(dir, String(i).padStart(5, '0') + '.png'), Buffer.from(png, 'base64'));
    appendFileSync(join(dir, 'frames.jsonl'), JSON.stringify(row) + '\n');
  }
  return sample ?? to - from + 1;
}

export async function recordLevels(page, job, out) {
  if (job.levels === 'universe' || job.levels === 'galaxies') {
    await page.waitForFunction(() => window.__galaxySession.universe()?.ready, null, wait);
    await page.evaluate(async magnitude => {
      const m = await import('/src/ui/level-view.ts');
      window.catalogue = m.watchCatalogue(window.__galaxySession.session, magnitude);
    }, job.magnitude ?? 11);
  }
  await page.waitForFunction(() => {
    const s = window.__galaxySession, u = s.universe();
    if (u?.trouble) throw Error(u.trouble);
    return s.atRest() && (!window.catalogue || window.catalogue.ready && !u.pending);
  }, null, wait);
  const { png, rows } = await page.evaluate(async name => {
    const s = window.__galaxySession, canvas = document.createElement('canvas');
    const m = await import('/src/ui/level-view.ts'), { levelRows } = await import('/src/ui/level-picture.ts');
    const march = name === 'march' ? await s.march(true) : undefined;
    const frame = await m.showLevels(s.session, name, canvas, march);
    const rows = name === 'universe' ? frame.catalogue.levels : levelRows(frame.marks);
    return { png: canvas.toDataURL().split(',')[1], rows: march ? { rows, march } : rows };
  }, job.levels);
  if (out) writeFileSync(join(out, job.id + '.png'), Buffer.from(png, 'base64'));
  return rows;
}
