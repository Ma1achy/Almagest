/** Cameras and lights of the old pictures of alien places, asked of their makers one after the other: into the file named (src/alien/views.json). Run by a bundler; names given after the file are asked again, the others kept. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isOther } from '../../src/alien/others';
import { isCousin } from '../../src/alien/cousins';
import { ALIENS, OF_HOLM, alienScene, alienSoon, isWild } from '../../src/alien/places';
import { type TableView, tableCamera } from '../../src/alien/sky-isles';
import { PLACES } from '../../src/alien/old/wild-worlds/places.ts';

const [file, ...names] = process.argv.slice(2) as [string, ...string[]], had: Record<string, object> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
await Promise.all(ALIENS.map(id => alienSoon(id)));
for (const id of ALIENS) for (const cam of isWild(id) ? Object.keys(PLACES[id]!.cams) : isCousin(id) ? ['eye', 'wide', 'close'] : isOther(id) ? ['stand', 'wide', 'close'] : OF_HOLM[id] ?? ['']) {
  const name = `${id}-${cam}`;
  if (names.length ? !names.includes(name) : name in had) continue;
  const t = performance.now(), view: object = id === 'table' ? tableCamera(cam as TableView) : alienScene({ id, ...cam && { cam } }).view;
  // Old views name pictures by where they lay on the machine that made them.
  had[name] = JSON.parse(JSON.stringify(view).replaceAll(/"[^"]*\/(plates\/[^"]*)"/g, '"$1"')) as object; console.log(name, Math.round(performance.now() - t), 'ms');
  writeFileSync(file, `{\n${Object.keys(had).sort().map(k => `${JSON.stringify(k)}:${JSON.stringify(had[k])}`).join(',\n')}\n}\n`);
}
