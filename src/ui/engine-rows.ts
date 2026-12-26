import { GEAR_TABS, type Digicam, type Page } from './digicam';
import type { Engine } from './engine';
import { albumLines, choicesOf, proofRows, rowOf, type Picture, type Row } from './rows';
import * as say from './say';
import type { Control } from './schema';

export { albumLines };

const NOT_HERE = new Set(['scenarioId', 'surprise', 'seed', 'reroll', 'mode', 'lock', 'freeZeroGFly', 'preferHdrDisplay', 'displayGamut']);
export const EDIT_TABS: readonly [string, (c: Control) => boolean][] = [
  ['Shape', c => c.section === 'Structure'], ['Stars', c => c.section === 'Stars & populations' || ['gcSwarm', 'companions'].includes(c.id)], ['Gas', c => c.section === 'Dust & gas'],
  ['Features', c => c.section === 'Features' && !['gcSwarm', 'companions'].includes(c.id)], ['Merger', c => c.section === 'Merger'], ['Lens', c => c.section === 'Lensing'], ['Dark matter', c => c.section === 'Dark matter'], ['Numbers', c => c.section === 'Numbers'],
  ['Sky', c => c.section === 'Sky' || ['distanceMpc', 'redshiftZ'].includes(c.id)],
];
export const editTabNames = (): string[] => EDIT_TABS.map(t => t[0]);

export function fromControls(m: Digicam, ids: string[]): Row[] {
  const e = m.engine;
  return e ? ids.map(i => e.control(i)).filter((c): c is Control => !!c && (c.visibleWhen?.() ?? true)).map(c => rowOf(c, m.edits)) : [];
}

function section(m: Digicam, test: (c: Control) => boolean, all = false): Row[] {
  return m.engine!.controls.filter(c => test(c) && (all || !NOT_HERE.has(c.id)) && (c.visibleWhen?.() ?? true)).map(c => rowOf(c, m.edits));
}

export function engineRows(m: Digicam): Row[] {
  const { on, graph, stages } = m.tools, e = m.engine;
  const line = (id: 'numbers' | 'graph' | 'stages' | 'report' | 'record', name: string, does: string, lit?: boolean): Row => {
    const k = m.sign(id);
    return { id: 'tool-' + id, name, ...(k ? { text: k, caps: [k] } : {}), lit, run: () => m.instrument(id), does };
  };
  const suites = (m.out.benchmark?.suites ?? []).map(([id, name], i): Row => {
    const ask = m.sure === id, k = i ? '' : m.sign('bench');
    return { id: 'bench-' + id, name: ask ? `Start ${name.toLowerCase()} now?` : name, ...(k && !ask ? { text: k, caps: [k] } : {}), run: () => { if (ask) { m.sure = ''; m.menu?.leave(); m.out.benchmark!.run(id); } else { m.sure = id; m.sound('detent'); } }, does: ask ? 'Start' : 'Run' };
  });
  return [
    line('numbers', 'Numbers', on ? 'Off' : 'On', on), line('graph', 'Graph', graph && on ? 'Off' : 'On', on && graph), line('stages', 'Parts', stages && on ? 'Off' : 'On', on && stages), line('report', 'Copy report', 'Copy'), line('record', 'Record a minute', 'Begin'),
    { id: 'tool-agent', name: 'Let an agent in', does: 'Connect', run: () => m.heard(import('../app/agent-tab').then(a => a.shareTab()), 'Cannot connect to agent') },
    ...proofRows(m, suites),
    ...(e ? [{ id: 'head-views', name: 'Views and switches', head: true } as Row, ...section(m, c => c.tab === 'analysis' && !['qualityTier', 'systemBodies'].includes(c.id), true)] : []),
  ];
}

export function pictureRows(m: Digicam, p: Picture): Row[] {
  const line = (name: string, text: string): Row => ({ id: 'of-' + name.toLowerCase(), name, text });
  return [line('Place', p.name), line('Time', say.brief(p.system ? m.engine!.unixOf(p.moment) : p.when)), ...m.engine!.told(p).map(([a, b]) => line(a, b))];
}

