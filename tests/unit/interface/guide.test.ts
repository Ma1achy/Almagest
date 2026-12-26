import { expect, it } from 'vitest';
import { rig } from './rig';

function begun(scene: string, on = true) { const r = rig(720, 450, scene.startsWith('system') ? 'spiral' : scene); r.engine.guides = on; r.m.attach(r.engine); if (scene.startsWith('system')) r.engine.loadScene(scene); r.run(5); r.m.settings.first = false; r.m.wake(); return r; }
const list = (r: ReturnType<typeof rig>) => { r.m.open('places'); r.m.tab(0, r.m.tabs().indexOf('Guide')); return r.m.rows(); };
it('is off until it is asked for, and leaves Places as it was', () => { const r = begun('barred', false); expect(rig().engine.guides).toBe(false); r.m.open('places'); expect(r.m.tabs()).toEqual(['Pictures', 'Scenes', 'Views']); expect(r.m.guide!.look()).toBeNull(); });
it('opens a page by a photograph, only of what is in it, and tells nothing of the rest', () => {
  const r = begun('barred'); expect(list(r).map(x => x.name)).toEqual(['Take a picture']); r.m.closePage(); const news = r.m.guide!.keep(r.m.guide!.look()!, 1); expect(news.map(n => n.name)).toEqual(['Barred spiral']); expect(list(r).filter(x => x.run).map(x => x.name)).toEqual(['Barred spiral']);
  r.m.choose(r.m.rows().findIndex(x => x.run)); r.m.press('set'); expect(r.m.page!.id).toBe('leaf'); r.draw(); expect(r.m.duty().set[0]).toBe('Close'); r.m.press('set'); expect(r.m.page!.id).toBe('places');
});
it('gives a world its page when it fills the picture, not while it is a dot, and keeps it for the next visit', () => {
  const r = begun('system:3'), p = r.engine.record!.bodies.filter(b => b.kind === 'planet'); r.engine.go(p[1]!.id); r.run(30); const name = r.engine.targets().find(t => t.id === p[1]!.id)!.name; expect(r.m.guide!.keep(r.m.guide!.look()!, 2).filter(n => n.opened).map(n => n.name)).toEqual([name]);
  const l = list(r); expect(l.filter(x => x.run).map(x => x.name)).toEqual([name]); expect(l.filter(x => x.name === '. . .').length).toBe(1); for (const b of p) if (b.id !== p[1]!.id) expect(l.map(x => x.name)).not.toContain(r.engine.targets().find(t => t.id === b.id)!.name);
  expect([...r.kept.keys()].some(k => /guide/.test(k))).toBe(true);
});
