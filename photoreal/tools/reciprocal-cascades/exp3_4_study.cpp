// Lightweight follow-up study on top of PhysCascade3D:
// 1. Tests interpolation modes at the named lane & 2,000 random sites:
//      (a) single-sided Beer exp(-sig_i * d)  [HVIC style]
//      (b) endpoint-mean Beer exp(-0.5*(sig_p + sig_i) * d) [lightbake Sec C]
//      (c) plain trilinear (no Beer bias against dense lane cell!)
// 2. Runs Exp 4B (Residual Fix): unified RC on eta_all (continuum + all 1,848 packets),
//    per-receiver SH2 debit of the 4 selected near caps, plus HVIC's 4 exact finite caps!
// 3. Tests phys64_d1_a4 (27.7 MB / 29.7 ms), phys64_d2_a4 (45.2 MB / 51.2 ms),
//    and phys128_d0_a4 (50.5 MB iso / 55.3 ms) to map the full accuracy-cost Pareto curve.
//
// Compiled with -include or directly reusing PhysCascade3D via a single self-contained file.
#define main phys_orig_main
#include "exp3_3d_phys.cpp"
#undef main

static inline double sample_sh2_mode(const vector<SH2>& arr, const vector<double>& sig_grid,
                                     double sig_p, int Nx, int Ny, int Nz,
                                     const Vec3& p, const Vec3& d, double g, int mode) {
  // mode: 0 = plain trilinear, 1 = HVIC single-sided Beer, 2 = endpoint-mean Beer, 3 = bilateral (|sig_i - sig_p|)
  double fx = clampd((p.x + 4.0) * (Nx / 8.0) - 0.5, 0.0, Nx - 1.00001);
  double fy = clampd((p.y + 4.0) * (Ny / 8.0) - 0.5, 0.0, Ny - 1.00001);
  double fz = clampd((p.z + 0.25) * (Nz / 0.5) - 0.5, 0.0, Nz - 1.00001);
  int ix = (int)fx, iy = (int)fy, iz = (int)fz;
  double ax = fx - ix, ay = fy - iy, az = fz - iz;
  double dx = 8.0 / Nx, dz = 0.5 / Nz;
  double sum = 0.0, wsum = 0.0;
  for (int o = 0; o < 8; o++) {
    int ox = o & 1, oy = (o >> 1) & 1, oz = (o >> 2) & 1;
    int gx = ix + ox, gy = iy + oy, gz = iz + oz;
    int idx = (gx * Ny + gy) * Nz + gz;
    double w = (ox ? ax : 1 - ax) * (oy ? ay : 1 - ay) * (oz ? az : 1 - az);
    if (mode > 0) {
      Vec3 cpos{(gx + 0.5) * dx - 4.0, (gy + 0.5) * dx - 4.0, (gz + 0.5) * dz - 0.25};
      double dist = len(p - cpos);
      double sig_eff = (mode == 1) ? sig_grid[idx]
                     : (mode == 2) ? 0.5 * (sig_p + sig_grid[idx])
                                   : fabs(sig_grid[idx] - sig_p);
      w *= exp(-min(16.0, sig_eff * dist));
    }
    sum += w * arr[idx].eval_hg(d, g);
    wsum += w;
  }
  return sum / max(wsum, 1e-30);
}

static inline double sample_grid256_sigma(const vector<Cell>& g256, const Vec3& p) {
  double fx = p.x * 32.0 + 128.0, fy = p.y * 32.0 + 128.0, fz = p.z * 128.0 + 32.0;
  if (fx < 0 || fy < 0 || fz < 0 || fx >= 256 || fy >= 256 || fz >= 64) return 0.0;
  return g256[((int)fx * 256 + (int)fy) * 64 + (int)fz].s;
}

static inline Vec3 hv_xy_pos(int n) {
  int col = n / 6, z = n % 6;
  auto f = [](double q) {
    double aq = fabs(q), s = q >= 0 ? 1.0 : -1.0;
    return q * 0.0625 + s * max(aq - 23.5, 0.0) * (0.2 - 0.0625);
  };
  return {f((col % 64) - 31.5), f((col / 64) - 31.5), HV_H[z]};
}

