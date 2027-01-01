import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildId } from '../gpu-safe/guard.mjs';
import { usage } from '../../../src/ui/verbs.mjs';

export async function routeCosts(host, ask) {
  const { against, out, ...flags } = ask.flags;
  const args = [...ask.args];
  if (against) {
    if (out && resolve(out) === resolve(against)) usage('Choose a new --out file to keep the earlier benchmark');
    const source = ask.baseline ?? readFileSync(against, 'utf8');
    const { route, version, seed, device, widthPx, heightPx, settings, rows } = JSON.parse(source);
    if (!Array.isArray(rows)) usage('Give --against a bench JSON file');
    flags.against = JSON.stringify({ route, version, seed, device, widthPx, heightPx, settings, rowCount: rows.length });
    for (const row of rows) args.push(JSON.stringify(row));
  }
  const result = await host.run({ name: ask.name, args, flags });
  if (result.readings && (host.profiled || host.turn) && !host.built && !host.info?.url?.startsWith('https:')) {
    result.build += ' ' + buildId('src');
  }
  return result;
}
