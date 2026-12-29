/** Find: what is near, galaxies, planets and what was visited, and whatever a word or a question leads to. It comes with the engine. */
import { heard, spawn } from '../core/spawn';
import type { Hit } from '../search/find';
import { spelled } from '../search/ask';
import { fitOf, grouped } from './sift';
import { worthSeeing } from './worth-seeing';
import { SearchClient, type Port } from '../search/worker';
import { VotesClient } from '../votes/client';
import type { Ask } from '../votes/service';
import type { GalaxyType } from '../votes/tools';
import { Pen } from './pen';
import type { Digicam } from './digicam';
import type { Engine } from './engine';
import { brackets, dotted, toDots } from './over';
import { type Frame, type Zone } from './paint';
import type { Tab } from './listed';
import type { NamedPlace } from './places-near';
import type { ProceduralGalaxyParams } from '../photometric/types';
import { type Form, type Picture, type Row, type Sign } from './rows';
import { realOf } from '../names/real';
import * as say from './say';
import { BLACK, FAINT, GREEN, GREY, WHITE, fit, ink, measure, type Dots } from './screen';
import { len } from './travel';

const M_PER_PC = 3.0856775814913673e16, WIDE = 42, HIGH = 15;
const capital = (t: string) => t[0]!.toUpperCase() + t.slice(1);
/** What each tab offers to look for: the words on the line, and the question they ask. */
const WORLDS = [['Ringed planets', 'ringed planet', 'giant'], ['Seas', 'ocean world', 'sea'], ['Ice', 'ice world', 'ice'], ['Lava', 'lava world', 'lava'], ['Rock', 'rock world', 'rock'], ['Gas giants', 'gas giant', 'giant'], ['Moons', 'moon', 'moon']] as const;
const GALAXIES = [['Barred', 'barred spiral'], ['Spiral', 'spiral'], ['Irregular', 'irregular'], ['Lens', 'lenticular'], ['Elliptical', 'elliptical'], ['Merging', 'merger']] as const;
/** What the volunteers of Galaxy Zoo called them. */
const ZOO = 'galaxy zoo', VOTED: readonly (readonly [string, GalaxyType, string])[] = [['Any', 'any', 'spiral'], ['Spiral', 'a spiral', 'spiral'], ['Barred', 'barred', 'barred spiral'], ['Many arms', 'many arms', 'many'], ['Tight arms', 'tight arms', 'tight'], ['Loose arms', 'loose arms', 'loose'], ['Edge-on', 'edge-on', 'edge'], ['Smooth', 'smooth', 'elliptical'], ['Ring', 'ring', 'ring'], ['Irregular', 'irregular', 'irregular'], ['Merging', 'merger', 'merger']];
const PLAIN: Form = { arms: 0, armStrength: 0, pitchDeg: 18, flocc: 0, bulge: .15, bulgeFlat: .8, bar: 0, barLen: 1, ring: 0, ringR: 1.2, dust: 0, tilt: 30 };
/** Numbers and written places are asked as they stand. */
const isName = (t: string) => /\d/.test(t);
/** What a kind looks like, where no single galaxy is meant. */
const FORMS: Record<string, Form> = { spiral: { ...PLAIN, arms: 2, armStrength: .9 }, 'barred spiral': { ...PLAIN, arms: 2, armStrength: .9, bar: .95 }, lenticular: { ...PLAIN, bulge: .42, tilt: 65 }, elliptical: { ...PLAIN, bulge: .95 }, irregular: { ...PLAIN, bulge: .02, flocc: 1 }, clumpy: { ...PLAIN, bulge: .02, flocc: 1 }, merger: { ...PLAIN, arms: 2, armStrength: .8, merging: true }, disc: { ...PLAIN, bulge: .2 }, compact: { ...PLAIN, bulge: .95 },
  many: { ...PLAIN, arms: 5, armStrength: .8 }, tight: { ...PLAIN, arms: 2, armStrength: .9, pitchDeg: 9 }, loose: { ...PLAIN, arms: 2, armStrength: .9, pitchDeg: 32 }, edge: { ...PLAIN, dust: .9, tilt: 90 }, ring: { ...PLAIN, ring: .9 } };
