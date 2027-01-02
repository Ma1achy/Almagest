export const PROGRAM_PREFIX = '__ALMAGEST_PROGRAM__ ';

const round3 = value => Math.round(value * 1000) / 1000;

/** Init-script source that times every WebGPU pipeline built by the page and streams live events via console. */
export function pipelineTimerScript() {
  return `(() => {
  if (typeof GPUDevice === 'undefined' || globalThis.__almagestPrograms) return;
  const PREFIX = ${JSON.stringify(PROGRAM_PREFIX)};
  const modules = new WeakMap();
  const built = [];
  const pending = new Map();
  let nextId = 0;
  const round3 = v => Math.round(v * 1000) / 1000;
  const emit = payload => { console.info(PREFIX + JSON.stringify(payload)); };
  const labelOf = d => {
    if (d?.label) return String(d.label);
    const mod = d?.compute?.module ?? d?.vertex?.module;
    const modLabel = mod ? modules.get(mod) : '';
    const entry = d?.compute?.entryPoint ?? d?.fragment?.entryPoint ?? d?.vertex?.entryPoint ?? '';
    return [modLabel, entry].filter(Boolean).join('/') || 'unlabelled';
  };
  globalThis.__almagestPrograms = {
    built,
    snapshot() {
      const now = performance.now();
      return {
        built: built.slice(),
        pending: [...pending.values()].map(item => ({
          id: item.id, label: item.label, kind: item.kind, sync: item.sync,
          startedAtS: round3(item.startMs / 1000), seconds: round3((now - item.startMs) / 1000),
        })),
      };
    },
  };
  const proto = GPUDevice.prototype;
  const origModule = proto.createShaderModule;
  if (typeof origModule === 'function') {
    proto.createShaderModule = function(d) {
      const mod = origModule.call(this, d);
      if (mod && typeof mod === 'object') modules.set(mod, d?.label ? String(d.label) : '');
      return mod;
    };
  }
  const wrapSync = (name, kind) => {
    const orig = proto[name];
    if (typeof orig !== 'function') return;
    proto[name] = function(d) {
      const id = ++nextId, label = labelOf(d), startMs = performance.now();
      pending.set(id, { id, label, kind, sync: true, startMs });
      emit({ event: 'start', id, label, kind, sync: true, startedAtS: round3(startMs / 1000) });
      try {
        const result = orig.call(this, d);
        const seconds = round3((performance.now() - startMs) / 1000);
        pending.delete(id);
        const row = { id, label, kind, sync: true, startedAtS: round3(startMs / 1000), seconds, ok: true };
        built.push(row);
        emit({ event: 'done', ...row });
        return result;
      } catch (cause) {
        const seconds = round3((performance.now() - startMs) / 1000);
        pending.delete(id);
        const row = { id, label, kind, sync: true, startedAtS: round3(startMs / 1000), seconds, ok: false, error: String(cause?.message ?? cause).slice(0, 300) };
        built.push(row);
        emit({ event: 'done', ...row });
        throw cause;
      }
    };
  };
  const wrapAsync = (name, kind) => {
    const orig = proto[name];
    if (typeof orig !== 'function') return;
    proto[name] = async function(d) {
      const id = ++nextId, label = labelOf(d), startMs = performance.now();
      pending.set(id, { id, label, kind, sync: false, startMs });
      emit({ event: 'start', id, label, kind, sync: false, startedAtS: round3(startMs / 1000) });
      try {
        const result = await orig.call(this, d);
        const seconds = round3((performance.now() - startMs) / 1000);
        pending.delete(id);
        const row = { id, label, kind, sync: false, startedAtS: round3(startMs / 1000), seconds, ok: true };
        built.push(row);
        emit({ event: 'done', ...row });
        return result;
      } catch (cause) {
        const seconds = round3((performance.now() - startMs) / 1000);
        pending.delete(id);
        const row = { id, label, kind, sync: false, startedAtS: round3(startMs / 1000), seconds, ok: false, error: String(cause?.message ?? cause).slice(0, 300) };
        built.push(row);
        emit({ event: 'done', ...row });
        throw cause;
      }
    };
  };
  wrapSync('createComputePipeline', 'compute');
  wrapSync('createRenderPipeline', 'render');
  wrapAsync('createComputePipelineAsync', 'compute');
  wrapAsync('createRenderPipelineAsync', 'render');
})();`;
}

/** Collects live pipeline compilation timings on the Node side, surviving page hangs or crashes. */
export function createProgramLog({ nowMs = () => performance.now() } = {}) {
  const built = new Map();
  const pending = new Map();
  return {
    accept(text) {
      if (typeof text !== 'string' || !text.startsWith(PROGRAM_PREFIX)) return null;
      let item;
      try { item = JSON.parse(text.slice(PROGRAM_PREFIX.length)); }
      catch { return null; }
      if (item.event === 'start') {
        pending.set(item.id, { id: item.id, label: item.label, kind: item.kind, sync: !!item.sync, startedAtS: item.startedAtS, seenMs: nowMs() });
        return `[program] start #${item.id} ${item.label} (${item.kind}${item.sync ? ', sync' : ''})`;
      }
      if (item.event === 'done') {
        pending.delete(item.id);
        built.set(item.id, {
          id: item.id,
          label: item.label,
          kind: item.kind,
          sync: !!item.sync,
          startedAtS: item.startedAtS,
          seconds: round3(Number(item.seconds) || 0),
          ok: item.ok !== false,
          ...(item.error ? { error: item.error } : {}),
        });
        return `[program] done #${item.id} ${item.label} (${item.kind}): ${round3(Number(item.seconds) || 0)} s${item.ok === false ? ' FAILED' : ''}`;
      }
      return null;
    },
    mergePage(snapshot) {
      if (!snapshot || typeof snapshot !== 'object') return;
      for (const row of snapshot.built ?? []) {
        pending.delete(row.id);
        built.set(row.id, {
          id: row.id,
          label: row.label,
          kind: row.kind,
          sync: !!row.sync,
          startedAtS: row.startedAtS,
          seconds: round3(Number(row.seconds) || 0),
          ok: row.ok !== false,
          ...(row.error ? { error: row.error } : {}),
        });
      }
    },
    summary() {
      const programs = [...built.values()].sort((a, b) => b.seconds - a.seconds || a.id - b.id);
      const now = nowMs();
      const stillPending = [...pending.values()].map(item => ({
        id: item.id,
        label: item.label,
        kind: item.kind,
        sync: item.sync,
        startedAtS: item.startedAtS,
        seconds: round3(Math.max(0, now - item.seenMs) / 1000),
      })).sort((a, b) => b.seconds - a.seconds || a.id - b.id);
      const totalS = round3(programs.reduce((sum, row) => sum + row.seconds, 0));
      return {
        count: programs.length,
        pendingCount: stillPending.length,
        totalS,
        slowest: programs[0] ?? null,
        programs,
        pending: stillPending,
      };
    },
  };
}
