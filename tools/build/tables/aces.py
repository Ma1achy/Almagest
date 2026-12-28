# /// script
# dependencies = ["opencolorio==2.6.0", "numpy==2.5.5"]
# requires-python = ">=3.12"
# ///
"""uv run tools/build/tables/aces.py [--fixtures DIR] (offline only).

Academy CTL outputTransform_fwd via the ASWF OpenColorIO ACES 2 implementation.
https://github.com/aces-aswf/aces-core/tree/069b0bc3e1f6c62820f19fdae2fecec3f4fc0f80
https://github.com/AcademySoftwareFoundation/OpenColorIO/tree/v2.6.0/src/OpenColorIO/ops/fixedfunction
"""
import argparse
import itertools
from pathlib import Path
import re

import numpy as np
import PyOpenColorIO as ocio

OUT = Path(__file__).resolve().parents[3] / 'public/aces'
N = 64  # intervals, including both endpoints gives 65 texels


def reference(target):
    # Linear Rec.709 D65 -> Bradford-adapted AP1 -> AP0 -> JMh OT -> XYZ D65.
    working = ocio.BuiltinTransform(style='UTILITY - ACES-AP1_to_LINEAR-REC709_BFD')
    working.setDirection(ocio.TRANSFORM_DIR_INVERSE)
    output = ocio.BuiltinTransform(
        style=f'ACES-OUTPUT - ACES2065-1_to_CIE-XYZ-D65 - SDR-100nit-{target}_2.0')
    group = ocio.GroupTransform(transforms=[
        working, ocio.BuiltinTransform(style='ACEScg_to_ACES2065-1'), output])
    processor = ocio.Config.CreateRaw().getProcessor(group)
    cpu = processor.getDefaultCPUProcessor()

    # Recover the exact target NPM and non-uniform cusp knots from the same
    # processor as the CPU bake, avoiding a second set of gamut constants.
    glsl, tables = gamut_tables(processor)
    npm = np.fromstring(re.findall(r'res = mat4\((.*?)\)', glsl)[-1], sep=',').reshape(4, 4)
    xyz_to_rgb = np.linalg.inv(npm[:3, :3])
    primaries = [0.64, 0.33, 0.30, 0.60] if target == 'REC709' else [0.68, 0.32, 0.265, 0.69]
    hdr = ocio.FixedFunctionTransform(style=ocio.FIXED_FUNCTION_ACES_OUTPUT_TRANSFORM_20,
        params=[10000, *primaries, 0.15, 0.06, 0.3127, 0.329])
    _, hdr_tables = gamut_tables(ocio.Config.CreateRaw().getProcessor(hdr))

    def encode(x):
        xyz = x.reshape(-1, 3).astype('f', order='C')
        cpu.applyRGB(xyz)
        rgb = np.clip(xyz @ xyz_to_rgb, 0, 1)
        return np.where(rgb <= .0031308, 12.92*rgb, 1.055*rgb**(1/2.4)-.055).reshape(x.shape)
    return encode, np.concatenate([tables, hdr_tables])


def gamut_tables(processor):
    shader = ocio.GpuShaderDesc.CreateShaderDesc()
    shader.setLanguage(ocio.GPU_LANGUAGE_GLSL_4_0)
    processor.getDefaultGPUProcessor().extractGpuShaderInfo(shader)
    glsl = shader.getShaderText()
    hues = np.fromstring(re.search(r'hues_array.*?\((.*?)\)', glsl)[1], sep=',')
    reach, cusp = [t.getValues().copy() for t in shader.getTextures()]
    tables = np.zeros((2, 363, 4), dtype='<f4')
    tables[0, :, :3] = cusp.reshape(-1, 3)
    tables[0, :, 3] = hues
    tables[1, :, 0] = reach

    return glsl, tables


def bake(encode):
    # Sqrt spacing resolves the toe. Store code values to bound error in
    # the quantity G7.3 measures. Outside the unit cube use the direct OT.
    grid = np.mgrid[:N+1, :N+1, :N+1].T / N
    lut = np.zeros(grid.shape[:-1] + (4,), dtype='<f2')
    lut[..., :3] = encode(grid**2)
    # Test all edge, face and cell midpoints. Reserve half the error budget
    # for GPU arithmetic and extrema lying between the probes.
    base = np.s_[:N, :N, :N]
    for offset in itertools.product([0, .5, 1], repeat=3):
        if .5 not in offset:
            continue
        expected = encode((grid[base] + np.array(offset)/N)**2)
        samples = lut[..., :3].astype('f')
        for axis, t in enumerate(reversed(offset)):
            lo, hi = (np.take(samples, np.arange(N)+i, axis) for i in range(2))
            samples = (1-t)*lo + t*hi
        bad = np.max(abs(samples-expected), axis=-1) >= 1e-3/2
        lut[base][..., 3][bad] = 1
    print('Direct evaluation fraction of cells', lut[base][..., 3].mean(dtype=float))
    return lut


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--fixtures', type=Path)
    args = parser.parse_args()
    for name, target in [('srgb', 'REC709'), ('p3', 'P3-D65')]:
        encode, tables = reference(target)
        if args.fixtures:
            rng = np.random.default_rng(1234)
            rgb = rng.random((4096, 3), dtype='f')
            wide = rgb * np.exp2(rng.uniform(-15, 10, (4096, 1))).astype('f')
            grey = np.repeat(np.geomspace(2**-15, 1024, 4096)[:, None], 3, axis=1)
            x = np.vstack([rgb, wide, grey]).astype('f')
            np.hstack([x, encode(x)]).astype('<f4').tofile(args.fixtures / f'{name}.f32')
        else:
            with (OUT / f'{name}.bin').open('wb') as stream:
                bake(encode).tofile(stream)
                tables.tofile(stream)
