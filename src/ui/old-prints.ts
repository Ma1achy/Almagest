/**
 * How the old picture of each place that opens by name was developed, by the words of its own record: the film (graph/looks.ts OLD_FILMS) and what its program was told with it (body/scene.ts `printed`).
 * alien-  studio-worlds/draw.ts: `film` of its stage; studio-life/place.ts `shot`: `film`; aliens-2/places.ts and aliens-vesper/places.ts: `develop`; the others the words `stops`, `auto`, `adapt` of their views, by living-ground/develop.py.
 * place-  living-places/run.ts (`l-`, always `auto`), living-ground/places.ts (`p-`, `c-`: `auto` and `comp`) and scenes.ts (`s-`, its first pictures, by the card); `bog` by cinematic-light/shots.ts `moon-bog`.
 *         Peoples and their tools, `develop` of each view; near worlds (earth-cousins/shoot.sh) by the word `expose`; other-life/scenes.ts `film`; sky-islands/dev.sh, without a word of its own; planet-ocean/isle.sh and src/isle/views.rs `film`;
 *         rock-world/film/develop.py as its README has it.
 * age-    dinosaurs/finals.txt, column `st`, and impact.sh.
 * ground- ground-close/stops.txt; the valley, the beech wood and the mountain lake by photo-real/camera.py.
 */
import { isCousin } from '../alien/cousins';
import { isOther } from '../alien/others';
import { type AlienView, isFolk, isLife, isPeopled, isStudio, isTooled, isWild, oldView, stageOf } from '../alien/places';
import { isDark } from '../alien/rock-world';
import { type IsleView, isIsle, isleOf } from '../alien-seas/isles';
import { readPlace } from '../alien/old/studio-life/place.ts';
import type { AgeCast } from '../fauna/cast/worlds';
import type { LivingId } from '../flora/sites/all';
import type { Maker as StonyId } from '../ground/core';
import { STREAMS } from '../ground/streams';
import type { BodyScene } from '../photometric/body/scene';

type Print = Pick<BodyScene, 'film' | 'printed' | 'exposed'>;
type Told = NonNullable<BodyScene['printed']>;
const words = (w: { stops?: unknown; adapt?: unknown; auto?: unknown }): Told => ({ ...w.stops ? { stops: Number(w.stops) } : {}, ...w.adapt ? { adapt: Number(w.adapt) } : {}, ...w.auto ? { auto: true as const } : {} });
/** aliens-2/places.ts, `develop` of each. */
const DESIGNED: Readonly<Record<string, Told>> = { plain: { stops: 0.35 }, gorge: { stops: 0.15 }, garden: {}, shade: { stops: -1, contrast: 1.6 }, edge: { stops: 0.8 } };
const ISLES: Readonly<Partial<Record<IsleView, number>>> = { below: -0.5, storm: -0.9, cave: -1.1, night: -1.9, 'close-quill': 0.1, 'close-root': 0.1, 'old-below': -0.4, side: -0.3 };
/** The words of cinematic-light/develop.py. */
const developed = (d: Readonly<Record<string, string | number>> = {}): Told => {
  const list = (s: string | number | undefined) => typeof s === 'string' ? s.split(',').map(Number) : undefined, stops = Number(d.zone ?? 0) + Number(d.stops ?? 0), box = list(d.meter), light = list(d.light);
  return { ...stops ? { stops } : {}, ...d.contrast ? { contrast: Number(d.contrast) } : {}, ...d.warm ? { warm: Number(d.warm) } : {}, ...light ? { light: light as [number, number, number] } : {}, ...box ? { box: box as [number, number, number, number] } : {} };
};
/** Light of a black body at .55 um, W m-2 sr-1 um-1: what other-life/develop.py counts in. */
const green = (kelvin: number) => 1.191043e8 / (0.55 ** 5 * Math.expm1(14387.77 / (0.55 * kelvin)));

