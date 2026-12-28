import { mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { screenState, startCapture } from '../../measure/screen/capture.mjs';
import { parse, usage } from '../../../src/ui/verbs.mjs';

const screen = new URL('../../measure/screen/', import.meta.url);
const recording = new WeakSet();

export function readyToRecord(flags, state = screenState) {
  if (flags.on && flags.on !== 'screen' || flags.page || flags.scene) usage('Use record on the screen with no page or scene option');
  if (state === screenState && process.platform !== 'darwin') usage('The screen recorder needs a Mac');
  const status = state();
  if (status.locked || status.asleep || !status.onConsole || !status.leave) {
    const why = status.locked ? 'locked' : status.asleep ? 'asleep' : !status.onConsole ? 'not active' : 'not allowed to be recorded';
    usage('The screen is ' + why + '. Nothing was woken or requested');
  }
  if (!flags['owner-agreed']) usage('With the owner’s permission, add --owner-agreed');
  return status;
}

export function routeOf(route) {
  if (!route) return [];
  const raw = ['journey', 'whole'].includes(route) ? readFileSync(new URL(route + '.json', screen), 'utf8') : route;
  let steps;
  try { steps = JSON.parse(raw); } catch { usage('Use --route journey, whole or a JSON list of hand commands'); }
  if (!Array.isArray(steps) || !steps.length) usage('Give at least one hand command');
  return steps.map(words => {
    if (!Array.isArray(words) || words[0] !== 'hand' || words.some(w => typeof w !== 'string' || w.startsWith('--')))
      usage('Use hand commands only in a screen route');
    return parse(words);
  });
}

function compareFilm(files, rate) {
  const args = ['-I', fileURLToPath(new URL('check.py', screen)), files.movie, files.clock, '--json', files.check];
  if (rate > 0) args.push('--hz', String(rate));
  const check = spawnSync('python3', args, { encoding: 'utf8' });
  if (check.error || ![0, 1].includes(check.status)) throw check.error ?? Error(check.stderr || 'Film check failed');
  if (check.status && !statSync(files.check, { throwIfNoEntry: false })) throw Error(check.stderr || check.stdout);
  return JSON.parse(readFileSync(files.check, 'utf8'));
}

export function verifyFilm(report, writer, times) {
  const taken = times.filter(t => t.taken);
  const agrees = report.film_agrees_with_log && report.film_pictures > 0 && writer?.status === 'completed' &&
    !writer.stopped && writer.leftOut === 0 && taken.length === times.length && writer.written === taken.length &&
    report.pictures.length === taken.length && taken.length === report.film_pictures &&
    taken.every(({ shown, film }, i) => Number.isFinite(shown) && (i === 0 || shown > taken[i - 1].shown) &&
      Math.round(shown * 1e6) - Math.round(taken[0].shown * 1e6) === Math.round(film * 1e6) &&
      Math.round(film * 1e6) === Math.round(report.pictures[i].film * 1000));
  return { agrees, frames: taken.length, seconds: report.seconds, faults: report.faults };
}

export async function recordVisit(host, flags, { state = screenState, capture = startCapture, check = compareFilm } = {}) {
  if (!host.info?.pid || host.info.on !== 'screen') usage('Open --on screen --page bare?stamp=1 first');
  if (recording.has(host)) usage('Finish the current film before starting another');
  const status = readyToRecord(flags, state), steps = routeOf(flags.route);
  // source: film/screen/film.mjs caps a route at 1800 seconds. hand wait defaults to one second.
  const seconds = Number(flags.seconds ?? (steps.length ? 1800 : 1));
  if (!(seconds > 0 && seconds <= 1800)) usage('Record up to 1800 seconds, the limit of the screen journey');
  recording.add(host);
  try {
    await host.run(parse(['stamp']));
    const folder = flags.out ?? mkdtempSync('.almagest-film-');
    if (flags.out) mkdirSync(folder, { mode: 0o700 });
    const stem = join(folder, 'film');
    const files = { movie: stem + '.mov', times: stem + '.film.jsonl', clock: join(folder, 'log.json'), check: join(folder, 'check.json') };
    const recorder = await capture(host.info.pid, stem, seconds);
    let told;
    try {
      for (const step of steps) {
        if (recorder.closed()) break;
        const result = await host.run(step);
        if (result.errors?.length) usage(result.errors.join(' '));
      }
      if (!steps.length || flags.seconds) await recorder.ended;
    } finally { told = await recorder.stop(); }
    const { build, layout, columns, rows } = await host.run(parse(['stamp']));
    const log = rows.map(row => Object.fromEntries(columns.map((key, i) => [key, row[i]])));
    writeFileSync(files.clock, JSON.stringify({ on: 'screen', build, layout, rows: log }));
    const times = readFileSync(files.times, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    const result = verifyFilm(check(files, status.rate), told.at(-1), times);
    const detail = result.frames + ' frames, ' + result.seconds + ' s. Film ' + (result.agrees ? 'agrees' : 'disagrees') + ' with the log';
    for (const file of Object.values(files)) host.register?.(file, { onDisk: true, length: statSync(file).size });
    return { ...result, files, units: { seconds: 's', shown: 's', clock: 'ms' }, lines: [detail, ...Object.values(files)],
      summary: { frames: result.frames, seconds: result.seconds }, ...!result.agrees && { failed: true, error: detail } };
  } finally { recording.delete(host); }
}

export async function connectRecorder(host) {
  const url = host.page.url();
  await host.page.exposeBinding('recordWindow', ({ frame }, request) => {
    if (frame !== host.page.mainFrame() || frame.url() !== url) usage('Record only the page opened on this screen');
    const words = ['record'];
    for (const key of ['seconds', 'route', 'owner-agreed']) {
      if (request[key] !== undefined) words.push('--' + key + (request[key] === true ? '' : '=' + request[key]));
    }
    return recordVisit(host, parse(words).flags);
  });
}
