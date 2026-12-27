/** Find: what is near, galaxies, planets and what was visited, and whatever a word or a question leads to. It comes with the engine. */
import { sameStar } from '../names/where';
import { draw, HIGH, WIDE } from './signs';
import { FindChips } from './find-chips';
import { drawFindMark, mark, markBody, markWhere, picturePick } from './map-find';
import { drawPortrait } from './map-icons';
import { scenePoint } from './map-targets';
import { heard, spawn } from '../core/spawn';
import { hitSign } from './hit-sign';
import type { Hit } from '../search/find';
import { spelled } from '../search/ask';
import { fitOf, grouped } from './sift';
import { worthSeeing } from './worth-seeing';
import { differs, findLines } from './find-lines';
export { farOnce } from './find-lines';
import { SearchClient, type Port } from '../search/worker';
import { VotesClient } from '../makers/votes/client';
import type { Ask } from '../makers/votes/service';
import type { GalaxyType } from '../makers/votes/tools';
import { Pen } from './pen';
import type { Digicam } from './digicam';
import type { PageEngine as Engine } from './page-engine';
import { type Frame, type Zone } from './paint';
import type { Tab } from './listed';
import type { NamedPlace } from './places-near';
import type { ProceduralGalaxyParams } from '../makers/galaxy/types';
import { type Form, type Picture, type Row, type Sign } from './rows';
import { realOf } from '../names/real';
import * as say from './say';
import { BLACK, FAINT, GREEN, GREY, WHITE, fit, measure, type Dots } from './screen';

const M_PER_PC = 3.0856775814913673e16;
const capital = (t: string) => t[0]!.toUpperCase() + t.slice(1);
/** What each tab offers to look for: the words on the line, and the question they ask. */
const WORLDS = [['Ringed planets', 'ringed planet', 'giant'], ['Seas', 'ocean world', 'sea'], ['Ice', 'ice world', 'ice'], ['Lava', 'lava world', 'lava'], ['Rock', 'rock world', 'rock'], ['Gas giants', 'gas giant', 'giant'], ['Moons', 'moon', 'moon']] as const;
const GALAXIES = [['Barred', 'barred spiral'], ['Spiral', 'spiral'], ['Irregular', 'irregular'], ['Lens', 'lenticular'], ['Elliptical', 'elliptical'], ['Merging', 'merger']] as const;
/** What the volunteers of Galaxy Zoo called them. */
const ZOO = 'galaxy zoo', VOTED: readonly (readonly [string, GalaxyType, string])[] = [['Any', 'any', 'spiral'], ['Spiral', 'a spiral', 'spiral'], ['Barred', 'barred', 'barred spiral'], ['Many arms', 'many arms', 'many'], ['Tight arms', 'tight arms', 'tight'], ['Loose arms', 'loose arms', 'loose'], ['Edge-on', 'edge-on', 'edge'], ['Smooth', 'smooth', 'elliptical'], ['Ring', 'ring', 'ring'], ['Irregular', 'irregular', 'irregular'], ['Merging', 'merger', 'merger']];
const PLAIN: Form = { arms: 0, armStrength: 0, pitchDeg: 18, flocc: 0, bulge: .15, bulgeFlat: .8, bar: 0, barLen: 1, ring: 0, ringR: 1.2, dust: 0, tilt: 30 };
const isName = (t: string) => /\d/.test(t);
/** What a kind looks like, where no single galaxy is meant. */
const FORMS: Record<string, Form> = { spiral: { ...PLAIN, arms: 2, armStrength: .9 }, 'barred spiral': { ...PLAIN, arms: 2, armStrength: .9, bar: .95 }, lenticular: { ...PLAIN, bulge: .42, tilt: 65 }, elliptical: { ...PLAIN, bulge: .95 }, irregular: { ...PLAIN, bulge: .02, flocc: 1 }, clumpy: { ...PLAIN, bulge: .02, flocc: 1 }, merger: { ...PLAIN, arms: 2, armStrength: .8, merging: true }, disc: { ...PLAIN, bulge: .2 }, compact: { ...PLAIN, bulge: .95 },
  many: { ...PLAIN, arms: 5, armStrength: .8 }, tight: { ...PLAIN, arms: 2, armStrength: .9, pitchDeg: 9 }, loose: { ...PLAIN, arms: 2, armStrength: .9, pitchDeg: 32 }, edge: { ...PLAIN, dust: .9, tilt: 90 }, ring: { ...PLAIN, ring: .9 } };
