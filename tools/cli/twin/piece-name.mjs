// What a long piece of work did: the way down its samples for as long as one call holds half of them.
// source: OURS, a call with half of the time is the one to look at
const HALF = .5;
const NAMES = 3;

export function pieceNames(profile, startedMs, pieces) {
  const nodes = new Map(profile.nodes.map(node => [node.id, node])), parents = new Map();
  for (const { id, children = [] } of profile.nodes) for (const child of children) parents.set(child, id);
  const wayTo = id => { const way = []; for (let at = id; parents.has(at); at = parents.get(at)) way.push(nodes.get(at).callFrame.functionName || 'unnamed'); return way.reverse(); };
  const ways = new Map();
  let atMs = startedMs;
  const samples = profile.samples.map((id, i) => {
    const ms = profile.timeDeltas[i] / 1000;
    atMs += ms;
    if (!ways.has(id)) ways.set(id, wayTo(id));
    return { atMs, ms, way: ways.get(id) };
  });
  return pieces.map(([from, to]) => {
    const own = samples.filter(({ atMs, way }) => atMs >= from && atMs <= to && way.length), total = own.reduce((sum, { ms }) => sum + ms, 0), name = [];
    for (;;) {
      const held = new Map();
      for (const { way, ms } of own) if (way.length > name.length && name.every((call, i) => way[i] === call)) held.set(way[name.length], (held.get(way[name.length]) ?? 0) + ms);
      const [most] = [...held].sort((a, b) => b[1] - a[1]);
      if (!most || most[1] < HALF * total) break;
      name.push(most[0]);
    }
    return name.filter(call => call !== 'unnamed').slice(-NAMES).join(' > ') || 'many short calls';
  });
}
