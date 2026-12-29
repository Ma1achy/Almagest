// The physics of one cell and of a crowd of them. Three things are invented (see INVENTED); everything else here is ordinary physics worked out from them.
// SI units unless a name says otherwise. Labels: KNOWN measured physics; DERIVED worked out here from it; BRIEF the owner's numbers; OURS chosen, with the reason beside it.
import { ln, exp, sqrt } from './num';
export const INVENTED = ['energy kept as neutrino mass', 'a plasma that holds itself together inside a cool shell', 'heat turned into one narrow line at 26 um, given off by one face'] as const;
export const C = 299792458, H = 6.62607015e-34, KB = 1.380649e-23, SB = 5.670374419e-8, GRAV = 6.6743e-11, AU = 1.495978707e11, PC = 3.0856775814913673e16, YEAR = 31557600, DAY = 86400;
export const SUN = { L: 3.828e26, M: 1.98841e30, R: 6.957e8, T: 5772 };
export interface CellKind { /** Body radius, m. */ r: number; /** Carbon in the shell, m thick in all, in `leaves` leaves a gap apart. */ coat: number; leaves: number; gap: number; /** K, held by the store. */ T: number; /** Drive line, m, and its width over its wavelength (OURS: a gas-like line, 1 in 300). */ line: number; width: number; /** Store when full, over the shell's own mass (OURS: 1, so a loaded cell weighs twice an empty one). */ store: number }
export const CELL: CellKind = { r: 5e-6, coat: 1e-7, leaves: 4, gap: 2.5e-7, T: 370, line: 2.6e-5, width: 1 / 300, store: 1 };
/** Carbon in one coat, kg. Graphite 2 200 kg/m3 (KNOWN) less a little for its folds: BRIEF gives 6e-14. */
export const coatMass = (c: CellKind = CELL): number => 4 * Math.PI * c.r * c.r * c.coat * 1910;
/** Planck's law, W/m2/sr/m. */
export const planck = (lam: number, T: number): number => { const x = H * C / (lam * KB * T); return x > 600 ? 0 : 2 * H * C * C / (lam ** 5 * (exp(x) - 1)); };
/** Heat the shell sheds: a true black body at T. */
export const shed = (c: CellKind = CELL): number => 4 * Math.PI * c.r * c.r * SB * c.T ** 4;
/** Starlight a cell takes in at a distance d (m) from the middle of a star. Near the surface light comes from half the sky; a sphere there gets the flux on its disc times this (DERIVED: 2(1-cos a)/sin^2 a). */
export const intake = (L: number, R: number, d: number, c: CellKind = CELL): number => { const s = Math.min(1, R / Math.max(d, R)), F = L / (4 * Math.PI * R * R); return Math.PI * c.r * c.r * F * 2 * (1 - sqrt(1 - s * s)); };
/** Outward push of light over pull of the star. Light on a black cell pushes by the net flux, L/(4 pi d2), so this does not depend on distance (DERIVED). */
export const lift = (L: number, M: number, load = 0, c: CellKind = CELL): number => (L * c.r * c.r) / (4 * GRAV * M * C * coatMass(c) * (1 + load));
/** Where intake meets the shell's own heat, m: inside, a cell fills its store; outside, it lives from it. */
export const feast = (L: number, c: CellKind = CELL): number => sqrt(L * Math.PI * c.r * c.r / (4 * Math.PI * shed(c)));
export const storeJ = (c: CellKind = CELL): number => c.store * coatMass(c) * C * C;
/** Days on the star to fill the store. Cover shades the layer (each place gets 1 - cover on average). */
export const feedDays = (L: number, R: number, cover = 0, c: CellKind = CELL): number => storeJ(c) / (intake(L, R, R, c) - shed(c)) / DAY / Math.max(0.05, 1 - cover);
/** Years a full cell stays warm in the dark. This, not speed, ends a voyage. */
export const warmYears = (c: CellKind = CELL): number => storeJ(c) / shed(c) / YEAR;
/** Drive pattern. A face 10 um wide cannot make a beam at 26 um: the best a source smaller than its wave can do is Huygens' pattern (1 + cos)^2 (KNOWN). 1/sr, integral 1. */
export const lobe = (cosine: number): number => 3 / (16 * Math.PI) * (1 + cosine) ** 2;
/** Share of the power that becomes push: mean cosine of the lobe (DERIVED, exactly 1/2). */
export const GRIP = 0.5;
export const drivePower = (accel: number, mass: number): number => accel * mass * C / GRIP;
/** Speed change a store of `share` buys, in units of c (rocket law with GRIP c for the exhaust; small speeds). */
export const reach = (share: number): number => GRIP * ln(1 + share);
/** One crossing, speeding up half way and braking the rest. d m, accel m/s2. */
export const crossing = (d: number, accel: number): { seconds: number; peak: number; share: number } => { const seconds = 2 * sqrt(d / accel), peak = accel * seconds / 2; return { seconds, peak, share: exp(2 * peak / (GRIP * C)) - 1 }; };
/** Cells that cover a share of a star of radius R, one deep. */
export const cells = (cover: number, R: number, c: CellKind = CELL): number => cover * 4 * R * R / (c.r * c.r);
/** The star's light with a share of it held back: the same share at every wavelength. */
export const dimmed = (L: number, cover: number): number => L * (1 - cover);
/** What cooling a planet feels before ice and cloud answer, K (T goes as the fourth root). For checks only: climate maps get the light, never this. */
export const bareCooling = (T: number, cover: number): number => T * (1 - sqrt(sqrt(1 - cover)));
