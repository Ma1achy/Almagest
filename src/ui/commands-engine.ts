import { available, findView, selectedView, selectView, views } from '../engine/views';
import { nearest } from './verbs.mjs';
import { FarStars } from '../search/far';
import { openCatalogue } from '../universe/catalogue';
import { isNumber, readNumber } from '../names/number';
import { readHash } from '../names/place';
import { moment, seconds, steps } from '../universe/clock';
import { namedPlace } from './by-name';
import { EYES, type Engine } from './engine';
import * as say from './say';

export function gotoTarget(e: Engine, raw: string): { ok: boolean; text: string } {
  const text = raw.trim(), low = text.toLowerCase();
  if (/^#?(at|state)=/i.test(text)) {
    const hash = text.startsWith('#') ? text : '#' + text;
    if (hash.startsWith('#at=')) {
      const at = readHash(hash);
      if (!at || !e.restore(e.fromPlace(at.record))) return { ok: false, text: 'Not found: invalid place address' };
      return { ok: true, text: `At ${e.name()}` };
    }
    if (!e.history.open(hash)) return { ok: false, text: 'Not found: invalid state link' };
    e.changed();
    return { ok: true, text: `At ${e.name()}` };
  }
  if (isNumber(text)) {
    const parsed = readNumber(text);
    if ('wrong' in parsed) return { ok: false, text: `Not found: ${parsed.wrong}` };
    const star = parsed.star && new FarStars(openCatalogue({seed:e.universe}),e.universe,e.common).star(parsed.galaxy,parsed.star);
    if (parsed.star && !star) return { ok:false, text:'Not found: no such star at this address' };
    if (!e.goWhere({ galaxy: parsed.galaxy, ...star && {star,body:parsed.body} }))
      return { ok: false, text: 'Not found: universe catalogue unavailable. Try --on soft' };
    return { ok: true, text: `Going to ${text}` };
  }
  if (/^system:\d{1,15}$/i.test(text)) {
    e.loadScene(low);
    return { ok: true, text: `At ${e.name()}` };
  }
  if (e.system) {
    if (low === 'galaxy') { e.go('galaxy'); return { ok: true, text: 'Leaving star system' }; }
    const body = e.targets().find(t => t.id.toLowerCase() === low || t.name.toLowerCase() === low)
      ?? e.targets().find(t => t.name.toLowerCase().startsWith(low));
    if (body) { e.go(body.id); return { ok: true, text: `Going to ${body.name}` }; }
    const spot = /^([+-]?\d+(?:\.\d+)?)\s*°?\s*([ns])?[ ,]+([+-]?\d+(?:\.\d+)?)\s*°?\s*([ew])?(?:[ ,]+([+-]?\d+(?:\.\d+)?)\s*(k?m)?)?$/i.exec(text);
    if (spot) {
      const lat = Number(spot[1]) * (spot[2]?.toLowerCase() === 's' ? -1 : 1);
      const lon = Number(spot[3]) * (spot[4]?.toLowerCase() === 'w' ? -1 : 1);
      if (Math.abs(lat) <= 90 && Math.abs(lon) <= 360) {
        const h = spot[5] !== undefined ? Number(spot[5]) * (spot[6]?.toLowerCase() === 'km' ? 1000 : 1) : EYES;
        e.land(lat, lon, Math.max(EYES, h));
        return { ok: true, text: `Landing at ${say.place(lat, lon)}` };
      }
    }
    const mark = e.landmarks().find(p => p.name.toLowerCase() === low || p.name.toLowerCase().startsWith(low));
    if (mark) {
      e.land(mark.lat, mark.lon, Math.min(60000, Math.max(1500, mark.kind === 'peak' || mark.kind === 'river' ? 3000 : mark.size * 120)));
      return { ok: true, text: `Going to ${mark.name}` };
    }
  }
  const scene = e.scenes.find(s => s.id.toLowerCase() === low || e.nameOf(s).toLowerCase() === low)
    ?? e.scenes.find(s => s.id.toLowerCase().startsWith(low) || e.nameOf(s).toLowerCase().startsWith(low));
  if (scene) { e.loadScene(scene.id); return { ok: true, text: `At ${e.name()}` }; }
  const sys = e.systems.find(s => s.id.toLowerCase() === low || s.name.toLowerCase() === low)
    ?? e.systems.find(s => s.id.toLowerCase().startsWith(low) || s.name.toLowerCase().startsWith(low));
  if (sys) { e.loadScene(sys.id); return { ok: true, text: `At ${e.name()}` }; }
  const pl = e.places.find(p => p.id.toLowerCase() === low || p.name.toLowerCase() === low)
    ?? e.places.find(p => p.id.toLowerCase().startsWith(low) || p.name.toLowerCase().startsWith(low));
  if (pl) { e.loadScene(pl.id); return { ok: true, text: `At ${e.name()}` }; }
  const listed = e.list.find(x => x.id.toLowerCase() === low || x.name.toLowerCase() === low);
  if (listed) { e.loadScene(listed.id); return { ok: true, text: `At ${e.name()}` }; }
  const named = namedPlace(text) ?? namedPlace(low);
  if (named) { e.loadScene(named.id); return { ok: true, text: `Opening ${named.name}` }; }
  const neb = e.nebulae().find(s => s.name.toLowerCase() === low || s.name.toLowerCase().startsWith(low));
  if (neb) { e.goSight(neb); return { ok: true, text: `Going to ${neb.name}` }; }
  return { ok: false, text: `Not found: ${text}` };
}
export function teleport(e: Engine, x: number, y: number, z: number): string {
  e.trip = null; e.walking = false; e.about = null;
  if (e.system) {
    e.put({ at: [x, y, z], rows: e.rows() }, e.stage);
  } else {
    if (e.session.camera.mode !== 'fly') e.setMode('fly');
    e.session.setCamera({ flyPos: [x, y, z], flyVel: [0, 0, 0], goToFlight: null, aim: undefined });
    delete e.session.camera.place;
  }
  e.changed();
  return `Moved to ${x}, ${y}, ${z} (${e.whereabouts().place})`;
}
export function setClock(e: Engine, raw: string): string {
  const cur = e.time();
  if (!raw) {
    if (cur.kind === 'system') return `${cur.text} (${cur.playing ? cur.rate : 'paused'})`;
    if (cur.kind === 'merger') return `${cur.text} (${cur.playing ? 'playing' : 'paused'})`;
    return `Clock ${say.value(seconds(e.session.clock.now))} s`;
  }
  const low = raw.toLowerCase();
  const step = /^(set|step) ([+-]?[\d.]+(?:e[+-]?\d+)?)$/.exec(low);
  if (step && Number.isFinite(+step[2]!)) {
    e.setMoment(moment((step[1] === 'step' ? e.session.clock.now : 0n) + steps(+step[2]!)));
    e.changed();
    return `Time ${seconds(e.session.clock.now)} s`;
  }
  if (low === 'play' || low === 'run' || low === 'on') {
    if (cur.kind === 'merger') e.session.timelinePlaying = true;
    else e.playing = true;
    e.changed();
    return 'Time running';
  }
  if (low === 'pause' || low === 'stop' || low === 'off') {
    e.playing = false; e.session.timelinePlaying = false;
    e.changed();
    return 'Time paused';
  }
  if (low === 'reset') {
    e.setMoment(0n);
    e.changed();
    return `Time ${e.time().text || '0 s'}`;
  }
  if (low === 'now') {
    e.toDate(Date.now());
    return `Time ${e.time().text || say.date(Date.now())}`;
  }
  const num = Number(raw);
  if (Number.isFinite(num) && /^[+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(raw)) {
    if (cur.kind === 'merger') {
      const c = e.control('mTime');
      if (c?.range && c.write) {
        const clamped = Math.min(c.range[1], Math.max(c.range[0], num));
        c.write(clamped);
        e.changed();
        return `Time ${e.time().text}`;
      }
    }
    const relative = raw.startsWith('+') || raw.startsWith('-');
    const next = relative ? moment(e.session.clock.now + steps(num)) : moment(steps(num));
    e.setMoment(next);
    e.changed();
    return `Time ${e.time().text || say.value(seconds(e.session.clock.now)) + ' s'}`;
  }
  const parsed = Date.parse(raw.includes('T') || /utc|gmt|z$/i.test(raw) ? raw : raw + ' UTC');
  if (Number.isFinite(parsed)) {
    e.toDate(parsed);
    return `Time ${e.time().text || say.date(parsed)}`;
  }
  return 'Usage: /time [date | seconds | +seconds | play | pause | now | reset]';
}
export function setView(e: Engine, raw: string): { ok: boolean; text: string } {
  const low = raw.toLowerCase();
  const choices = views.filter(available).map(v => v.name).join(', ') + ', orbit, fly, walk, map, octree, axes, reset, sun, arm, closeup';
  if (!low) {
    const mode = findView(String(selectedView(e.session)));
    return { ok: true, text: `View: ${mode?.label}, camera ${e.mode}. Choices: ${choices}` };
  }
  const view = findView(low);
  if (view) {
    if (!available(view)) return { ok: false, text: `View unavailable: ${raw}. Try ${choices}` };
    selectView(e.session, low);
    e.changed();
    return { ok: true, text: `View: ${view.label}` };
  }
  if (low === 'orbit' || low === 'fly') { e.setMode(low); return { ok: true, text: `Camera: ${low}` }; }
  if (low === 'walk') { if (!e.system) return { ok: false, text: 'No ground here to walk on' }; e.walk(); return { ok: true, text: 'Camera: walk' }; }
  if (low === 'map') { if (e.mapped) e.closeMap(); else e.openMap(); return { ok: true, text: e.mapped ? 'Map open' : 'Map closed' }; }
  if (low === 'octree') { e.session.debug.showOctree = !e.session.debug.showOctree; e.changed(); return { ok: true, text: `Octree ${e.session.debug.showOctree ? 'on' : 'off'}` }; }
  if (low === 'axes') { e.session.debug.showAxesAndDustBox = !e.session.debug.showAxesAndDustBox; e.changed(); return { ok: true, text: `Galactic axes ${e.session.debug.showAxesAndDustBox ? 'on' : 'off'}` }; }
  const VP: Record<string, string> = { reset: 'resetCam', outside: 'resetCam', sun: 'observer', observer: 'observer', arm: 'flyArm', flyarm: 'flyArm', closeup: 'zoomArm', zoomarm: 'zoomArm' };
  if (Object.hasOwn(VP, low)) {
    const c = e.control(VP[low]!);
    if (!c?.action || c.visibleWhen && !c.visibleWhen()) return { ok: false, text: `View unavailable here: ${raw}` };
    c.action();
    e.changed();
    return { ok: true, text: `View: ${c.label}` };
  }
  return { ok: false, text: `Unknown view: ${raw}. Try ${nearest(low,choices.split(', '))} or views` };
}
