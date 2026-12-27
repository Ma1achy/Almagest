// Samples of a processor profile, added up by function, maker, system and thread. Profile form: Chrome DevTools Protocol, Profiler.Profile
// (nodes with callFrame and children, samples, timeDeltas in microseconds); in a trace, ProfileChunk gives a node its parent instead.
const NOT_RUNNING = new Set(['(idle)', '(program)', '(root)']);
const round = x => Math.round(x * 100) / 100;

export function areaOf(file) {
  return /^src\/(?:makers|kinds)\/[^/]+(?=\/)/.exec(file)?.[0].slice(4) ?? /^src\/([^/]+\/[^/]+)\//.exec(file)?.[1]
    ?? /^src\/([^/]+)\//.exec(file)?.[1] ?? (file.startsWith('tools/') || file.startsWith('tests/') ? 'the tool itself' : file ? 'other' : 'native');
}

/** `parts`: [{thread, profile}]. `locate` gives a call frame its {file, line, thread?}. `systems`: [[folder, id]] of the plugs. */
export function byFunction(parts, locate, systems = []) {
  const functions = new Map(), threads = new Map(), makers = new Map(), bySystem = new Map(), areas = new Map(), tasks = [];
  let collectionMs = 0;
  const add = (map, key, ms) => map.set(key, (map.get(key) ?? 0) + ms);
  for (const { thread: named, profile } of parts) {
    const nodes = new Map(profile.nodes.map(n => [n.id, n])), parent = new Map(), found = new Map(), stacks = new Map();
    for (const n of profile.nodes) {
      if (n.parent !== undefined) parent.set(n.id, n.parent);
      for (const child of n.children ?? []) parent.set(child, n.id);
    }
    const where = id => {
      let at = found.get(id);
      if (!at) {
        const call = nodes.get(id).callFrame;
        found.set(id, at = { name: call.functionName || '(anonymous)', file: '', line: 0, ...locate(call) });
        // WebAssembly carries no names of its own here: it is told by the script that called it.
        if (at.file.startsWith('wasm:')) {
          let up = parent.get(id);
          while (up !== undefined && nodes.get(up).callFrame.url.startsWith('wasm:')) up = parent.get(up);
          const caller = up !== undefined && where(up);
          if (caller) Object.assign(at, { name: at.name + ' under ' + caller.name, file: caller.file, line: caller.line });
        }
      }
      return at;
    };
    const stackOf = leaf => {
      let stack = stacks.get(leaf);
      if (!stack) {
        stack = [];
        for (let id = leaf; id !== undefined && nodes.has(id); id = parent.get(id)) stack.push(where(id));
        stacks.set(leaf, stack);
      }
      return stack;
    };
    let run;
    const endRun = () => {
      if (run) tasks.push({ thread: run.thread, ms: run.ms, within: [...run.areas].sort((a, b) => b[1] - a[1])[0]?.[0] });
      run = undefined;
    };
    (profile.samples ?? []).forEach((leaf, i) => {
      if (!nodes.has(leaf)) return;
      const ms = Math.max(0, profile.timeDeltas[i] ?? 0) / 1000, stack = stackOf(leaf), top = stack[0];
      // The profiler's own start and stop is no work of the program.
      if (top.file === 'node:inspector') return;
      const thread = named ?? stack.find(f => f.thread)?.thread ?? 'outside the engine';
      const held = threads.get(thread) ?? { busyMs: 0, idleMs: 0 };
      threads.set(thread, held);
      if (NOT_RUNNING.has(top.name)) { held.idleMs += ms; endRun(); return; }
      held.busyMs += ms;
      if (top.name === '(garbage collector)') collectionMs += ms;
      const area = areaOf(top.file);
      add(areas, area, ms);
      if (run && run.thread !== thread) endRun();
      run ??= { thread, ms: 0, areas: new Map() };
      run.ms += ms;
      add(run.areas, area, ms);
      const maker = stack.find(f => /^src\/(makers|kinds)\//.test(f.file));
      if (maker) add(makers, areaOf(maker.file), ms);
      const system = stack.map(f => systems.find(([folder]) => f.file.startsWith(folder))?.[1]).find(Boolean);
      if (system) add(bySystem, system, ms);
      const counted = new Set();
      for (const f of stack) {
        if (NOT_RUNNING.has(f.name)) continue;
        const key = f.file + ':' + f.line + ':' + f.name;
        if (counted.has(key)) continue;
        counted.add(key);
        let row = functions.get(key);
        if (!row) functions.set(key, row = { name: f.name, file: f.file, line: f.line, thread, selfMs: 0, totalMs: 0 });
        row.totalMs += ms;
        if (f === top) row.selfMs += ms;
      }
    });
    endRun();
  }
  const listed = map => [...map].sort((a, b) => b[1] - a[1]).map(([name, ms]) => ({ name, ms: round(ms) }));
  return {
    threads: [...threads].map(([thread, t]) => ({ thread, busyMs: round(t.busyMs), idleMs: round(t.idleMs) })).sort((a, b) => b.busyMs - a.busyMs),
    collectionMs: round(collectionMs),
    functions: [...functions.values()].sort((a, b) => b.selfMs - a.selfMs || b.totalMs - a.totalMs)
      .map(f => ({ ...f, selfMs: round(f.selfMs), totalMs: round(f.totalMs) })),
    makers: listed(makers), systems: listed(bySystem), areas: listed(areas),
    longestTasks: tasks.sort((a, b) => b.ms - a.ms).slice(0, 5).map(t => ({ ...t, ms: round(t.ms) })),
  };
}

/** Bytes allocated, by the function that asked. Form: CDP HeapProfiler.SamplingHeapProfile, a tree of nodes with selfSize. */
export function byPlace(head, locate) {
  const places = new Map(), stack = [head];
  while (stack.length) {
    const node = stack.pop();
    stack.push(...node.children ?? []);
    if (!node.selfSize) continue;
    const at = { name: node.callFrame.functionName || '(anonymous)', file: '', line: 0, ...locate(node.callFrame) };
    const key = at.file + ':' + at.line + ':' + at.name, row = places.get(key);
    if (row) row.bytes += node.selfSize; else places.set(key, { name: at.name, file: at.file, line: at.line, bytes: node.selfSize });
  }
  return [...places.values()].sort((a, b) => b.bytes - a.bytes);
}

/** The threads of a trace with CPU samples: events `Profile` and `ProfileChunk`, named by the metadata event thread_name. */
export function threadsOfTrace(events) {
  const names = new Map(), profiles = new Map();
  for (const e of events) {
    if (e.name === 'thread_name' && e.ph === 'M') names.set(e.pid + ':' + e.tid, e.args.name);
    if (e.name === 'Profile') profiles.set(e.pid + ':' + e.id, { at: e.pid + ':' + e.tid, profile: { nodes: [], samples: [], timeDeltas: [] } });
  }
  for (const e of events) {
    if (e.name !== 'ProfileChunk') continue;
    const held = profiles.get(e.pid + ':' + e.id), data = e.args?.data;
    if (!held || !data) continue;
    held.profile.nodes.push(...data.cpuProfile?.nodes ?? []);
    held.profile.samples.push(...data.cpuProfile?.samples ?? []);
    held.profile.timeDeltas.push(...data.timeDeltas ?? []);
  }
  return [...profiles.values()].filter(p => p.profile.samples.length)
    .map(({ at, profile }, i) => ({ thread: (names.get(at) ?? 'thread') + ' ' + (i + 1), profile }));
}

/** What moved between two saved profiles. A function is the same by its file and name; its line may have moved. */
export function differences(before, after) {
  const by = (list, field) => {
    const map = new Map();
    for (const f of list ?? []) map.set(f.file + ' ' + f.name, (map.get(f.file + ' ' + f.name) ?? 0) + f[field]);
    return map;
  };
  const moved = (listOf, field) => {
    const a = by(listOf(before), field), b = by(listOf(after), field);
    return [...new Set([...a.keys(), ...b.keys()])].map(key => ({ function: key, before: round(a.get(key) ?? 0), after: round(b.get(key) ?? 0),
      delta: round((b.get(key) ?? 0) - (a.get(key) ?? 0)) })).filter(r => r.delta).sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta)).slice(0, 20);
  };
  const busy = p => round((p.threads ?? []).reduce((n, t) => n + t.busyMs, 0));
  return { busyMs: { before: busy(before), after: busy(after) }, selfMs: moved(p => p.functions, 'selfMs'), totalMs: moved(p => p.functions, 'totalMs'),
    bytes: moved(p => p.allocations, 'bytes') };
}