export function shareRows(m: Digicam, p: Picture): Row[] {
  const say2 = (ok: boolean, text: string) => { m.sound(ok ? 'ok' : 'no'); m.tell(ok ? text : 'Not copied', ok ? 'green' : 'amber'); m.touch(); }, flip = () => { m.placeInside = !m.placeInside; m.sound('detent'); m.touch(); };
  return [{ id: 'inside', name: 'Place inside', text: m.placeInside ? 'On' : 'Off', step: flip, run: flip, does: m.placeInside ? 'Off' : 'On' },
    { id: 'save-file', name: 'Save picture', text: 'PNG', run: () => m.heard(m.savePicture(), 'Not saved'), does: 'Save' },
    ...(m.out.copyPicture && p.file ? [{ id: 'copy-picture', name: 'Copy picture', run: () => m.heard(m.out.copyPicture!(m.photos!.outgoing(p, true).then(c => c.file)).then(ok => say2(ok, 'Picture copied')), 'Not copied'), does: 'Copy' }] : []),
    ...(m.out.copyView ? [{ id: 'copy-view', name: 'Copy link', run: () => m.heard(m.out.copyView!(p.hash).then(ok => say2(ok, 'Link copied')), 'Not copied'), does: 'Copy' }] : []), ...m.photos!.shareRows(p), ...m.drawing!.shareRows(p)];
}

export function sceneRows(m: Digicam): Row[] {
  const e = m.engine!, now = e.record ? 'system' : e.system ? e.system.frame.id : e.session.activeScenario.id, open = (id: string, name: string, waits = '') => { m.sound('ok'); e.loadScene(id); m.mode = e.mode; m.page = null; m.back = []; if (waits) m.tell(`${name} ${waits}`, 'white', 6000); else m.tell(name, 'green'); };
  const n = e.record?.spec.seed ?? e.session.params.seed, own: Row = { id: 'scene-system', name: 'Star system', text: 'Seed ' + n, lit: now === 'system', run: () => open('system:' + n, 'Star system'), does: 'Go', step: d => open('system:' + Math.max(1, (e.record ? n : 0) + d), 'Star system') };
  const rows = (galaxies: boolean) => e.list.filter(x => (x.accepted || e.all) && (x.tab === 'Galaxies') === galaxies).map((x, i): Row => ({ id: 'scene-' + x.id, name: x.name, text: x.accepted ? x.kind : x.kind + ', not accepted', lit: now === x.id, run: () => open(x.id, x.name, x.groundS ? `takes about ${x.groundS} s` : x.unmeasured ? 'may take a while' : ''), does: 'Go', apart: galaxies && !i }));
  return [...(m.menu && !m.outside ? [m.menu.entry()] : []), own, ...rows(false), ...rows(true)];
}

export function pathRow(m: Digicam): Row { return { id: 'path', name: 'Signal path', run: () => m.open('path', {}, true), does: 'Open' }; }

export function deviceRow(m: Digicam): Row {
  const S = m.engine!.session;
  return { id: 'device', name: 'Camera', text: m.engine!.film.deviceInUse(S), run: () => m.open('devices', { tab: Math.max(0, ['Looks', 'Telescopes', 'Film', 'Other'].indexOf(m.engine!.film.devices(S).find(d => d.inUse)?.group ?? 'Looks')) }, true), does: 'List', step: d => m.nextDevice(d) };
}

export function programRow(m: Digicam): Row {
  const e = m.engine!, { now, all } = e.film.programs(e.session), use = (d: number) => { const n = all[(all.indexOf(now) + d + all.length) % all.length]!; e.history.edit(() => e.film.useProgram(e.session, n)); e.changed(); };
  return { id: 'program', name: 'Exposes', text: e.film.PROGRAMS[now], step: use, run: () => use(1), does: '' };
}