/** Kind of a scene by its form, as the catalogue would call it. */
const kindOf = (f: Form) => f.merging ? 'merger' : f.bulge > .8 ? 'elliptical' : f.flocc > .85 && f.bulge < .05 || !f.arms && f.bulge < .1 ? 'irregular' : f.arms && f.armStrength > .4 ? f.bar > .5 ? 'barred spiral' : 'spiral' : 'lenticular';
/** The form of a galaxy by its values. */
export function formFrom(p: ProceduralGalaxyParams, tilt: number, smooth = p.arms < .5 && p.bulge > .75): Form { return { arms: smooth ? 0 : p.arms, armStrength: p.armStrength, pitchDeg: p.pitchDeg, flocc: p.flocc, bulge: smooth ? .95 : p.bulge, bulgeFlat: p.bulgeFlat, bar: p.bar, barLen: p.barLen, ring: p.ring, ringR: p.ringR, dust: p.dust, tilt, merging: !!p.mergerActive }; }
/** What sets a thing apart from others of its kind, in few words. */
const differs = (h: Hit): string => h.kelvin !== undefined ? say.grouped(Math.round(h.kelvin / 100) * 100) + ' K' : [h.moons ? h.moons + (h.moons > 1 ? ' moons' : ' moon') : '', h.earths === undefined ? '' : (h.earths < 9.95 ? h.earths.toFixed(1) : String(Math.round(h.earths))) + (h.earths > .95 && h.earths < 1.05 ? ' Earth' : ' Earths')].filter(Boolean).join(', ');
/** Where all of a heading are as far, the heading says so once, and each line what sets it apart instead. */
export function farOnce(rows: readonly Row[]): Row[] {
  const out = [...rows];
  for (let i = 0; i < out.length; i++) {
    if (!out[i]!.head) continue; let j = i + 1; while (out[j] && !out[j]!.head) j++;
    const l = out.slice(i + 1, j), far = l[0]?.lead; if (l.length < 3 || !far || !l.every(r => r.differs !== undefined && r.lead === far)) continue;
    out[i] = { ...out[i]!, name: `${out[i]!.name}, ${far}` }; l.forEach((r, k) => { out[i + 1 + k] = { ...r, lead: r.differs || undefined }; });
  }
  return out;
}
export class SearchPage {
  /** Letters without a keyboard. */ get pen(): Pen { return this.penMade ??= new Pen(this.m); } private penMade?: Pen;
  client: SearchClient | null = null;
  /** Typed places that lay under the ground and were put onto it: where, the height that was asked for and the one that was given, m. */
  readonly lifted: { lat: number; lon: number; asked: number; given: number }[] = [];
  private seed = 0; private asked = ''; private hits: Hit[] = []; private note = ''; private page: unknown = null; private busy = false; private stars = 0;
  constructor(private readonly m: Digicam, private readonly port: (failed: () => void) => Port | null = failed => typeof Worker === 'undefined' ? null : spawn('search', () => new Worker(new URL('../search/worker.ts', import.meta.url), { type: 'module' }), failed) as unknown as Port) {}
  private failed = false;
  /** The worker did not start or broke: said in the list, with a way to start it again. */
  private broke() { const c = this.client; this.failed = true; this.client = null; c?.close(); this.m.sound('no'); this.m.touch(); }
  private again(): Row[] { return this.failed ? [{ id: 'search-retry', name: 'Search did not start', text: 'Retry', apart: true, does: 'Retry', run: () => { this.failed = false; this.page = null; this.m.sound('ok'); this.m.touch(); } }] : []; }
  /** A tab for finished things stands there as soon as it holds one. */
  get tabs(): string[] { const has = (t: Tab) => this.listed().some(x => x.tab === t); return ['Near', 'Galaxies', 'Planets', 'Nebulae', ...has('Life') ? ['Life'] : [], ...has('Places') ? ['Places'] : [], 'Visited']; }
  private listed() { const e = this.m.engine!; return e.list.filter(x => x.accepted || e.all); }
  /** The things of one tab, in the order of the list. */
  private things(tab: Tab): Row[] { const ids = new Set(this.listed().filter(x => x.tab === tab).map(x => 'scene-' + x.id)); return this.m.sceneRows().filter(r => ids.has(r.id)).map((r, i) => this.scene({ ...r, apart: !i })); }

  // ---------------------------------------------------------------- asking

  /** Tells the worker where one is, once each time the page opens. */
  private begin() {
    const e = this.m.engine!;
    if (this.page === this.m.page) {
      // The stars near by may come after the page has opened: then it is asked again.
      if (!this.stars && this.client) { const l = e.surroundings(); if (this.stars = l.stars.length) { this.client.move(l); this.asked = ''; } }
      return;
    }
    this.page = this.m.page; this.asked = ''; this.hits = []; this.note = ''; this.counted.clear(); this.counting = null;
    if (!this.failed && (!this.client || this.seed !== e.universe)) { this.client?.close(); const port = this.port(() => this.broke()); this.client = port && new SearchClient(port, this.seed = e.universe); }
    this.client?.scenes(e.scenes.map(s => ({ id: s.id, label: e.nameOf(s), seed: s.params.seed ?? 1 })));
    const l = e.surroundings(); this.stars = l.stars.length; this.client?.move(l);
  }
  private ask(text: string, most: number) {
    if (this.asked === text) return;
    this.asked = text; this.hits = []; this.note = ''; this.busy = false;
    if (!text || !this.client) { this.client?.stop(); return; }
    this.busy = true;
    heard((async () => {
      try { for await (const x of this.client!.ask(spelled(text) === text ? text : isName(text) ? text : spelled(text), { max: most })) { if (this.asked !== text) return; if ('note' in x) { if (!this.note || x.note !== 'Nothing found') this.note = x.note; } else { this.hits.push(x); const p = this.m.page; if (this.hits.length === 1 && p === this.page) { this.m.touch(); const l = this.m.rows(); if (p!.row >= 0 && (!l[p!.row] || l[p!.row]!.head)) p!.row = Math.max(0, l.findIndex(r => !r.head)); } } this.m.touch(); } }
      catch (e) { console.error(e); if (this.asked === text) { this.note = 'Search failed'; this.m.touch(); } }
      finally { if (this.asked === text) { this.busy = false; this.m.touch(); } }
    })(), 'The search could not go on');
  }

  // ---------------------------------------------------------------- lines

