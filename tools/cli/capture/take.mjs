import { createWriteStream, mkdirSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { join, resolve } from 'node:path';
import { createGzip } from 'node:zlib';
import { usage } from '../../../src/ui/verbs.mjs';

const NAME = /^[\w-]+$/;
const ask = (args, flags = {}) => ({ name: 'capture', args, flags });

async function pull(host, folder, key, size, pieceBytes) {
  const zipped = createGzip({ level: 1 }), file = createWriteStream(join(folder, key + '.bin.gz')), closed = once(file, 'close');
  zipped.pipe(file);
  for (let at = 0; at < size; at += pieceBytes) {
    const count = Math.min(pieceBytes, size - at), { base64 } = await host.run(ask([], { part: `${key}:${at}:${count}` }));
    if (!zipped.write(base64 ? Buffer.from(base64, 'base64') : Buffer.alloc(count))) await once(zipped, 'drain');
  }
  zipped.end();
  await closed;
}

export async function takeCapture(host, { args: [name = 'capture'], flags }) {
  if (!NAME.test(name)) usage('Name the capture with letters, figures, - and _');
  const folder = resolve(flags.out ?? 'capture-' + name);
  const { code, pieceBytes, ...manifest } = await host.run(ask([name]));
  try {
    mkdirSync(folder, { recursive: true });
    for (const [pass, text] of Object.entries(code)) writeFileSync(join(folder, pass + '.wgsl'), text);
    for (const [key, size] of Object.entries(manifest.buffers)) await pull(host, folder, key, size, pieceBytes);
    writeFileSync(join(folder, 'capture.json'), JSON.stringify(manifest, null, 1));
  } finally { await host.run(ask([], { end: true })); }
  return { folder, bytes: Object.values(manifest.buffers).reduce((sum, size) => sum + size, 0), passes: manifest.passes.map(pass => pass.name), late: manifest.late.length, faults: manifest.faults, next: `replay ${folder}` };
}
