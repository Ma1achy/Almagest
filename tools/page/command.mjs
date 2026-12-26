import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export function command(args) {
  const { positionals: [action, name, extra], values } = parseArgs({
    args, allowPositionals: true, options: { seed: { type: 'string' }, at: { type: 'string' }, port: { type: 'string' } },
  });
  if (extra || !['keep', 'thing', 'uncapped', 'replay'].includes(action)) throw Error('Use thing, keep, replay or uncapped');
  const port = Number(values.port ?? 5178);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Use a valid Vite port');
  const request = { action };
  if (action === 'thing') {
    if (!name || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)) throw Error('Use npm run thing KIND -- --seed 0 --at ADDRESS');
    request.kind = name;
    request.at = values.at;
    request.seed = Number(values.seed ?? 0);
    if (!Number.isInteger(request.seed) || request.seed < 0 || request.seed > 0xffffffff) throw Error('Use an unsigned 32-bit seed');
  }
  if (action === 'replay') {
    if (!name) throw Error('Use npm run replay FILE');
    request.fault = JSON.parse(readFileSync(name, 'utf8'));
  }
  return { request, port, output: action === 'keep' ? name ?? 'fault.json' : undefined };
}

async function run() {
  const { request, port, output } = command(process.argv.slice(2));
  const url = new URL('http://localhost:' + port);
  let reply;
  try {
    reply = await fetch(new URL('/__almagest', url), {
      method: 'POST', headers: { 'X-Almagest': 'command' }, body: JSON.stringify(request), redirect: 'error',
    });
  } catch (error) {
    if (error.cause?.code !== 'ECONNREFUSED' || request.action === 'keep') throw Error('Run npm run dev and focus its page first', { cause: error });
    const { createServer } = await import('vite');
    const server = await createServer({ server: { port, strictPort: true, open: false } });
    await server.listen();
    server.ws.on('almagest:focus', function first(_, client) {
      server.ws.off('almagest:focus', first);
      client.send('almagest:command', request);
    });
    console.log('Open ' + new URL('/?menu=0', url) + ' through tools/gpu-safe');
    return;
  }
  const result = await reply.json();
  if (result.error) throw Error(result.error);
  if (output) {
    writeFileSync(output, JSON.stringify(result.fault), { flag: 'wx' });
    console.log('Saved ' + output);
  } else console.log(result);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run().catch(error => { console.error(error.message); process.exitCode = 1; });
}
