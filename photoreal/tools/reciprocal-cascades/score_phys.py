"""Score exp3_3d_phys outputs against frozen references and HVIC-v3 baseline."""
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

    h_caps = load_p('hvic_probes_caps.bin')
    h_lobes = load_p('hvic_probes_lobes.bin')
    h_ms = load_p('hvic_probes_ms.bin')
    h_dir = h_caps + h_lobes

    variants = [
        ('hvic_ms', h_ms),
        ('ms_iso', load_p(f'{tag}_ms_iso.bin')),
        ('ms_iso_sh2', load_p(f'{tag}_ms_iso_sh2.bin')),
        ('ms_iso_hg4', load_p(f'{tag}_ms_iso_hg4.bin')),
        ('ms_hvs', load_p(f'{tag}_ms_hvs.bin')),
        ('ms_hvs_sh2', load_p(f'{tag}_ms_hvs_sh2.bin')),
        ('ms_hvs_hg4', load_p(f'{tag}_ms_hvs_hg4.bin')),
        ('ms_edd', load_p(f'{tag}_ms_edd.bin')),
        ('ms_edd_sh2', load_p(f'{tag}_ms_edd_sh2.bin')),
        ('ms_sim', load_p(f'{tag}_ms_sim.bin')),
        ('ms_sim_sh2', load_p(f'{tag}_ms_sim_sh2.bin')),
    ]

    out = {'ms_only': {}, 'combined_hvic_dir': {}, 'continuum_plus_caps': {}, 'cameras': {}}

    print(f"================ {tag}: HIGHER ORDERS ALONE vs reference multiple ================")
    print(f"{'Method':<16s} {'Rand R/G/B L2%':<24s} {'RandAvg':>7s} {'Lane R/G/B L2%':<24s} {'SunG':>6s} {'EmbG':>6s} {'BiasG':>7s} {'DimErrG':>8s} {'OrdG':>4s}")
    for name, arr in variants:
        s = score_probes(arr, multiple)
        out['ms_only'][name] = s
        rl = s['random']['l2_pct']
        ll = s['lane']['l2_pct']
        print(f"{name:<16s} {rl[0]:6.2f}/{rl[1]:6.2f}/{rl[2]:6.2f}    {s['random']['l2_mean_rgb']:7.2f} "
              f"{ll[0]:6.2f}/{ll[1]:6.2f}/{ll[2]:6.2f}    {s['sun']['l2_pct'][1]:6.2f} "
              f"{s['embedded']['l2_pct'][1]:6.2f} {s['energy_bias_random_pct'][1]:+7.2f} "
              f"{s['lane_pairs']['signed_dim_error_pct'][1]:+8.2f} {s['lane_pairs']['preserved_order_count'][1]:2d}/12")

    print(f"\n================ {tag}: SWAPPED INTO HVIC-v3 DIRECT (TOTAL vs ref) ================")
    print(f"{'Method':<16s} {'Rand R/G/B L2%':<24s} {'RandAvg':>7s} {'Lane R/G/B L2%':<24s} {'SunG':>6s} {'D60G':>6s} {'EmbG':>6s} {'DimErrG':>8s} {'ContrG':>7s}")
    for name, arr in variants:
        s = score_probes(h_dir + arr, total)
        out['combined_hvic_dir'][name] = s
        rl = s['random']['l2_pct']
        ll = s['lane']['l2_pct']
        print(f"{name:<16s} {rl[0]:6.2f}/{rl[1]:6.2f}/{rl[2]:6.2f}    {s['random']['l2_mean_rgb']:7.2f} "
              f"{ll[0]:6.2f}/{ll[1]:6.2f}/{ll[2]:6.2f}    {s['sun']['l2_pct'][1]:6.2f} "
              f"{s['disc60']['l2_pct'][1]:6.2f} {s['embedded']['l2_pct'][1]:6.2f} "
              f"{s['lane_pairs']['signed_dim_error_pct'][1]:+8.2f} {s['lane_pairs']['mean_contrast_pct'][1]:7.2f}")

    print(f"\n================ {tag}: DIFFUSE CONTINUUM + HVIC CAPS vs reference finite ================")
    for cname in ('cont_sh2', 'cont_hg4'):
        carr = load_p(f'{tag}_{cname}.bin')
        s = score_probes(h_caps + carr, finite)
        out['continuum_plus_caps'][cname] = s
        rl = s['random']['l2_pct']
        ll = s['lane']['l2_pct']
        print(f"caps+{cname:<10s} Rand={rl[0]:5.2f}/{rl[1]:5.2f}/{rl[2]:5.2f} ({s['random']['l2_mean_rgb']:5.2f}%)  "
              f"Lane={ll[0]:5.2f}/{ll[1]:5.2f}/{ll[2]:5.2f}  SunG={s['sun']['l2_pct'][1]:5.2f}%  "
              f"D60G={s['disc60']['l2_pct'][1]:5.2f}%  EmbG={s['embedded']['l2_pct'][1]:5.2f}%")

    print(f"\n================ {tag}: CAMERAS (swapped into HVIC-v3 direct) ================")
    hc = [load_c(f'hvic_cam{i}_caps.bin') + load_c(f'hvic_cam{i}_lobes.bin') for i in range(3)]
    for mname, loader in [
        ('hvic_v3', lambda i: load_c(f'hvic_cam{i}_ms.bin')),
        ('ms_iso_sh2', lambda i: load_c(f'{tag}_cam{i}_ms_iso_sh2.bin')),
        ('ms_hvs_iso', lambda i: load_c(f'{tag}_cam{i}_ms_hvs_iso.bin')),
        ('ms_hvs_sh2', lambda i: load_c(f'{tag}_cam{i}_ms_hvs_sh2.bin')),
    ]:
        imgs = [hc[i] + loader(i) for i in range(3)]
        sc = score_cameras(imgs, cams)
        out['cameras'][mname] = sc
        print(f"  {mname:<14s} Sun={sc['sun']['total_levels']} (scat {sc['sun']['scattering_levels']})  "
              f"Disc60={sc['disc60']['total_levels']} (scat {sc['disc60']['scattering_levels']})  "
              f"Emb={sc['embedded']['total_levels']} (scat {sc['embedded']['scattering_levels']})")

    (sdir / f'{tag}_score.json').write_text(json.dumps(out, indent=2) + '\n')

if __name__ == '__main__':
    main()
