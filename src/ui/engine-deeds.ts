import type { CameraState } from '../core/camera';
import type { Slot } from './controls/actions';
import { Capture } from './controls/capture';
import { deviceOf, type Binding, type Device } from './controls/inputs';
import { Pilot, moveOf, moves, type Flown } from './controls/pilot';
import type { Digicam, Dir, Duty } from './digicam';
import type { SavedView } from './engine';
import type { Picture } from './rows';

export { moveOf, moves };
export const makePilot = (flown: Flown, camera: () => CameraState) => new Pilot(flown, camera);

const fileName = (p: Picture) => `almagest-${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'picture'}-${Math.abs(p.id)}.png`;

function unroll(m: Digicam) {
  m.freshPart = Math.min(1, m.freshPart + 1 / 16);
  if (m.freshPart < 1) m.later('line', 40, () => unroll(m));
}

export async function shoot(m: Digicam, bookmark = false) {
  const e = m.engine!;
  if (m.taking || e.mapped) { m.sound('no'); return; }
  m.taking = true; m.sound(bookmark ? 'ok' : 'shutter'); m.touch();
  try {
    const seen = bookmark ? null : m.guide!.look(), { file, view, eye } = await e.take(), p: Picture = { ...view, id: 0, file, bookmark, at: view.system ? undefined : eye, scene: e.session.activeScenario.id + '/' + e.session.params.seed };
    p.id = await m.out.keepPicture(p);
    m.pictures = [p, ...m.pictures]; const news = seen ? m.guide!.keep(seen, p.id).find(n => n.opened) : undefined;
    m.sound('saved'); m.tell(bookmark ? 'Place kept' : news ? 'New in the guide: ' + news.name : 'Picture kept', 'green'); m.fresh = p; m.freshPart = 0; unroll(m); m.later('fresh', 7000, () => { m.fresh = null; });
  } catch { m.sound('no'); m.tell('No picture', 'amber'); }
  m.taking = false; m.touch();
}

export async function drawAgain(m: Digicam, p: Picture) {
  const n = m.pictures.length; m.openPicture(p, true, false); await m.shoot();
  if (m.pictures.length > n) { m.pictures = m.pictures.filter(x => x !== p); m.out.dropPicture(p.id); m.touch(); }
}

export async function savePicture(m: Digicam) {
  const page = m.page, among = page?.id === 'places' && page.tab === 0, open = page?.id === 'picture' || page?.id === 'share' ? m.pictureOf(page) : undefined;
  let list = open ? [open] : !among ? [] : page.chosen ? m.pictures.filter(p => page.chosen!.has(p.id)) : [m.rows()[page.row]?.picture];
  if (!among && !open) { const before = m.pictures[0]; await m.shoot(); if (m.pictures[0] !== before) list = [m.pictures[0]]; }
  const files = list.flatMap(p => p?.file ? [{ name: fileName(p), file: p.file, of: p }] : []);
  if (!files.length) { m.sound('no'); if (page?.chosen) m.tell('None chosen'); return; }
  let unsure = 0;
  try {
    for (const f of files) { const c = await m.photos!.outgoing(f.of); f.file = c.file; if (!c.sure) unsure++; }
    if (files.length === 1) m.out.download(files[0]!.file, files[0]!.name);
    else { m.tell('Saving ' + files.length, 'white', 60000); const { zip } = await import('./zip'); m.out.download(await zip(files), `almagest-pictures-${files.length}.zip`); }
  } catch { m.sound('no'); m.tell('Not saved', 'amber'); return; }
  if (page) { delete page.chosen; m.touch(); }
  m.sound('ok');
  if (unsure) m.tell(files.length === 1 ? 'Saved. It may hold a date' : `${files.length} saved. ${unsure} may hold a date`, 'amber', 8000);
  else m.tell(files.length > 1 ? files.length + ' saved' : 'Saved', 'green');
}