export function nextDevice(m: Digicam, d: number) {
  const e = m.engine!, all = e.film.devices(e.session), at = all.findIndex(x => x.inUse), group = all[at]?.group ?? 'Looks', same = all.filter(x => x.group === group), n = same[(same.findIndex(x => x.inUse) + d + same.length) % same.length]!;
  e.history.edit(() => e.film.useDevice(e.session, n.device)); e.session.customBands = [...e.session.obs.bandIds]; e.changed();
}

function onFilm(m: Digicam, id: Parameters<Engine['previews']['film']>[0]) { return () => m.engine!.previews.film(id); }
function passBy(m: Digicam, past: boolean) { const e = m.engine!; e.history.edit(() => e.film.passBy(e.session, past)); e.changed(); m.sound('ok'); }
function partRows(m: Digicam): Row[] { const S = m.engine!.session; return m.engine!.film.onFilm(S) ? m.engine!.film.SLOTS.map(([slot, name]) => ({ id: 'slot-' + slot, name, text: m.engine!.film.partName(S, slot), run: () => m.open('parts', { slot }, true), does: 'List' })) : []; }
function starRow(m: Digicam): Row[] {
  const e = m.engine!, star = e.aheadStar();
  return star ? [{ id: 'go-star', name: 'Star ahead', text: say.length(star.distance * e.unitM), run: () => { m.page = null; m.back = []; m.sound('ok'); e.goStar(star); m.tell('Star ahead'); }, does: 'Go' }] : [];
}
function targetRow(m: Digicam, t: { id: string; name: string; kind: string; distance: number }): Row { return { id: 'go-' + t.id, name: t.name, text: say.length(t.distance), run: () => m.goTo(t.id, t.name), does: 'Go' }; }

