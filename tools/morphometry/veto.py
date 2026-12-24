"""Held-out galaxies: nothing within one degree is ever opened."""

import numpy as np

# Approximate J2000 degrees. Deliberately broad one-degree veto including both Mice.
# M81 and NGC 5474 were missing before 23 December 2026: older tables need `allowed` again.
VETO = {
    "628": (24.174, 15.784),
    "1300": (49.921, -19.412),
    "891": (35.639, 42.349),
    "M101": (210.802, 54.349),
    "M82": (148.969, 69.68),
    "Mice": (191.54, 30.73),
    "3351": (160.99, 11.704),
    "4321": (185.729, 15.822),
    "2403": (114.214, 65.603),
    "Sombrero": (189.998, -11.623),
    "5907": (228.974, 56.328),
    "M63": (198.956, 42.03),
    "M94": (192.721, 41.12),
    "M83": (204.254, -29.866),
    "M81": (148.888, 69.065),
    "5474": (211.257, 53.662),
}


def allowed(ra, dec):
    if not (0 <= ra < 360 and -90 <= dec <= 90):
        raise ValueError("invalid sky coordinates")
    lon, lat = np.deg2rad(list(VETO.values())).T
    r, d = np.deg2rad([ra, dec])
    return np.all(
        np.sin(lat) * np.sin(d) + np.cos(lat) * np.cos(d) * np.cos(lon - r)
        < np.cos(np.deg2rad(1))
    )