export function openPicture(m: Digicam, p: SavedView, jump = false, fades = true) {
  const e = m.engine!, go = () => {
    let less = ''; const before = e.unix(); m.dates?.leave(fades ? m.out.small?.() : undefined);
    if (!e.restore(p, !jump, undefined, x => { less = x; })) { m.dates?.been.shift(); m.sound('no'); m.tell('This place cannot be opened', 'amber'); return; }
    m.sound('ok'); m.page = null; m.back = []; m.mode = e.mode; m.ring = false; m.photos?.left(p, before);
    if (less) m.tell(less, 'amber', 6000); else if (!p.system || Math.abs(e.unix() - before) < 60000) { if (!e.trip) m.tell('Back at ' + (p.name || e.name()), 'green'); } else m.told = null;
  };
  if (m.out.hold && fades) m.out.hold(go); else go();
}

export function comeDown(m: Digicam) {
  const e = m.engine!; if (e.trip || !e.landable) return m.sound('no');
  if (e.comeDown()) { m.mode = 'fly'; m.tell('Down'); return; }
  if (e.walking) { m.mode = 'fly'; return; }
  m.heard(e.landWell(), 'The landing did not begin'); if (e.trip) { m.mode = 'fly'; m.tell('Ground'); }
}

export function toggleMap(m: Digicam) {
  const e = m.engine!;
  m.wake(); m.page = null; m.back = []; m.measure = null; m.looking = false; m.mapPick = null; m.journey!.list = null;
  if (e.mapped) e.closeMap(); else e.openMap();
  m.sound('motor');
}

function neighbours(m: Digicam): { next: ((d: number) => void) | null; in: Duty; out: Duty } {
  const e = m.engine!;
  if (e.trip) return { next: null, in: ['', null], out: ['', null] };
  if (e.system) {
    const all = e.ids(), t = e.targets(), now = all.indexOf(e.nearest()?.id ?? ''), to = (d: number) => { const id = all[(now + d + all.length) % all.length]!; m.goTo(id, t.find(x => x.id === id)?.name ?? ''); };
    return { next: all.length > 1 ? to : null, in: e.landable ? ['Land', () => comeDown(m)] : ['', null], out: (s => s ? ['Star system', () => m.goTo(s.id, s.name)] : ['Galaxy', () => m.goTo('galaxy', 'Galaxy')])(e.nearest()?.albedo !== undefined ? t.find(x => x.sun) : undefined) };
  }
  const all = e.scenes, now = all.findIndex(s => s.id === e.session.activeScenario.id), open = (id: string, name: string) => { m.sound('ok'); e.loadScene(id); m.mode = e.mode; m.tell(name, 'green'); };
  return { next: all.length > 1 ? d => { const s = all[(now + d + all.length) % all.length]!; open(s.id, e.nameOf(s)); } : null,
    in: ['Star system', () => { const star = e.aheadStar(); if (star) { m.sound('ok'); e.goStar(star); m.tell('Star ahead'); } else open('system:' + e.session.params.seed, 'Star system'); }], out: ['Map', () => m.act('map')] };
}

