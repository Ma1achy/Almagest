"""Feather spacing law for physics/gas/gas-field.ts featherFrame.

Mandowara et al. 2022 (arXiv:2110.04108v2), table 4: feather spacing
along the arm (pc) at galactocentric radius R (kpc), remeasured from
La Vigne et al. 2006. Ranges are taken at their midpoints. Held-out
galaxies are reserved for evaluation and are dropped before the fit.

usage: python3 -I tools/dust/feather_spacing.py
"""
import numpy as np

TABLE4 = {
    'NGC 214': [(635, 4), (1235, 5), (1360, 2), (760, 3), (580, 3.5), (765, 6)],
    'NGC 628': [(320, .4), (470, 2.6), (820, 3)],
    'NGC 1241': [(980, (4.7 + 6.3) / 2)],
    'NGC 1300': [(990, 7.6), (1250, 9.5), (1200, 10), (1350, 11.5)],
    'NGC 1566': [(320, 3.6), (600, 4.3), (550, 6.5), (320, 6.7), (720, (7.9 + 10) / 2)],
    'NGC 2336': [(750, 6), (1250, 9), (670, 8), (1130, 11.5), (2000, 14.5)],
    'NGC 3177': [(80, .3), (170, .6)],
    'NGC 3433': [(230, 1), (390, 2.0), (500, 3.5), (720, 6.5), (520, 6.7), (790, (1.75 + 3) / 2), (520, 3.2)],
    'NGC 3631': [(600, (1.7 + 3.4) / 2), (940, (4.1 + 5.7) / 2), (700, (1.8 + 4.25) / 2), (1375, 4.75), (1040, 5)],
    'NGC 4254': [(610, (2.1 + 3.52) / 2), (1365, 3.4), (950, (5.4 + 8.1) / 2), (1000, 8.9), (1050, 14)],
    'NGC 4548': [(160, (1.8 + 3.3) / 2), (250, 3.63)],
    'NGC 4579': [(800, (5.6 + 8.2) / 2), (920, 11)],
    'NGC 4736': [(167, (1 + 1.3) / 2)],
    'NGC 5055': [(456, 1.85), (240, (1.95 + 2.7) / 2)],
    'NGC 5194': [(320, (.8 + 3.2) / 2), (470, (3.6 + 4.3) / 2), (270, (.6 + 2.9) / 2), (400, 3.7), (1310, 4.2)],
    'NGC 5236': [(410, 2.3), (465, 2.95), (577, 4.55), (733, 5.55), (830, 6.2)],
    'NGC 6890': [(310, (1.2 + 4.3) / 2)],
}
HELD_OUT = {'NGC 628', 'NGC 1300', 'NGC 4736', 'NGC 5055', 'NGC 5236'}

rows = [p for name, pts in TABLE4.items() if name not in HELD_OUT for p in pts]
spacing, radius = np.array(rows, float).T
b, a = np.polyfit(radius, spacing / 1000, 1)
rms = np.std(spacing / 1000 - (a + b * radius))
print(f'{len(TABLE4) - len(HELD_OUT)} galaxies, {len(rows)} spacings: '
      f'lambda = {a:.3f} kpc + {b:.4f} R, rms {rms:.3f} kpc')
