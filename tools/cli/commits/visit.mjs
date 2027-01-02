import { writeFileSync } from 'node:fs';
import { text } from 'node:stream/consumers';
import { start } from '../session/driver.mjs';
import { parse } from '../words.mjs';

// Runs in the folder of another commit, whose page these tools open.
const { view, on, size, seed, within, at, checks = [], picture } = JSON.parse(await text(process.stdin));
console.log = console.info = console.debug = console.error;
const [name, ...rest] = view.split(' '), go = parse(['go', name, ...rest, '--arrive', '--within', String(within)]);
const said = {}, began = performance.now();
const visit = await start({ ...go, flags: { ...go.flags, on, size, ...seed && { seed: String(seed) } } });
async function ask(key, words) {
  const from = performance.now();
  try { said[key] = { ms: Math.round(performance.now() - from), value: await visit.run(parse(words)) }; }
  catch (error) { said[key] = { fault: String(error?.message ?? error).slice(0, 600) }; }
  if (said[key].value) said[key].ms = Math.round(performance.now() - from);
}
try {
  await ask('go', ['go', name, ...rest, '--arrive', '--within', String(within)]);
  if (!checks.length) {
    await ask('why', ['why', ...at.map(String)]);
    await ask('doctor', ['doctor', '--quick']);
    await ask('frame', ['frame']);
    await ask('arrival', ['arrival']);
    await ask('late', ['why-late']);
  }
  for (const words of checks) await ask(words.join(' '), words);
  if (picture && on !== 'twin') {
    await ask('look', ['look', '--within', '20']);
    const png = said.look.value?.png;
    if (png) { writeFileSync(picture, Buffer.from(png, 'base64')); said.look.value = { file: picture }; }
  }
} finally { await visit.close(); }
process.stdout.write(JSON.stringify({ openMs: Math.round(performance.now() - began), said }, (_, value) => typeof value === 'bigint' ? String(value) : value) + '\n', () => process.exit(0));
