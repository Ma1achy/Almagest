import { generate, physics } from './inspect-world';
import { cameraPlace } from '../core/camera';
import { convert } from '../core/frames';
import { screenRay } from '../engine/debug-overlay';
import { views } from '../engine/debug-views';
import { selectedView } from '../engine/view-choice';
import { pixel as pixelRay } from './commands-inspect';
import { KINDS, LAW_KEYS, LAWS, type LawKey } from '../universe/common';
import type { CommandEnv } from './commands';
import { STILL } from './controls/pilot';
import { gotoTarget, setView } from './commands-engine';
import type { Engine } from './engine';
import { add, unit } from './travel';
import { nearest, usage, type Request } from './verbs.mjs';
import { NOT_CHANGES } from '../session/galaxy-changes';
import { groundReading, residentLevel } from './surface-reading';
import { frameInfo, landOf, levels } from './inspect-frame';

const number = (s: string | undefined) => {
  if (!s?.trim() || !Number.isFinite(+s)) usage('Give a finite number');
  return +s;
};
function locationOf(e: Engine) {
  const at = cameraPlace(e.session.camera, e.session.flightFrames());
  const body = e.nearest(), over = body && e.over(body);
  return { ...e.whereabouts(), name: e.name(), address: e.history.hash(), mode: e.walking ? 'walk' : e.mode,
    cell: at.cell, offset: at.offset, unitPc: at.frame.unitPc, body: body?.id, heightM: over?.height,
    latitudeDeg: over?.lat, longitudeDeg: over?.lon, travelling: !!(e.trip || e['coming'] || e['arriving'] || e['landing'] || e['onward'] || e.session.universe?.travelling) };
}
export function state(e: Engine, env: CommandEnv) {
  const s = e.session, frame = frameInfo(e, env);
  return { scene: s.activeScenario.id, universe: e.universe, seed: s.params.seed, causes: e.common,
    where: locationOf(e), clock: { ...e.time(), seconds: e.whereabouts().seconds }, params: s.params,
    camera: s.camera, obs: s.obs, debug: {...s.debug,view:selectedView(s)}, frame, ground: frame.ground, counts: frame.counts };
}
export function field(root: unknown, path: string): unknown {
  let value = root;
  for (const key of path.split('.')) {
    if (value == null || typeof value !== 'object' || !Object.hasOwn(value, key))
      usage(`Unknown field ${key}. Try ${nearest(key, Object.keys(value ?? {}))}`);
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}
export function testCondition(root: unknown, condition: string) {
  const match = /^([\w.]+)(?:\s*(==|!=|>=|<=|=|>|<)\s*(.+))?$/.exec(condition);
  if (!match) usage('Try check ground.settled or check "counts.bodies>0"');
  const [, path, op, wanted] = match, actual = field(root, path!);
  const bound = typeof actual === 'number' && op ? number(wanted) : 0;
  const pass = !op ? actual === true : op === '!=' ? String(actual) !== wanted : op === '=' || op === '==' ? String(actual) === wanted
    : typeof actual === 'number' && (op === '>' ? actual > bound : op === '<' ? actual < bound : op === '>=' ? actual >= bound : actual <= bound);
  return { condition, actual, pass };
}
function set(e: Engine, [path, ...parts]: string[]) {
  if (!path || !parts.length) usage('Use set FIELD VALUE. Run read for settings');
  const raw = parts.join(' '), key = path.replace(/^causes\./, '');
  if (path === 'params.seed' || path === 'seed') {
    if (!Number.isSafeInteger(+raw) || +raw < 1) usage('Use a positive integer seed');
    e.setSeed(+raw);
    return e.session.params.seed;
  }
  if ([...KINDS, ...LAW_KEYS].includes(key as LawKey)) {
    const value = number(raw), law = LAWS[key as LawKey];
    if (value < (law?.least ?? 0) || value > (law?.most ?? 1)) usage(`Use ${law?.least ?? 0} to ${law?.most ?? 1}`);
    e.setCommon({ [key]: value });
    return e.common[key as LawKey] ?? law?.usual;
  }
  const settings = e.controls.filter(c => c.write && c.read);
  const c = settings.find(c => path === c.id || path === c.scope + '.' + c.id);
  if (!c) usage(`Unknown setting ${path}. Try ${nearest(path,settings.flatMap(c => [c.id, c.scope + '.' + c.id]))} or run read`);
  const old = c.read!(), options = c.options && Object.values(c.options);
  const value = options ? options.find(v => String(v) === raw) ?? (Object.hasOwn(c.options!,raw) ? c.options![raw] : undefined)
    : typeof old === 'boolean' ? raw === 'true' ? true : raw === 'false' ? false : undefined
    : typeof old === 'number' || c.range ? number(raw) : raw;
  if (value === undefined || typeof value === 'function') usage(`Choose ${options?.join(', ') ?? 'true or false'}`);
  const bounds = c.deviceRange?.() ?? c.range;
  if (bounds && (+value < bounds[0] || +value > bounds[1])) usage(`Use ${bounds[0]} to ${bounds[1]} ${c.unit ?? ''}`);
  if (c.scope === 'params' && !c.transient && !NOT_CHANGES.has(c.id)) e.changeParams(c.id, () => c.write!(value));
  else c.write!(value);
  e.changed();
  return c.read!();
}
export function pixel(e: Engine, x: number, y: number, why: boolean) {
  const c = e.view();
  if (!Number.isInteger(x) || x < 0 || x >= c.width || !Number.isInteger(y) || y < 0 || y >= c.height) usage(`Choose a pixel inside ${c.width}x${c.height}`);
  const ray = screenRay(c, x + .5, y + .5), scene = e.system;
  const hit = scene && e.pick(x + .5, y + .5);
  const target = hit && e.ballAt(hit), sphere = target && e.sphere(target.id);
  const here = convert(cameraPlace(e.session.camera, e.session.flightFrames()), e.stage);
  const cell = !scene && e.session.renderer.probeOctree?.(ray.eye, ray.dir, ray.pix);
  const radialNormal = hit && sphere ? unit(add(hit, sphere.position, -1)) : null;
  const reading = sphere && radialNormal && groundReading(e.session.flightFrames(),sphere,radialNormal,e.stage);
  const land = landOf(e), ball = sphere && land?.row(sphere.id);
  const level = reading && land && ball != null ? residentLevel(land.table,ball,reading.direction) : null;
  return { x, y, address: e.history.hash(), thing: sphere?.id ?? e.skyAt(x,y), pointM: hit,
    distanceM: hit ? e.farFrom(hit) : cell ? cell.distance * e.unitM : null, level: cell ? cell.contentLevel : level,
    material: reading?.soil ?? null, albedo: sphere?.albedo ?? null, ground: reading?.ground, radialNormal,
    ...(why && { ray, frame: e.stage.id, origin: here.offset, cell, bandsUm: e.session.obs.bandWavelengthsUm }) };
}
export function inspect({ name, args, flags }: Request, env: CommandEnv): unknown {
  if (name === 'views') return views;
  const e = env.engine;
  if (!e) throw Error('Engine not ready');
  const s = e.session, word = args.join(' ');
  switch (name) {
    case 'doctor': case 'survey': case 'dump':
      return import('./inspect-data').then(m=>m.inspectData(e,env,{name,args,flags}));
    case 'physics': return physics(e,{name,args,flags});
    case 'particles': usage('Open the bare engine for particles: open --bare');
    case 'gen': return generate(e,{name,args,flags});
    case 'where': return locationOf(e);
    case 'state': return state(e,env);
    case 'frame': return frameInfo(e,env);
    case 'lod': return levels(e, word || 'dust');
    case 'read': return word ? field(state(e,env), word) : {
      settings: e.controls.filter(c => c.read && c.write).map(({id,scope,unit,range,options}) => ({id,scope,unit,range,options})),
      causes: LAWS, kinds: KINDS };
    case 'check': return testCondition(state(e,env),word);
    case 'set': return set(e,args);
    case 'changes': case 'undo': case 'redo':
      return import('./change-verbs').then(async m => { await new Promise<void>(read => { s.changeShelf.whenRead(s.changes, read); }); return m.changeVerb({ changes: s.changes, moved: () => { s.changesMoved(); e.changed(); }, undo: () => e.history.undo(), redo: () => e.history.redo() }, name, args); });
    case 'turn':
      if (args.length > 2 || e.trip) usage('Wait for arrival, then turn DX [DY]');
      e.step({ ...STILL, turn: [number(args[0]),number(args[1] ?? '0')] }, 0);
      return s.camera;
    case 'lens':
      if (args.length !== 1 || number(word) <= 0) usage('Use lens with a positive zoom factor');
      e.zoom(Math.log(+word));
      e.changed();
      return s.camera;
    case 'orbit':
    case 'walk':
    case 'go': {
      const move = name === 'go' ? gotoTarget(e, flags.height ? word + ' ' + flags.height + 'm' : word)
        : name === 'orbit' && word ? gotoTarget(e, word) : setView(e,name);
      if (!move.ok) usage(move.text + '. Try ' + nearest(word,[...e.scenes,...e.places,...e.systems,...e.targets()].map(x => x.id)));
      if (env.digicam) { env.digicam.mode = e.mode; env.digicam.touch(); }
      return locationOf(e);
    }
    case 'near': {
      const kind = (flags.kind ?? word).toLowerCase(), reachM = number(flags.distance ?? String(Number.MAX_VALUE));
      return e.targets().filter(t => t.distance <= reachM && (!kind || t.id === kind || t.kind.toLowerCase().includes(kind)))
        .map(({distance,...t}) => ({ ...t, distanceM: distance }));
    }
    case 'pixel': {
      const seen = pixel(e,number(args[0]),number(args[1]),!!flags.why);
      return flags.why ? pixelRay(e,word + ' json').then(ray => ({ ...seen, march: JSON.parse(ray) })) : seen;
    }
    case 'page': return { mode: env.digicam?.mode, page: env.digicam?.page?.id, hidden: env.digicam?.hidden,
      focus: document.activeElement?.id || document.activeElement?.tagName, console: env.console.entries, storage: {...localStorage} };
    default: usage(`Use node tools/almagest.mjs ${name} in a shell`);
  }
}
