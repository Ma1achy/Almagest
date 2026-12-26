import type { SolidBody } from '../../core/matter-types';

const body = (source: string, densityKgM3: number, youngPa: number, poisson: number, lossFactor: number, more: Partial<SolidBody> = {}): SolidBody => ({ densityKgM3, youngPa, poisson, lossFactor, looseHeap: false, source, ...more });
const loose = (source: string, densityKgM3: number, youngPa: number, poisson: number, lossFactor: number, grainDensityKgM3: number, flowResistivityPaSM2: number) => body(source, densityKgM3, youngPa, poisson, lossFactor, { looseHeap: true, grainDensityKgM3, flowResistivityPaSM2 });
// source: PRIOR: resistance to a flow of air, Pa s/m2, from memory of Embleton, Piercy and Daigle 1983, JASA 74, 1239 (snow 1e4 to 3e4, forest floor 2e4 to 8e4, pasture 1.5e5 to 3e5, sand 6e4 to 4e5, asphalt 3e7), and of tables for building stuffs.
const breathes = (flowResistivityPaSM2: number) => ({ flowResistivityPaSM2 });

const GRAINS = 'PRIOR: bulk and shear modulus of the mineral from memory of Mavko, Mukerji and Dvorkin, The Rock Physics Handbook; loss of a clean crystal a round number';
const ROCKS = 'PRIOR: middle of published laboratory ranges, from memory; loss from quality factors of dry rock';
const EARTHS = 'PRIOR: density as it lies and stiffness 2 rho vs^2 (1 + nu) from small-strain shear speeds of 60 to 250 m/s, from memory of soil dynamics tables; loss twice the damping ratio';
const SNOWS = 'PRIOR: from memory of Mellor 1975, A review of basic snow mechanics';
const HANDBOOK = 'PRIOR: from memory of handbook tables';
const LIVING = 'PRIOR: from memory of published ranges for moist tissue';
const LIKELY = 'PRIOR: a likely value, nobody has measured it';

