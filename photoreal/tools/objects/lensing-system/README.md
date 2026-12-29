# lensing-system reference code

CPU truth for `photoreal/docs/objects/lensing-system.md`. Python 3 with NumPy, SciPy, Numba, Pillow.

    python3 -m pytest tests                 # 31 tests, about 90 s on 4 cores
    python3 speed.py integ share table disc rings
    python3 study_sky.py; python3 study_resolution.py
    python3 sheets.py <folder> galaxy starfield companion two cluster ring member_hole approach stored disc

Run from this folder. Clear `__pycache__` after editing a kernel: Numba's stored copies do not notice a change in another file.
