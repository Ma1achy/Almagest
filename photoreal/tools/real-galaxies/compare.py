"""Compare real-galaxy renders with reference cutouts on the same grid, in the
same bands, and write the side-by-side sheets and the residual table.

    python3 -I tools/real-galaxies/compare.py <presets.json> <refs-dir> <renders-dir> <out-dir>

presets.json comes from dump.ts, refs from fetch_refs.py, renders from
render.mjs. Everything is linear flux. Units differ between the archive
cutouts and the render (nMgy), so the statistics are shape statistics:
profile scale lengths, colour gradients relative to the fit annulus, peak
radii, axis ratios and position angles. Medians in elliptical annuli
reject foreground stars.
"""
import json
import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ARCSEC_RAD = np.pi / 648000
FIELDS = json.loads((pathlib.Path(__file__).parent / 'fields.json').read_text())


def read_fits(path):
    raw = path.read_bytes()
    header, offset = {}, 0
    while True:
        block = raw[offset:offset + 2880].decode('ascii', 'replace')
        offset += 2880
        done = False
        for i in range(0, 2880, 80):
            card = block[i:i + 80]
            if card.startswith('END'):
                done = True
                break
            if '=' in card[:10]:
                header[card[:8].strip()] = card[10:].split('/')[0].strip().strip("'").strip()
        if done:
            break
    shape = [int(header[f'NAXIS{k}']) for k in range(int(header['NAXIS']), 0, -1)]
    data = np.frombuffer(raw[offset:offset + 4 * int(np.prod(shape))], dtype='>f4').reshape(shape)
    data = data.reshape((-1,) + tuple(shape[-2:]))
    # The viewer stores GALEX as (NUV, FUV); order planes blue to red.
    if header.get('BANDS') == 'nf':
        data = data[::-1]
    # FITS row 0 is south. Flip to north up, matching the render.
    return np.nan_to_num(data[..., ::-1, :].astype(np.float64)), header


def read_render(path, shape):
    return np.fromfile(path, dtype='<f4').reshape(shape).astype(np.float64)


def geometry(m, size, pixscale):
    y, x = np.mgrid[0:size, 0:size]
    c = (size - 1) / 2
    east, north = -(x - c) * pixscale, -(y - c) * pixscale
    pa = np.radians((m['recedingPaDeg']) % 180)
    u = east * np.sin(pa) + north * np.cos(pa)
    v = east * np.cos(pa) - north * np.sin(pa)
    ci = np.cos(np.radians(m['inclinationDeg']))
    q = np.sqrt(ci ** 2 + 0.2 ** 2 * (1 - ci ** 2))  # Hubble q0 = 0.2
    kpc = m['distanceMpc'] * 1000 * ARCSEC_RAD
    return np.hypot(u, v / q) * kpc, kpc