  private shut(sound = true) { this.m.closePage(); if (sound) this.m.sound('ok'); }
  private ball(t: { id: string; name: string; distance: number }): Row { const e = this.m.engine!; return { id: 'go-' + t.id, name: t.name, lead: e.name() === t.name ? 'Here' : say.length(t.distance), says: e.targets().find(x => x.id === t.id)?.kind, group: 'This system', sign: e.signOf(t.id), goal: t.id, run: () => this.m.goTo(t.id, t.name), does: 'Go' }; }
  private hit(h: Hit, i: number): Row {
    const e = this.m.engine!, w = h.where, star = w.star, id = 'hit-' + i;
    // The galaxies of the catalogue are of one kind or another; a star's worlds are of theirs.
    const sign: Sign = star ? /dwarf|star/.test(h.kind) ? { kind: 'star', heat: h.kind } : { kind: /moon/.test(h.kind) ? 'moon' : /gas|hot giant/.test(h.kind) ? 'giant' : /ice giant/.test(h.kind) ? 'neptune' : /ocean/.test(h.kind) ? 'sea' : /ice/.test(h.kind) ? 'ice' : /lava/.test(h.kind) ? 'lava' : /comet/.test(h.kind) ? 'comet' : 'rock', ...h.ringed ? { ring: true } : {} } : { kind: 'galaxy', form: FORMS[h.kind.replace(/ galaxy$/, '')] ?? FORMS.spiral! };
    return { id, name: h.name, lead: h.distance === null ? capital(h.kind) : h.distance === 0 && !star ? 'Here' : say.length(h.distance * M_PER_PC), sign, says: h.kind, ...star ? { differs: differs(h) } : {}, group: star ? 'Near other stars' : 'Galaxies', run: () => { this.shut(); if (!e.goWhere(w)) return this.m.tell('No way there', 'amber'); this.m.mode = e.mode; this.m.tell(h.name); }, does: 'Go' };
  }
  /** How many of a kind there are here, by the question that finds them: worlds among the stars at hand, galaxies as a share of those near by. */
  private counted = new Map<string, string>(); private counting: unknown = null;
  private count(list: readonly (readonly [string, string, string?])[], share: boolean) {
    const c = this.client, key = this.m.page && `${this.m.page.tab}`; if (!c || this.counting === key) return;
    this.counting = key; const page = this.m.page;
    heard(c.count(list.map(k => k[1])).then(n => { if (this.m.page !== page) return; if (!n) { if (this.counting === key) this.counting = null; return; } list.forEach((k, i) => this.counted.set(k[1], share ? `${Math.round(100 * n.counts[i]! / n.of)} %` : say.grouped(n.counts[i]!))); this.m.touch(); }), 'The counting could not go on');
  }
  private kinds(list: readonly (readonly [string, string, string?])[]): Row[] { return list.map(([name, q, world], i): Row => ({ id: 'kind-' + q, name, ...this.counted.has(q) ? { lead: this.counted.get(q)! } : {}, sign: world ? { kind: world as Sign['kind'], ring: q.startsWith('ringed') } : { kind: 'galaxy', form: FORMS[q]! }, apart: !i, run: () => { this.m.sound('ok'); this.m.typed(q); }, does: 'Find' })); }
  private formOf(id: string): Form | null {
    const s = this.m.engine!.scenes.find(x => 'scene-' + x.id === id); if (!s || ['lenses', 'stars_artefacts', 'layered'].includes(s.family)) return null;
    const p = s.params, smooth = /lliptical/.test(s.label) && !p.mergerActive; return formFrom(p, s.camera.inclDeg, smooth);
  }
  /** A scene of the list: a galaxy with its own form, anything else with what it is before its name. */
  scene(r: Row): Row {
    const form = this.formOf(r.id); if (form) return { ...r, name: realOf(r.id.slice(6)) ?? r.name, text: undefined, group: 'Galaxies', sign: { kind: 'galaxy', form } };
    const t = r.text ?? '', of = `${r.id.slice(6)} ${r.name}`, land = (/^(Wood|Meadow|Wetland|Forest|Animals|Imagined)/.test(t) ? 'sea' : /^Cold/.test(t) ? 'ice' : /moon|crater/i.exec(of) ? 'moon' : /(^|[^a-z])(ice|frost|snow|glaci|europa)/i.exec(of) ? 'ice' : /lava|magma|volcan|(^|[^a-z])(fire|io)([^a-z]|$)/i.exec(of) ? 'lava' : /wet|water|(^|[^a-z])seas?([^a-z]|$)|ocean|coast|river|shore|lake|reef|delta|fjord/i.exec(of) ? 'sea' : /giant( |$)(?!impact)/i.exec(of) ? 'giant' : 'rock') as Sign['kind'];
    return { ...r, lead: r.name.startsWith(t) ? undefined : t, text: undefined, group: 'Places', sign: /lack hole|ypothetical hole|Other space-time|Falling in/.test(t) ? { kind: 'hole' } : /^Nebula/.test(t) ? { kind: 'nebula' } : /^Star system/.test(t) && r.id !== 'scene-two-suns' ? { kind: land, ring: land === 'giant' } : /system|^(Star|Young star|Debris)|Seed|Jets|Detector|light(,|$)|^Hypothetical/.test(t) ? { kind: 'star' } : /^(Lens|Scene|Merger|Galaxy|Peculiar)/.test(t) ? { kind: 'galaxy', form: FORMS[/^Lens/.test(t) ? 'elliptical' : 'spiral']! } : { kind: land } };
  }
  private nebulae(): Row[] { const m = this.m, e = m.engine!; return e.nebulae().map((s): Row => ({ id: s.id, name: s.name, lead: say.length(s.distance), sign: { kind: 'nebula', heat: s.kind }, says: s.kind, group: 'Nebulae', run: () => { this.shut(); m.mode = 'fly'; e.goSight(s); m.tell(s.name); }, does: 'Go' })); }
  readonly votes = new VotesClient(); private zooNow: { id: string; share: number } | null = null;
  /** A galaxy of Galaxy Zoo. The first one waits for the catalogue, with its share in the line; whoever leaves the page meanwhile is not taken there. */
  private zoo(id: string, name: string, form: string, ask: () => Ask): Row {
    const m = this.m, now = this.zooNow?.id === id ? this.zooNow : null;
    return { id, name, sign: { kind: 'galaxy', form: FORMS[form]! }, ...now ? { lead: `${Math.round(100 * now.share)} %` } : {}, does: 'Go', run: () => {
      if (now) return;
      const page = m.page, mine = this.zooNow = { id, share: 0 }, here = () => this.zooNow === mine && m.page === page; m.sound('ok'); m.touch();
      this.votes.ask(ask(), share => { mine.share = share; if (here()) m.touch(); }).then(g => {
        const go = here(); if (this.zooNow === mine) this.zooNow = null; if (!go) return;
        if (!g) { m.sound('no'); m.tell('Not in Galaxy Zoo', 'amber'); m.touch(); return; }
        this.shut(false); m.engine!.voted(g); m.mode = m.engine!.mode; m.tell(m.engine!.name());
      }, (e: unknown) => { console.error(e); const go = here(); if (this.zooNow === mine) this.zooNow = null; if (go) { m.sound('no'); m.tell('Galaxy Zoo did not load', 'amber'); } m.touch(); });
    } };
  }
  private zoos(): Row[] { return VOTED.map(([name, type, form]) => this.zoo('zoo-' + type, name, form, () => ({ do: 'random', type, draw: Math.random() }))); }
  /** A kept place without its picture: the kind of thing that is there. */
  private placeSign(p: Picture): Sign { const known = typeof p.system === 'string' ? this.m.sceneRows().find(r => r.id === 'scene-' + p.system) : undefined; return known ? this.scene(known).sign! : p.system ? { kind: 'star' } : { kind: 'galaxy', form: this.formOf('scene-' + (p.scene?.split('/')[0] ?? '')) ?? FORMS.spiral! }; }
  visited(p: Picture): Row { return { id: 'visited-' + p.id, name: p.name, lead: say.date(p.when, false), group: p.bookmark ? 'Places kept' : 'Visited', sign: p.small ? { kind: 'picture', image: p.small } : this.placeSign(p), run: () => this.m.openPicture(p), does: 'Go' }; }
  /** The things of the tab, while nothing is typed. */
  start(at: number): Row[] {
    this.begin();
    const e = this.m.engine!, near = e.targets(), tab = this.tabs[at];
    if (tab === 'Life' || tab === 'Places') { this.ask('', 0); return this.things(tab); }
    if (tab === 'Nebulae') { this.ask('', 0); return [...this.nebulae().slice(0, 40), ...this.things('Nebulae')]; }
    if (tab === 'Visited') { this.ask('', 0); return this.m.pictures.map(p => this.visited(p)); }
    if (tab === 'Galaxies') { this.ask('', 0); this.count(GALAXIES, true); return [...this.kinds(GALAXIES), { id: 'kind-' + ZOO, name: 'Galaxy Zoo', lead: say.grouped(239695), sign: { kind: 'galaxy', form: FORMS.ring! }, apart: true, run: () => { this.m.sound('ok'); this.m.typed(ZOO); }, does: 'Find' }, ...this.things('Galaxies')]; }
    if (tab === 'Planets') { this.ask('', 0); this.count(WORLDS, false); return [...near.filter(t => !t.sun).map(t => this.ball(t)), ...this.kinds(WORLDS), ...this.things('Planets')]; }
    if (near.length) { this.ask('', 0); return [...this.m.guide!.atlas ? [{ id: 'about-world', name: 'About this world', lead: 'Imagined', run: () => { this.m.sound('ok'); this.m.guide!.tell(); }, does: 'Read' }] : [], ...grouped([...near.map(t => this.ball(t)), ...this.places().slice(0, 6), ...this.before()])]; }
    this.ask('nearest star', 12); return [...grouped([...this.hits.map((h, i) => this.hit(h, i)), ...this.before()]), ...this.again()];
  }
  /** What one saw last, and what is worth seeing from here. */
  private before(): Row[] { const m = this.m, e = m.engine!; return [...m.pictures.slice(0, 2).map(p => this.visited(p)), ...worthSeeing(e.surroundings(), e.universe).map((w): Row => ({ id: 'worth-' + w.ask, name: w.name, sign: w.sign, group: 'Worth seeing', run: () => { m.sound('ok'); m.typed(w.ask); }, does: 'Find' }))]; }
  /** Turns to what is lit and stays where one is. False where it has no place in the sky from here. */
  lookAt(): boolean {
    const m = this.m, e = m.engine!, r = m.rows()[m.page!.row], ok = !!r?.goal && e.turnToBall(r.goal, r.name); if (ok) { this.shut(); m.mode = 'fly'; m.tell(r.name); } else { m.sound('no'); m.tell('Too far to see from here'); } return ok;
  }
  /** What the catalogue and the stars at hand have for these words; of the system one is in, the things themselves. */
  found(text: string): Row[] {
    const kind = GALAXIES.find(g => g[1] === text)?.[1], of = kind ? this.things('Galaxies').filter(r => { const f = this.formOf(r.id), k = f && kindOf(f); return k === kind || kind === 'spiral' && k === 'barred spiral'; }).map(r => ({ ...r, apart: false })) : [];
    this.begin(); this.ask(text.length > 1 ? text : '', 24);
    const e = this.m.engine!, here = e.surroundings().star, near = new Map(e.targets().map(t => [t.id, t])), out = this.hits.map((h, i) => { const w = h.where, t = w.star && here && w.star.seed === here.seed ? near.get(w.body ?? '') : undefined; return t ? this.ball(t) : this.hit(h, i); });
    out.unshift(...of); out.push(...this.again());
    return this.note && !of.length && !/^Looked|^Among/.test(this.note) && this.note !== 'Nothing found' ? [...out, { id: 'note', name: this.note, head: true }] : out;
  }
  /** Where a name, a word or a place on the ground leads. */
  typed(q: string): Row[] {
    const m = this.m, e = m.engine!, text = q.trim().toLowerCase().replace(/^(?:go to|fly to|take me to) +/, '');
    if (!text) return this.start(m.page?.tab ?? 0);
    if (text === ZOO) { this.ask('', 0); return this.zoos(); }
    const near = this.near();
    const out: Row[] = [], spot = /^(?:([^\d+-].*?)[ ,]+)?([+-]?\d+(?:\.\d+)?)\s*°?\s*([ns])?[ ,]+([+-]?\d+(?:\.\d+)?)\s*°?\s*([ew])?(?:[ ,]+([+-]?\d+(?:\.\d+)?)\s*(k?m)?)?$/.exec(text);
    if (spot && e.system) {
      const lat = Number(spot[2]) * (spot[3] === 's' ? -1 : 1), lon = Number(spot[4]) * (spot[5] === 'w' ? -1 : 1), world = e.netAt(lat, lon)?.name, given = spot[6] === undefined ? null : Number(spot[6]) * (spot[7] === 'km' ? 1000 : 1);
      // The height counts from the world's zero, as Look says it. What lies under the ground is lifted onto it.
      const ground = e.groundAt(lat, lon), least = (ground ?? 0) + 1.7, lifted = given !== null && ground !== null && given < least, up = lifted || given === null ? 1.7 : Math.max(1.7, given - (ground ?? 0));
      if (lifted && !this.lifted.some(x => x.lat === lat && x.lon === lon && x.asked === given)) { this.lifted.push({ lat, lon, asked: given, given: least }); console.info(`Lifted ${lat} ${lon} from ${given} m to ${least.toFixed(1)} m`); }
      if (Math.abs(lat) <= 90 && Math.abs(lon) <= 360 && (!spot[1] || world?.toLowerCase().startsWith(spot[1]))) out.push({ id: 'spot', name: `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? 'S' : 'N'} ${Math.abs(lon).toFixed(2)}° ${lon < 0 ? 'W' : 'E'}`, ...lifted ? { was: { text: say.altitude(given).replace(/ \S+$/, '') }, text: say.altitude(least) } : given !== null || ground !== null ? { text: say.altitude(given ?? least) } : {}, lead: world, spot: [lat, lon], run: () => { m.page = null; m.sound('ok'); e.land(lat, lon, up); }, does: 'Go' });
    }
    const sky = e.hasSky && /^(\d{1,2})\s*h\s*(?:(\d{1,2})\s*m?\s*)?(?:(\d{1,2}(?:\.\d+)?)\s*s?\s*)?[ ,]*([+-]?\d{1,2}(?:\.\d+)?)\s*[°d]?\s*(?:(\d{1,2})\s*['′m]?)?$/.exec(text);
    if (sky && Number(sky[1]) < 24 && Math.abs(Number(sky[4])) <= 90 && Number(sky[2] ?? 0) < 60 && Number(sky[5] ?? 0) < 60) {
      const south = sky[4]!.startsWith('-'), dec = (Math.abs(Number(sky[4])) + Number(sky[5] ?? 0) / 60) * (south ? -1 : 1), ra = 15 * (Number(sky[1]) + Number(sky[2] ?? 0) / 60 + Number(sky[3] ?? 0) / 3600), name = `${sky[1]}h ${sky[2] ?? 0}m ${south ? '-' : '+'}${sky[4]!.replace(/^[+-]/, '')}° ${sky[5] ?? 0}′`;
      out.push({ id: 'sky', name, lead: 'Sky', sign: { kind: 'star' }, run: () => { m.page = null; m.sound('ok'); e.turnTo(ra, dec, name); }, does: 'Turn' });
    }
    // An object of the Sloan survey by its number, or by its place in the sky in degrees.
    if (/^\d{15,20}$/.test(text) || spot && !e.system && !spot[1] && !spot[3] && !spot[5] && spot[6] === undefined) out.push(this.zoo('zoo-' + text, 'Galaxy Zoo ' + text, 'spiral', () => ({ do: 'find', text })));
    const when = Date.parse(q.trim() + ' UTC');
    if (e.system && /\d{4}/.test(text) && Number.isFinite(when)) out.push({ id: 'date', name: say.date(when), text: 'Time', run: () => { m.page = null; m.sound('ok'); m.dates?.leave(); e.toDate(when); }, does: 'Go' });
    const seed = /^(?:seed |galaxy )?(\d{1,6})$/.exec(text);
    if (seed && Number(seed[1]) > 0) out.push({ id: 'seed-found', name: 'Galaxy ' + Number(seed[1]), lead: 'Seed', sign: { kind: 'galaxy', form: this.formOf('scene-' + e.session.activeScenario.id) ?? FORMS.spiral! }, run: () => { m.page = null; m.sound('ok'); e.setSeed(Number(seed[1])); }, does: 'Make' });
    const score = (r: string) => r ? fitOf(r, text) : 9;
    const here = e.surroundings().star?.seed, mine = e.own.list().filter(o => o.where.star.seed !== here).map((o, i): Row => ({ id: 'own-' + i, name: o.name, lead: 'Your name', group: 'Places kept', sign: { kind: o.where.body.includes('-') ? 'moon' : /\d/.test(o.where.body) ? 'rock' : 'star' }, run: () => { this.shut(); if (!e.goWhere(o.where)) return m.tell('No way there', 'amber'); m.mode = e.mode; m.tell(o.name); }, does: 'Go' }));
    const pool: Row[] = [...near, ...this.places(), ...mine, ...text.length > 2 ? this.nebulae() : [], ...(e.system ? [] : [{ id: 'go-world', name: 'World', lead: 'Star system', sign: { kind: 'sea' } as const, run: () => m.goTo('world', 'World'), does: 'Go' }]),
      ...m.sceneRows().map(r => this.scene({ ...r, apart: false })), ...m.pictures.map(x => this.visited(x))];
    const seen = new Set(out.map(r => r.id)), fits = pool.map(r => ({ r, s: Math.min(score(r.name), score(r.says ?? '') + 3) })).filter(x => x.s < 9).sort((a, b) => a.s - b.s).map(x => x.r);
    for (const r of [...fits, ...this.found(text)]) if (!seen.has(r.id) && out.length < 60) { seen.add(r.id); out.push(r); }
    const lines = farOnce(grouped(out)); if (lines.some(r => !r.head)) return lines;
    // Nothing: said once the search has ended, with what is nearest.
    if (this.busy) return [...lines, { id: 'searching', name: 'Searching', head: true }];
    return [...lines, ...lines.length ? [] : [{ id: 'nothing', name: 'Nothing like that', head: true } as Row], ...grouped(near.slice(0, 3).map(r => ({ ...r, group: 'Nearest' })))];
    return out;
  }
  /** The named places of the world one is at. */
  private places(): Row[] {
    const m = this.m, e = m.engine!, size = (p: NamedPlace) => p.kind === 'river' ? '' : p.kind === 'peak' ? say.altitude(p.size * 1000) : say.length(p.size * 1000);
    return e.landmarks().map((p, i): Row => ({ id: 'mark-' + i, name: p.name, lead: say.length(e.farTo(p.lat, p.lon, p.kind === 'peak' ? p.size * 1000 : 0)), ...size(p) ? { size: size(p) } : {}, says: [p.kind, size(p)].filter(Boolean).join(', '), group: 'On this world', spot: [p.lat, p.lon], run: () => { this.shut(); m.mode = 'fly'; m.sound('ok'); e.land(p.lat, p.lon, Math.min(60000, Math.max(1500, p.kind === 'peak' || p.kind === 'river' ? 3000 : p.size * 120))); m.tell([p.name, size(p)].filter(Boolean).join(', ')); }, does: 'Go' }));
  }
  /** Of the things at hand. */
  near(): Row[] { return this.m.engine!.targets().map(t => this.ball(t)); }

  // ---------------------------------------------------------------- drawing

  /** Distance, name, small picture. A place on the ground has its height at the end instead. */
  line(d: Dots, r: Row, i: number, y: number, left: number, f: Frame, z: Zone[]) {
    const m = this.m, on = m.page!.row === i, was = r.was ? measure(r.was.text) + 14 : 0, tail = r.sign ? WIDE : r.text ? measure(r.text) + was : 0, X = f.right - tail;
    if (r.sign) { d.rect(X, y - 4, WIDE, HIGH, BLACK); draw(d, r.image ? { ...r.sign, image: r.image() } : r.sign, X, y - 4); d.frame(X, y - 4, WIDE, HIGH, on ? GREEN : FAINT); } else if (r.text) { if (r.was) { d.text(r.was.text, X, y, GREY); d.icon('tri-right', X + was - 9, y + 1, GREY); } d.text(r.text, X + was, y, r.was ? GREEN : WHITE); }
    // The name comes whole; the kind and then the distance give way to it.
    const end = tail ? X - 6 : f.right, spare = end - left - measure(r.name) - 8, both = r.sign && r.says && r.lead && r.lead !== r.says && !r.spot ? r.lead === 'Here' ? `${capital(r.says)}, here` : `${capital(r.says)}, ${f.narrow ? r.lead.replace('million light years', 'Mly').replace('light years', 'ly') : r.lead}` : '', lead = both && measure(both) <= spare ? both : measure(r.lead ?? '') <= Math.max(spare, 40) ? r.lead ?? '' : '', name = fit(r.name, end - left - (lead ? measure(lead) + 8 : 0)), w = measure(name), x = end - w;
    if (on) { d.rect(x - 3, y - 2, w + 6, 12, WHITE); d.text(name, x, y, BLACK); } else d.text(name, x, y, r.lit ? GREEN : WHITE);
    const from = lead ? d.textEnd(lead, x - 7, y, on ? WHITE : GREY) : x;
    z.push({ id: 'row-' + r.id, label: [r.name, lead || r.text, r.says].filter(Boolean).join(', '), x: from - 3, y: y - 5, w: f.right - from + 6, h: 17, on: r.lit, act: () => { m.choose(i); m.press('set'); } });
  }
  /** What is lit in the list, where it stands in the scene; an arrow at the edge where it is out of the picture. */
  mark(d: Dots, e: Engine, f: Frame) {
    const r = this.m.rows()[this.m.page!.row]; if (!r) return;
    if (r.spot) {
      const [lat, lon] = r.spot, net = e.netAt(lat, lon); if (!net) return;
      // Not through the list, the pad and the bottom line.
      const wide = 190, foot = f.top + 34 + 18 * Math.min(this.m.rows().length, Math.floor((f.bottom - f.top - 34) / 18)), clear = (x: number, y: number) => !(x > f.right - wide && y > f.top - 26 && y < foot) && !(x > f.cx - 74 && y > f.cy - 64) && y < f.H - 42;
      for (const l of net.lines) dotted(d, l.map(p => { const s = net.sees(p) ? e.project(p) : null; return s && toDots(d, e, s); }), WHITE, 4, clear);
      const s = net.sees(net.at) ? e.project(net.at) : null; if (s) { const [x, y] = toDots(d, e, s); brackets(d, x, y, 7, 7, 3); }
      return;
    }
    const b = r.goal && e.sphere(r.goal); if (!b) return;
    const s = e.project(b.position), p = s && toDots(d, e, s);
    if (p && p[0] >= 0 && p[1] >= 0 && p[0] < d.w && p[1] < d.h) { const h = Math.max(9, e.size(r.goal!) * d.h + 5); if (h < d.h * .48) brackets(d, p[0], p[1], h, h * .85, Math.min(7, h * .5)); return; }
    // Towards it, from the middle to the edge of the picture; never under the list or the wheel.
    const way = e.towards(b.position), k = len([way[0], way[1], 0]) || 1, ux = way[0] / k, uy = way[1] / k, t = Math.min((d.w / 2 - 14) / Math.max(1e-6, Math.abs(ux)), (d.h / 2 - 14) / Math.max(1e-6, Math.abs(uy)));
    const x = Math.round(d.w / 2 + ux * t), y = Math.round(Math.min(x > f.cx - 230 ? f.cy - 72 : d.h, d.h / 2 + uy * t));
    // It points straight out of the side that it stands at; where on that side says the rest.
    const flat = Math.abs(ux) * (d.h / 2 - 14) >= Math.abs(uy) * (d.w / 2 - 14), s1 = Math.sign(flat ? ux : uy) || 1;
    for (let a = 0; a <= 9; a++) for (let c = -Math.round((9 - a) * .75); c <= Math.round((9 - a) * .75); c++) { const o = s1 * (a - 4); d.dot(flat ? x + o : x + c, flat ? y + c : y + o, GREEN); }
    const w = measure(r.name); if (ux > 0) d.text(r.name, x - 12 - w, y - 4, GREEN); else d.text(r.name, x + 12, y - 4, GREEN);
  }
}

// ---------------------------------------------------------------- the small pictures

const dust = (i: number, j: number) => { const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5; return n - Math.floor(n); };
const grey = (v: number, c: readonly [number, number, number]) => ink('#' + c.map(x => Math.round(Math.min(1, Math.max(0, x * v)) * 255).toString(16).padStart(2, '0')).join(''));
const SKIN: Record<string, readonly [number, number, number]> = { rock: [.68, .56, .46], cloud: [.95, .85, .62], sea: [.36, .6, .92], ice: [.86, .93, 1], neptune: [.45, .68, .95], giant: [.95, .8, .58], soot: [.38, .34, .32], lava: [.95, .4, .16], moon: [.74, .74, .72], comet: [.8, .92, 1], hole: [1, .62, .28] };
const HEAT: Record<string, readonly [number, number, number]> = { 'red dwarf': [1, .55, .32], 'giant star': [1, .62, .36], 'white star': [.92, .95, 1], 'blue star': [.68, .8, 1] };
/** A sign of the kind of thing, in 42 by 15 dots: a ball in the light of its sun, a star, a galaxy, or the picture that was taken. */
export function draw(d: Dots, s: Sign, x: number, y: number) {
  if (s.kind === 'hole') { for (let j = 1; j < HIGH - 1; j++) for (let i = 1; i < WIDE - 1; i++) { const u = i - 20.5, v = j - 7, r = Math.hypot(u, v), o = Math.hypot(u / 16, v / 1.8); if (r >= 3.4 && r < 4.6 || o < 1 && (r >= 3.4 || v > .4)) d.dot(x + i, y + j, grey(r < 4.6 ? 1 : 1.2 - o, SKIN.hole!)); } return; }
  if (s.kind === 'picture') { if (s.image) d.insets.push({ image: s.image, x: x + 1, y: y + 1, w: WIDE - 2, h: HIGH - 2 }); return; }
  const cx = 20.5, cy = 7, put = (i: number, j: number, v: number, c: readonly [number, number, number]) => { if (v > .06) d.dot(x + i, y + j, grey(v, c)); };
  if (s.form) { galaxy(d, s.form, x, y); return; }
  const star = s.kind === 'star', skin = star ? HEAT[s.heat ?? ''] ?? [1, .93, .78] : SKIN[s.kind] ?? SKIN.rock!, sun = s.sun ?? [-.6, -.35, .7];
  for (let j = 1; j < HIGH - 1; j++) for (let i = 1; i < WIDE - 1; i++) {
    const u = i - cx, v = j - cy, r = Math.hypot(u, v);
    if (s.kind === 'nebula') { const h = s.heat === 'planetary nebula' ? [.45, .95, .85] as const : s.heat === 'glowing nebula' ? [1, .5, .6] as const : [.95, .55, .4] as const, w = s.heat === 'glowing nebula' ? Math.exp(-((r / 6) ** 2)) : Math.exp(-(((r - 4.4) / 1.2) ** 2)) + .25 * Math.exp(-r / 3); put(i, j, w * (.5 + .7 * dust(i, j)), h); continue; }
    if (star) { put(i, j, r < 3 ? 1 : 2 / (r * r) + (Math.min(Math.abs(u), Math.abs(v)) < .6 && r < 6.5 ? .4 : 0), skin); continue; }
    const R = s.kind === 'moon' ? 4 : s.ring ? 4.6 : 5.5, z = R * R - r * r;
    if (s.ring) { const e = Math.hypot(u, v * 3.2 + u * .35); if (e > 6.5 && e < 12 && (z < 0 || v * 3.2 + u * .35 > 0)) { put(i, j, .8, [.95, .86, .7]); continue; } }
    if (z >= 0) { const l = Math.max(0, (u * sun[0]! + v * sun[1]! + Math.sqrt(z) * sun[2]!) / R); put(i, j, Math.max(.12, l) * (s.kind === 'giant' ? .85 + .15 * Math.cos(v * 2) : .9 + .2 * dust(i, j)), skin); }
    else if (s.kind === 'comet' && u > 0) put(i, j, Math.exp(-Math.abs(v) - u / 5), skin);
  }
}
/** A galaxy by its own numbers. The box is wider than high, so a disc is seen from the side at least a little; its tilt says how much. */
function galaxy(d: Dots, g: Form, x: number, y: number) {
  const seen = Math.min(.5, Math.max(.13, Math.cos(g.tilt * Math.PI / 180))), tan = Math.tan(Math.max(6, g.pitchDeg) * Math.PI / 180);
  /** Light at a dot, and how much of it is the warm light of old stars. */
  const light = (u: number, v: number, i: number, j: number): [number, number] => {
    if (g.bulge > .8) { const flat = g.bulgeFlat < .5 ? .3 : g.bulgeFlat, a = Math.hypot(u, v / flat) / (g.bulgeFlat < .5 ? 15 : 7.5); return [1.25 * Math.exp(-2.6 * a ** .8), 1]; }
    const X = u / 9.5, Y = v / 9.5 / seen, R = Math.hypot(X, Y), t = Math.atan2(Y, X), core = g.bulge * 6 * Math.exp(-Math.hypot(u, v / Math.max(seen, g.bulgeFlat * .8)) / (1 + 4 * g.bulge));
    const arm = g.arms ? (.5 + .5 * Math.cos(g.arms * (Math.log(Math.max(R, .05)) / tan - t))) ** 1.6 : 0, s = g.arms ? g.armStrength : 0, bar = g.bar > .35 ? g.bar * Math.exp(-((v / 1.1) ** 2)) * (Math.abs(X) < g.barLen * .8 ? 1 : 0) : 0;
    let disc = Math.exp(-R / .75) * (1 - s + 2.1 * s * arm) * (g.bar > .35 && R < g.barLen * .75 ? .45 : 1) * (g.ring > .3 && R < g.ringR ? 1 - .75 * g.ring : 1); disc *= 1 - g.flocc * .8 + g.flocc * 1.6 * dust(i, j);
    const ring = g.ring > .3 ? g.ring * .8 * Math.exp(-(((R - g.ringR) / .16) ** 2)) : 0, lane = seen < .3 && g.dust > .7 && Math.abs(v - .5) < .6 && Math.abs(u) < 14 ? .3 : 1, all = (core + disc + ring + bar) * lane;
    return [all * (R > 2 ? Math.max(0, 1 - (R - 2) * 3) : 1), Math.min(1, (core + bar) / Math.max(all, .01))];
  };
  for (let j = 1; j < HIGH - 1; j++) for (let i = 1; i < WIDE - 1; i++) {
    const u = i - 20.5, v = j - 7;
    let l: number, warm: number;
    if (g.merging) {
      const a = light((u + 7) * 1.7, (v - 1.5) * 1.5, i, j), b = light((7 - u) * 1.7, (1.5 + v) * 1.5, i, j), tail = (a: number, b: number) => a > -2 && a < 17 ? .35 * Math.exp(-(((b + 5.5 - (a + 2) ** 2 / 55) / .9) ** 2)) : 0;
      l = a[0] + b[0] + tail(u, v) + tail(-u, -v); warm = (a[0] * a[1] + b[0] * b[1]) / Math.max(l, .01);
    } else [l, warm] = light(u, v, i, j);
    if (l > .07) d.dot(x + i, y + j, grey(Math.min(1.1, l), [.74 + .26 * warm, .85 + .05 * warm, 1 - .26 * warm]));
  }
}
