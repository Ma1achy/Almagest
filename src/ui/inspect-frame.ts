import type { Engine } from './engine';
import type { CommandEnv } from './commands';
import { usage } from './verbs.mjs';

export const landOf = (e: Engine) => e.session.renderer['resources']?.['body']?.land;
export function frameInfo(e: Engine, env: CommandEnv) {
  const s = e.session, renderer = s.renderer, land = landOf(e);
  const jobs=renderer['resources']?.['jobsMade'];
  const queue=jobs && {waiting:jobs['list'].length, running:jobs['running'].size, requested:jobs['asked'].size, ...jobs.count};
  const ground = { settled: !!land && !!e.system?.spheres.some(b => b.land) && land.ready && !land.made.late && !e.trip && !s.dirty,
    ...land?.made, byLevel: land && Array.from(land.table.byLevel), faults: land?.table.faults, bytes: land?.bytes };
  return { telemetry: s.telemetry, queue, ground, bricks: renderer['resources']?.['dustVolume']?.vt?.poolStats(), memory: renderer.gpu.memory?.snapshot(), performance: s.perfMonitor.getSnapshot(),
    counts: { bodies: e.ids().length, activeSplats: s.telemetry?.activeSplatCount, starfield: s.telemetry?.starfield },
    errors: env.console.entries.filter(x => x.kind === 'error').map(x => x.text) };
}
const channels = ['dust','gas','ionised','stars','ground'] as const;
type Channel = typeof channels[number];
function cellsOf(e: Engine, channel: Channel) {
  const r = e.session.renderer, table = landOf(e)?.table;
  return channel === 'ground' ? table?.slots().map(slot => table.nameOf(slot))
    : channel === 'stars' ? r.getDebugOctreeBoxes?.() : r.getDebugOctree?.(channel)?.nodes;
}
type Cells = NonNullable<ReturnType<typeof cellsOf>>;
export function cellChanges(before: Cells, after: Cells) {
  const key = (c: Cells[number]) => 'lo' in c ? [c.level,...c.lo,c.edge].join('/')
    : 'minX' in c ? [c.level,c.minX,c.minY,c.minZ].join('/') : [c.ball,c.face,c.level,c.i,c.j].join('/');
  const old = new Set(before.map(key)), now = new Set(after.map(key));
  return { added: after.filter(c=>!old.has(key(c))), dropped: before.filter(c=>!now.has(key(c))) };
}
const snapshots = new WeakMap<Engine,Map<string,{previous?:Cells;current:Cells}>>();
export function rememberLevels(e: Engine) {
  const held = snapshots.get(e) ?? new Map<string,{previous?:Cells;current:Cells}>();
  for (const channel of channels) {
    const cells = cellsOf(e,channel);
    if (cells) held.set(channel,{previous:held.get(channel)?.current,current:cells});
  }
  snapshots.set(e,held);
}
export function levels(e: Engine, channel: string) {
  if (!channels.includes(channel as Channel)) usage('Choose dust, gas, ionised, stars or ground');
  const land = landOf(e), table = land?.table;
  const saved = snapshots.get(e)?.get(channel), cells = saved?.current ?? cellsOf(e,channel as Channel);
  if (!cells) return { channel, available: false, bodies: e.ids().length };
  const pages = channel === 'ground' && land && table ? {
    requested:table.slots().filter(slot=>table.wanted[slot]===land['picture']).map(slot=>table.nameOf(slot)),
    pinned:land.keep, queued:land['queue'], inProgress:[...land['asked']], failed:[...land['failed']],
    slots:table.limit, used:table.used, capacity:table.capacity, targetTexelPx:land['texelPx'], moving:land['moving'],
    budgetTexelPx:land['fits'], lateMultiplier:land['hurry'], ready:land.ready,
  } : undefined;
  const changes = saved?.previous && cellChanges(saved.previous,cells);
  return { channel, available:true, pages, since:changes && 'previous frame', cells, count:cells.length, ...changes,
    ground: channel === 'ground' ? land?.made : undefined,
    hierarchy: e.session.telemetry?.hierarchy, starfield: e.session.telemetry?.starfield };
}
