import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** A file of the folder changed after this moment, if there is one. */
export const newerThan = (folder, ms) => readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter(e => e.isFile()).map(e => join(e.parentPath, e.name)).find(file => statSync(file).mtimeMs > ms);
