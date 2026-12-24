"""What telescope a view would need, and what a given one does. python3 optics.py prints the table of docs/endless-zoom.md."""
import numpy as np
PC, AU, LY = 3.0856775814913673e16, 1.495978707e11, 9.4607e15
H, C = 6.62607015e-34, 2.99792458e8


def aperture(detail, distance, lam=5.5e-7): """Metres of aperture to tell two points `detail` apart (Rayleigh)."""; return 1.22 * lam * distance / detail
def photons(T, D, theta, band=.1, eff=.3, lam=5.5e-7):
    """Per second and resolution element theta, from a black surface at T: brightness x band x solid angle x area."""
    B = 2 * H * C**2 / lam**5 / np.expm1(H * C / (lam * 1.380649e-23 * T)); return B * band * lam * theta**2 * np.pi / 4 * D**2 / (H * C / lam) * eff
def reflected(albedo, flux, D, theta, band=.1, eff=.3, lam=5.5e-7):
    """The same from a sunlit surface under `flux` W/m2 (a tenth of a Sun-like star's light lies in a tenth-wide green band)."""
    return albedo * flux * .13 * band / .1 / np.pi * theta**2 * np.pi / 4 * D**2 / (H * C / lam) * eff


SHOWCASE = [  # what, detail (m), distance (m), wavelength, light per second: how
    ('home planet: a crater 1 km wide on the Moon', 1e3, 3.844e8, 5.5e-7, ('r', .12, 1361)),
    ('wisp in nebula 284, 0.01 pc at 381 pc', .01 * PC, 381 * PC, 6.563e-7, None),
    ('nebula 8 as a whole, 0.5 pc detail at 3.1 Mpc', .5 * PC, 3.1e6 * PC, 6.563e-7, None),
    ('ionisation front, 100 au at 381 pc', 100 * AU, 381 * PC, 6.563e-7, None),
    ('disc of a Sun-like star at 10 pc, 20 elements across', 7e7, 10 * PC, 5.5e-7, ('b', 5700)),
    ('1000 km on a star at 10 pc', 1e6, 10 * PC, 5.5e-7, ('b', 5700)),
    ('sunspot group, 1e4 km, at 381 pc', 1e7, 381 * PC, 5.5e-7, ('b', 5700)),
    ('flare loop, 67 km, at 381 pc, 17.1 nm', 6.7e4, 381 * PC, 1.71e-8, None),
    ('continents of a planet at 3.62 pc, 500 km', 5e5, 3.62 * PC, 5.5e-7, ('r', .3, 1361)),
    ('coast of the same planet, 10 m', 10., 3.62 * PC, 5.5e-7, ('r', .3, 1361)),
    ('hot ring of a 4.3e6 Msun black hole at 8.2 kpc, 1.3 mm', 2.5e10, 8200 * PC, 1.3e-3, None),
]


def words(m): return f'{m:.2g} m' if m < 1e3 else f'{m / 1e3:,.3g} km' if m < 1e9 else f'{m / AU:.2g} au'


if __name__ == '__main__':
    print('| Showcase | Angle | Aperture, one dish or an array this wide | Photons a second and element at full aperture |\n|---|---|---|---|')
    for what, x, d, lam, light in SHOWCASE:
        D, th = aperture(x, d, lam), x / d; n = '' if not light else f'{photons(light[1], D, th, lam=lam) if light[0] == "b" else reflected(light[1], light[2], D, th, lam=lam):.2g}'
        print(f'| {what} | {th:.1e} rad | {words(D)} | {n or "-"} |')
