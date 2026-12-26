import type { RendererSession } from '../../src/session/renderer-session';
import { work } from '../../src/engine/work';
import type { Edit } from './hot';
import { readers, replaceRecords } from './changes';
import { stageScene } from './scene-edit';
import { stageSurface } from './shader-edit';

type Surface = typeof import('../../src/engine/surface/pipes');
type Registry = typeof import('../../src/kinds/index');
type Ground = typeof import('../../src/engine/fields/near');

const latest = <T>(path: string, stamp: number): Promise<T> => import(/* @vite-ignore */ `${import.meta.env.BASE_URL}src/${path}.ts?t=${stamp}`);

export async function reload(session: RendererSession, edit: Edit, prior: { surface: Surface; sceneSources: typeof import('../../src/engine/renderer').sceneSources }) {
  const previous = prior.surface;
  const { renderer } = session, { device, things } = renderer;
  const resources = renderer['current'], host = resources.items;
  const current = host['o'].kinds, shader = edit.file.endsWith('.wgsl');
  if (!device) throw Error('The graphics device is unavailable');
  const [registry, surface, sceneSources, ground] = await Promise.all([
    latest<Registry>('kinds/index', edit.stamp),
    edit.surface ? latest<Surface>('engine/surface/pipes', edit.stamp) : previous,
    edit.scene ? latest<typeof import('../../src/engine/renderer')>('engine/renderer', edit.stamp).then(m => m.sceneSources) : prior.sceneSources,
    edit.fields ? latest<Ground>('engine/fields/near', edit.stamp) : null,
  ]);
  const changed = new Set(edit.kinds.filter(id => current.some(k => k.id === id)));
  const scene = edit.scene && await stageScene(device, edit, resources, prior.sceneSources(), sceneSources());
  if (!changed.size && !ground && !edit.surface && !scene) throw Error('Hot editing this module is not in yet');
  const next = current.map(k => {
    if (!changed.has(k.id)) return k;
    const fresh = registry.KINDS.find(f => f.id === k.id);
    if (!fresh) throw Error(`Keep the id ${k.id} when editing a live kind`);
    return fresh;
  });
  const programs = new Set(next.filter((k, i) => changed.has(k.id) && (shader ||
    previous.seeCode(current[i]!) !== surface.seeCode(k) || previous.lightCode(current[i]!) !== surface.lightCode(k) ||
    previous.shadeCode(current[i]!) !== surface.shadeCode(k))).map(k => k.id));
  const apply = programs.size || edit.surface ? await stageSurface(device, edit, host['pipes'], surface, next, programs, previous) : null;
  if (renderer.device !== device) throw Error('The graphics device changed during the edit');
  const ids = readers([...current, ...next], changed, !!ground);
  const commit = shader ? null : replaceRecords(things, next, ids, edit.stamp);
  const on = next.filter(k => things.chosen[k.with ?? k.id]);
  const fields = ground?.fieldsWith(on, ground.LEVEL_GROUND);
  if (scene) scene();
  if (apply) {
    const pipes = host['pipes'] ??= new surface.Pipes(device, host['o'].onReady);
    apply(pipes);
  }
  if (shader) {
    for (const [i, k] of current.entries()) if (changed.has(k.id)) k.gpu = next[i]!.gpu;
    things['changed']();
  } else {
    commit!();
    Object.assign(current, next);
    host['fields'] = fields ?? null;
    if (fields) host['fieldsOf'] = on.map(k => k.id).join();
    work().know('kind edit', String(edit.stamp), edit.stamp);
  }
  session.markDirty();
  window.dispatchEvent(new CustomEvent('almagest:changed', { detail: { ...edit, kinds: [...ids] } }));
  return { surface, sceneSources };
}