export function pageRows(m: Digicam, p: Page): Row[] {
  const e = m.engine!;
  if (p.id === 'maps') return m.worlds!.rows();
  const S = e.session;
  if (p.id === 'choice') return choicesOf(e.control(p.control!)!, m.edits, () => { m.page = m.back.pop() ?? null; m.sound('ok'); m.touch(); });
  if (p.id === 'devices') return [...m.tabs(p)[p.tab] === 'Film' ? [m.camera!.automatic()] : [], ...e.film.devices(S).filter(d => d.group === m.tabs(p)[p.tab]).map(d => ({ id: 'device-' + d.name, name: d.name, lit: d.inUse, ...(d.group === 'Telescopes' ? { bands: e.film.bandsOf(d.device) } : {}), ...(d.group === 'Film' && 'film' in d.device ? { image: onFilm(m, d.device.film), sign: { kind: 'picture' as const } } : {}), does: 'Use', run: () => { m.sound('ok'); e.history.edit(() => e.film.useDevice(S, d.device)); S.customBands = [...S.obs.bandIds]; e.changed(); m.touch(); } }))];
  if (p.id === 'parts' && p.slot === 'drawn') return m.drawing!.rows();
  if (p.id === 'parts') return e.film.onFilm(S) ? [...p.slot === 'stock' ? [m.camera!.automatic()] : [], ...e.film.parts(S, p.slot as 'lens').map(x => ({ id: 'part-' + x.id, name: x.name, text: x.needs ? 'with ' + x.needs : undefined, lit: x.inUse, ...(p.slot === 'stock' && x.film ? { image: onFilm(m, x.film), sign: { kind: 'picture' as const } } : {}), does: 'Use', run: () => { m.sound('ok'); e.history.edit(() => e.film.useFilm(S, x.film!)); e.changed(); m.touch(); } }))] : [];
  if (p.id === 'path') return e.film.steps(S).map((x): Row => ({ id: 'step-' + x.id, name: x.id, text: x.text, held: x.past, image: () => e.previews.tap(x.tap), run: () => m.open('stage', { slot: x.id }, true), does: 'Open', ...(x.id === 'Propagation' ? { step: () => passBy(m, !x.past), remove: () => passBy(m, !x.past) } : {}) }));
  if (p.id === 'stage') {
    const x = e.film.steps(S).find(s => s.id === p.slot)!, rows = [...(x.id === 'Propagation' ? m.from(['directRadiance']) : []), ...m.from(x.controls), ...x.facts.map(([name, text]): Row => ({ id: 'fact-' + name, name, text }))];
    return rows.length ? rows : [{ id: 'fixed', name: 'Fixed by this camera' }];
  }
  if (p.id === 'edit') {
    if (p.tab !== 0 || !p.more || e.record) return m.changes?.tab(p.tab) ?? [];
    const [, test] = EDIT_TABS[p.sub ?? 0] ?? EDIT_TABS[0]!;
    return [...e.controls.filter(c => test(c) && !NOT_HERE.has(c.id) && (c.visibleWhen?.() ?? true)).map(c => rowOf(c, m.edits)), { id: 'more', name: 'Less', run: () => m.changes!.further(false), does: 'Less', apart: true }];
  }
  if (p.id === 'gear') {
    const [name, sec] = GEAR_TABS[p.tab]!, rows: Row[] = [];
    if (name === 'Camera') rows.push(m.deviceRow(), m.programRow(), ...partRows(m), ...m.camera!.onFilm(), ...m.camera!.lamp(), m.pathRow(), { id: 'pictures', name: 'Pictures', text: String(m.pictures.length), run: () => m.open('places', {}, true), does: 'Open' });
    if (name === 'Exposure') rows.push(m.programRow());
    if (name === 'Camera') return [...rows, ...m.from(['focalLength_mm', 'digitalZoom', 'motionBlurStrength'])];
    return [...rows, ...section(m, c => c.tab === 'observation' && c.section === sec)];
  }
  if (p.id === 'bodies') return e.targets().map((t): Row => ({ id: 'body-' + t.id, name: t.name, text: t.kind, run: () => m.open('body', { slot: t.id }, true), does: 'Open' }));
  if (p.id === 'body') return m.changes?.body(p.slot!) ?? [];
  if (p.id === 'colours') return [m.deviceRow(), ...section(m, c => c.tab === 'observation' && c.section === 'Filters'), ...section(m, c => c.section === 'Other senses')];
  if (p.id === 'places') {
    const mark = (id: number) => { const c = p.chosen!; if (!c.delete(id)) c.add(id); };
    if (p.tab === 0) return m.pictures.map(x => ({ id: 'picture-' + x.id, name: x.name, text: say.date(x.when), picture: x, ...(p.chosen ? { chosen: p.chosen.has(x.id), run: () => mark(x.id), does: p.chosen.has(x.id) ? 'Leave out' : 'Choose' } : { run: () => m.view(x), does: 'Open' }), remove: () => m.removePicture(x) }));
    if (m.tabs(p)[p.tab] === 'Guide') return m.guide!.rows();
    if (m.tabs(p)[p.tab] === 'Scenes') return sceneRows(m);
    return [{ id: 'link', name: 'Copy link to here', run: () => m.heard(m.copyLink(), 'Not copied'), does: 'Copy' }, { id: 'file', name: 'Open a picture file', run: () => m.out.openFile(), does: 'Open' }, ...m.flights!.rows(), ...e.targets().map(t => targetRow(m, t)), ...(e.system ? [{ id: 'galaxy', name: 'Galaxy', text: 'Leave', run: () => m.goTo('galaxy', 'Galaxy'), does: 'Go' }] : []), ...(e.record ? [{ id: 'bodies', name: 'Change this system', run: () => m.open('bodies', {}, true), does: 'Open' }] : []), ...starRow(m), ...section(m, c => c.tab === 'navigation' && c.section === 'Viewpoints'), ...section(m, c => c.tab === 'navigation' && c.section === 'Camera')];
  }
  if (p.id === 'find') return m.found(p.q ?? '');
  return [];
}
