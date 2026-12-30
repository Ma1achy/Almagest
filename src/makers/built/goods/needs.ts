export interface Wanted { readonly use: 'food' | 'cloth' | 'vessel' | 'tool' | 'fire' | 'device'; readonly goods: readonly string[]; readonly kgPerHeadDay: number }

// source: FAO/WHO 2004, 8.8 MJ a head a day; Allen 2001, Explorations in Economic History 38: linen 3 to 5 m a year; OURS for pots, tools and devices
export const WANTED: readonly Wanted[] = [
  { use: 'food', goods: ['bread', 'flour', 'grain', 'dried fish', 'fish', 'meat', 'greens'], kgPerHeadDay: 1 },
  { use: 'cloth', goods: ['cloth', 'sea cloth', 'leather'], kgPerHeadDay: 0.004 },
  { use: 'vessel', goods: ['pots'], kgPerHeadDay: 0.006 },
  { use: 'tool', goods: ['press tools', 'tools', 'copper tools', 'copper', 'grown tools', 'iron'], kgPerHeadDay: 0.003 },
  { use: 'fire', goods: ['charcoal', 'wood', 'coal'], kgPerHeadDay: 1 },
  { use: 'device', goods: ['devices'], kgPerHeadDay: 0.0006 },
];
