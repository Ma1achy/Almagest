"""Score a 3D reciprocal cascade run (tag) alone and swapped into HVIC-v3."""
from pathlib import Path
import json
import sys
import numpy as np
from score import load_probe_references, load_cameras, score_probes, score_cameras

def main():
    sdir = Path(sys.argv[1])
    tag = sys.argv[2]
    finite, multiple, total = load_probe_references(sdir)
    cams = load_cameras()

    load_p = lambda name: np.fromfile(sdir / name, dtype='<f4').reshape(2314, 96, 3).astype(np.float64)
    load_c = lambda name: np.fromfile(sdir / name, dtype='<f4').reshape(64, 96, 3).astype(np.float64)

    # HVIC-v3 CPU twin components
    h_caps = load_p('hvic_probes_caps.bin')
    h_lobes = load_p('hvic_probes_lobes.bin')
    h_ms = load_p('hvic_probes_ms.bin')
    h_dir = h_caps + h_lobes

    # Reciprocal cascade outputs
    ms_variants = [
        ('hvic_ms', h_ms),
        (f'{tag}_ms_iso', load_p(f'{tag}_ms_iso.bin')),
        (f'{tag}_ms_iso_sh2', load_p(f'{tag}_ms_iso_sh2.bin')),
        (f'{tag}_ms_iso_hg4', load_p(f'{tag}_ms_iso_hg4.bin')),
        (f'{tag}_ms_sim', load_p(f'{tag}_ms_sim.bin')),
        (f'{tag}_ms_sim_sh2', load_p(f'{tag}_ms_sim_sh2.bin')),
        (f'{tag}_ms_sim_hg4', load_p(f'{tag}_ms_sim_hg4.bin')),
    ]

    print(f"================ {tag}: HIGHER ORDERS ALONE vs reference multiple ================")
    print(f"{'Method':<22s} {'Rand R/G/B L2%':<26s} {'RandAvg':>7s} {'Lane R/G/B L2%':<26s} {'SunG':>6s} {'EmbG':>6s} {'BiasG':>7s} {'DimErrG':>8s}")
    results = {'ms_only': {}, 'combined_with_hvic_dir': {}, 'continuum_only': {}, 'cameras': {}}
    for name, arr in ms_variants:
        s = score_probes(arr, multiple)
        results['ms_only'][name] = s
        rl = s['random']['l2_pct']
        ll = s['lane']['l2_pct']
        print(f"{name:<22s} {rl[0]:6.2f}/{rl[1]:6.2f}/{rl[2]:6.2f}      {s['random']['l2_mean_rgb']:7.2f} "
              f"{ll[0]:6.2f}/{ll[1]:6.2f}/{ll[2]:6.2f}      {s['sun']['l2_pct'][1]:6.2f} "
              f"{s['embedded']['l2_pct'][1]:6.2f} {s['energy_bias_random_pct'][1]:+7.2f} "
              f"{s['lane_pairs']['signed_dim_error_pct'][1]:+8.2f}")

    print(f"\n================ {tag}: SWAPPED INTO HVIC-v3 DIRECT (TOTAL vs ref) ================")
    print(f"{'Method':<22s} {'Rand R/G/B L2%':<26s} {'RandAvg':>7s} {'Lane R/G/B L2%':<26s} {'SunG':>6s} {'D60G':>6s} {'EmbG':>6s} {'DimErrG':>8s} {'ContrG':>7s}")
    for name, arr in ms_variants:
        s = score_probes(h_dir + arr, total)
        results['combined_with_hvic_dir'][name] = s
        rl = s['random']['l2_pct']
        ll = s['lane']['l2_pct']
        print(f"{name:<22s} {rl[0]:6.2f}/{rl[1]:6.2f}/{rl[2]:6.2f}      {s['random']['l2_mean_rgb']:7.2f} "
              f"{ll[0]:6.2f}/{ll[1]:6.2f}/{ll[2]:6.2f}      {s['sun']['l2_pct'][1]:6.2f} "
              f"{s['disc60']['l2_pct'][1]:6.2f} {s['embedded']['l2_pct'][1]:6.2f} "
              f"{s['lane_pairs']['signed_dim_error_pct'][1]:+8.2f} {s['lane_pairs']['mean_contrast_pct'][1]:7.2f}")

    print(f"\n================ {tag}: DIFFUSE CONTINUUM + HVIC CAPS vs reference finite ================")
    for cname in ('cont_sh2', 'cont_hg4'):
        carr = load_p(f'{tag}_{cname}.bin')
        # Compare continuum + caps vs reference finite (note: non-cap packets omitted here; Exp 4 adds full residual fix)
        s = score_probes(h_caps + carr, finite)
        results['continuum_only'][cname] = s
        rl = s['random']['l2_pct']
        ll = s['lane']['l2_pct']
        print(f"caps+{cname:<16s} Rand={rl[0]:5.2f}/{rl[1]:5.2f}/{rl[2]:5.2f} ({s['random']['l2_mean_rgb']:5.2f}%)  "
              f"Lane={ll[0]:5.2f}/{ll[1]:5.2f}/{ll[2]:5.2f}  SunG={s['sun']['l2_pct'][1]:5.2f}%  "
              f"D60G={s['disc60']['l2_pct'][1]:5.2f}%  EmbG={s['embedded']['l2_pct'][1]:5.2f}%")

    print(f"\n================ {tag}: CAMERAS (swapped into HVIC-v3 direct) ================")
    hc = [load_c(f'hvic_cam{i}_caps.bin') + load_c(f'hvic_cam{i}_lobes.bin') for i in range(3)]
    for mname, prefix in [
        ('hvic_v3', 'hvic_cam'),
        (f'{tag}_ms_iso', f'{tag}_cam'),
        (f'{tag}_ms_sim', f'{tag}_cam'),
        (f'{tag}_ms_sim_sh2', f'{tag}_cam'),
    ]:
        if mname == 'hvic_v3':
            imgs = [hc[i] + load_c(f'hvic_cam{i}_ms.bin') for i in range(3)]
        else:
            suf = mname[len(tag) + 1:]
            imgs = [hc[i] + load_c(f'{tag}_cam{i}_{suf}.bin') for i in range(3)]
        sc = score_cameras(imgs, cams)
        results['cameras'][mname] = sc
        print(f"  {mname:<20s} Sun={sc['sun']['total_levels']} (scat {sc['sun']['scattering_levels']})  "
              f"Disc60={sc['disc60']['total_levels']} (scat {sc['disc60']['scattering_levels']})  "
              f"Emb={sc['embedded']['total_levels']} (scat {sc['embedded']['scattering_levels']})")

    (sdir / f'{tag}_score.json').write_text(json.dumps(results, indent=2) + '\n')

if __name__ == '__main__':
    main()
