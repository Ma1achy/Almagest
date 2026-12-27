/** Cameras and lights of the old pictures of alien places, asked of their makers one after the other: into the file named (src/makers/alien/places/views.json). Run by a bundler; names given after the file are asked again, the others kept. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ALIENS, alienSoon } from '../../src/makers/alien/places';
import { camsOf, viewSaid } from './cams';

const [file, ...names] = process.argv.slice(2) as [string, ...string[]], had: Record<string, object> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
await Promise.all(ALIENS.map(id => alienSoon(id)));
for (const id of ALIENS) for (const cam of camsOf(id)) {
  const name = `${id}-${cam}`;
  if (names.length ? !names.includes(name) : name in had) continue;
  const t = performance.now(); had[name] = viewSaid(id, cam); console.log(name, Math.round(performance.now() - t), 'ms');
  writeFileSync(file, `{\n${Object.keys(had).sort().map(k => `${JSON.stringify(k)}:${JSON.stringify(had[k])}`).join(',\n')}\n}\n`);
}
