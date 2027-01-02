interface SolarLight {
  readonly bondAlbedo: number;
  readonly intrinsicFluxWm2?: number;
  readonly tide?: number;
}

// source: NASA Planetary Fact Sheets, Bond albedos; geometric albedos are not interchangeable with these.
export const SOLAR_LIGHT: Readonly<Partial<Record<string, SolarLight>>> = {
  Mercury: { bondAlbedo: .088 },
  Venus: { bondAlbedo: .76 },
  // source: Davies & Davies 2010, Earth global heat flow of 47 ± 2 TW over 5.1e14 m².
  Earth: { bondAlbedo: .306, intrinsicFluxWm2: .092 },
  Moon: { bondAlbedo: .11 },
  Mars: { bondAlbedo: .25 },
  // source: Li et al. 2018, Nature Communications 9, 3709, Cassini: .503 ± .012 and 7.485 ± .160 W/m², in place of .343 and 5.444 of Pioneer and Voyager, which the NASA sheet still has.
  Jupiter: { bondAlbedo: .503, intrinsicFluxWm2: 7.485 },
  // source: Hanel et al. 1983, Voyager Saturn infrared energy balance, 2.84 W/m².
  Saturn: { bondAlbedo: .342, intrinsicFluxWm2: 2.84 },
  // source: Pearl et al. 1990 and Pearl & Conrath 1991, Voyager heat budgets in W/m². Uranus a low-confidence estimate (±.047).
  Uranus: { bondAlbedo: .30, intrinsicFluxWm2: .042 },
  Neptune: { bondAlbedo: .29, intrinsicFluxWm2: .433 },
  // source: NASA satellite fact sheets, approximate Bond albedos; Io heat loss from Veeder et al. 2012, mostly tidal (about 2–3 W/m²).
  Io: { bondAlbedo: .63, tide: 2 },
  // source: ESTIMATE, Europa tidal dissipation model range .01–.1 W/m²; Ganymede past resonance is not a current flux measurement.
  Europa: { bondAlbedo: .67, tide: .05 },
  Ganymede: { bondAlbedo: .43 },
  Callisto: { bondAlbedo: .17 },
  Titan: { bondAlbedo: .27 },
  Triton: { bondAlbedo: .76 },
  // source: New Horizons/Dawn photometry. ESTIMATE, bolometric albedo varies with the phase integral and terrain; Pluto .6–.8, Charon .15–.35, Ceres .02–.06, Vesta .12–.23.
  Pluto: { bondAlbedo: .72 },
  Charon: { bondAlbedo: .25 },
  Ceres: { bondAlbedo: .034 },
  Vesta: { bondAlbedo: .18 },
  // source: ESTIMATE from Giotto visible photometry and a low phase integral, Bond albedo .01–.05.
  Halley: { bondAlbedo: .02 },
};
