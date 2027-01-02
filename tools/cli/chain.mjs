import { parse, usage } from '../../src/ui/verbs.mjs';

function evidenceOf(system, answer) {
  switch (system) {
    case 'minds': return { animals: answer.populations.reduce((sum, population) => sum + population.count, 0) };
    case 'settlements': return { settlements: answer.data.settlements };
    case 'cloud-column': {
      const notes = [answer.weather?.says, answer.cloud?.says, answer.particles?.says].filter(Boolean);
      return notes.length ? { notes } : {};
    }
    default: return {};
  }
}

export async function worldChain(run, address) {
  const [galaxy, star, body, extra] = address.split('>');
  if (!galaxy || !star || !body || extra !== undefined) usage('Give a full body address with doctor --chain');
  const system = [galaxy, star].join('>');
  const addressed = ['--address', address];
  const ask = (...words) => run(parse(words));
  let facts;
  const bodies = async () => (facts ??= await ask('facts', system)).nearby;
  const questions = [
    ['minds', () => ask('minds', 'numbers', '1', '0', '0', '40', '1000000', ...addressed)],
    ['settlements', () => ask('settlements', 'summary', ...addressed)],
    ['infrastructure', () => ask('infrastructure', 'summary', ...addressed)],
    ['cloud-column', () => ask('cloud-column', address, '0', '0', '--distance', '40')],
    ['laid', () => ask('laid', 'at', address)],
    ['journey', async () => {
      const worlds = (await bodies()).filter(place => place.tags.includes('planet') || place.tags.includes('moon'));
      const origin = worlds.find(place => place.address !== address);
      if (!origin) usage('There is no other world in this system to depart from');
      return ask('journey', 'plan', origin.address, address, '--land');
    }],
    ['inward', () => ask('inward', 'step', '1', ...addressed)],
    ['observe', async () => {
      const source = (await bodies()).find(place => place.tags.includes('star'));
      if (!source) usage('There is no star in this system to observe');
      return ask('observe', 'counts', address, source.address, 'camera50', '1');
    }],
    ['minerals', () => ask('minerals', '0', '0', '--cell', '40', ...addressed)],
    ['why', () => ask('why', address)],
  ];
  const checks = [];
  for (const [system, question] of questions) {
    const startedMs = performance.now();
    try {
      const answer = await question();
      checks.push({ system, ok: true, elapsedMs: performance.now() - startedMs, ...evidenceOf(system, answer) });
    } catch (error) {
      checks.push({ system, ok: false, elapsedMs: performance.now() - startedMs, reason: error instanceof Error ? error.message : String(error), ...error?.status !== 2 && { fault: true } });
    }
  }
  const lines = checks.map(row =>
    [row.system, `${row.elapsedMs.toFixed(1)} ms`, row.ok ? 'ok' : row.reason, ...row.notes ?? []].join('  '));
  const faults = checks.filter(row => row.fault);
  return {
    address, checks, lines, units: { elapsedMs: 'ms' },
    ...faults.length > 0 && { failed: true, error: `${faults[0].system}: ${faults[0].reason}` },
    summary: {
      answered: checks.filter(row => row.ok).length,
      reasons: checks.filter(row => !row.ok && !row.fault).length,
      faults: faults.length,
    },
  };
}
