/** Pictures for a page that cannot draw: three that this engine drew, which come with the page, then the visitor's own. */
import { heard } from '../core/spawn';
import type { Digicam } from './digicam';

const OURS = [['start', 'Milky Way, from inside'], ['flight', 'Milky Way, from its edge'], ['merger', 'Two galaxies meeting']] as const;
export interface Stills { name: string; at: number; of: number; step(d: number): void }
export async function keptPictures(m: Digicam, get: (url: string) => Promise<Response> = url => fetch(url), base = import.meta.env?.BASE_URL ?? '/'): Promise<void> {
  const all = (): { name: string; file(): Promise<Blob> }[] => [
    ...OURS.map(([id, name]) => ({ name, file: async () => { const r = await get(`${base}kept/${id}.webp`); if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.blob(); } })),
    ...m.pictures.filter(p => p.file).map(p => ({ name: p.name, file: async () => p.file! }))];
  let asked = 0;
  const show = async (n: number) => {
    const list = all(), at = (n % list.length + list.length) % list.length, mine = ++asked, x = list[at]!;
    let file: Blob; try { file = await x.file(); } catch (e) { console.error(e); return; }
    // The engine may have come meanwhile, or another picture been asked for.
    if (mine !== asked || m.engine || !m.fault) return;
    m.out.show?.(file); m.stills = { name: x.name, at, of: list.length, step: d => { m.sound('detent'); heard(show(at + d), 'The next picture could not be shown'); } }; m.touch();
  };
  await show(0);
}
