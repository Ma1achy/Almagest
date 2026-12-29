import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function flightJob(args) {
  const options = { width: 1920, height: 1080, fps: 30, magnitude: 11, from: 0, to: undefined };
  for (const arg of args) {
    const match = /^--(width|height|fps|magnitude|from|to)=(.+)$/.exec(arg);
    if (!match) throw Error('Use --width=N --height=N --fps=N --magnitude=N --from=N --to=N');
    const [, key, raw] = match, value = Number(raw);
    const least = key === 'from' || key === 'to' ? 0 : 1;
    if (!Number.isFinite(value) || key !== 'magnitude' && (!Number.isSafeInteger(value) || value < least))
      throw Error(`Choose a valid number for ${key}`);
    options[key] = value;
  }
  if (options.to < options.from) throw Error('End the flight at or after the first frame');
  const { width, height, ...universe } = options;
  return { id: 'universe', width, height, universe };
}

const wait = { timeout: 300000 };
export async function recordFlight(page, width, height, options, dir) {
  await page.evaluate(async ([w,h]) => {
    const m = await import('/src/app/flight-frames.ts');
    m.openHome(window.__galaxySession, w, h);
  }, [width,height]);
  await page.waitForFunction(() => window.__galaxySession.universe()?.ready, null, wait);
  const last = await page.evaluate(async ({ fps, magnitude }) => {
    const m = await import('/src/app/flight-frames.ts');
    window.flight = await m.flightFrames(window.__galaxySession, fps, magnitude);
    return window.flight.last;
  }, options);
  const { from, to = last } = options;
  if (to > last || from > last) throw Error(`The last frame is ${last}`);
  if (dir) writeFileSync(join(dir, 'frames.jsonl'), '');
  for (let i = 0; i <= to; i++) {
    await page.evaluate(n => window.flight.move(n), i);
    await page.waitForFunction(() => window.flight.ready(), null, wait);
    if (!dir || i < from) continue;
    const { png, row } = await page.evaluate(() => window.flight.read());
    writeFileSync(join(dir, String(i).padStart(5, '0') + '.png'), Buffer.from(png, 'base64'));
    appendFileSync(join(dir, 'frames.jsonl'), JSON.stringify(row) + '\n');
  }
  return to - from + 1;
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
    const m = await import('/src/ui/level-view.ts');
    const march = name === 'march' ? await s.march(true) : undefined;
    const frame = await m.showLevels(s.session, name, canvas, march);
    const { levelRows } = await import('/src/ui/level-picture.ts');
    const rows = name === 'universe' ? frame.catalogue.levels : levelRows(frame.marks);
    return { png: canvas.toDataURL().split(',')[1], rows: march ? { rows, march } : rows };
  }, job.levels);
  if (out) writeFileSync(join(out, job.id + '.png'), Buffer.from(png, 'base64'));
  return rows;
}