export function alienPrint(v: AlienView): Print {
  const { id } = v;
  if (isStudio(id)) { const f = (stageOf(id) as { film?: { zone?: number; meter?: readonly number[] } }).film; return { film: 'studio-worlds', printed: { ...f?.zone ? { stops: f.zone } : {}, ...f?.meter ? { box: f.meter as [number, number, number, number] } : {} } }; }
  if (isLife(id)) {
    const { film, sky } = readPlace(id), { ev = 0, auto = 1 } = (film ?? {}) as { ev?: number; auto?: number };
    return auto ? { film: 'other-life', printed: { stops: ev } } : { film: 'other-life', exposed: ev + Math.log2(green(sky.star[0]) * sky.star[1] / Math.PI) };
  }
  if (id in DESIGNED) return { film: 'cinematic-light', printed: DESIGNED[id] };
  if (isIsle(id)) return { film: 'studio-worlds', printed: { stops: ISLES[isleOf(id)] ?? 0.2 } };
  if (id === 'table') return { film: 'studio-worlds', printed: {} };
  if (isDark(id)) return { film: 'rock-world', printed: { stops: -2.4 } };
  const w = oldView(v) as Record<string, unknown>, told = w.develop as Record<string, string | number> | undefined;
  if (isOther(id)) return { film: 'other-life', printed: { stops: Number(told?.ev ?? 0) } };
  if (isPeopled(id) || isTooled(id) || isFolk(id)) return { film: 'cinematic-light', printed: developed(told) };
  if (isCousin(id)) return { film: 'living-ground', printed: words({ stops: w.expose, auto: 1 }) };
  if (id.startsWith('at-') || id === 'company') return { film: 'cinematic-light', printed: { warm: 0.45, ...words({ stops: w.stops }) } };
  return { film: isWild(id) ? 'wild-worlds' : 'living-ground', printed: words(w) };
}
const AGES: Readonly<Partial<Record<AgeCast, number>>> = { 'hell-creek': 1.2, 'jurassic-plain': 1.2, 'jehol-lake': 1.2, flier: 0.8, 'w34-spanneck': 1.2, 'w34-tallwalker': 1.2, 'w34-twintail': 1.2, 'w34-reedhorn': 1.2, 'w30-kilnback': 1, 'ossar-hall': 1.4 };
/** The last day has a light that does not depend on the picture, .12 of the raw one, in which the sun sends 19.6. */
export const agePrint = (c: AgeCast): Print => c === 'last-day' ? { film: 'cinematic-light', exposed: Math.log2(0.12 * 19.6 / Math.PI) } : { film: 'cinematic-light', printed: { ...AGES[c] ? { stops: AGES[c] } : {} } };
/** Stops that living-ground/setup.ts gave its first pictures for the crowns over the eye (`-log2(.08 + .92 open)`) and their own. */
const FIRST: Readonly<Record<string, number>> = { 's-wood': 1.74, 's-wood-autumn': 1.54, 's-meadow': 0.02, 's-edge': 0.06, 's-edge-autumn': 0.03, 's-redwoods': 1.6, 's-desert': 0.01, 's-heavy': 0.32 };
/** Words of the records of the others that are not 0; the page does not ask their makers for them (tests/unit/old-prints.test.ts holds them together). */
const WORDS: Readonly<Record<string, Told>> = {
  'p-savanna': { stops: -0.7 }, 'p-reeds': { stops: -0.55 }, 'p-winter': { stops: 1.15 }, 'p-redstar': { adapt: 0.45 }, 'l-rainforest': { stops: -0.1 }, 'l-rainforest-1m': { stops: -0.1 }, 'l-rainforest-hill': { stops: -0.1 }, 'l-rainforest-1km': { stops: -0.1 },
  'l-cloud-forest': { stops: 0.35 }, 'l-wet-woods': { stops: 0.35 }, 'l-steppe': { stops: 0.3 }, 'l-winter': { stops: 1 }, 'l-year-summer': { stops: 0.2 }, 'l-year-autumn': { stops: 0.25 }, 'l-year-winter': { stops: 0.8 },
  'l-day-dawn': { stops: 0.8 }, 'l-day-noon': { stops: 0.2 }, 'l-day-dusk': { stops: -0.8 }, 'l-day-moon': { night: 1 }, 'l-sky-fog': { stops: 1.2 },
};
export function livingPrint(id: LivingId): Print {
  if (id === 'bog') return { film: 'cinematic-light', printed: { stops: 0.5 } };
  if (id.startsWith('s-') || id === 'autumn wood') return { film: 'living-ground-1', printed: { stops: FIRST[id === 'autumn wood' ? 's-wood-autumn' : id] ?? 0, ...id === 's-alien' ? { adapt: 0.45 } : {} } };
  return { film: 'living-ground', printed: { auto: true, ...WORDS[id] } };
}
const STOPS: Readonly<Record<string, Told>> = { europa: { stops: -1.05 }, io: { stops: -0.85 }, titan: { stops: -0.9, adapt: 0.2 }, moon: { stops: 0.9 }, snow: { stops: -0.15 }, glacier: { stops: -0.3 }, salt: { stops: -0.35 }, mars: { stops: 0.1, adapt: 0.6 } };
/** Rivers, falls and lakes: planet-rivers/shot.sh, by the file ground-close/develop.py had on that branch, .45 of a stop lighter. */
export const stonyPrint = (id: StonyId): Print => id in STREAMS ? { film: 'living-ground-1' } : id === 'valley' || id === 'beech wood' || id === 'mountain lake' ? { film: 'photo-real' } : { film: 'ground-close', printed: STOPS[id] ?? {} };
