import { cameraFocalPx } from '../../src/core/camera';
import { galaxyScale } from '../../src/makers/galaxy/scene/units';
import { jobKey, madeBytes } from '../../src/engine/jobs';
import type { Made } from '../../src/engine/kind';
import { cornersOf } from '../../src/engine/surface/draws';
import { SCENES } from '../../src/kinds/scenes';
import type { RendererSession } from '../../src/session/renderer-session';
import { sample, benchWorld } from './example';
import { changeAtPx, edges, lineup } from './levels';
import { turnTo } from '../../src/engine/stand';
import { mul, onWorld } from './site';
import { panel } from '../page/panel';
import type { Edit } from '../page/hot';
import { heard } from '../../src/core/spawn';
import { groundOf } from '../../src/engine/surface/frame';

export interface BenchRequest { kind: string; seed: number; at?: string }

export function bench(session: RendererSession, request: BenchRequest, closed = () => {}) {
  const { renderer, camera } = session, { things } = renderer;
  const show = panel(true), world = benchWorld(), id = request.kind;
  const resources = renderer['current'];
  let scenes = SCENES[id];
  const find = () => resources.items['o'].kinds.find(k => k.id === id);
  if (!scenes || !find()) throw Error(`No surface examples for ${id}`);
  if (session.scriptedRafActive) throw Error('The camera is in use');
  const saved = { camera: structuredClone(camera), bodies: renderer.bodies, chosen: things.override, system: session.starSystem.saved };
  const jobs = resources['jobs'], crew = jobs['crew'], run = crew.run;
  const measured = new Map<string, { ms: number; bytes: number; seam: string }>();
  crew.run = async (...args) => {
    const key = args[0] === id ? jobKey(find()!, args[1], args[2]) : undefined;
    const start = performance.now(), made = await run.apply(crew, args);
    if (key) {
      const ms = performance.now() - start, index = (made as Made).index;
      const e = index?.length ? edges(index) : undefined;
      measured.set(key, { ms, bytes: madeBytes(made), seam: e ? `${e.open} open, ${e.shared} shared by >2` : 'not indexed' });
    }
    return made;
  };
  const stop = new AbortController(), { signal } = stop;
  let angleRad = 0, lastMs = performance.now(), seed = request.seed, turn = true;
  let render: ((nowMs: number) => void) | undefined;
  const select = () => {
    const k = find()!, start = performance.now();
    const { item, source } = sample(k, scenes!, seed, request.at);
    const sampleMs = performance.now() - start, radiusM = k.reachM(item);
    const { shown, pose } = lineup(k, item, camera.width / camera.height, scenes![0]!.sun);
    const initial = onWorld(world, galaxyScale(session.params), shown, pose(0), things);
    const placed = [...things.index.all()].filter(e => e.kind === shown).map(e => ({ place: e.item.place, turn: e.item.place.turn }));
    Object.assign(camera, initial);
    render = nowMs => {
      if (turn) angleRad += (nowMs - lastMs) * Math.PI / 10000;
      lastMs = nowMs;
      if (turn) {
        const rotation = turnTo([0, 0, 1], angleRad);
        for (const p of placed) p.place.turn = mul(p.turn, rotation);
        resources.items.sun.forget();
        things['changed']();
        session.markDirty();
      }
      const state = resources.items.state, draws = resources.items['draws'];
      const lines = k.levels.map((l, i) => {
        const used = draws.filter(d => d.seen.entry.item.n === i && d.seen.entry.kind === shown);
        const count = used.reduce((sum, d) => sum + cornersOf(d), 0);
        const jobs = [...new Set([l, ...l.more ?? []].flatMap(m => m.needs?.job ?? []))];
        const times = jobs.map(j => measured.get(jobKey(k, j, k.jobs![j]!.of?.(item.data) ?? item.data)));
        const diameter = changeAtPx(k, item, i, cameraFocalPx(camera), state.errorPx);
        const ready = used.length && used.every(d => d.level === i);
        const timing = times.map(t => t ? `${t.ms.toFixed(2)} ms, ${t.bytes} B, ${t.seam}` : 'not measured').join(' · ');
        return `L${i}  ${diameter === null ? '—' : diameter.toFixed(1) + ' px'}  ${ready ? count + ' corners' : 'waiting'}  ${l.bytes(item.data)} B  ${timing || 'no mesh job'}`;
      });
      show([`${id} · seed ${seed} · ${source} · N next · Space turn · Esc close`,
        `Radius ${radiusM.toPrecision(4)} m · ${k.joints?.count(item.data) ?? 0} joints · pick ${sampleMs.toFixed(2)} ms`,
        'Level · change diameter · drawn · declared bytes · worker round trip, bytes and edges',
        ...lines, state.why].filter(Boolean).join('\n'));
    };
  };
  const close = () => {
    stop.abort();
    crew.run = run;
    things.drop({ frame: groundOf(world, 'world'), level: 0, at: [0, 0, 0] }, find());
    things.chosen = saved.chosen;
    if (saved.system) session.starSystem.open(saved.system); else session.setBodies(saved.bodies);
    for (const key of Object.keys(camera)) Reflect.deleteProperty(camera, key);
    Object.assign(camera, saved.camera);
    session.scriptedRafActive = false;
    session.markDirty();
    show('');
    closed();
  };
  const change = () => {
    try { select(); }
    catch (error) { render = undefined; things.drop({ frame: groundOf(world, 'world'), level: 0, at: [0, 0, 0] }, find()); show(`${error} · N next · Esc close`); }
  };
  window.addEventListener('keydown', e => {
    if (e.repeat || !['KeyN', 'Space', 'Escape'].includes(e.code)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.code === 'Escape') close();
    if (e.code === 'Space') turn = !turn;
    if (e.code === 'KeyN') { seed = (seed + 1) >>> 0; change(); }
  }, { capture: true, signal });
  let latest = 0;
  window.addEventListener('almagest:changed', event => {
    const edit = (event as CustomEvent<Edit>).detail;
    if (!edit.kinds.includes(id)) return;
    if (edit.file.endsWith('.wgsl')) { change(); return; }
    measured.clear();
    latest = edit.stamp;
    const path = import.meta.env.BASE_URL + 'src/kinds/scenes.ts?t=' + latest;
    heard(import(/* @vite-ignore */ path).then((m: typeof import('../../src/kinds/scenes')) => {
      if (signal.aborted || latest !== edit.stamp) return;
      scenes = m.SCENES[id];
      change();
    }), 'Could not load the new examples');
  }, { signal });
  const frame = (now: number) => {
    if (signal.aborted) return;
    try {
      if (renderer['current'] !== resources) throw Error('The graphics device changed');
      render?.(now);
      session.frame(now);
      requestAnimationFrame(frame);
    } catch (error) { close(); show(String(error)); }
  };
  session.scriptedRafActive = true;
  session.starSystem.close();
  things.chosen = {};
  session.setBodies(world);
  change();
  requestAnimationFrame(frame);
}
