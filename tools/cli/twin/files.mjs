import { readFile } from 'node:fs/promises';

export const fetchWithFiles = beyond => async (asked, options) => {
  const url = String(asked?.url ?? asked);
  if (!url.startsWith('file:')) return beyond(asked, options);
  const read = await readFile(new URL(url)).then(bytes => ({ bytes }), error => ({ error }));
  if (read.bytes) return new Response(read.bytes);
  if (read.error.code === 'ENOENT') return new Response(null, { status: 404 });
  throw read.error;
};