/** Kind of a scene by its form, as the catalogue would call it. */
const kindOf = (f: Form) => f.merging ? 'merger' : f.bulge > .8 ? 'elliptical' : f.flocc > .85 && f.bulge < .05 || !f.arms && f.bulge < .1 ? 'irregular' : f.arms && f.armStrength > .4 ? f.bar > .5 ? 'barred spiral' : 'spiral' : 'lenticular';
/** The form of a galaxy by its values. */
export function formFrom(p: ProceduralGalaxyParams, tilt: number, smooth = p.arms < .5 && p.bulge > .75): Form { return { arms: smooth ? 0 : p.arms, armStrength: p.armStrength, pitchDeg: p.pitchDeg, flocc: p.flocc, bulge: smooth ? .95 : p.bulge, bulgeFlat: p.bulgeFlat, bar: p.bar, barLen: p.barLen, ring: p.ring, ringR: p.ringR, dust: p.dust, tilt, merging: !!p.mergerActive }; }
export class SearchPage {
  /** Letters without a keyboard. */ get pen(): Pen { return this.penMade ??= new Pen(this.m); } private penMade?: Pen;
  client: SearchClient | null = null;
  /** Typed places that lay under the ground and were put onto it: where, the height that was asked for and the one that was given, m. */
  readonly lifted: { lat: number; lon: number; asked: number; given: number }[] = [];
  readonly chips: FindChips;
  private countPending = false;
  private seed = 0; private asked = ''; private hits: Hit[] = []; private note = ''; private page: unknown = null; private busy = false; private stars = 0;
  constructor(private readonly m: Digicam, private readonly port: (failed: () => void) => Port | null = failed => typeof Worker === 'undefined' ? null : spawn('search', () => new Worker(new URL('../search/worker.ts', import.meta.url), { type: 'module' }), failed) as unknown as Port) { this.chips = new FindChips(m, () => this.client, () => this.countPending); }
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
      if (!this.stars && this.client) { const l = e.surroundings(); if (this.stars = l.stars.length) { this.look(l); this.asked = ''; this.chips.moved(); } }
      return;
    }
    this.page = this.m.page; this.asked = ''; this.hits = []; this.note = ''; this.counted.clear(); this.counting = null; this.countPending = false; this.chips.reset();
    if (!this.failed && (!this.client || this.seed !== e.universe)) { this.client?.close(); const port = this.port(() => this.broke()); this.client = port && new SearchClient(port, this.seed = e.universe); }
    this.client?.scenes(e.scenes.map(s => ({ id: s.id, label: e.nameOf(s), seed: s.params.seed ?? 1 })));
    const l = e.surroundings(); this.stars = l.stars.length; this.look(l);
  }
  private look(l: ReturnType<Engine['surroundings']>) { this.client?.move({ ...l, sights: this.m.engine!.nebulae() }); }
  private ask(text: string, most: number) {
    if (this.asked === text) return;
    this.asked = text; this.hits = []; this.note = ''; this.busy = false;
    if (!text || !this.client) { this.client?.stop(); return; }
    this.busy = true;
    heard((async () => {
      try { for await (const x of this.client!.ask(spelled(text) === text ? text : isName(text) ? text : spelled(text), { max: most })) { if (this.asked !== text) return; if ('note' in x) { if (!this.note || x.note !== 'Nothing found') this.note = x.note; } else { this.hits.push(x); const p = this.m.page; if (this.hits.length === 1 && p === this.page) { this.m.touch(); const l = this.m.rows(); if (p!.row >= 0 && (!l[p!.row] || l[p!.row]!.head)) p!.row = Math.max(0, l.findIndex(r => !r.head)); } } this.m.touch(); } }
      catch (e) { console.error(e); if (this.asked === text) { this.note = 'Search failed'; this.m.console.error('Search failed'); this.m.touch(); } }
      finally { if (this.asked === text) { this.busy = false; this.m.touch(); } }
    })(), 'The search could not go on');
  }

  // ---------------------------------------------------------------- lines

  private shut(sound = true) { this.m.engine!.inspection.forgetPreview(); this.m.closePage(); if (sound) this.m.sound('ok'); }
  private ball(t: { id: string; name: string; distance: number }): Row { const e = this.m.engine!; return { id: 'go-' + t.id, name: t.name, lead: e.name() === t.name ? 'Here' : say.length(t.distance), says: e.targets().find(x => x.id === t.id)?.kind, group: 'This system', sign: e.signOf(t.id), goal: t.id, run: () => markBody(this.m, t.id, t.name), does: 'Mark' }; }
  private hit(h: Hit, i: number): Row {
    const w = h.where, id = 'hit-' + i;
    // The galaxies of the catalogue are of one kind or another; a star's worlds are of theirs.
    return { id, where: w, name: h.name, lead: h.distance === null ? capital(h.kind) : h.distance === 0 && !w.star ? 'Here' : say.length(h.distance * M_PER_PC), sign: hitSign(h.kind, !!w.star, FORMS, h.ringed), says: h.kind, ...w.star ? { differs: differs(h) } : {}, group: w.star ? 'Near other stars' : 'Galaxies', run: () => markWhere(this.m, w, h.name, h.kind), does: 'Mark' };
  }
  /** How many of a kind there are here, by the question that finds them: worlds among the stars at hand, galaxies as a share of those near by. */
  private counted = new Map<string, string>(); private counting: unknown = null;
  private count(list: readonly (readonly [string, string, string?])[], share: boolean) {
    const c = this.client, key = this.m.page && `${this.m.page.tab}`; if (!c || this.counting === key) return;
    this.counting = key; this.countPending = true; const page = this.m.page;
    heard(c.count(list.map(k => k[1])).then(n => { if (this.m.page !== page) return; this.countPending = false; if (!n) { if (this.counting === key) this.counting = null; return; } list.forEach((k, i) => this.counted.set(k[1], share ? `${Math.round(100 * n.counts[i]! / n.of)} %` : say.grouped(n.counts[i]!))); this.m.touch(); }), 'The counting could not go on');
  }
  private kinds(list: readonly (readonly [string, string, string?])[]): Row[] { return list.map(([name, q, world], i): Row => ({ id: 'kind-' + q, name, ...this.counted.has(q) ? { lead: this.counted.get(q)! } : {}, sign: world ? { kind: world as Sign['kind'], ring: q.startsWith('ringed') } : { kind: 'galaxy', form: FORMS[q]! }, apart: !i, run: () => { this.m.sound('ok'); this.m.typed(q); }, does: 'Find' })); }
  private formOf(id: string): Form | null {
    const s = this.m.engine!.scenes.find(x => 'scene-' + x.id === id); if (!s || ['lenses', 'stars_artefacts', 'layered'].includes(s.family)) return null;
    const p = s.params, smooth = /lliptical/.test(s.label) && !p.mergerActive; return formFrom(p, s.camera.inclDeg, smooth);
  }
  /** A scene of the list: a galaxy with its own form, anything else with what it is before its name. */
  scene(r: Row): Row {
    const visit = r.run;
    if (visit) r = { ...r, run: () => mark(this.m, { key: r.id, name: r.name, distance: 0, what: r.text, visit }), does: 'Mark' };
    const form = this.formOf(r.id); if (form) return { ...r, name: realOf(r.id.slice(6)) ?? r.name, text: undefined, group: 'Galaxies', sign: { kind: 'galaxy', form } };
    const t = r.text ?? '', of = `${r.id.slice(6)} ${r.name}`, land = (/^(Wood|Meadow|Wetland|Forest|Animals|Imagined)/.test(t) ? 'sea' : /^Cold/.test(t) ? 'ice' : /moon|crater/i.exec(of) ? 'moon' : /(^|[^a-z])(ice|frost|snow|glaci|europa)/i.exec(of) ? 'ice' : /lava|magma|volcan|(^|[^a-z])(fire|io)([^a-z]|$)/i.exec(of) ? 'lava' : /wet|water|(^|[^a-z])seas?([^a-z]|$)|ocean|coast|river|shore|lake|reef|delta|fjord/i.exec(of) ? 'sea' : /giant( |$)(?!impact)/i.exec(of) ? 'giant' : 'rock') as Sign['kind'];
    return { ...r, lead: r.name.startsWith(t) ? undefined : t, text: undefined, group: 'Places', sign: /lack hole|ypothetical hole|Other space-time|Falling in/.test(t) ? { kind: 'hole' } : /^Nebula/.test(t) ? { kind: 'nebula' } : /^Star system/.test(t) && r.id !== 'scene-two-suns' ? { kind: land, ring: land === 'giant' } : /system|^(Star|Young star|Debris)|Seed|Jets|Detector|light(,|$)|^Hypothetical/.test(t) ? { kind: 'star' } : /^(Lens|Scene|Merger|Galaxy|Peculiar)/.test(t) ? { kind: 'galaxy', form: FORMS[/^Lens/.test(t) ? 'elliptical' : 'spiral']! } : { kind: land } };
  }
  private nebulae(): Row[] { const m = this.m, e = m.engine!; return e.nebulae().map((s): Row => ({ id: s.id, name: s.name, lead: say.length(s.distance), sign: { kind: 'nebula', heat: s.kind }, says: s.kind, group: 'Nebulae', run: () => mark(m, { ...s, key: s.id, at: scenePoint(e, s.at), what: s.kind, visit: instant => e.goSight(s, instant) }), does: 'Mark' })); }
  readonly votes = new VotesClient(); private zooNow: { id: string; share: number } | null = null;
  /** A galaxy of Galaxy Zoo. The first one waits for the catalogue, with its share in the line; whoever leaves the page meanwhile is not taken there. */
  private zoo(id: string, name: string, form: string, ask: () => Ask): Row {
    const m = this.m, now = this.zooNow?.id === id ? this.zooNow : null;
    return { id, name, sign: { kind: 'galaxy', form: FORMS[form]! }, ...now ? { lead: `${Math.round(100 * now.share)} %` } : {}, does: 'Mark', run: () => {
      if (now) return;
      const page = m.page, mine = this.zooNow = { id, share: 0 }, here = () => this.zooNow === mine && m.page === page; m.sound('ok'); m.touch();
      this.votes.ask(ask(), share => { mine.share = share; if (here()) m.touch(); }).then(g => {
        const go = here(); if (this.zooNow === mine) this.zooNow = null; if (!go) return;
        if (!g) { m.sound('no'); m.tell('Not in Galaxy Zoo', 'amber'); m.touch(); return; }
        mark(m, { key: id, name, what: 'Galaxy', distance: 0, visit: () => m.engine!.voted(g) });
      }, (e: unknown) => { console.error(e); const go = here(); if (this.zooNow === mine) this.zooNow = null; if (go) { m.sound('no'); m.tell('Galaxy Zoo did not load', 'amber'); } m.touch(); });
    } };
  }
  private zoos(): Row[] { return VOTED.map(([name, type, form]) => this.zoo('zoo-' + type, name, form, () => ({ do: 'random', type, draw: Math.random() }))); }
  private placeSign(p: Picture): Sign { const known = typeof p.system === 'string' ? this.m.sceneRows().find(r => r.id === 'scene-' + p.system) : undefined; return known ? this.scene(known).sign! : p.system ? { kind: 'star' } : { kind: 'galaxy', form: this.formOf('scene-' + (p.scene?.split('/')[0] ?? '')) ?? FORMS.spiral! }; }
  visited(p: Picture): Row { return { id: 'visited-' + p.id, name: p.name, lead: say.date(p.when, false), group: p.bookmark ? 'Places kept' : 'Visited', sign: p.small ? { kind: 'picture', image: p.small } : this.placeSign(p), run: () => mark(this.m, picturePick(this.m, p)), does: 'Mark' }; }
  private tagged(text: string): Row[] {
    this.client?.stop(); this.asked = ' tags'; this.hits = [];
    const e = this.m.engine!, here = e.surroundings(), near = new Map(e.targets().map(t => [t.id, t])), sights = new Map(this.nebulae().map(r => [r.id, r]));
    const rows = this.chips.answers().flatMap((f, i): Row[] => {
      if (text && Math.min(fitOf(f.name, text), fitOf(f.kind, text)) >= 9) return [];
      const id = 'hit-tag-' + i, w = f.where; if (f.sight) { const r = sights.get(f.sight); return r ? [r] : []; } if (!w) return [];
      const t = !f.craft && sameStar(w, here) ? near.get(w.body ?? '') : undefined; if (t) return [this.ball(t)];
      return [{ ...this.hit({ where: w, name: f.name, full: f.name, number: null, kind: f.kind, distance: f.distance, ...f.tags.some(x => x.id === 'rings') ? { ringed: true } : {}, moons: f.facts.moons, earths: f.facts.size }, i), id }];
    });
    if (rows.length) return findLines(rows, [], this.chips.busy);
    const without = this.chips.empties();
    return [{ id: 'nothing', name: this.chips.failed ? 'Search failed' : this.chips.busy ? 'Searching' : without ? 'Nothing with ' + without : 'Nothing like that', head: true }, ...this.again()];
  }
  /** The things of the tab, while nothing is typed. */
  start(at: number): Row[] {
    this.begin();
    if (this.chips.on && this.m.page?.id === 'find') return this.tagged('');
    const e = this.m.engine!, near = e.targets(), tab = this.tabs[at];
    if (tab === 'Life' || tab === 'Places') { this.ask('', 0); return this.things(tab); }
    if (tab === 'Nebulae') { this.ask('', 0); return [...this.nebulae().slice(0, 40), ...this.things('Nebulae')]; }
    if (tab === 'Visited') { this.ask('', 0); return this.m.pictures.map(p => this.visited(p)); }
    if (tab === 'Galaxies') { this.ask('', 0); this.count(GALAXIES, true); return [...this.kinds(GALAXIES), { id: 'kind-' + ZOO, name: 'Galaxy Zoo', lead: say.grouped(239695), sign: { kind: 'galaxy', form: FORMS.ring! }, apart: true, run: () => { this.m.sound('ok'); this.m.typed(ZOO); }, does: 'Find' }, ...this.things('Galaxies')]; }
    if (tab === 'Planets') { this.ask('', 0); this.count(WORLDS, false); return [...near.filter(t => !t.sun).map(t => this.ball(t)), ...this.kinds(WORLDS), ...this.things('Planets')]; }
    if (near.length) { this.ask('', 0); return [...this.m.guide!.atlas ? [{ id: 'about-world', name: 'About this world', lead: 'Imagined', run: () => { this.m.sound('ok'); this.m.guide!.tell(); }, does: 'Read' }] : [], ...grouped([...near.map(t => this.ball(t)), ...this.places().slice(0, 6), ...this.before()])]; }
    this.ask('nearest star', 12); return [...grouped([...this.hits.map((h, i) => this.hit(h, i)), ...this.before()]), ...this.again()];
  }
  private before(): Row[] { const m = this.m, e = m.engine!; return [...m.pictures.slice(0, 2).map(p => this.visited(p)), ...worthSeeing(e.surroundings(), e.universe).map((w): Row => ({ id: 'worth-' + w.ask, name: w.name, sign: w.sign, group: 'Worth seeing', run: () => { m.sound('ok'); m.typed(w.ask); }, does: 'Find' }))]; }
  lookAt(): boolean {
    const m = this.m, e = m.engine!, r = m.rows()[m.page!.row], ok = !!r?.goal && e.turnToBall(r.goal, r.name); if (ok) { this.shut(); m.mode = 'fly'; m.tell(r.name); } else { m.sound('no'); m.tell('Too far to see from here'); } return ok;
  }
  /** What the catalogue and the stars at hand have for these words; of the system one is in, the things themselves. */
  found(text: string): Row[] {
    const kind = GALAXIES.find(g => g[1] === text)?.[1], of = kind ? this.things('Galaxies').filter(r => { const f = this.formOf(r.id), k = f && kindOf(f); return k === kind || kind === 'spiral' && k === 'barred spiral'; }).map(r => ({ ...r, apart: false })) : [];
    this.begin(); this.ask(text.length > 1 ? text : '', 24);
    const e = this.m.engine!, here = e.surroundings(), near = new Map(e.targets().map(t => [t.id, t])), out = this.hits.map((h, i) => { const w = h.where, t = sameStar(w, here) ? near.get(w.body ?? '') : undefined; return t ? this.ball(t) : this.hit(h, i); });
    out.unshift(...of); out.push(...this.again());
    return this.note && !of.length && !/^Looked|^Among/.test(this.note) && this.note !== 'Nothing found' ? [...out, { id: 'note', name: this.note, head: true }] : out;
  }
  /** Where a name, a word or a place on the ground leads. */
  typed(q: string): Row[] {
    const m = this.m, e = m.engine!, text = q.trim().toLowerCase().replace(/^(?:go to|fly to|take me to) +/, '');
    if (!text) return this.start(m.page?.tab ?? 0);
    this.begin();
    if (this.chips.on && m.page?.id === 'find') return this.tagged(text);
    this.chips.left();
    if (text === ZOO) { this.ask('', 0); return this.zoos(); }
    const near = this.near();
    const out: Row[] = [], spot = /^(?:([^\d+-].*?)[ ,]+)?([+-]?\d+(?:\.\d+)?)\s*°?\s*([ns])?[ ,]+([+-]?\d+(?:\.\d+)?)\s*°?\s*([ew])?(?:[ ,]+([+-]?\d+(?:\.\d+)?)\s*(k?m)?)?$/.exec(text);
    if (spot && e.system) {
      const lat = Number(spot[2]) * (spot[3] === 's' ? -1 : 1), lon = Number(spot[4]) * (spot[5] === 'w' ? -1 : 1), world = e.netAt(lat, lon)?.name, given = spot[6] === undefined ? null : Number(spot[6]) * (spot[7] === 'km' ? 1000 : 1);
      // The height counts from the world's zero, as Look says it. What lies under the ground is lifted onto it.
      const ground = e.groundAt(lat, lon), least = (ground ?? 0) + 1.7, lifted = given !== null && ground !== null && given < least, up = lifted || given === null ? 1.7 : Math.max(1.7, given - (ground ?? 0));
      if (lifted && !this.lifted.some(x => x.lat === lat && x.lon === lon && x.asked === given)) { this.lifted.push({ lat, lon, asked: given, given: least }); this.m.console.debug(`Lifted ${lat} ${lon} from ${given} m to ${least.toFixed(1)} m`); }
      if (Math.abs(lat) <= 90 && Math.abs(lon) <= 360 && (!spot[1] || world?.toLowerCase().startsWith(spot[1]))) out.push({ id: 'spot', name: say.place(lat, lon), ...lifted ? { was: { text: say.altitude(given).replace(/ \S+$/, '') }, text: say.altitude(least) } : given !== null || ground !== null ? { text: say.altitude(given ?? least) } : {}, lead: world, spot: [lat, lon], run: () => markBody(m, e.mapWorld, world ?? e.sphereName(e.mapWorld), { latDeg: lat, lonDeg: lon, heightM: given === null ? undefined : up }), does: 'Mark' });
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
    const here = e.surroundings(), mine = e.own.list().filter(o => !sameStar(o.where, here)).map((o, i): Row => ({ id: 'own-' + i, name: o.name, lead: 'Your name', group: 'Places kept', sign: { kind: o.where.body.includes('-') ? 'moon' : /\d/.test(o.where.body) ? 'rock' : 'star' }, run: () => markWhere(m, o.where, o.name, 'Your name'), does: 'Mark' }));
    const pool: Row[] = [...near, ...this.places(), ...mine, ...text.length > 2 ? this.nebulae() : [], ...(e.system ? [] : [{ id: 'go-world', name: 'World', lead: 'Star system', sign: { kind: 'sea' } as const, run: () => markBody(m, 'world', 'World'), does: 'Mark' }]),
      ...m.sceneRows().map(r => this.scene({ ...r, apart: false })), ...m.pictures.map(x => this.visited(x))];
    const seen = new Set(out.map(r => r.id)), fits = pool.map(r => ({ r, s: Math.min(score(r.name), score(r.says ?? '') + 3) })).filter(x => x.s < 9).sort((a, b) => a.s - b.s).map(x => x.r);
    for (const r of [...fits, ...this.found(text)]) if (!seen.has(r.id) && out.length < 60) { seen.add(r.id); out.push(r); }
    return findLines(out, near, this.busy);
  }
  /** The named places of the world one is at. */
  private places(): Row[] {
    const m = this.m, e = m.engine!, size = (p: NamedPlace) => p.kind === 'river' ? '' : p.kind === 'peak' ? say.altitude(p.size * 1000) : say.length(p.size * 1000);
    return e.landmarks().map((p, i): Row => ({ id: 'mark-' + i, name: p.name, lead: say.length(e.farTo(p.lat, p.lon, p.kind === 'peak' ? p.size * 1000 : 0)), ...size(p) ? { size: size(p) } : {}, says: [p.kind, size(p)].filter(Boolean).join(', '), group: 'On this world', spot: [p.lat, p.lon], run: () => markBody(m, e.mapWorld, [p.name, size(p)].filter(Boolean).join(', '), { latDeg: p.lat, lonDeg: p.lon, heightM: Math.min(60000, Math.max(1500, p.kind === 'peak' || p.kind === 'river' ? 3000 : p.size * 120)) }), does: 'Mark' }));
  }
  /** Of the things at hand. */
  near(): Row[] { return this.m.engine!.targets().map(t => this.ball(t)); }

  // ---------------------------------------------------------------- drawing

  /** Distance, name, small picture. A place on the ground has its height at the end instead. */
  line(d: Dots, r: Row, i: number, y: number, left: number, f: Frame, z: Zone[]) {
    const m = this.m, on = m.page!.row === i, was = r.was ? measure(r.was.text) + 14 : 0, tail = r.sign ? WIDE : r.text ? measure(r.text) + was : 0, X = f.right - tail;
    if (r.goal) { d.rect(X, y - 4, WIDE, HIGH, BLACK); drawPortrait(d, m.engine!, { id: r.goal, name: r.name, distance: 0 }, X + (WIDE >> 1), y + 3, 15); d.frame(X, y - 4, WIDE, HIGH, on ? GREEN : FAINT); }
    else if (r.sign) { d.rect(X, y - 4, WIDE, HIGH, BLACK); draw(d, r.image ? { ...r.sign, image: r.image() } : r.sign, X, y - 4); d.frame(X, y - 4, WIDE, HIGH, on ? GREEN : FAINT); } else if (r.text) { if (r.was) { d.text(r.was.text, X, y, GREY); d.icon('tri-right', X + was - 9, y + 1, GREY); } d.text(r.text, X + was, y, r.was ? GREEN : WHITE); }
    const end = tail ? X - 6 : f.right, spare = end - left - measure(r.name) - 8, both = r.sign && r.says && r.lead && r.lead !== r.says && !r.spot ? r.lead === 'Here' ? `${capital(r.says)}, here` : `${capital(r.says)}, ${f.narrow ? r.lead.replace('million light years', 'Mly').replace('light years', 'ly') : r.lead}` : '', lead = both && measure(both) <= spare ? both : measure(r.lead ?? '') <= Math.max(spare, 40) ? r.lead ?? '' : '', name = fit(r.name, end - left - (lead ? measure(lead) + 8 : 0)), w = measure(name), x = end - w;
    if (on) { d.rect(x - 3, y - 2, w + 6, 12, WHITE); d.text(name, x, y, BLACK); } else d.text(name, x, y, r.lit ? GREEN : WHITE);
    const from = lead ? d.textEnd(lead, x - 7, y, on ? WHITE : GREY) : x;
    z.push({ id: 'row-' + r.id, label: [r.name, lead || r.text, r.says].filter(Boolean).join(', '), x: from - 3, y: y - 5, w: f.right - from + 6, h: 17, on: r.lit, act: () => { m.choose(i); m.press('set'); } });
  }
  /** What is lit in the list, where it stands in the scene; an arrow at the edge where it is out of the picture. */
  mark(d: Dots, e: Engine, f: Frame) { drawFindMark(this.m, d, e, f); }
}

// ---------------------------------------------------------------- the small pictures
export { draw };
