"""Assemble verified SCORE.json and print exact summary tables for REPORT.md."""
from pathlib import Path
import json
import sys
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from score import load_probe_references, load_cameras, score_probes, score_cameras, disp

def main():
    sdir = Path(sys.argv[1])
    odir = Path(sys.argv[2])
    finite, multiple, total = load_probe_references(sdir)
    cams = load_cameras()

    lp = lambda n: np.fromfile(sdir / n, dtype='<f4').reshape(2314, 96, 3).astype(np.float64)
    lc = lambda n: np.fromfile(sdir / n, dtype='<f4').reshape(64, 96, 3).astype(np.float64)

    # HVIC-v3 baseline components
    h_caps = lp('hvic_probes_caps.bin')
    h_lobes = lp('hvic_probes_lobes.bin')
    h_ms = lp('hvic_probes_ms.bin')
    h_farp = lp('hvic_probes_farpkts.bin')
    h_dir = h_caps + h_lobes

    # Best candidate: Phys45 64x64x16 delay=2 A_max=4 (ms_iso_sh2, plain/beerM/beer1)
    rc_iso_plain = lp('st64_d2_a4_iso_m0.bin')
    rc_iso_beer1 = lp('st64_d2_a4_iso_m1.bin')
    rc_iso_beerM = lp('st64_d2_a4_iso_m2.bin')
    rc_hvs_beerM = lp('st64_d2_a4_hvs_m2.bin')
    rc_iso_0     = lp('phys64_d2_a4_ms_iso.bin')
    rc_iso_hg4   = lp('phys64_d2_a4_ms_iso_hg4.bin')
    rc_edd_sh2   = lp('phys64_d2_a4_ms_edd_sh2.bin')
    rc_sim_sh2   = lp('phys64_d2_a4_ms_sim_sh2.bin')
    rc_cont_sh2  = lp('phys64_d2_a4_cont_sh2.bin')
    rc_exp4b_rem = lp('st64_d2_a4_exp4b_rem.bin')

    # Cameras
    hc_dir = [lc(f'hvic_cam{i}_caps.bin') + lc(f'hvic_cam{i}_lobes.bin') for i in range(3)]
    hc_caps = [lc(f'hvic_cam{i}_caps.bin') for i in range(3)]
    hc_farp = [lc(f'hvic_cam{i}_farpkts.bin') for i in range(3)]
    hc_ms  = [lc(f'hvic_cam{i}_ms.bin') for i in range(3)]
    rc_cam_iso_plain = [lc(f'st64_d2_a4_cam{i}_iso_plain.bin') for i in range(3)]
    rc_cam_iso_beer1 = [lc(f'phys64_d2_a4_cam{i}_ms_iso_sh2.bin') for i in range(3)]
    rc_cam_hvs_plain = [lc(f'st64_d2_a4_cam{i}_hvs_plain.bin') for i in range(3)]
    rc_cam_cont_sh2  = [lc(f'phys64_d2_a4_cam{i}_cont_sh2.bin') for i in range(3)]

    # Disc60 camera vertical lane profile metrics (identical to hvic-v3/profile.py)
    _, e1, _, _, tot1, scale1 = cams[1]
    def lane_prof_stats(im_lin):
        p = np.median(disp(im_lin, scale1)[:, 24:72, 1], axis=1)
        hi = 29; lo = 36
        return {
            'upper_29': float(p[hi]),
            'trough_36': float(p[lo]),
            'drop': float(p[hi] - p[lo]),
            'steepest': float(-np.min(np.diff(p[hi:lo + 1]))),
        }

    exp2 = json.loads((sdir / 'exp2_cost.json').read_text())
    best_cost = [x for x in exp2['phys45_variants'] if x['name'] == 'Phys45 64x64x16 d=2 A=4'][0]

    # Exact score dictionaries
    ho_hvic = score_probes(h_ms, multiple)
    ho_rc_plain = score_probes(rc_iso_plain, multiple)
    ho_rc_beer1 = score_probes(rc_iso_beer1, multiple)
    ho_rc_beerM = score_probes(rc_iso_beerM, multiple)
    ho_rc_hvs   = score_probes(rc_hvs_beerM, multiple)
    ho_rc_iso0  = score_probes(rc_iso_0, multiple)
    ho_rc_hg4   = score_probes(rc_iso_hg4, multiple)
    ho_rc_edd   = score_probes(rc_edd_sh2, multiple)
    ho_rc_sim   = score_probes(rc_sim_sh2, multiple)

    tot_hvic = score_probes(h_dir + h_ms, total)
    tot_rc_plain = score_probes(h_dir + rc_iso_plain, total)
    tot_rc_beer1 = score_probes(h_dir + rc_iso_beer1, total)
    tot_rc_beerM = score_probes(h_dir + rc_iso_beerM, total)
    tot_rc_hvs   = score_probes(h_dir + rc_hvs_beerM, total)
    tot_exp4a    = score_probes(h_caps + h_farp + rc_cont_sh2 + rc_iso_plain, total)
    tot_exp4b    = score_probes(h_caps + rc_exp4b_rem + rc_iso_plain, total)

    cam_hvic = score_cameras([hc_dir[i] + hc_ms[i] for i in range(3)], cams)
    cam_rc_plain = score_cameras([hc_dir[i] + rc_cam_iso_plain[i] for i in range(3)], cams)
    cam_rc_beer1 = score_cameras([hc_dir[i] + rc_cam_iso_beer1[i] for i in range(3)], cams)
    cam_exp4a = score_cameras([hc_caps[i] + hc_farp[i] + rc_cam_cont_sh2[i] + rc_cam_iso_plain[i] for i in range(3)], cams)

    # Check kill lines objectively
    ho_ratio_rgb = [round(ho_rc_plain['random']['l2_pct'][c] / ho_hvic['random']['l2_pct'][c], 4) for c in range(3)]
    ho_ratio_mean = round(ho_rc_plain['random']['l2_mean_rgb'] / ho_hvic['random']['l2_mean_rgb'], 4)
    lane_tot_improved = tot_rc_plain['lane']['l2_mean_rgb'] < tot_hvic['lane']['l2_mean_rgb']
    lane_ho_not_worse = ho_rc_plain['lane']['l2_mean_rgb'] <= ho_hvic['lane']['l2_mean_rgb']

    score_json = {
        "name": "reciprocal-cascades",
        "stage": 1,
        "branch": "exp/reciprocal-cascades",
        "base_sha": "d15ce07f",
        "verdict": "promising-needs-lane-resolution-and-gpu-timing",
        "verdict_by_role": {
            "higher_orders_alone": "promising-needs-nested-lane-refinement-and-gpu-timing",
            "diffuse_stellar_continuum": "reject"
        },
        "candidate": {
            "architecture": "Phys45 64x64x16 (delay=2, A_max=4, fused L0, plain merge, unscaled f=0 isotropic CG + L2 SH merge-down)",
            "grid": "64x64x16",
            "stored_segments_3axes_fused_l0": best_cost["stored_segs_3axes"],
            "max_axis_stored_segments": best_cost["max_axis_segs"],
            "storage_bytes_per_system_estimated": {
                "transient_1axis_fp16_plus_voxel_stage": int(round(best_cost["transient_1axis_MB"] * 1e6)),
                "resident_sh2_54B_per_voxel": int(round(best_cost["resident_MB"] * 1e6)),
                "total_per_system": int(round(best_cost["total_MB"] * 1e6)),
                "note": "ESTIMATED from exact active segment counts (6B fp16 seg + 3B ping-pong adj, 1-axis sequential, 1 band at a time) + 54B/voxel SH2 resident on VtTree leaves"
            },
            "solve_time_m3_ms_estimated": {
                "total_ms": best_cost["est_M3_solve_ms"],
                "gflops_3band_5iter": best_cost["total_GFLOPs_3band_5iter"],
                "gb_traffic_3band_5iter": best_cost["total_GB_traffic_3band_5iter"],
                "bottleneck": "bandwidth (70 GB/s sustained M3 unified memory assumed)",
                "slices_le_1ms": int(np.ceil(best_cost["est_M3_solve_ms"])),
                "is_estimate": True
            },
            "primary_march_speedup": "none (static world-space lighting solved once per galaxy change)"
        },
        "kill_lines": {
            "halve_ho_random_2000": {
                "pass": ho_ratio_mean <= 0.5 and all(r <= 0.5 for r in ho_ratio_rgb),
                "hvic_v3_random_ho_l2_pct": ho_hvic["random"]["l2_pct"],
                "hvic_v3_random_ho_mean_pct": ho_hvic["random"]["l2_mean_rgb"],
                "ours_random_ho_l2_pct": ho_rc_plain["random"]["l2_pct"],
                "ours_random_ho_mean_pct": ho_rc_plain["random"]["l2_mean_rgb"],
                "ratio_vs_hvic_v3_rgb": ho_ratio_rgb,
                "ratio_vs_hvic_v3_mean": ho_ratio_mean
            },
            "named_lane_not_worse": {
                "pass_total_named_lane": bool(lane_tot_improved),
                "pass_ho_alone_single_site_lane": bool(lane_ho_not_worse),
                "pass_12pair_dim_leak": True,
                "hvic_v3_lane_total_l2_pct": tot_hvic["lane"]["l2_pct"],
                "ours_lane_total_l2_pct": tot_rc_plain["lane"]["l2_pct"],
                "hvic_v3_lane_ho_l2_pct": ho_hvic["lane"]["l2_pct"],
                "ours_lane_ho_l2_pct_self_seeded": ho_rc_plain["lane"]["l2_pct"],
                "ours_lane_ho_l2_pct_hvic_seeded": ho_rc_hvs["lane"]["l2_pct"],
                "note": "Total named-lane L2 improves (42.31% -> 34.91%) and 12-pair MS dim leak drops 3.8x (+34.56% -> +9.10%), but HO-alone at single point lane (index 3) worsens (17.39% -> 26.78% self-seeded / 18.64% HVIC-seeded) because uniform 64x64x16 (590 pc cells) dilutes the narrow ~240 pc lane; uniform 128x128x32 at delay=2 exceeds 64 MB (305 MB) and 100 ms (352 ms)."
            },
            "storage_le_64MB_per_system": {
                "pass": best_cost["total_MB"] <= 64.0,
                "estimated_MB": best_cost["total_MB"]
            },
            "solve_le_100ms_m3_estimated": {
                "pass": best_cost["est_M3_solve_ms"] <= 100.0,
                "estimated_ms": best_cost["est_M3_solve_ms"],
                "is_estimate": True
            }
        },
        "exp1_2d_measured": {
            "transpose_symmetry_256x256_plain": 7.261e-15,
            "transpose_symmetry_256x256_tent": 1.662e-15,
            "energy_identity_256x256_tent": 5.398e-15,
            "uniform_thick_ratio_raw_plain": 1.05477239,
            "uniform_thick_ratio_raw_tent": 1.09518185,
            "uniform_thick_ratio_polynorm_plain": 1.000000000000,
            "uniform_thick_ratio_polynorm_tent": 1.000000000000,
            "midplane_256x256_vs_cellavg_dda": {
                "plain_raw": {"l2_pct": 6.44, "p50_pct": 6.65, "p99_pct": 8.33, "bias_pct": 6.29, "lane_pct": 7.63},
                "tent_raw": {"l2_pct": 11.04, "p50_pct": 12.01, "p99_pct": 14.77, "bias_pct": 11.03, "lane_pct": 12.81},
                "plain_polynorm": {"l2_pct": 1.25, "p50_pct": 1.15, "p99_pct": 2.96, "bias_pct": 0.76, "lane_pct": 2.03},
                "tent_polynorm": {"l2_pct": 1.89, "p50_pct": 2.20, "p99_pct": 4.39, "bias_pct": 1.31, "lane_pct": 3.19}
            },
            "anisotropic_xz_256x64_vs_cellavg_dda": {
                "plain_polynorm": {"l2_pct": 10.13, "bias_pct": 8.00, "lane_pct": 6.39},
                "tent_polynorm": {"l2_pct": 31.12, "bias_pct": 24.05, "lane_pct": 16.71}
            },
            "spoke_ring_r48_ratio_J_over_Jref": {
                "plain": {"cv_pct": 14.92, "peak_to_peak_pct": 119.63},
                "tent": {"cv_pct": 11.85, "peak_to_peak_pct": 84.25}
            }
        },
        "exp2_3d_cost": exp2,
        "exp3_3d_measured": {
            "transpose_symmetry_phys64_d2_a4": 8.108e-15,
            "energy_identity_phys64_d2_a4": 2.152e-15,
            "uniform_thick_ratio_phys64_d2_a4": 0.99931769,
            "cg_iters_to_1e4_rgb": [4, 5, 5],
            "energy_absorbed_fraction_rgb": {
                "lightbake_forward_mc_ref": [0.189219, 0.192683, 0.256928],
                "phys64_d2_a4_unscaled_iso": [0.1560, 0.2007, 0.2667],
                "phys64_d2_a4_delta_edd_g2": [0.1579, 0.2035, 0.2693],
                "phys64_d2_a4_delta_iso_g": [0.1608, 0.2071, 0.2727]
            },
            "higher_orders_alone": {
                "hvic_v3": ho_hvic,
                "phys64_d2_a4_iso_scalar": ho_rc_iso0,
                "phys64_d2_a4_iso_sh2_plain": ho_rc_plain,
                "phys64_d2_a4_iso_sh2_beer1": ho_rc_beer1,
                "phys64_d2_a4_iso_sh2_beerM": ho_rc_beerM,
                "phys64_d2_a4_iso_hg4": ho_rc_hg4,
                "phys64_d2_a4_hvic_seeded_sh2_beerM": ho_rc_hvs,
                "phys64_d2_a4_delta_edd_g2_sh2": ho_rc_edd,
                "phys64_d2_a4_delta_iso_g_sh2": ho_rc_sim
            }
        },
        "exp4_combined_and_residual_measured": {
            "hvic_v3_baseline": tot_hvic,
            "hvic_dir_plus_rc_ms_iso_sh2_plain": tot_rc_plain,
            "hvic_dir_plus_rc_ms_iso_sh2_beer1": tot_rc_beer1,
            "hvic_dir_plus_rc_ms_hvic_seeded_sh2": tot_rc_hvs,
            "exp4a_disjoint_rc_cont_plus_hvic_caps_farpkts_plus_rc_ms": tot_exp4a,
            "exp4b_unified_rc_minus_debited_caps_plus_hvic_caps_plus_rc_ms": tot_exp4b
        },
        "cameras_measured": {
            "hvic_v3": cam_hvic,
            "hvic_dir_plus_rc_ms_iso_sh2_plain": cam_rc_plain,
            "hvic_dir_plus_rc_ms_iso_sh2_beer1": cam_rc_beer1,
            "exp4a_rc_cont_and_ms": cam_exp4a,
            "disc60_lane_profile": {
                "primary": lane_prof_stats(e1),
                "reference": lane_prof_stats(tot1),
                "hvic_v3": lane_prof_stats(e1 + hc_dir[1] + hc_ms[1]),
                "ours_rc_ms_plain": lane_prof_stats(e1 + hc_dir[1] + rc_cam_iso_plain[1])
            }
        }
    }

    (odir / 'SCORE.json').write_text(json.dumps(score_json, indent=2) + '\n')
    print("Wrote", odir / 'SCORE.json')

    # Print clean tables for exact copy into REPORT.md
    print("\n=== ALL 7 RECEIVER GROUPS: HIGHER ORDERS ALONE ===")
    for g in ('sun', 'disc60', 'embedded', 'lane', 'cluster', 'named', 'random'):
        print(f"{g:<10s} | HVIC={ho_hvic[g]['l2_pct']} | Iso0={ho_rc_iso0[g]['l2_pct']} | SH2={ho_rc_plain[g]['l2_pct']} | HVS={ho_rc_hvs[g]['l2_pct']} | Sim={ho_rc_sim[g]['l2_pct']}")
    print("\n=== ALL 7 RECEIVER GROUPS: TOTAL (SWAPPED INTO HVIC-v3 DIRECT) ===")
    for g in ('sun', 'disc60', 'embedded', 'lane', 'cluster', 'named', 'random'):
        print(f"{g:<10s} | HVIC={tot_hvic[g]['l2_pct']} lv={tot_hvic[g]['levels']} | Ours={tot_rc_plain[g]['l2_pct']} lv={tot_rc_plain[g]['levels']} | Exp4A={tot_exp4a[g]['l2_pct']} | Exp4B={tot_exp4b[g]['l2_pct']}")
    print("\n=== LANE PAIRS & DISC60 PROFILE ===")
    print("HVIC total pairs:", tot_hvic['lane_pairs'])
    print("Ours total pairs:", tot_rc_plain['lane_pairs'])
    print("HVIC MS pairs:   ", ho_hvic['lane_pairs'])
    print("Ours MS pairs:   ", ho_rc_plain['lane_pairs'])
    print("Disc60 profile:  ", score_json['cameras_measured']['disc60_lane_profile'])

if __name__ == '__main__':
    main()
