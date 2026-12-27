import { ACTIONS, type ActionId } from './controls/actions';
import type { Digicam } from './digicam';
import { rowOf, type Row } from './rows';
import { Sift, type Entry } from './sift';

const ALSO: Record<string, string> = { displayGainMult: 'exposure', meteringMode: 'exposure', exposureTimeSec: 'exposure', filmSeconds: 'exposure', program: 'exposure', autoExposure: 'exposure', stackCount: 'exposure', apertureDiameterM: 'aperture', filmAperture: 'f-stop', focalLength_mm: 'zoom', digitalZoom: 'zoom', displayGamut: 'color', resolution: 'sharpness' };
const DONE = new Set<ActionId>(['orbit', 'fly', 'time', 'light', 'make', 'camera', 'settings', 'shutter', 'places', 'look', 'measure', 'map', 'maps', 'marks', 'keys', 'bookmark', 'save', 'new', 'link', 'hide', 'undo', 'redo', 'stop', 'level']);
const CONTROLS = ['Keyboard', 'Gamepad', 'Touch'];

export function settingEntries(m: Digicam): Entry[] {
  const e = m.engine; if (!e) return [];
  const shown = e.controls.filter(c => (c.visibleWhen?.() ?? true) && c.id !== 'scenarioId' && (c.tab !== 'analysis' || ['qualityTier', 'systemBodies'].includes(c.id)));
  const lines = (rows: readonly Row[], group: string): Entry[] => rows.filter(r => !r.head).map(r => ({ row: { ...r, group, apart: false }, also: ALSO[r.id] ?? '' }));
  return [
    ...CONTROLS.flatMap((name, sub) => lines(e.settingRows(m, 'Controls', sub), 'Controls, ' + name)), ...lines(e.settingRows(m, 'Video', 0), 'Video'), ...lines(e.settingRows(m, 'Audio', 0), 'Audio'),
    ...lines(ACTIONS.filter(a => DONE.has(a.id)).map((a): Row => ({ id: 'do-' + a.id, name: a.label, text: m.sign(a.id), run: () => { m.page = null; m.act(a.id); }, does: 'Do' })), 'Do'),
    ...lines([m.pathRow(), m.programRow()], 'Camera'),
    ...lines(shown.filter(c => c.tab === 'observation').map(c => rowOf(c, m.edits)), 'Camera'), ...lines(shown.filter(c => c.tab !== 'observation').map(c => rowOf(c, m.edits)), 'Engine'),
  ];
}
export function settingsFound(m: Digicam, typed: string): Row[] {
  const s = new Sift(() => {}), seen = new Set<string>(); s.type(typed);
  return s.rows(settingEntries(m).filter(x => !seen.has(x.row.id) && !!seen.add(x.row.id)));
}