export function engineDeeds(m: Digicam): Record<Dir, Duty> {
  const none: Duty = ['', null], e = m.engine!, all = { left: none, right: none, up: none, down: none, set: none } as Record<Dir, Duty>;
  if (m.measure && !m.measure.kind) return { ...all, left: ['', () => m.measureBy(-1)], right: ['Next', () => m.measureBy(1)] };
  if (m.measure) { const r = m.measure, by = (x: number, y: number) => (again: boolean) => { const k = again ? 8 : 2, c = e.session.camera; r.at = [Math.min(c.width - 1, Math.max(0, r.at[0] + x * k)), Math.min(c.height - 1, Math.max(0, r.at[1] + y * k))]; m.touch(); };
    return { left: ['', by(-1, 0)], right: ['Move', by(1, 0)], up: ['', by(0, -1)], down: ['', by(0, 1)], set: ['Set point', () => m.point(r.at)] }; }
  if (m.journey?.list || e.riden) return m.journey!.duty();
  if (e.mapped) {
    const t = e.targets(), at = t.findIndex(x => x.id === m.mapPick?.id), n = e.mapSteps().length, hop = (d: number) => t.length ? () => { const x = t[(at < 0 ? d > 0 ? 0 : t.length - 1 : at + d + t.length) % t.length]!; m.mapPick = { id: x.id, name: x.name, distance: e.fromYou(x.id) }; m.sound('move'); m.touch(); } : null, pick = m.mapPick;
    return { left: ['', hop(-1)], right: [t.length ? 'Next' : '', hop(1)], up: [e.mapStep ? 'In' : '', e.mapStep ? () => { e.toStep(e.mapStep - 1); m.mapPick = null; } : null, 'motor'], down: [e.mapStep < n - 1 ? 'Out' : '', e.mapStep < n - 1 ? () => { e.toStep(e.mapStep + 1); m.mapPick = null; } : null, 'motor'],
      set: [pick ? 'Go' : '', pick ? () => m.goPick() : null, 'ok'] };
  }
  if (e.trip) return { ...all, set: ['Stop', () => e.halt(), 'detent'] };
  const mode = m.mode;
  if (m.looking && e.system && e.onGround) return { ...m.typing ? all : { ...all, left: ['', neighbours(m).next && (() => neighbours(m).next!(-1))], right: ['Next', neighbours(m).next && (() => neighbours(m).next!(1))], up: e.walking || !e.landable ? none : ['Ground', () => { m.heard(e.landWell(), 'The landing did not begin'); m.tell('Ground'); }, 'ok'], down: ['Planet', () => m.act('orbit')] } as Record<Dir, Duty>, set: m.typing ? ['Go', () => m.enter(), 'ok'] : ['Place', () => { m.typing = { id: 'place', text: e.placeText(true) }; m.sound('open'); m.touch(); }] };
  if ((mode === 'orbit' || mode === 'fly') && (m.aimed() || m.starred())) { const own = mode === 'orbit' ? neighbours(m) : null; return { ...all, ...(own ? { left: ['', own.next && (() => own.next!(-1))] as Duty, right: ['Next', own.next && (() => own.next!(1))] as Duty, up: own.in, down: own.out } : {}), set: ['Go', () => m.goAim(), 'ok'] }; }
  if (mode === 'orbit') {
    const near = neighbours(m), set: Duty = m.looking && e.further().length ? [m.further ? 'Less' : 'More', () => { m.further = !m.further; }, 'detent'] : [m.looking ? 'Close' : 'Look', () => m.look()];
    return { left: ['', near.next && (() => near.next!(-1))], right: ['Next', near.next && (() => near.next!(1))], up: near.in, down: near.out, set };
  }
  if (mode === 'fly') { const k = 90; return { left: ['', () => e.look(-k, 0)], right: ['Turn', () => e.look(k, 0)], up: ['Faster', () => e.approach(.35), 'detent'], down: ['Slower', () => e.approach(-.35), 'detent'], set: [m.cruise ? 'Stop' : 'Go', () => { m.cruise = !m.cruise; if (!m.cruise) e.halt(); }, 'detent'] }; }
  if (mode === 'time' && m.observe!.on) return m.observe!.duty(m.observe!.on);
  if (mode === 'time') return m.day!.duty();
  if (mode === 'light') return { up: ['Shorter', () => e.sweep(-.12), 'gauge'], down: ['Longer', () => e.sweep(.12), 'gauge'], left: ['', () => m.nextDevice(-1), 'detent'], right: ['Next look', () => m.nextDevice(1), 'detent'], set: ['Colours', () => m.open('colours')] };
  if (mode === 'make') return m.changes!.one()?.duty ?? { ...all, set: ['Values', () => m.open('edit')] };
  if (mode === 'camera' && m.fresh) { const x = m.fresh; return { left: none, right: ['Share', () => { m.view(x, false); m.open('share', { slot: String(x.id) }, true); }], up: ['Open', () => m.view(x, false)], down: ['Album', () => { m.fresh = null; m.open('strip', { row: Math.max(0, m.pictures.indexOf(x)) }); }], set: ['Next picture', () => m.heard(m.shoot(), 'No picture')] }; }
  if (mode === 'camera') return m.camera!.duty();
  return all;
}