def profile(img, a_kpc, edges):
    border = np.zeros_like(img, dtype=bool)
    k = max(4, img.shape[0] // 16)
    border[:k, :] = border[-k:, :] = border[:, :k] = border[:, -k:] = True
    sky = np.median(img[border])
    rows = []
    for lo, hi in zip(edges[:-1], edges[1:]):
        sel = (a_kpc >= lo) & (a_kpc < hi)
        rows.append(np.median(img[sel]) - sky if sel.sum() > 8 else np.nan)
    return np.array(rows), sky


def scale_length(r, prof, lo, hi):
    sel = (r >= lo) & (r <= hi) & (prof > 0) & np.isfinite(prof)
    if sel.sum() < 3:
        return np.nan
    slope = np.polyfit(r[sel], np.log(prof[sel]), 1)[0]
    return -1 / slope if slope < 0 else np.nan


def peak_radius(r, prof, lo, hi):
    sel = (r >= lo) & (r <= hi) & np.isfinite(prof)
    if not sel.any():
        return np.nan
    return float(r[sel][np.argmax(prof[sel])])


def moments(img, sky, frac=0.05):
    """Flux-weighted axis ratio and PA (deg N through E) of the connected
    region around the centre above frac of the central level, after a
    median filter that removes foreground stars."""
    d = ndimage.median_filter(img - sky, size=9)
    s = d.shape[0]
    c = (s - 1) / 2
    centre = np.median(d[int(c) - 6:int(c) + 7, int(c) - 6:int(c) + 7])
    labels, _ = ndimage.label(d > frac * centre)
    region = labels == labels[int(c), int(c)]
    y, x = np.mgrid[0:s, 0:s]
    w = np.where(region, d, 0)
    e, n = -(x - c), -(y - c)
    W = w.sum()
    me, mn = (w * e).sum() / W, (w * n).sum() / W
    cee = (w * (e - me) ** 2).sum() / W
    cnn = (w * (n - mn) ** 2).sum() / W
    cen = (w * (e - me) * (n - mn)).sum() / W
    vals, vecs = np.linalg.eigh(np.array([[cee, cen], [cen, cnn]]))
    major = vecs[:, 1]
    pa = np.degrees(np.arctan2(major[0], major[1])) % 180
    return float(np.sqrt(vals[0] / vals[1])), float(pa)


def stretch(rgb, a_kpc, rmax):
    """Asinh stretch normalised on the galaxy region (same rule for both)."""
    gal = a_kpc < rmax
    out = []
    for ch in rgb:
        border = np.median(np.concatenate([ch[:8].ravel(), ch[-8:].ravel()]))
        d = ch - border
        top = np.percentile(d[gal], 99.7)
        soft = np.percentile(d[gal], 60) if np.percentile(d[gal], 60) > 0 else top / 100
        out.append(np.arcsinh(np.clip(d, 0, None) / soft) / np.arcsinh(top / soft))
    return (np.clip(np.stack(out, -1), 0, 1) * 255).astype(np.uint8)


def to_rgb(planes, kind):
    if len(planes) == 1 or kind == 'wise3':
        return [planes[0]] * 3
    if kind == 'optical':
        return [planes[2], planes[1], planes[0]]  # i, r, g
    if kind == 'galex':
        return [planes[1], 0.5 * (planes[0] + planes[1]), planes[0]]  # NUV, mean, FUV
    return [planes[1], 0.5 * (planes[0] + planes[1]), planes[0]]


def plot(draw, box, r, curves, title):
    x0, y0, x1, y1 = box
    draw.rectangle(box, outline=(120, 120, 120))
    draw.text((x0 + 6, y0 + 4), title, fill=(230, 230, 230))
    vals = np.concatenate([c[1][np.isfinite(c[1])] for c in curves])
    lo, hi = np.nanmin(vals), np.nanmax(vals)
    rmax = r.max()
    for name, ys, colour in curves:
        pts = [(x0 + 8 + (x1 - x0 - 16) * rr / rmax, y1 - 8 - (y1 - y0 - 30) * (yy - lo) / (hi - lo + 1e-9))
               for rr, yy in zip(r, ys) if np.isfinite(yy)]
        if len(pts) > 1:
            draw.line(pts, fill=colour, width=2)
        draw.text((x1 - 170, y0 + 4 + 12 * curves.index((name, ys, colour))), name, fill=colour)
    draw.text((x0 + 6, y1 - 18), f'0 .. {rmax:.0f} kpc (semi-major)', fill=(160, 160, 160))


def main():
    presets = {row['measured']['id']: row for row in json.loads(pathlib.Path(sys.argv[1]).read_text())}
    refs, renders, out = (pathlib.Path(p) for p in sys.argv[2:5])
    out.mkdir(parents=True, exist_ok=True)
    table = {}
    for ident, field in FIELDS.items():
        if ident not in presets or not (renders / ident / 'meta.json').exists():
            continue
        row = presets[ident]
        m = row['measured']
        size, pix = field['size'], field['pixscale']
        a_kpc, kpc_per_arcsec = geometry(m, size, pix)
        rmax = field['rmaxKpc']
        edges = np.linspace(0, rmax, 41)
        r = 0.5 * (edges[1:] + edges[:-1])
        meta = json.loads((renders / ident / 'meta.json').read_text())
        ref, ren = {}, {}
        for name in ('galex', 'optical', 'wise12', 'wise3'):
            ren[name] = read_render(renders / ident / f'{name}.f32', meta['sets'][name]['shape'])
            path = refs / ident / f'{name}.fits'
            # A cutout the service failed to deliver compares as blank.
            ref[name] = read_fits(path)[0] if path.exists() else np.zeros((1,) + ren[name].shape[1:])
            if ref[name].shape[0] < {'galex': 2, 'optical': 3, 'wise12': 2, 'wise3': 1}[name]:
                # Outside a survey footprint the viewer returns one blank plane.
                ref[name] = np.zeros_like(ren[name])
        tau = read_render(renders / ident / 'tau.f32', meta['sets']['tau']['shape'])[0]
        fit = field['fitKpc']
        stats = {}
        prof = {}
        for src, imgs in (('ref', ref), ('render', ren)):
            w1, sky_w1 = profile(imgs['wise12'][0], a_kpc, edges)
            w2, _ = profile(imgs['wise12'][1], a_kpc, edges)
            fuv, _ = profile(imgs['galex'][0], a_kpc, edges)
            nuv, _ = profile(imgs['galex'][1], a_kpc, edges)
            g, _ = profile(imgs['optical'][0], a_kpc, edges)
            rr, _ = profile(imgs['optical'][1], a_kpc, edges)
            w3, _ = profile(imgs['wise3'][0], a_kpc, edges)
            q, pa = moments(imgs['wise12'][0], sky_w1)
            sel = (r >= fit[0]) & (r <= fit[1])
            with np.errstate(divide='ignore', invalid='ignore'):
                fuv_nuv = -2.5 * np.log10(fuv / nuv)
                w1_w2 = -2.5 * np.log10(w1 / w2)
                g_r = -2.5 * np.log10(g / rr)
            grad = lambda c: float(np.polyfit(r[sel & np.isfinite(c)], c[sel & np.isfinite(c)], 1)[0]) \
                if (sel & np.isfinite(c)).sum() > 2 else np.nan
            prof[src] = {'w1': w1, 'nuv': nuv, 'fuv': fuv, 'w3': w3, 'fuv_nuv': fuv_nuv - np.nanmedian(fuv_nuv[sel]),
                         'w1_w2': w1_w2 - np.nanmedian(w1_w2[sel]), 'g_r': g_r - np.nanmedian(g_r[sel])}
            stats[src] = {
                'w1ScaleLengthKpc': scale_length(r, w1, *fit),
                'nuvScaleLengthKpc': scale_length(r, nuv, *fit),
                'opticalRScaleLengthKpc': scale_length(r, rr, *fit),
                'nuvPeakKpc': peak_radius(r, nuv, 3, rmax),
                'w3PeakKpc': peak_radius(r, w3, 3, rmax),
                'axisRatioW1': q, 'paW1Deg': pa,
                'fuvNuvGradientMagPerKpc': grad(fuv_nuv),
                'w1W2GradientMagPerKpc': grad(w1_w2),
                'gRGradientMagPerKpc': grad(g_r),
            }
        tau_prof, _ = profile(tau, a_kpc, edges)
        stats['render']['tauPeakKpc'] = peak_radius(r, tau_prof, 3, rmax)
        stats['measured'] = {
            'discScaleLengthKpc': m['discScaleLengthKpc'], 'ringsKpc': m['ringsKpc'],
            'axisRatioThinDisc': float(np.cos(np.radians(m['inclinationDeg']))), 'paDeg': m['recedingPaDeg'] % 180,
            'hiExtentKpc': m['hiExtentKpc'],
        }
        stats['engine'] = {k: row['engine'][k] for k in ('discScaleLengthKpc', 'bulgeLightFraction', 'pitchDeg', 'sfr',
                                                         'dustMassMsun', 'mHI', 'mH2', 'hiRadiusKpc', 'r25Kpc')}
        table[ident] = stats

        # Sheet: reference | render per band set, then profiles.
        panel = 360
        rows_img = []
        for name, label in (('galex', 'GALEX FUV / NUV'), ('optical', 'SDSS g r i'),
                            ('wise12', 'WISE W1 / W2'), ('wise3', 'WISE 12 um (dust; archive: WSSA)')):
            a = Image.fromarray(stretch(to_rgb(ref[name], name), a_kpc, rmax)).resize((panel, panel))
            b = Image.fromarray(stretch(to_rgb(ren[name], name), a_kpc, rmax)).resize((panel, panel))
            rows_img.append((name, label, a, b))
        tau_img = np.arcsinh(tau / 0.1) / np.arcsinh(max(tau.max(), 1e-6) / 0.1)
        tau_png = Image.fromarray((np.clip(1 - tau_img, 0, 1) * 255).astype(np.uint8)).convert('RGB').resize((panel, panel))
        W = 3 * panel + 40
        H = 40 + len(rows_img) * (panel + 24) + 2 * 260 + 260
        sheet = Image.new('RGB', (W, H), (16, 16, 20))
        dr = ImageDraw.Draw(sheet)
        dr.text((10, 8), f"{m['label']}  |  {size} px x {pix}\"/px, N up E left  |  left: archive (Legacy Surveys viewer cutout), "
                         f"centre: render, right: render tau_V", fill=(240, 240, 240))
        y = 36
        for name, label, a, b in rows_img:
            dr.text((10, y), label, fill=(200, 200, 200))
            sheet.paste(a, (10, y + 16))
            sheet.paste(b, (20 + panel, y + 16))
            if name == 'wise3':
                sheet.paste(tau_png, (30 + 2 * panel, y + 16))
            y += panel + 24
        norm = lambda p: np.log10(np.clip(p / np.nanmedian(p[(r >= fit[0]) & (r <= fit[1])]), 1e-4, None))
        plot(dr, (10, y, W - 10, y + 250), r, [
            ('ref W1', norm(prof['ref']['w1']), (255, 200, 120)), ('render W1', norm(prof['render']['w1']), (255, 120, 40)),
            ('ref NUV', norm(prof['ref']['nuv']), (140, 180, 255)), ('render NUV', norm(prof['render']['nuv']), (60, 100, 255)),
            ('ref W3', norm(prof['ref']['w3']), (180, 255, 180)), ('render W3', norm(prof['render']['w3']), (40, 200, 40)),
        ], 'log surface brightness (normalised in the fit annulus)')
        y += 260
        plot(dr, (10, y, W - 10, y + 250), r, [
            ('ref FUV-NUV', prof['ref']['fuv_nuv'], (140, 180, 255)), ('render FUV-NUV', prof['render']['fuv_nuv'], (60, 100, 255)),
            ('ref W1-W2', prof['ref']['w1_w2'], (255, 200, 120)), ('render W1-W2', prof['render']['w1_w2'], (255, 120, 40)),
        ], 'colour profiles (mag, relative to the fit annulus)')
        y += 260
        lines = [f'fit annulus {fit[0]}-{fit[1]} kpc; measured R_d {m["discScaleLengthKpc"]} kpc, rings {m["ringsKpc"]} kpc']
        for key in ('w1ScaleLengthKpc', 'nuvScaleLengthKpc', 'nuvPeakKpc', 'w3PeakKpc', 'axisRatioW1', 'paW1Deg',
                    'fuvNuvGradientMagPerKpc', 'w1W2GradientMagPerKpc'):
            lines.append(f"{key:28s} archive {stats['ref'][key]:8.3f}   render {stats['render'][key]:8.3f}")
        lines.append(f"render tau_V peak {stats['render']['tauPeakKpc']:.1f} kpc")
        for i, line in enumerate(lines):
            dr.text((14, y + 14 * i), line, fill=(220, 220, 220))
        sheet.save(out / f"sheet-{ident.replace('real_', '')}.png")
    (out / 'residuals.json').write_text(json.dumps(table, indent=1, default=float))
    print(json.dumps(table, indent=1, default=float))


if __name__ == '__main__':
    main()
