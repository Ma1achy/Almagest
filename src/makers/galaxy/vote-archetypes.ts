import type { Gz2ArchetypeRecord } from './from-votes-photometric';

export const GZ2_PEAK_VOTE_ARCHETYPES: readonly Gz2ArchetypeRecord[] = [
  {
    "id": "gz2_smooth",
    "label": "GZ2 · Smooth Round Elliptical (DR7 587739608639209641)",
    "objid": "587739608639209641",
    "ra": 215.8772,
    "dec": 28.3457,
    "seed": 658,
    "extras": {
      "q": 0.91,
      "pa": 24,
      "conc": 3.18,
      "gr": 0.94,
      "fdev": 0.96
    },
    "votesRaw": {
      "t01_smooth_or_features_a01_smooth_fraction": 0.98,
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.02,
      "t07_rounded_a16_completely_round_fraction": 0.92,
      "t07_rounded_a17_in_between_fraction": 0.08
    }
  },
  {
    "id": "gz2_spiral",
    "label": "GZ2 · Grand-Design 2-Arm Spiral (DR7 587722981742084144)",
    "objid": "587722981742084144",
    "ra": 184.5356,
    "dec": -1.0641,
    "seed": 4678,
    "extras": {
      "q": 0.84,
      "pa": 32,
      "wind": 1,
      "conc": 2.45,
      "gr": 0.56
    },
    "votesRaw": {
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.98,
      "t02_edgeon_a05_no_fraction": 0.99,
      "t03_bar_a07_no_bar_fraction": 0.92,
      "t04_spiral_a08_spiral_fraction": 0.99,
      "t05_bulge_prominence_a11_just_noticeable_fraction": 0.65,
      "t05_bulge_prominence_a12_obvious_fraction": 0.35,
      "t10_arms_winding_a29_medium_fraction": 0.78,
      "t10_arms_winding_a28_tight_fraction": 0.22,
      "t11_arms_number_a32_2_fraction": 0.96
    }
  },
  {
    "id": "gz2_barred",
    "label": "GZ2 · Strong Barred Spiral SBb (DR7 587722981750014126)",
    "objid": "587722981750014126",
    "ra": 202.7358,
    "dec": -1.1525,
    "seed": 6125,
    "extras": {
      "q": 0.79,
      "pa": 18,
      "wind": -1,
      "conc": 2.62,
      "gr": 0.66
    },
    "votesRaw": {
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.99,
      "t03_bar_a06_bar_fraction": 0.98,
      "t04_spiral_a08_spiral_fraction": 0.97,
      "t05_bulge_prominence_a12_obvious_fraction": 0.74,
      "t10_arms_winding_a29_medium_fraction": 0.72,
      "t11_arms_number_a32_2_fraction": 0.95
    }
  },
  {
    "id": "gz2_edge_on",
    "label": "GZ2 · Edge-On Boxy-Bulge Disc (DR7 587732771579953183)",
    "objid": "587732771579953183",
    "ra": 153.6757,
    "dec": 8.6011,
    "seed": 7090,
    "extras": {
      "q": 0.19,
      "pa": 42,
      "conc": 2.74,
      "gr": 0.68
    },
    "votesRaw": {
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.99,
      "t02_edgeon_a04_yes_fraction": 0.99,
      "t06_odd_a14_yes_fraction": 0.62,
      "t08_odd_feature_a38_dust_lane_fraction": 0.78,
      "t09_bulge_shape_a26_boxy_fraction": 0.68,
      "t09_bulge_shape_a25_rounded_fraction": 0.32
    }
  },
  {
    "id": "gz2_merger",
    "label": "GZ2 · Tidal Interacting Merger (DR7 587731514215432360)",
    "objid": "587731514215432360",
    "ra": 16.5832,
    "dec": 1.1393,
    "seed": 1074,
    "extras": {
      "q": 0.68,
      "pa": 28,
      "conc": 2.52,
      "gr": 0.52
    },
    "votesRaw": {
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.94,
      "t04_spiral_a08_spiral_fraction": 0.72,
      "t06_odd_a14_yes_fraction": 0.99,
      "t08_odd_feature_a24_merger_fraction": 0.96
    }
  },
  {
    "id": "gz2_ring",
    "label": "GZ2 · Resonance Ringed Galaxy (DR7 587722982285312179)",
    "objid": "587722982285312179",
    "ra": 199.114,
    "dec": -0.6791,
    "seed": 3403,
    "extras": {
      "q": 0.85,
      "pa": 12,
      "conc": 2.78,
      "gr": 0.72
    },
    "votesRaw": {
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.96,
      "t03_bar_a06_bar_fraction": 0.68,
      "t04_spiral_a08_spiral_fraction": 0.45,
      "t05_bulge_prominence_a12_obvious_fraction": 0.72,
      "t06_odd_a14_yes_fraction": 0.97,
      "t08_odd_feature_a19_ring_fraction": 0.95
    }
  },
  {
    "id": "gz2_irregular",
    "label": "GZ2 · Clumpy Blue Irregular (DR7 587732048403497138)",
    "objid": "587732048403497138",
    "ra": 130.0765,
    "dec": 40.7965,
    "seed": 8381,
    "extras": {
      "q": 0.64,
      "pa": 35,
      "conc": 2.12,
      "gr": 0.36
    },
    "votesRaw": {
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.95,
      "t04_spiral_a09_no_spiral_fraction": 0.72,
      "t05_bulge_prominence_a10_no_bulge_fraction": 0.88,
      "t06_odd_a14_yes_fraction": 0.94,
      "t08_odd_feature_a22_irregular_fraction": 0.93
    }
  },
  {
    "id": "gz2_many_arms",
    "label": "GZ2 · Multi-Arm (>4 Arms) Spiral (DR7 587729653428191602)",
    "objid": "587729653428191602",
    "ra": 258.2823,
    "dec": 29.5018,
    "seed": 2897,
    "extras": {
      "q": 0.86,
      "pa": 15,
      "wind": 1,
      "conc": 2.38,
      "gr": 0.51
    },
    "votesRaw": {
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.98,
      "t04_spiral_a08_spiral_fraction": 0.98,
      "t05_bulge_prominence_a11_just_noticeable_fraction": 0.76,
      "t10_arms_winding_a29_medium_fraction": 0.64,
      "t10_arms_winding_a30_loose_fraction": 0.36,
      "t11_arms_number_a36_more_than_4_fraction": 0.94
    }
  },
  {
    "id": "gz2_tight_arms",
    "label": "GZ2 · Tightly-Wound Sa Spiral (DR7 587725575886274642)",
    "objid": "587725575886274642",
    "ra": 256.7609,
    "dec": 64.326,
    "seed": 6994,
    "extras": {
      "q": 0.82,
      "pa": 22,
      "wind": -1,
      "conc": 2.86,
      "gr": 0.71
    },
    "votesRaw": {
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.98,
      "t04_spiral_a08_spiral_fraction": 0.98,
      "t05_bulge_prominence_a12_obvious_fraction": 0.62,
      "t05_bulge_prominence_a13_dominant_fraction": 0.38,
      "t10_arms_winding_a28_tight_fraction": 0.97,
      "t11_arms_number_a32_2_fraction": 0.82
    }
  },
  {
    "id": "gz2_loose_arms",
    "label": "GZ2 · Open Loosely-Wound Sc Spiral (DR7 587724648183234759)",
    "objid": "587724648183234759",
    "ra": 179.9344,
    "dec": -3.399,
    "seed": 7637,
    "extras": {
      "q": 0.78,
      "pa": 40,
      "wind": 1,
      "conc": 2.22,
      "gr": 0.44
    },
    "votesRaw": {
      "t01_smooth_or_features_a02_features_or_disk_fraction": 0.98,
      "t04_spiral_a08_spiral_fraction": 0.98,
      "t05_bulge_prominence_a10_no_bulge_fraction": 0.58,
      "t05_bulge_prominence_a11_just_noticeable_fraction": 0.42,
      "t10_arms_winding_a30_loose_fraction": 0.96,
      "t11_arms_number_a32_2_fraction": 0.88
    }
  }
];
