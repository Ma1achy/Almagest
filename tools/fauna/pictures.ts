/**
 * The list of pictures to draw of every living thing beside its old one, docs/ports/creature-pictures.json: node tools/fauna/run.mjs tools/fauna/pictures.ts FOLDER-OF-THE-OLD-PICTURES.
 * `thing` or `alien` is what tools/kinds/capture.mjs asks the page for; the camera is that scene's own, written out where no ground must be made first. `old`: the picture of the makers, below that folder; `part`: which part of it
 * shows this one, x, y, width and height as shares; `size`: of the old picture or that part. No `old`: none was ever kept.
 */
import { closeSync, existsSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import { SCENES } from '../../src/kinds/scenes';
import { REEFS } from '../../src/reef/places';
import { SEAS } from '../../src/alien-seas/seas';

type Part = readonly [number, number, number, number];
interface Shot { id: string; one: boolean; thing?: { kind: string; scene: string }; alien?: { id: string; cam?: string }; camera?: { eye: readonly number[]; to: readonly number[]; fovDeg: number; sun: { heightDeg: number; azimuthDeg: number } }; old?: string; part?: Part; note?: string; size: readonly [number, number]; clip?: true }
const dir = process.argv[2]!, all: Shot[] = [], r = (v: number) => Math.round(v * 1e3) / 1e3;
/** Width and height of a PNG or JPEG by its head. */
function sizeOf(file: string): [number, number] | undefined {
  const b = Buffer.alloc(1 << 16), f = openSync(file, 'r'), n = readSync(f, b, 0, b.length, 0); closeSync(f);
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  for (let i = 2; i < n - 9 && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1]! >= 0xc0 && b[i + 1]! <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
  return undefined;
}
const find = (like: string): string | undefined => ['', '.png', '.jpg', '.mp4'].map(e => like + e).find(f => /\.\w+$/.test(f) && existsSync(`${dir}/${f}`));
/** Rows of the sheet of the ten designs of the leaf walls: first idea left, what it became right. */
const LEAVES = ['veil', 'deadfall', 'grove', 'scroll', 'dabble', 'coatrack', 'cortege', 'fanhand', 'shadeglider', 'lanternbell'], JUDGED: Readonly<Record<string, Part>> = { shade: [0, 0, 0.5, 0.5], gorge: [0.5, 0, 0.5, 0.5], plain: [0, 0.5, 0.5, 0.5], garden: [0.5, 0.5, 0.5, 0.5] };
const PANEL: Readonly<Record<string, string>> = { weir: 'gorge', moorling: 'gorge', threestep: 'plain', glazier: 'garden', lampfisher: 'shade' };
function oldOf(kind: string, name: string, like?: string): Pick<Shot, 'old' | 'part' | 'note'> {
  const [a, b] = name.split(' ') as [string, string?], sheet = 'aliens-vesper-images/silhouettes-first-now-1.png', judged = 'aliens-2-images/rounds/r5-first-judged.png';
  if (kind === 'alien-animal' && !like) {
    if (a === 'first') { const n = LEAVES.indexOf(name.slice(6).replaceAll(' ', '')); return n >= 0 ? { old: sheet, part: [0, n / 10, 0.5, 0.1], note: 'black shape: only the outline can be compared' } : { old: 'aliens-2-images/silhouettes-1.png', note: 'black shape on a sheet: only the outline can be compared' }; }
    if (a === 'in') return b && JUDGED[b] ? { old: judged, part: JUDGED[b] } : {};
    const n = LEAVES.indexOf(a); if (n >= 0) return { old: sheet, part: [0.5, n / 10, 0.5, 0.1], note: 'black shape: only the outline can be compared' };
    if (PANEL[a]) return { old: judged, part: JUDGED[PANEL[a]]!, note: 'the same animal in its place; the scene has it alone' };
    return {};
  }
  if (!like) return {};
  const old = find(/ (body|face)$/.test(name) ? like.replace('-place', `-${b}`) : like); if (!old) return { note: `no such picture: ${like}` };
  if (/-(1|2)$/.test(name) && old.includes('/sheets/')) return { old, part: [0, name.endsWith('1') ? 0 : 0.5, 1, 0.5] };
  return { old, ...name.startsWith('all sea beast') && { note: `one of thirteen on a sheet, by its name` } };
}
const put = (s: Omit<Shot, 'size'>): void => {
  const whole = s.old && !s.old.endsWith('.mp4') ? sizeOf(`${dir}/${s.old}`) : undefined, size = whole && s.note?.startsWith('black') ? [800, 500] as const : whole ? [Math.round(whole[0] * (s.part?.[2] ?? 1)), Math.round(whole[1] * (s.part?.[3] ?? 1))] as const : s.old ? [1280, 720] as const : [1000, 625] as const;
  all.push({ ...s, size, ...s.old?.endsWith('.mp4') && { clip: true } });
};
/** Scenes with one body, or a few of one kind, and no place about them. */
const single = (kind: string, name: string): boolean => kind === 'reptile' || /^near-|^all sea (beast|hand)| body$| face$|^(horse|wolf|flier|scale|glide|run|walk)/.test(name) || kind === 'alien-animal' && !/^in |^(ember|stilt|deepair|longwinter|fowlisle|goldlea|ossar|sheet|plants|family|worlds|mix|walk|tarn|amber|ruby|fair|swim|sail|nets|w3\d)/.test(name);
for (const kind of ['alien-animal', 'animal', 'reptile', 'sea-life', 'rock-place']) for (const s of SCENES[kind]!) {
  const t = Date.now(); let camera: Shot['camera'], why = ''; if (single(kind, s.name) && kind !== 'sea-life' && !/ (body|face)$/.test(s.name)) try { camera = { eye: s.eye.map(r), to: s.to.map(r), fovDeg: r(s.fovDeg), sun: { heightDeg: r(s.sun.heightDeg), azimuthDeg: r(s.sun.azimuthDeg) } }; } catch (e) { why = (e as Error).message.slice(0, 90); }
  if (Date.now() - t > 2000) console.log(s.name, Date.now() - t, 'ms');
  const o = oldOf(kind, s.name, s.like?.[0]); put({ id: `${kind} ${s.name}`.replaceAll(' ', '-'), one: single(kind, s.name), thing: { kind, scene: s.name }, ...camera && { camera }, ...o, ...why && { note: `cannot be drawn yet: ${why}` } });
}
for (const [id, cams] of Object.entries(REEFS)) for (const cam of cams) put({ id: `reef-${cam}`, one: false, alien: { id, cam }, old: `reef-life-images/${cam}.png` });
all.sort((a, b) => Number(b.one) - Number(a.one) || Number(!!b.old) - Number(!!a.old));
writeFileSync('docs/ports/creature-pictures.json', `[\n${all.map(s => JSON.stringify(s)).join(',\n')}\n]\n`);
console.log(all.length, 'pictures;', all.filter(s => s.one).length, 'of one creature;', all.filter(s => s.old).length, 'with an old one;', SEAS.length, 'seas;', all.filter(s => s.note?.startsWith('no such')).map(s => s.note), all.filter(s => s.note?.startsWith('cannot')).map(s => `${s.id}: ${s.note}`));
