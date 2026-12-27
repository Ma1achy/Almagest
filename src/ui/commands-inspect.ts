import { inspectView } from '../engine/inspect-view';
import type { Reading } from '../engine/reading';
import { FAULTS, SOURCES, views } from '../engine/debug-views';
import { whenLeft } from '../engine/view-choice';
import { fault } from '../engine/volume/march-view';
import { describeRow, marchWork } from '../engine/volume/march-work';
import { RAY_WORDS, rayAt } from '../engine/volume/ray-record';
import { screenRay } from '../engine/debug-overlay';
import { bodyFrame } from '../engine/body/frame';
import { gotoTarget, teleport, setClock, setView } from './commands-engine';
import { forgetWarm, warmRow } from './warm';
import type { PageTools } from './page-actions';
import type { Engine } from './engine';
import type { CommandEnv } from './commands';

export function pageTools(engine: Engine): PageTools {
  return {
    gotoTarget: target => gotoTarget(engine, target),
    teleport: (x, y, z) => teleport(engine, x, y, z),
    setClock: text => setClock(engine, text),
    setView: text => setView(engine, text),
    clearView: env => clearView(engine, env),
    snapshot: (env, id, json) => snapshot(engine, env, id, json),
    pixel: args => pixel(engine, args),
    openProof: menu => import('./proof-page').then(page => page.openProof(menu, engine.session)),
    forgetPreview: () => forgetWarm(engine, 'preview'),
    warmRow: row => warmRow(engine, row),
    bodyFrame,
    get land() { return engine.session.renderer.groundPages; },
    get poolStats() { return engine.session.renderer.poolStats; },
  };
}

const serialise = (data: unknown) => JSON.stringify(data, (_, v) =>
  typeof v === 'number' && !Number.isFinite(v) || typeof v === 'bigint' ? String(v) : v);

const pending = new WeakMap<Engine, object>(), shown = new WeakMap<Engine, Reading>();
/** The snapshot on the screen, for a tool that takes its picture. */
export const readingOf = (e: Engine) => shown.get(e);
export function clearView(e: Engine, env: CommandEnv) {
  pending.delete(e);
  shown.delete(e);
  env.digicam?.out.inspection?.(null);
}

export async function snapshot(e: Engine, env: CommandEnv, id: string, json: boolean) {
  if (id === 'json') return serialise(views);
  if (id === 'list') return views.map(v => v.id + ' · ' + v.sentence + ' ' + v.scale).join('\n');
  const key = {};
  if (!json) { clearView(e, env); pending.set(e, key); whenLeft(e.session, () => clearView(e, env)); }
  const reading = await inspectView(e.session.renderer, id, async name => {
    const { frameView } = await import('../app/measure/frame-view');
    return frameView(e.session.renderer, () => e.session.markDirty(), name);
  });
  const { view, width, height, values, scale } = reading.image;
  if (json) return serialise({ view, width, height, scale, values: Array.from(values), note: reading.note, details: reading.details });
  if (pending.get(e) !== key) return 'View changed';
  shown.set(e, reading);
  env.digicam?.out.inspection?.(reading);
  return [view.sentence, reading.note, scale.map(k => [k.value, k.label, k.colour].join(' ')).join(', '), '/view photometric closes the snapshot'].join('\n');
}

function thingAt(e: Engine, x: number, y: number) {
  if (e.system) {
    const atM = e.pick(x, y);
    if (!atM) return null;
    const gap = (s: typeof e.system.spheres[number]) => Math.abs(Math.hypot(...s.position.map((n, i) => n - atM[i]!)) - s.radiusM);
    const closest = [...e.system.spheres].sort((a, b) => gap(a) - gap(b))[0];
    return closest && { name: e.called(closest.id), id: closest.id, atM };
  }
  const star = e.starAt(x, y);
  if (star) return { name: e.starInfo(star).name, nearbyStar: star, galaxy: e.number() };
  const far = e.session.universe?.pick(x, y);
  return far && { name: far.kind + ' ' + far.key, address: far.where };
}

export async function pixel(e: Engine, args: string) {
  const match = /^(\d+)\s+(\d+)(\s+json)?$/i.exec(args);
  if (!match) return 'Usage: /pixel X Y [json]';
  const x = Number(match[1]), y = Number(match[2]), c = e.view();
  if (x >= c.width || y >= c.height) return `Choose a pixel inside ${c.width} × ${c.height}`;
  const renderer = e.session.renderer, aim = screenRay(c, x + .5, y + .5);
  const thing = thingAt(e, x + .5, y + .5);
  const context = { x, y, seed: e.session.params.seed, moment: e.session.clock.now, address: e.history.hash(), thing,
    centreProbe: renderer.probeOctree(aim.eye, aim.dir, aim.pix) };
  const lines = [`Pixel ${x},${y} · ${thing ? serialise(thing) : 'No pick'} · ${context.address}`];
  const result = await renderer.inspectMarch({ pixel: [x, y], timing: true }).catch(error => {
    if (error instanceof RangeError) return error.message;
    throw error;
  });
  if (typeof result === 'string' || !result.pixel) {
    const status = typeof result === 'string' ? result : 'Ray not in yet';
    return match[3] ? serialise({ ...context, status }) : [...lines, status].join('\n');
  }
  const [u, v] = result.pixel, ray = rayAt(result, u, v);
  const source = (await renderer.raySources()).at(u, v), from = SOURCES[source.source];
  const work = marchWork(result), tile = work.tiles.find(t => u >= t.x && u < t.x + 16 && v >= t.y && v < t.y + 2);
  const row = work.rows.find(r => r.kernel === ray.kernel && r.firstRow === tile?.y);
  const at = RAY_WORDS * ((v - result.firstRow) * result.width + u);
  const status = FAULTS[fault(new Float32Array(result.words.buffer), at, source.stale, result.words)];
  if (status === 'No ray') {
    const skipped = { x: u, y: v, kernel: ray.kernel, requested: ray.requested, stop: ray.stop };
    return match[3] ? serialise({ ...context, phase: 0, ray: skipped, tile, row, source: { ...source, from }, status, spans: [] }) :
      [...lines, `Phase 0 · ${from} · ${ray.stop} · ${ray.kernel}`].join('\n');
  }
  const { direction, spans, truncated } = result;
  if (match[3]) return serialise({ ...context, phase: 0, direction, ray, tile, row, source: { ...source, from }, status, spans, truncated });
  lines.push(`Phase 0 ray ${u},${v} · ${from} · ${status} · ${ray.kernel} · ${tile?.why} ${tile?.cause ?? ''}`,
    `${ray.steps} steps, ${ray.empty} empty, ${ray.samples} field reads, ${ray.cells} cell visits`);
  for (const span of spans) {
    const cells = span.cells.map(cell => `system ${cell.system} node ${cell.node} level ${cell.level} [${cell.cell}]`).join(' + ');
    const reads = span.reads.map(q => q.kind + ' ' + (q.number ?? 'slot ' + q.slot)).join(', ');
    lines.push(`${span.fromU} to ${span.toU} · ${cells} · ${span.steps} steps · depth ${span.tau} · light ${span.light} ${reads}`);
  }
  if (truncated) lines.push('The cell log was truncated.');
  lines.push(`${ray.stop} at ${ray.endU} scene units · depth ${ray.tau} · transmission ${ray.transmission} · light ${ray.light}`);
  if (row) lines.push('Cost for the row pair · ' + describeRow(row));
  return lines.join('\n');
}
