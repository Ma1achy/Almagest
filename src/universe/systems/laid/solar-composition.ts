interface Composition {
  readonly ironShare: number;
  readonly waterShare: number;
  readonly gasShare: number;
}

// source: ESTIMATE, interior inversions used in the existing Solar interior presets; iron-equivalent and water mass fractions of heavy material.
// source: NASA geodesy and planetary interior summaries, broad inversion ranges: Mercury iron .6–.75, Venus .25–.35, Moon .01–.05, Mars .18–.28; giant heavy-element fractions vary by model.
export const SOLAR_COMPOSITION = {
  Sun: { ironShare: 0, waterShare: 0, gasShare: 1 },
  Mercury: { ironShare: .68, waterShare: 0, gasShare: 0 },
  Venus: { ironShare: .31, waterShare: 0, gasShare: 0 },
  // source: McDonough 2003 Earth core mass fraction .325; USGS about 1.4e21 kg of surface water.
  Earth: { ironShare: .325, waterShare: .00023, gasShare: 0 },
  Moon: { ironShare: .03, waterShare: 0, gasShare: 0 },
  Mars: { ironShare: .24, waterShare: .00005, gasShare: 0 },
  Jupiter: { ironShare: .28, waterShare: .35, gasShare: .92 },
  Saturn: { ironShare: .28, waterShare: .40, gasShare: .80 },
  Uranus: { ironShare: .14, waterShare: .68, gasShare: .13 },
  Neptune: { ironShare: .15, waterShare: .68, gasShare: .11 },
  // source: ESTIMATE, Galileo/Cassini/New Horizons gravity and density inversions; iron ±.1 and water ±.15 in poorly constrained icy bodies.
  Io: { ironShare: .20, waterShare: 0, gasShare: 0 },
  Europa: { ironShare: .18, waterShare: .08, gasShare: 0 },
  Ganymede: { ironShare: .22, waterShare: .46, gasShare: 0 },
  Callisto: { ironShare: .13, waterShare: .50, gasShare: 0 },
  Titan: { ironShare: .12, waterShare: .50, gasShare: 0 },
  Triton: { ironShare: .12, waterShare: .30, gasShare: 0 },
  Pluto: { ironShare: .15, waterShare: .30, gasShare: 0 },
  Charon: { ironShare: .12, waterShare: .45, gasShare: 0 },
  // source: ESTIMATE, Dawn density/mineralogy and Giotto dust-to-gas measurements; Ceres water .15–.30, Vesta comparatively dry, Halley water-equivalent ice .2–.5.
  Ceres: { ironShare: .14, waterShare: .22, gasShare: 0 },
  Vesta: { ironShare: .18, waterShare: 0, gasShare: 0 },
  Halley: { ironShare: .08, waterShare: .35, gasShare: 0 },
} satisfies Readonly<Record<string, Composition>>;
