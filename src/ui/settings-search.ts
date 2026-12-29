/** Settings have their own search: every line of Settings, what a key does, and the values of the engine, narrowed by what is typed (sift.ts). Find keeps to places and things. */
import { ACTIONS, type ActionId } from './controls/actions';
import type { Digicam } from './digicam';
import { rowOf, type Row } from './rows';
import { Sift, type Entry } from './sift';

/** Other words people have for a setting. */
const ALSO: Record<string, string> = { displayGainMult: 'exposure', meteringMode: 'exposure', exposureTimeSec: 'exposure', filmSeconds: 'exposure', program: 'exposure', autoExposure: 'exposure', stackCount: 'exposure', apertureDiameterM: 'aperture', filmAperture: 'f-stop', focalLength_mm: 'zoom', digitalZoom: 'zoom', displayGamut: 'color', resolution: 'sharpness' };
/** What can be done by a key and is worth finding by its name. */
const DONE = new Set<ActionId>(['orbit', 'fly', 'time', 'light', 'make', 'camera', 'settings', 'shutter', 'places', 'look', 'measure', 'map', 'maps', 'marks', 'keys', 'bookmark', 'save', 'new', 'link', 'hide', 'undo', 'redo', 'stop', 'level']);
const CONTROLS = ['Keyboard', 'Gamepad', 'Touch'];

/** Everything the search of Settings looks through, each under the heading of where it stands. */
export function settingEntries(m: Digicam): Entry[] {
  const e = m.engine; if (!e) return [];
  // What only a developer needs stays behind its own keys.
  const shown = e.controls.filter(c => (c.visibleWhen?.() ?? true) && c.id !== 'scenarioId' && (c.tab !== 'analysis' || ['qualityTier', 'systemBodies'].includes(c.id)));
  const lines = (rows: readonly Row[], group: string): Entry[] => rows.filter(r => !r.head).map(r => ({ row: { ...r, group, apart: false }, also: ALSO[r.id] ?? '' }));
  return [
    ...CONTROLS.flatMap((name, sub) => lines(e.settingRows(m, 'Controls', sub), 'Controls, ' + name)), ...lines(e.settingRows(m, 'Video', 0), 'Video'), ...lines(e.settingRows(m, 'Audio', 0), 'Audio'),
    ...lines(ACTIONS.filter(a => DONE.has(a.id)).map((a): Row => ({ id: 'do-' + a.id, name: a.label, text: m.sign(a.id), run: () => { m.page = null; m.act(a.id); }, does: 'Do' })), 'Do'),
    ...lines([m.pathRow(), m.programRow()], 'Camera'),
    ...lines(shown.filter(c => c.tab === 'observation').map(c => rowOf(c, m.edits)), 'Camera'), ...lines(shown.filter(c => c.tab !== 'observation').map(c => rowOf(c, m.edits)), 'Engine'),
  ];
}
/** What answers to the typed words, the best first, under headings. One line stands once, where it stands first. */
export function settingsFound(m: Digicam, typed: string): Row[] {
  const s = new Sift(() => {}), seen = new Set<string>(); s.type(typed);
  return s.rows(settingEntries(m).filter(x => !seen.has(x.row.id) && !!seen.add(x.row.id)));
}
