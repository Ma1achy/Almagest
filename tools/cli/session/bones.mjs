import records from '../../../src/app/measure/bench/proof/bones/records.json' with { type: 'json' };
import { usage } from '../../../src/ui/verbs.mjs';

export function boneVisits(names, bones = records) {
  const unknown = names.find(name => !Object.hasOwn(bones, name));
  if (unknown) usage(`Unknown bone ${unknown}. There are ${Object.keys(bones).join(', ')}`);
  const visits = new Map();
  for (const name of names.length ? names : Object.keys(bones)) {
    const { seed, settings } = bones[name].visit;
    const change = Object.entries(settings).map(([key, value]) => key + '=' + value).join(',');
    const key = seed + ' ' + change, visit = visits.get(key) ?? { flags: { seed: String(seed), ...change && { change } }, names: [] };
    visit.names.push(name);
    visits.set(key, visit);
  }
  return [...visits.values()];
}

export async function proveBones(ask, open, progress) {
  const { on, size = '960x600', within, built } = ask.flags;
  const rows = [], lines = [], summary = { bones: 0, linked: 0, right: 0, fails: 0, elapsedMs: 0 };
  let build;
  for (const { flags, names } of boneVisits(ask.args.slice(1))) {
    const visit = await open({ name: 'open', args: [], flags: { on, size, ...within && { within }, ...built && { built }, ...flags } });
    try {
      for (const name of names) {
        const told = await visit.run({ name: 'proof', args: ['bones', name], flags: { ...within && { within } } });
        rows.push(...told.rows);
        lines.push(...told.lines);
        for (const key of Object.keys(summary)) summary[key] += told.summary[key];
        build = told.build;
        progress?.(told);
      }
    } finally { await visit.close(); }
  }
  return { rows, lines, summary, build, units: { elapsedMs: 'ms' } };
}
