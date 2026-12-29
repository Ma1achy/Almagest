import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { try { return await n(s, c); } catch (e) { for (const t of ['.ts', '/index.ts']) try { return await n(s + t, c); } catch {} throw e; } }
export async function load(u, c, n) { if (u.endsWith('?raw')) return { format: 'module', shortCircuit: true, source: 'export default ""' }; if (u.endsWith('.json')) return n(u, { ...c, format: 'json', importAttributes: { type: 'json' } }); return n(u, c); }`));