int main(int argc, char** argv) {
  if (argc < 7) {
    cerr << "Usage: exp3_4_study <scratch_dir> <sites_bin> <Nx> <delay> <A_max> <tag>\n";
    return 1;
  }
  string sdir = argv[1], sites_file = argv[2];
  int Nx = atoi(argv[3]), Ny = Nx, Nz = Nx / 4;
  int delay = atoi(argv[4]), A_max = atoi(argv[5]);
  string tag = argv[6];

  vector<Cell> grid256(256 * 256 * 64);
  { ifstream f(sdir + "/tmp/grid256", ios::binary); if (!f.read((char*)grid256.data(), grid256.size() * sizeof(Cell))) abort(); }
  Vec3 K_ext, Albedo, G_hg;
  { ifstream f(sdir + "/tmp/opt"); for (int c = 0; c < 3; c++) f >> K_ext[c] >> Albedo[c] >> G_hg[c]; }
  vector<Src> sources;
  {
    ifstream f(sdir + "/tmp/src"); Src a;
    while (f >> a.p.x >> a.p.y >> a.p.z >> a.r >> a.f.x >> a.f.y >> a.f.z >> a.kind >> a.compact) sources.push_back(a);
  }
  vector<HvRecord> hv_recs(24576);
  { ifstream f(sdir + "/hvic_records.bin", ios::binary); if (!f.read((char*)hv_recs.data(), hv_recs.size() * sizeof(HvRecord))) abort(); }
  Vec3 eye_dirs[96]; vector<Vec3> probes;
  {
    ifstream f(sites_file, ios::binary);
    int32_t nd = 0, np = 0; f.read((char*)&nd, 4); f.read((char*)&np, 4);
    for (int i = 0; i < 96; i++) f.read((char*)&eye_dirs[i], sizeof(Vec3));
    probes.resize(np); f.read((char*)probes.data(), np * sizeof(Vec3));
  }

  double dx = 8.0 / Nx, dy = 8.0 / Ny, dz = 0.5 / Nz;
  double cellV = dx * dy * dz;
  int ncell = Nx * Ny * Nz;
  int step = 256 / Nx;

  vector<double> rho_v(ncell, 0.0);
  vector<double> eta_cont[3], eta_all[3], hv_j0[3];
  for (int c = 0; c < 3; c++) { eta_cont[c].assign(ncell, 0.0); hv_j0[c].assign(ncell, 0.0); }
  double inv_sub = 1.0 / (step * step * step);
  for (int x = 0; x < Nx; x++) for (int y = 0; y < Ny; y++) for (int z = 0; z < Nz; z++) {
    double rs = 0, er = 0, eg = 0, eb = 0;
    for (int ix = 0; ix < step; ix++) for (int iy = 0; iy < step; iy++) for (int iz = 0; iz < step; iz++) {
      const Cell& cc = grid256[((x * step + ix) * 256 + (y * step + iy)) * 64 + (z * step + iz)];
      rs += cc.s; er += cc.r; eg += cc.g; eb += cc.b;
    }
    int id = (x * Ny + y) * Nz + z;
    rho_v[id] = rs * inv_sub;
    eta_cont[0][id] = er * inv_sub; eta_cont[1][id] = eg * inv_sub; eta_cont[2][id] = eb * inv_sub;
    Vec3 p{(x + 0.5) * dx - 4.0, (y + 0.5) * dy - 4.0, (z + 0.5) * dz - 0.25};
    Vec3 j0 = sample_hvic_direct_dc(hv_recs, p);
    for (int c = 0; c < 3; c++) hv_j0[c][id] = j0[c];
  }
  for (int c = 0; c < 3; c++) eta_all[c] = eta_cont[c];
  for (const auto& s : sources) {
    int ix = (int)floor((s.p.x + 4.0) / dx), iy = (int)floor((s.p.y + 4.0) / dy), iz = (int)floor((s.p.z + 0.25) / dz);
    if (ix >= 0 && ix < Nx && iy >= 0 && iy < Ny && iz >= 0 && iz < Nz) {
      int id = (ix * Ny + iy) * Nz + iz;
      for (int c = 0; c < 3; c++) eta_all[c][id] += s.f[c] / (4.0 * M_PI * cellV);
    }
  }

  PhysCascade3D cas(Nx, Ny, Nz, dx, dy, dz, delay, A_max);
  int np = (int)probes.size();
  // Save MS SH2 under 3 interpolation modes (0=plain, 1=HVIC-beer, 2=mid-beer) for self-seeded & HVIC-seeded,
  // PLUS Exp 4B (unified RC eta_all direct SH2 debited per HVIC receiver for the 4 caps!)
  vector<float> p_iso_m[3], p_hvs_m[3], p_exp4b_rem(np * 96 * 3, 0.0f);
  for (int m = 0; m < 3; m++) { p_iso_m[m].assign(np * 96 * 3, 0.0f); p_hvs_m[m].assign(np * 96 * 3, 0.0f); }

  // Also save cameras for best plain-trilinear MS!
  struct Query { Vec3 p, d, w; };
  vector<vector<Query>> cam_q(3);
  for (int sc = 0; sc < 3; sc++) {
    cam_q[sc].resize(64 * 96 * 32);
    ifstream f(sdir + "/tmp/finequery" + to_string(sc), ios::binary);
    if (!f.read((char*)cam_q[sc].data(), cam_q[sc].size() * sizeof(Query))) abort();
  }
  vector<float> cam_iso_plain[3], cam_hvs_plain[3];
  for (int sc = 0; sc < 3; sc++) {
    cam_iso_plain[sc].assign(64 * 96 * 3, 0.0f);
    cam_hvs_plain[sc].assign(64 * 96 * 3, 0.0f);
  }

  for (int c = 0; c < 3; c++) {
    double kext = K_ext[c], alb = Albedo[c], g = G_hg[c];
    vector<double> sig_t(ncell), sig_s(ncell);
    for (int i = 0; i < ncell; i++) { sig_t[i] = rho_v[i] * kext; sig_s[i] = sig_t[i] * alb; }

    // Direct all (for self-seeded MS and Exp 4B)
    vector<double> J0_self; vector<SH2> sh_dir_all; double Ed = 0;
    cas.apply(sig_t, eta_all[c], J0_self, Ed, &sh_dir_all, nullptr, 4);

    // Self-seeded MS
    vector<double> Jms_iso, res_iso; vector<SH2> sh_iso;
    solve_ms_from_seed(cas, sig_t, sig_s, J0_self, Jms_iso, &sh_iso, nullptr, 6, 1e-4, res_iso, 4);

    // HVIC-seeded MS
    vector<double> Jms_hvs, res_hvs; vector<SH2> sh_hvs;
    solve_ms_from_seed(cas, sig_t, sig_s, hv_j0[c], Jms_hvs, &sh_hvs, nullptr, 6, 1e-4, res_hvs, 4);

    // Exp 4B: Per-HVIC-receiver debiting of the 4 near caps from sh_dir_all
    vector<SH2> rec_rem(24576);
    int neg_clamps = 0;
    for (int n = 0; n < 24576; n++) {
      Vec3 p = hv_xy_pos(n);
      // Plain trilinear sample of sh_dir_all at HVIC receiver p
      double fx = clampd((p.x + 4.0) * (Nx / 8.0) - 0.5, 0.0, Nx - 1.00001);
      double fy = clampd((p.y + 4.0) * (Ny / 8.0) - 0.5, 0.0, Ny - 1.00001);
      double fz = clampd((p.z + 0.25) * (Nz / 0.5) - 0.5, 0.0, Nz - 1.00001);
      int ix = (int)fx, iy = (int)fy, iz = (int)fz;
      double ax = fx - ix, ay = fy - iy, az = fz - iz;
      SH2 sh{};
      for (int o = 0; o < 8; o++) {
        int ox = o & 1, oy = (o >> 1) & 1, oz = (o >> 2) & 1;
        int idx = ((ix + ox) * Ny + (iy + oy)) * Nz + (iz + oz);
        double w = (ox ? ax : 1 - ax) * (oy ? ay : 1 - ay) * (oz ? az : 1 - az);
        for (int k = 0; k < 9; k++) sh.c[k] += w * sh_dir_all[idx].c[k];
      }
      // Debit the 4 near caps using exact finite-cap SH2 basis!
      const HvRecord& hr = hv_recs[n];
      for (int k = 0; k < 4; k++) {
        int id = hr.cap_id[k];
        if (id <= 0) continue;
        const Src& q = sources[id - 1];
        Vec3 v = q.p - p;
        double d2 = dot(v, v), r = sqrt(d2);
        double flux = q.f[c] * exp(-kext * hr.cap_tau[k]) / (4.0 * M_PI * max(d2 + q.r * q.r, 1e-12));
        Vec3 dir = normalize(v);
        double ca = r / max(hypot(r, q.r), 1e-12);
        double b1 = 0.5 * (1.0 + ca), b2 = ca * b1;
        sh.c[0] -= flux;
        sh.c[1] -= flux * b1 * dir.x; sh.c[2] -= flux * b1 * dir.y; sh.c[3] -= flux * b1 * dir.z;
        sh.c[4] -= flux * b2 * dir.x * dir.y; sh.c[5] -= flux * b2 * dir.y * dir.z; sh.c[6] -= flux * b2 * dir.z * dir.x;
        sh.c[7] -= flux * b2 * (dir.x * dir.x - dir.y * dir.y); sh.c[8] -= flux * b2 * (3.0 * dir.z * dir.z - 1.0);
      }
      if (sh.c[0] < 0.0) { sh = SH2{}; neg_clamps++; }
      rec_rem[n] = sh;
    }
    printf("[%s] Band %d: Exp4B negative-DC clamps = %d / 24576 (%.2f%%)\n",
           tag.c_str(), c, neg_clamps, 100.0 * neg_clamps / 24576.0);

    // Evaluate probes
    parallel_for(np, [&](int i) {
      const Vec3& p = probes[i];
      double sig_p = sample_grid256_sigma(grid256, p);
      // HVIC interp of rec_rem for Exp4B
      double u, v; hv_uv(p.x, p.y, u, v);
      int iu = (int)u, iv = (int)v;
      double fu = u - iu, fv = v - iv;
      int z = 0; for (int k = 1; k < 5; k++) if (p.z > HV_H[k]) z = k;
      double fz = clampd((p.z - HV_H[z]) / (HV_H[z + 1] - HV_H[z]), 0.0, 1.0);
      for (int j = 0; j < 96; j++) {
        const Vec3& d = eye_dirs[j];
        int off = (i * 96 + j) * 3 + c;
        for (int m = 0; m < 3; m++) {
          p_iso_m[m][off] = (float)max(0.0, sample_sh2_mode(sh_iso, rho_v, sig_p, Nx, Ny, Nz, p, d, g, m));
          p_hvs_m[m][off] = (float)max(0.0, sample_sh2_mode(sh_hvs, rho_v, sig_p, Nx, Ny, Nz, p, d, g, m));
        }
        double rem_sum = 0, wtot = 0;
        for (int o = 0; o < 8; o++) {
          int ox = o & 1, oy = (o >> 1) & 1, oz = (o >> 2) & 1;
          int n = 6 * ((iu + ox) + 64 * (iv + oy)) + (z + oz);
          Vec3 x = hv_xy_pos(n);
          double w = (ox ? fu : 1 - fu) * (oy ? fv : 1 - fv) * (oz ? fz : 1 - fz);
          double tau = min(16.0, (double)hv_recs[n].sigma * len(p - x));
          double wt = w * exp(-tau);
          rem_sum += wt * max(0.0, rec_rem[n].eval_hg(d, g));
          wtot += wt;
        }
        p_exp4b_rem[off] = (float)(rem_sum / max(wtot, 1e-12));
      }
    }, 4);

    // Cameras with plain trilinear MS
    for (int sc = 0; sc < 3; sc++) {
      parallel_for(64 * 96, [&](int pix) {
        double a1 = 0, a2 = 0;
        for (int k = 0; k < 32; k++) {
          const Query& qq = cam_q[sc][pix * 32 + k];
          double w = qq.w[c]; if (w == 0.0) continue;
          a1 += w * max(0.0, sample_sh2_mode(sh_iso, rho_v, 0.0, Nx, Ny, Nz, qq.p, qq.d, g, 0));
          a2 += w * max(0.0, sample_sh2_mode(sh_hvs, rho_v, 0.0, Nx, Ny, Nz, qq.p, qq.d, g, 0));
        }
        cam_iso_plain[sc][pix * 3 + c] = (float)a1;
        cam_hvs_plain[sc][pix * 3 + c] = (float)a2;
      }, 4);
    }
  }

  auto save_f32 = [&](const string& name, const vector<float>& v) {
    ofstream f(sdir + "/" + tag + "_" + name + ".bin", ios::binary);
    f.write((char*)v.data(), v.size() * sizeof(float));
  };
  for (int m = 0; m < 3; m++) {
    save_f32("iso_m" + to_string(m), p_iso_m[m]);
    save_f32("hvs_m" + to_string(m), p_hvs_m[m]);
  }
  save_f32("exp4b_rem", p_exp4b_rem);
  for (int sc = 0; sc < 3; sc++) {
    save_f32("cam" + to_string(sc) + "_iso_plain", cam_iso_plain[sc]);
    save_f32("cam" + to_string(sc) + "_hvs_plain", cam_hvs_plain[sc]);
  }
  return 0;
}
