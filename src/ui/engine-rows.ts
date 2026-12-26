import type { Digicam } from './digicam';
import type { Picture, Row } from './rows';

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
