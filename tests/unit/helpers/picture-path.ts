import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

export function picturePath(name: string): string | undefined {
  const folder = process.env.ALMAGEST_PICTURES;
  if (!folder) return undefined;
  const path = join(folder, name);
  mkdirSync(dirname(path), { recursive: true });
  return path;
}
