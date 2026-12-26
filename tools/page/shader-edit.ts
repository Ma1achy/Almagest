import type { Edit } from './hot';
import type { AnyKind } from '../../src/engine/kind';
import type { Pipes } from '../../src/engine/surface/pipes';

type Surface = typeof import('../../src/engine/surface/pipes');
type Source = Pick<Edit, 'file' | 'text'>;

export function diagnostic(edit: Source, code: string, m: Pick<GPUCompilationMessage, 'lineNum' | 'linePos' | 'message'>) {
  const lines = edit.text.split('\n'), compiled = code.split('\n');
  const start = code.indexOf(edit.text.trimEnd());
  const at = compiled[m.lineNum - 1];
  const line = start >= 0 ? m.lineNum - code.slice(0, start).split('\n').length + 1
    : at?.trim() && lines.indexOf(at) === lines.lastIndexOf(at) ? lines.indexOf(at) + 1 : -1;
  const where = line > 0 && line <= lines.length
    ? `${edit.file}:${line}:${m.linePos}` : `${edit.file} (assembled shader line ${m.lineNum})`;
  return `${where} ${m.message}`;
}

export function checked(device: GPUDevice, edit: Source) {
  const checks: Promise<string | undefined>[] = [];
  const createShaderModule = (d: GPUShaderModuleDescriptor) => {
    device.pushErrorScope('validation');
    let module: GPUShaderModule;
    try { module = device.createShaderModule(d); }
    finally { checks.push(device.popErrorScope().then(error => error?.message)); }
    checks.unshift(module.getCompilationInfo().then(info => {
      const bad = info.messages.find(m => m.type === 'error');
      return bad && diagnostic(edit, d.code, bad);
    }));
    return module;
  };
  const probe = new Proxy(device, {
    get(target, key) {
      if (key === 'createShaderModule') return createShaderModule;
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return { probe, async finish(work: Promise<unknown>[]) {
    const results = await Promise.allSettled(work);
    const bad = (await Promise.all(checks)).find(Boolean);
    if (bad) throw Error(bad);
    for (const r of results) if (r.status === 'rejected') throw r.reason;
  } };
}

export async function stageSurface(device: GPUDevice, edit: Edit, old: Pipes | null, next: Surface,
  kinds: readonly AnyKind[], changed: ReadonlySet<string>, previous: Surface) {
  const { probe, finish } = checked(device, edit);
  const trial = new next.Pipes(probe, () => {});
  const work: Promise<unknown>[] = [];
  trial['wait'] = (_, p) => { work.push(p); };
  trial['asked'] = true;
  const shared = edit.surface && (previous.groundCode() !== next.groundCode() || previous.joinCode() !== next.joinCode());
  if (shared) work.push(trial['makeShared']().then(p => { trial.shared = p; }));
  const ids = new Set<string>();
  for (const k of kinds) {
    if (!changed.has(k.id) && !(edit.surface && old?.['kinds'].has(k.id) &&
      (previous.seeCode(k) !== next.seeCode(k) || previous.lightCode(k) !== next.lightCode(k) || previous.shadeCode(k) !== next.shadeCode(k)))) continue;
    ids.add(k.id);
    trial.of(k);
  }
  if (edit.surface) {
    if (previous.pointsCode() !== next.pointsCode() || previous.spotsCode() !== next.spotsCode() || previous.joinCode(true) !== next.joinCode(true)) void trial.points;
    if (previous.looseCode() !== next.looseCode() || previous.looseDrawCode() !== next.looseDrawCode()) void trial.loose;
    if (previous.touchCode() !== next.touchCode()) void trial.touch;
    for (const panes of [false, true]) if (previous.mirrorCode(panes) !== next.mirrorCode(panes) || panes && previous.panesCode() !== next.panesCode()) trial.mirror(panes);
  }
  await finish(work);
  for (const k of kinds) if (ids.has(k.id) && old?.['fumed'].has(k.id)) trial.with(true).of(k);
  await finish(work);
  return (live: Pipes) => {
    for (const id of ids) {
      live['kinds'].set(id, trial['kinds'].get(id)!);
      live['fumed'].delete(id);
      live['both'].delete(id);
      if (trial['both'].has(id)) {
        live['both'].set(id, trial['both'].get(id)!);
        live['fumed'].set(id, trial['fumed'].get(id)!);
      }
    }
    if (trial.shared) live.shared = trial.shared;
    if (trial['far']) live['far'] = trial['far'];
    if (trial['blown']) live['blown'] = trial['blown'];
    if (trial['near']) live['near'] = trial['near'];
    trial['still'].forEach((pipeline, i) => { if (pipeline) live['still'][i] = pipeline; });
    if (edit.surface) Object.setPrototypeOf(live, next.Pipes.prototype);
  };
}
