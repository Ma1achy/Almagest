"""python3 measured.py SCRATCH > measured.md

Real-versus-render table from SCRATCH/{before,after}.json and the
captures in SCRATCH/{before,after}: measured stellar FWHM, noise-only
lag-1 correlation and sigma (calibrated minus optics, 5-MAD clipped),
star-count turnover, spike angles at 32 px and saturation plateau.
"""
import json, sys, numpy as np
S = sys.argv[1]
B, A = (json.load(open(f"{S}/{k}.json")) for k in ("before", "after"))
def noise_corr(d, job, ch, n):
    c = np.fromfile(f"{S}/{d}/{job}-field-calibrated.f32", "<f4").reshape(3, n, n)[ch].astype(float)
    o = np.fromfile(f"{S}/{d}/{job}-field-optics.f32", "<f4").reshape(3, n, n)[ch].astype(float)
    r = c - o; r -= np.median(r)
    s = 1.4826 * np.median(np.abs(r))
    m = np.abs(r) < 5 * s
    mm = m[:, 1:] & m[:, :-1]
    a, b = r[:, 1:][mm], r[:, :-1][mm]
    return np.mean(a * b) / np.sqrt(np.mean(a * a) * np.mean(b * b)), s
def f(x, p=3): return "-" if x is None else f"{x:.{p}g}"
print("| instrument | band | star FWHM\" real | render before -> after | noise-only lag1 real(cal) / render before -> after | noise sigma render/real before -> after | turnover mag real / render b -> a | spikes@32px after | plateau px after |")
print("|---|---|---|---|---|---|---|---|---|")
for job, ea in A.items():
    eb = B.get(job, {})
    for lab, ref in ea["reference"].items():
        if "sigma" not in ref: continue
        band = lab.split(":")[1]
        key = next((k for k in ea["render"] if k.lower() == band.lower() or k.lower() == band.lower().lstrip("2").replace("irac", "")), None)
        if key is None:
            key = next((k for k in ea["render"] if band.lower().endswith(k.lower()) or k.lower().endswith(band.lower())), None)
        if key is None: continue
        ra, rb = ea["render"][key], eb.get("render", {}).get(key, {})
        ch = ra["channel"]; n = json.load(open(f"{S}/after/{job}-field.json"))["size"]
        ca, sa = noise_corr("after", job, ch, n)
        try: cb, sb = noise_corr("before", job, ch, n)
        except Exception: cb, sb = None, None
        sp = ra.get("spikes", {}).get("32", {}).get("angles_mod180", [])
        print(f"| {job} | {lab} | {f(ref.get('psf_fwhm_arcsec'))} (n={ref.get('psf_n')}) | {f(rb.get('psf_fwhm_arcsec'))} -> {f(ra.get('psf_fwhm_arcsec'))} (n={ra.get('psf_n')}) | {f(ref['corr'][0],2)} / {f(cb,2)} -> {f(ca,2)} | {f(sb/ref['sigma'] if sb else None,2)} -> {f(sa/ref['sigma'],2)} | {f(ref.get('turnover_mag'))} / {f(rb.get('turnover_mag'))} -> {f(ra.get('turnover_mag'))} | {sp} | {ra.get('plateau_px')} |")
