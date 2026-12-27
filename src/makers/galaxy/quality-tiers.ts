export type QualityTierId = "desktop_96k" | "laptop_32k" | "ultra_180k";

export const TIERS = {
  "scrub": {
    "nStellarMacro": 3200,
    "nDustMacro": 1600,
    "baseResolvedStars": 6000,
    "octreeDynamicCap": 8000
  },
  "desktop_96k": {
    "nStellarMacro": 8400,
    "nDustMacro": 4600,
    "baseResolvedStars": 26000,
    "octreeDynamicCap": 76000
  },
  "laptop_32k": {
    "nStellarMacro": 4600,
    "nDustMacro": 2400,
    "baseResolvedStars": 11000,
    "octreeDynamicCap": 14000
  },
  "ultra_180k": {
    "nStellarMacro": 13500,
    "nDustMacro": 7200,
    "baseResolvedStars": 48000,
    "octreeDynamicCap": 96000
  }
} as const;