export function goPick(m: Digicam) {
  const e = m.engine!, p = m.mapPick!; if (p.id && m.journey!.open(p.id, p.name)) return;
  m.mapPick = null; e.leaveMap();
  if (p.id) m.goTo(p.id, p.name); else if (p.at) { e.goPoint(p.at); m.tell(p.name); }
}

export function pointAt(m: Digicam, at: [number, number]) {
  const e = m.engine!, hit = e.pick(...at);
  if (m.measure) { m.measure.at = at; if (!hit) return m.sound('no'); const most = m.measure.kind === 2 ? 3 : 2; if (!m.measure.kind) m.measure.kind = 1; if (m.measure.points.length >= most) m.measure.points = []; m.measure.points.push(hit); m.sound('ok'); }
  else if (e.mapped) {
    const least = m.hand === 'touch' ? 22 * m.perPoint : 24, off = (x: { at: [number, number] | null }) => Math.hypot(x.at![0] - at[0], x.at![1] - at[1]), near = e.targets().filter(x => x.at && off(x) < Math.max(least, e.size(x.id) * e.session.camera.height) && !e.hides(e.sphere(x.id)!.position)), you = e.you();
    const t = near.sort((a, b) => off(a) / Math.max(least, e.size(a.id) * e.session.camera.height) - off(b) / Math.max(least, e.size(b.id) * e.session.camera.height))[0];
    if (t) m.mapPick = { id: t.id, name: t.name, distance: e.fromYou(t.id) }; else if (!e.system && hit) m.mapPick = { at: hit, name: 'Here', distance: you ? e.span(you, hit) : 0 }; else m.mapPick = null;
    m.sound(m.mapPick ? 'move' : 'back');
  }
  m.touch();
}

export function aimAt(m: Digicam, at: [number, number]): boolean {
  const e = m.engine; if (!e || e.trip || e.walking) return false;
  if (!e.system) {
    const s = e.starAt(...at), same = s && m.star?.word === s.word; if (!s && !m.star) return false;
    if (same) m.goAim(); else { m.star = s; m.sound(s ? 'move' : 'back'); m.stirred(); m.touch(); }
    return true;
  }
  const reach = (id: string) => Math.max(16, e.size(id) * e.session.camera.height), off = (p: [number, number]) => Math.hypot(p[0] - at[0], p[1] - at[1]);
  const t = e.targets().filter(x => x.at && off(x.at) < reach(x.id)).sort((a, b) => off(a.at!) / reach(a.id) - off(b.at!) / reach(b.id))[0];
  if (!t) { if (!m.aim) return false; m.aim = null; m.sound('back'); m.touch(); return true; }
  if (m.aim === t.id) m.goAim(); else { m.aim = t.id; m.sound('move'); m.stirred(); m.touch(); }
  return true;
}

export function goAim(m: Digicam) {
  const s = m.starred(); if (s) { const { name } = m.engine!.starInfo(s); m.star = null; m.sound('ok'); m.engine!.goStar(s); m.tell(name); return; }
  const t = m.aimed(); m.aim = null; if (t) m.goTo(t.id, t.name);
}

function givenInput(m: Digicam, s: Slot, b: Binding) {
  const why = m.profile.refuse(s.id, b), others = m.profile.clashes(s.id, b);
  if (why) { m.quit(); m.sound('no'); m.tell(why, 'amber', 4000); return; }
  for (const o of others) m.profile.clear(o.slot.id, deviceOf(b.input), m.profile.list(o.slot.id, deviceOf(b.input)).indexOf(o.text));
  m.profile.bind(s.id, b); m.keepHands(); m.quit(); m.sound('ok');
}

export function awaitInput(m: Digicam, s: Slot, device: Device) {
  m.quit(); m.listen = { slot: s.id, device }; m.sound('open');
  const take = new Capture(s, device, b => b === 'cancel' ? (m.quit(), m.sound('back')) : givenInput(m, s, b), () => m.sound('no'), Object.keys(m.hands.state().down));
  m.hands.grab = e => take.take(e);
  m.later('listen', 5000, () => m.quit());
}
