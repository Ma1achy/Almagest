/** What a record says of its world, as it stands there, for the page of that world. All of it is imagined. */
import { read, type World } from '../atlas/record';

const line = (...t: string[]) => t.filter(Boolean).map(s => s.trim()).map(s => s[0]!.toUpperCase() + s.slice(1)).map(s => /[.!?]$/.test(s) ? s : s + '.').join(' ');
export function wordsOf(id: string): { name: string; parts: string[] } {
  const w: World = read(id), l = w.life, p = w.people;
  return { name: w.name, parts: [line(w.title), line(w.idea), line(w.see, w.later), 'Ground: ' + line(w.ground), 'Weather: ' + line(w.weather), 'Sky: ' + line(w.sky),
    ...l ? ['Life: ' + line(l.plans, l.web, l.moves)] : [], ...p ? ['Builders: ' + line(p.who, p.high, p.build, p.why), ...p.ruins ? ['Ruins: ' + line(p.ruins)] : []] : []] };
}