export const BASALT = body(ROCKS, 2900, 70e9, 0.25, 0.008), SANDSTONE = body(ROCKS, 2300, 18e9, 0.2, 0.02, breathes(1e9)), SHALE = body(ROCKS, 2450, 20e9, 0.25, 0.02), SLATE = body(ROCKS, 2750, 80e9, 0.25, 0.006);
export const QUARTZ = body(GRAINS, 2650, 95.6e9, 0.08, 0.001), ORTHOCLASE = body(GRAINS, 2560, 39.7e9, 0.32, 0.003), ALBITE = body(GRAINS, 2630, 69e9, 0.35, 0.003), BIOTITE = body(GRAINS, 3050, 33.8e9, 0.36, 0.005), CALCITE = body(GRAINS, 2710, 84.3e9, 0.32, 0.002), CLAY_MINERAL = body(GRAINS, 2550, 24e9, 0.34, 0.01);
export const HAEMATITE = body(GRAINS, 5240, 217e9, 0.14, 0.002), GOETHITE = body(LIKELY, 4270, 150e9, 0.25, 0.005), FLINT = body(GRAINS, 2600, 75e9, 0.1, 0.002), HALITE = body(GRAINS, 2160, 37.3e9, 0.25, 0.003);
export const SOIL = loose(EARTHS, 1400, 6e7, 0.3, 0.1, 2650, 2e5), DUST = loose(EARTHS, 1300, 3.4e7, 0.3, 0.12, 2650, 4e5), SAND = loose(EARTHS, 1600, 9e7, 0.25, 0.06, 2650, 2e5), GRAVEL = loose(EARTHS, 1800, 2.8e8, 0.25, 0.05, 2650, 1e4), HUMUS = loose(EARTHS, 500, 5e6, 0.3, 0.2, 1500, 5e4), DRY_MUD = body(LIKELY, 1600, 1e9, 0.25, 0.05, breathes(5e6));
export const FRESH_SNOW = loose(SNOWS, 150, 1e6, 0.2, 0.3, 917, 1e4), OLD_SNOW = loose(SNOWS, 400, 2e8, 0.25, 0.1, 917, 3e4), ICE = body(HANDBOOK, 917, 9.3e9, 0.33, 0.01), BUBBLY_ICE = body(HANDBOOK, 880, 8e9, 0.33, 0.015), DRY_ICE = loose(LIKELY, 1200, 1e9, 0.3, 0.05, 1560, 3e4);
export const BRICK = body(HANDBOOK, 1900, 15e9, 0.2, 0.015, breathes(2e7)), HARD_BRICK = body(HANDBOOK, 2200, 25e9, 0.2, 0.01, breathes(5e7)), LIME_MORTAR = body(HANDBOOK, 1700, 5e9, 0.2, 0.02, breathes(1e7)), LIME_PLASTER = body(HANDBOOK, 1400, 4e9, 0.2, 0.02, breathes(1e7)), CONCRETE = body(HANDBOOK, 2300, 30e9, 0.2, 0.01, breathes(3e7)), GLAZED_CLAY = body(HANDBOOK, 2400, 65e9, 0.2, 0.003);
export const GLASS = body(HANDBOOK, 2500, 70e9, 0.23, 0.0015), SILICA_FOAM = body('PRIOR: tiles of silica fibre of 144 kg/m3, from memory of Shuttle tile data', 144, 1.7e8, 0.2, 0.01, breathes(1e6)), CERAMIC_COAT = body(LIKELY, 3500, 2e11, 0.22, 0.003), SILICON = body(HANDBOOK, 2330, 1.3e11, 0.22, 0.001);
export const SOFTWOOD = body(HANDBOOK, 450, 10e9, 0.35, 0.01, breathes(5e7)), DENSE_WOOD = body(HANDBOOK, 750, 15e9, 0.35, 0.01, breathes(1e8)), KNOT_WOOD = body(LIKELY, 1000, 8e9, 0.35, 0.02), OLD_WOOD = body(LIKELY, 430, 7e9, 0.35, 0.02, breathes(3e7)), BARK = body(LIVING, 500, 5e8, 0.3, 0.05, breathes(3e6));
export const LEAF = body(LIVING, 800, 2e8, 0.4, 0.1), DEAD_LEAF = body(LIVING, 400, 5e8, 0.35, 0.08, breathes(4e4)), MOSS = loose(LIKELY, 50, 1e5, 0.2, 0.4, 1000, 4e4), LICHEN = body(LIKELY, 600, 1e8, 0.3, 0.1, breathes(1e5));
export const HIDE = body(LIVING, 1100, 5e7, 0.45, 0.15), HORN = body('PRIOR: keratin and chitin, from memory of published ranges', 1300, 4e9, 0.35, 0.05), BONE = body(LIVING, 1800, 15e9, 0.3, 0.03);
export const PAINT_COAT = body(HANDBOOK, 1400, 3e9, 0.35, 0.04), BITUMEN = body(HANDBOOK, 1030, 5e8, 0.4, 0.3), RUBBER = body(HANDBOOK, 1150, 5e6, 0.49, 0.1), CARBON = body(HANDBOOK, 1600, 6e10, 0.3, 0.005), PLASTIC_FILM = body(HANDBOOK, 1420, 2.5e9, 0.34, 0.03), WOVEN = body(LIKELY, 1300, 1e8, 0.3, 0.1, breathes(5e4));
export const ALUMINIUM = body(HANDBOOK, 2700, 7e10, 0.33, 0.001), STEEL = body(HANDBOOK, 7850, 2e11, 0.3, 0.001), IRON = body(HANDBOOK, 7870, 2.05e11, 0.29, 0.002), GOLD = body(HANDBOOK, 19300, 7.8e10, 0.42, 0.001), COPPER = body(HANDBOOK, 8960, 1.17e11, 0.34, 0.002);
export const MILL_SCALE = body(GRAINS, 5200, 2.3e11, 0.26, 0.003), RUST = body(LIKELY, 3500, 5e10, 0.25, 0.02), PATINA = body(LIKELY, 3900, 6e10, 0.3, 0.01);
