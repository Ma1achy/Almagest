"""The grid of the element emissivity table, shared by its readers."""
import numpy as np

SYMBOLS = 'h he li be b c n o f ne na mg al si p s cl ar k ca sc ti v cr mn fe co ni cu zn'.split()
LOGT = np.round(np.arange(4.0, 9.01, 0.1), 2)     # K: AtomDB's own 51 temperatures
# Photon energy, eV: bins 2 % wide from 1 mm to 200 keV.
E_LO, E_HI, DLN = 1.24e-3, 2e5, 0.02
N_E = int(np.ceil(np.log(E_HI / E_LO) / DLN))
EDGES = E_LO * np.exp(DLN * np.arange(N_E + 1))
KB_EV = 8.617333e-5
