// Expansion 3 & 4: 3D Spatially-Coarsening Reciprocal Radiance Cascade
// on the lightbake Milky Way fixture (downsampled onto VtTree brick grids:
// 64x64x16 or 128x128x32, with exact transpose reciprocity, CG/Neumann MS,
// similarity/delta-isotropic forward scattering, and L2 SH / 4-HG-lobe
// angular moment accumulation in merge-down).
//
// Mathematical design:
//   - 3 axes (x, y, z) partitioning the unit sphere with exact solid-angle
//     weights on the hemisphere: sum dOmega / (4*pi) = 1/2 (bidirectional F+B).
//   - At level k (primary span L = 2^k):
//       primary slabs = Np >> k
//       transverse coarse strides (Su, Sv) = min(N_t, 2^max(0, k - delay))
//       transverse slopes (su, sv) in [-A_k, A_k]^2, A_k = min(L, A_max)
//       1-cell transverse padding on each side for boundary-entering rays.
//   - Exact reverse-mode transpose (merge-down) of merge-up gives exact
//     symmetric operator V*G = (V*G)^T to floating-point rounding.
//   - Exact polyline-length normalization per top-level slope (Su, Sv) ensures
//     J = j / sigma identically in a uniform optically thick medium.
//   - Multiple scattering:
//       (A) Unscaled isotropic:  J_ms = (I - G sigma_s)^-1 G (sigma_s J_0)
//       (B) Similarity / delta-isotropic:
//             sigma_t* = sigma_t (1 - a g),  sigma_s* = sigma_t a (1 - g)
//             J_tot* = (I - G* sigma_s*)^-1 G* (eta)
//             J_ms*  = J_tot* - G(eta)
//       Solved via symmetric preconditioned Conjugate Gradient (CG) on
//       (I - K) u = b, where K = sqrt(sigma_s/V) H sqrt(sigma_s/V) is SPD!
//   - Angular moments (L2 SH + 4 azimuth HG lobes) accumulated during leaf-level
//     merge-down from all 3 axes x 9 leaf slopes x 2 signs (54 sphere dirs).
#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iostream>
#include <random>
#include <string>
#include <thread>
#include <vector>

using namespace std;

struct Vec3 {
  double x = 0, y = 0, z = 0;
  double& operator[](int i) { return (&x)[i]; }
  double operator[](int i) const { return (&x)[i]; }
  Vec3 operator+(const Vec3& b) const { return {x + b.x, y + b.y, z + b.z}; }
  Vec3 operator-(const Vec3& b) const { return {x - b.x, y - b.y, z - b.z}; }
  Vec3 operator*(double s) const { return {x * s, y * s, z * s}; }
  Vec3 operator*(const Vec3& b) const { return {x * b.x, y * b.y, z * b.z}; }
  Vec3& operator+=(const Vec3& b) { x += b.x; y += b.y; z += b.z; return *this; }
};
static inline double dot(const Vec3& a, const Vec3& b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline double len(const Vec3& a) { return sqrt(dot(a, a)); }
static inline Vec3 normalize(const Vec3& a) { double l = len(a); return l > 1e-20 ? a * (1.0 / l) : Vec3{0, 0, 1}; }
static inline double clampd(double v, double lo, double hi) { return v < lo ? lo : (v > hi ? hi : v); }

struct Cell { float s, r, g, b; };
struct Src { Vec3 p; double r; Vec3 f; int kind, compact; };

static inline double phi_tau(double tau) {
  if (tau < 1e-4) return 1.0 - tau * (0.5 - tau * (1.0 / 6.0 - tau / 24.0));
  return (1.0 - exp(-tau)) / tau;
}
static inline double self_factor(double tau) {
  if (tau < 1e-4) return 0.5 - tau * (1.0 / 6.0 - tau * (1.0 / 24.0 - tau / 120.0));
  return (tau - (1.0 - exp(-tau))) / (tau * tau);
}

template <class F>
static void parallel_for(int n, F fn, int nt = 4) {
  if (nt <= 1 || n < 4) { for (int i = 0; i < n; i++) fn(i); return; }
  atomic<int> next{0};
  vector<thread> th;
  int use_t = min(nt, n);
  for (int t = 0; t < use_t; t++) {
    th.emplace_back([&] {
      for (;;) {
        int i = next.fetch_add(1);
        if (i >= n) break;
        fn(i);
      }
    });
  }
  for (auto& t : th) t.join();
}

// Solid angle of a rectangle [u0,u1] x [v0,v1] on the z=1 plane:
// dOmega = du dv / (1 + u^2 + v^2)^(3/2)
// Exact antiderivative: F(u,v) = atan(u*v / sqrt(1 + u^2 + v^2))
static inline double rect_solid_angle(double u0, double u1, double v0, double v1) {
  auto F = [](double u, double v) { return atan2(u * v, sqrt(1.0 + u * u + v * v)); };
  return F(u1, v1) - F(u0, v1) - F(u1, v0) + F(u0, v0);
}

struct Seg { float F = 0, B = 0, T = 1; };
struct Adj { float f = 0, b = 0, w = 0; };

// 9 real unnormalized SH2 coefficients (matching hvic.wgsl hv_basis / hv_eval)
struct SH2 {
  double c[9] = {};
  void add(double val, const Vec3& d) {
    c[0] += val;
    c[1] += val * d.x;
    c[2] += val * d.y;
    c[3] += val * d.z;
    c[4] += val * (d.x * d.y);
    c[5] += val * (d.y * d.z);
    c[6] += val * (d.z * d.x);
    c[7] += val * (d.x * d.x - d.y * d.y);
    c[8] += val * (3.0 * d.z * d.z - 1.0);
  }
  double eval_hg(const Vec3& d, double g) const {
    double dip = c[1] * d.x + c[2] * d.y + c[3] * d.z;
    double quad = 3.0 * (c[4] * d.x * d.y + c[5] * d.y * d.z + c[6] * d.z * d.x)
                + 0.75 * c[7] * (d.x * d.x - d.y * d.y)
                + 0.25 * c[8] * (3.0 * d.z * d.z - 1.0);
    return c[0] + 3.0 * g * dip + 5.0 * g * g * quad;
  }
};

// 4 azimuth sectors (same quadrants as hvic.wgsl hv_bin) for HG4 lobe reconstruction
struct Sectors4 {
  double mass[4] = {};
  Vec3 mom[4] = {};
  void add(double val, const Vec3& d) {
    int k = (d.y >= 0.0) ? ((d.x >= 0.0) ? 0 : 1) : ((d.x >= 0.0) ? 3 : 2);
    mass[k] += val;
    mom[k] += d * val;
  }
  double eval_hg4(const Vec3& d, double g) const {
    double sum = 0.0;
    for (int k = 0; k < 4; k++) {
      if (mass[k] <= 0.0) continue;
      double mlen = len(mom[k]);
      double R = clampd(mlen / max(mass[k], 1e-30), 0.0, 1.0);
      Vec3 ax = mlen > 1e-30 ? mom[k] * (1.0 / mlen) : Vec3{0, 0, 1};
      double u = dot(ax, d);
      double gr = g * R;
      double v = max(1e-6, 1.0 + gr * gr - 2.0 * gr * u);
      sum += mass[k] * (1.0 - gr * gr) / (v * sqrt(v));
    }
    return sum;
  }
};

// One-axis 3D spatially-coarsening reciprocal cascade.
// Primary axis has Np cells of width dp; transverse axes have Nu (du), Nv (dv).
// Axis permutation maps (ip, iu, iv) -> (x, y, z) of the 3D grid.
struct Cascade3DAxis {
  int axis; // 0=x, 1=y, 2=z
  int Np, Nu, Nv, K;
  double dp, du, dv;
  int coarse_delay; // S_k = min(N_t, 1 << max(0, k - coarse_delay))
  int A_max;        // max angular slope index per transverse axis
  bool use_fp64;

  struct LevelMeta {
    int L, nslab, Su, Sv, Cu, Cv, Au, Av, pad_u, pad_v;
    int nu_tot, nv_tot, nsu, nsv;
    size_t count;
    inline size_t idx(int ip, int su, int sv, int cu, int cv) const {
      size_t sl = (size_t)(su + Au) * nsv + (sv + Av);
      size_t sp = (size_t)(cu + pad_u) * nv_tot + (cv + pad_v);
      return (((size_t)ip * nsu * nsv + sl) * nu_tot * nv_tot) + sp;
    }
    inline bool valid(int cu, int cv) const {
      return cu >= -pad_u && cu < Cu + pad_u && cv >= -pad_v && cv < Cv + pad_v;
    }
  };
  vector<LevelMeta> meta;
  // Double-precision arrays for exact symmetry verification & accuracy study
  vector<vector<double>> F_arr, B_arr, T_arr;
  vector<vector<double>> f_adj, b_adj, w_adj;
  vector<double> L_poly_top; // exact expected leaf length per primary cell for top slopes

  Cascade3DAxis(int ax, int np, int nu, int nv, double dp_, double du_, double dv_,
                int delay = 0, int amax = 16)
      : axis(ax), Np(np), Nu(nu), Nv(nv), dp(dp_), du(du_), dv(dv_),
        coarse_delay(delay), A_max(amax), use_fp64(true) {
    K = 0;
    while ((1 << K) < Np) K++;
    if ((1 << K) != Np) abort();
    meta.resize(K + 1);
    F_arr.resize(K + 1); B_arr.resize(K + 1); T_arr.resize(K + 1);
    f_adj.resize(K + 1); b_adj.resize(K + 1); w_adj.resize(K + 1);
    for (int k = 0; k <= K; k++) {
      int L = 1 << k;
      int Su = min(Nu, 1 << max(0, k - coarse_delay));
      int Sv = min(Nv, 1 << max(0, k - coarse_delay));
      int Cu = Nu / Su, Cv = Nv / Sv;
      int Au = min(L, A_max), Av = min(L, A_max);
      // Maximum coarse-cell offset over span L is ceil(L / Su).
      // Add +1 margin for bilinear tap (iu0 + 1) so no domain-crossing ray is clipped.
      int pad_u = (L + Su - 1) / Su + 1;
      int pad_v = (L + Sv - 1) / Sv + 1;
      int nu_tot = Cu + 2 * pad_u;
      int nv_tot = Cv + 2 * pad_v;
      int nsu = 2 * Au + 1, nsv = 2 * Av + 1;
      size_t cnt = (size_t)(Np >> k) * nsu * nsv * nu_tot * nv_tot;
      meta[k] = {L, Np >> k, Su, Sv, Cu, Cv, Au, Av, pad_u, pad_v, nu_tot, nv_tot, nsu, nsv, cnt};
      F_arr[k].resize(cnt); B_arr[k].resize(cnt); T_arr[k].resize(cnt);
      f_adj[k].resize(cnt); b_adj[k].resize(cnt); w_adj[k].resize(cnt);
    }

    // Compute exact expected leaf length L_poly_top[su, sv] by propagating leaf lengths up
    // the exact slope merge tree!
    vector<double> cur(9);
    for (int su = -1; su <= 1; su++)
      for (int sv = -1; sv <= 1; sv++)
        cur[(su + 1) * 3 + (sv + 1)] = sqrt(dp * dp + (su * du) * (su * du) + (sv * dv) * (sv * dv));
    for (int k = 0; k < K; k++) {
      const auto& pm = meta[k];
      const auto& cm = meta[k + 1];
      vector<double> nxt(cm.nsu * cm.nsv, 0.0);
      bool grow_u = (cm.Au > pm.Au);
      bool grow_v = (cm.Av > pm.Av);
      for (int Su = -cm.Au; Su <= cm.Au; Su++) {
        int su0, su1; double wu0, wu1;
        if (grow_u) {
          if (Su & 1) {
            su0 = (Su >= 0) ? (Su >> 1) : ((Su - 1) >> 1);
            su1 = su0 + 1; wu0 = 0.5; wu1 = 0.5;
          } else {
            su0 = Su >> 1; su1 = su0; wu0 = 1.0; wu1 = 0.0;
          }
        } else {
          su0 = Su; su1 = Su; wu0 = 1.0; wu1 = 0.0;
        }
        for (int Sv = -cm.Av; Sv <= cm.Av; Sv++) {
          int sv0, sv1; double wv0, wv1;
          if (grow_v) {
            if (Sv & 1) {
              sv0 = (Sv >= 0) ? (Sv >> 1) : ((Sv - 1) >> 1);
              sv1 = sv0 + 1; wv0 = 0.5; wv1 = 0.5;
            } else {
              sv0 = Sv >> 1; sv1 = sv0; wv0 = 1.0; wv1 = 0.0;
            }
          } else {
            sv0 = Sv; sv1 = Sv; wv0 = 1.0; wv1 = 0.0;
          }
          // Average leaf length across branches (each branch uses half p and half q,
          // so average of p's length and q's length!)
          double val = 0.0;
          auto add_len = [&](int spu, int squ, int spv, int sqv, double w) {
            if (w == 0.0) return;
            val += w * 0.5 * (cur[(spu + pm.Au) * pm.nsv + (spv + pm.Av)]
                            + cur[(squ + pm.Au) * pm.nsv + (sqv + pm.Av)]);
          };
          if (wu1 == 0.0 && wv1 == 0.0) {
            add_len(su0, su0, sv0, sv0, 1.0);
          } else if (wu1 > 0.0 && wv1 == 0.0) {
            add_len(su0, su1, sv0, sv0, 0.5);
            add_len(su1, su0, sv0, sv0, 0.5);
          } else if (wu1 == 0.0 && wv1 > 0.0) {
            add_len(su0, su0, sv0, sv1, 0.5);
            add_len(su0, su0, sv1, sv0, 0.5);
          } else {
            add_len(su0, su1, sv0, sv1, 0.25);
            add_len(su0, su1, sv1, sv0, 0.25);
            add_len(su1, su0, sv0, sv1, 0.25);
            add_len(su1, su0, sv1, sv0, 0.25);
          }
          nxt[(Su + cm.Au) * cm.nsv + (Sv + cm.Av)] = val;
        }
      }
      cur = std::move(nxt);
    }
    L_poly_top = std::move(cur);
  }

  size_t total_segments() const {
    size_t s = 0;
    for (const auto& m : meta) s += m.count;
    return s;
  }

  inline int grid_cell(int ip, int iu, int iv, int Nx, int Ny, int Nz) const {
    if (axis == 0) return (ip * Ny + iu) * Nz + iv;
    if (axis == 1) return (iu * Ny + ip) * Nz + iv;
    return (iu * Ny + iv) * Nz + ip;
  }

  inline Vec3 leaf_dir(int su, int sv) const {
    double a = dp, b = su * du, c = sv * dv;
    Vec3 d = (axis == 0) ? Vec3{a, b, c} : (axis == 1) ? Vec3{b, a, c} : Vec3{b, c, a};
    return normalize(d);
  }

  // Forward (merge up) + backward (merge down) for one scalar band.
  // Accumulates dE/dj_i into grad[i], total exchange into E_out,
  // and optionally directional moments into sh_out / sec_out (in cell units, divided by V at end).
  void apply(const vector<double>& sigma, const vector<double>& j_em,
             int Nx, int Ny, int Nz,
             vector<double>& grad, double& E_out,
             vector<SH2>* sh_out = nullptr,
             vector<Sectors4>* sec_out = nullptr,
             int nt = 4) {
    // 1. Level 0 leaves (symmetric half-cell split for any nonzero su or sv)
    {
      const auto& m0 = meta[0];
      parallel_for(Np, [&](int ip) {
        for (int su = -1; su <= 1; su++) {
          for (int sv = -1; sv <= 1; sv++) {
            double l = sqrt(dp * dp + (su * du) * (su * du) + (sv * dv) * (sv * dv));
            bool diag = (su != 0 || sv != 0);
            for (int cu = -m0.pad_u; cu < m0.Cu + m0.pad_u; cu++) {
              for (int cv = -m0.pad_v; cv < m0.Cv + m0.pad_v; cv++) {
                size_t id = m0.idx(ip, su, sv, cu, cv);
                if (!diag) {
                  if (cu >= 0 && cu < Nu && cv >= 0 && cv < Nv) {
                    int ci = grid_cell(ip, cu, cv, Nx, Ny, Nz);
                    double tau = sigma[ci] * l;
                    double a = l * phi_tau(tau);
                    double em = j_em[ci];
                    F_arr[0][id] = em * a;
                    B_arr[0][id] = em * a;
                    T_arr[0][id] = exp(-tau);
                  } else {
                    F_arr[0][id] = 0.0; B_arr[0][id] = 0.0; T_arr[0][id] = 1.0;
                  }
                } else {
                  double hl = 0.5 * l;
                  double Fp = 0, Bp = 0, Tp = 1, Fq = 0, Bq = 0, Tq = 1;
                  if (cu >= 0 && cu < Nu && cv >= 0 && cv < Nv) {
                    int ci = grid_cell(ip, cu, cv, Nx, Ny, Nz);
                    double tau = sigma[ci] * hl, a = hl * phi_tau(tau);
                    Fp = Bp = j_em[ci] * a; Tp = exp(-tau);
                  }
                  int cu1 = cu + su, cv1 = cv + sv;
                  if (cu1 >= 0 && cu1 < Nu && cv1 >= 0 && cv1 < Nv) {
                    int ci = grid_cell(ip, cu1, cv1, Nx, Ny, Nz);
                    double tau = sigma[ci] * hl, a = hl * phi_tau(tau);
                    Fq = Bq = j_em[ci] * a; Tq = exp(-tau);
                  }
                  F_arr[0][id] = Fq + Tq * Fp;
                  B_arr[0][id] = Bp + Tp * Bq;
                  T_arr[0][id] = Tp * Tq;
                }
              }
            }
          }
        }
      }, nt);
    }

    // Helper: enumerate branches of parent (Su, Sv) at level k+1 from level k
    struct Branch { int spu, squ, spv, sqv; double c; };
    auto get_branches = [&](int k, int Su, int Sv, Branch br[4]) -> int {
      const auto& pm = meta[k];
      const auto& cm = meta[k + 1];
      bool gu = (cm.Au > pm.Au), gv = (cm.Av > pm.Av);
      int su0, su1; bool odd_u = false;
      if (gu && (Su & 1)) { su0 = (Su >= 0) ? (Su >> 1) : ((Su - 1) >> 1); su1 = su0 + 1; odd_u = true; }
      else { su0 = gu ? (Su >> 1) : Su; su1 = su0; }
      int sv0, sv1; bool odd_v = false;
      if (gv && (Sv & 1)) { sv0 = (Sv >= 0) ? (Sv >> 1) : ((Sv - 1) >> 1); sv1 = sv0 + 1; odd_v = true; }
      else { sv0 = gv ? (Sv >> 1) : Sv; sv1 = sv0; }
      if (!odd_u && !odd_v) {
        br[0] = {su0, su0, sv0, sv0, 1.0}; return 1;
      } else if (odd_u && !odd_v) {
        br[0] = {su0, su1, sv0, sv0, 0.5}; br[1] = {su1, su0, sv0, sv0, 0.5}; return 2;
      } else if (!odd_u && odd_v) {
        br[0] = {su0, su0, sv0, sv1, 0.5}; br[1] = {su0, su0, sv1, sv0, 0.5}; return 2;
      } else {
        br[0] = {su0, su1, sv0, sv1, 0.25}; br[1] = {su0, su1, sv1, sv0, 0.25};
        br[2] = {su1, su0, sv0, sv1, 0.25}; br[3] = {su1, su0, sv1, sv0, 0.25}; return 4;
      }
    };

    // 2. Merge up: k = 0 .. K-1
    for (int k = 0; k < K; k++) {
      const auto& pm = meta[k];
      const auto& cm = meta[k + 1];
      int fu_sp = cm.Su / pm.Su; // 1 or 2
      int fv_sp = cm.Sv / pm.Sv; // 1 or 2
      double inv_sub = 1.0 / (fu_sp * fv_sp);
      // Physical fine offset of slope s at level k is:
      //   disp_fine = s * (L / A_k)   (exact when A_k = L; scaled when A_k capped!)
      // In level-k coarse cells: disp_coarse = (s * L) / (A_k * Su_k)
      double scale_u = (double)pm.L / ((double)pm.Au * (double)pm.Su);
      double scale_v = (double)pm.L / ((double)pm.Av * (double)pm.Sv);

      int total_work = cm.nslab * cm.nsu * cm.nsv;
      parallel_for(total_work, [&](int job) {
        int ip = job / (cm.nsu * cm.nsv);
        int rem = job % (cm.nsu * cm.nsv);
        int Su = (rem / cm.nsv) - cm.Au;
        int Sv = (rem % cm.nsv) - cm.Av;
        int px = 2 * ip, qx = 2 * ip + 1;
        Branch br[4];
        int nb = get_branches(k, Su, Sv, br);

        for (int Cu = -cm.pad_u; Cu < cm.Cu + cm.pad_u; Cu++) {
          for (int Cv = -cm.pad_v; Cv < cm.Cv + cm.pad_v; Cv++) {
            double rF = 0.0, rB = 0.0, rT = 0.0;
            for (int du_i = 0; du_i < fu_sp; du_i++) {
              int cup = Cu * fu_sp + du_i;
              for (int dv_i = 0; dv_i < fv_sp; dv_i++) {
                int cvp = Cv * fv_sp + dv_i;
                for (int b = 0; b < nb; b++) {
                  const Branch& brb = br[b];
                  double w = brb.c * inv_sub;
                  // Lookup p at (px, spu, spv, cup, cvp)
                  double pF = 0.0, pB = 0.0, pT = 1.0;
                  if (pm.valid(cup, cvp)) {
                    size_t pid = pm.idx(px, brb.spu, brb.spv, cup, cvp);
                    pF = F_arr[k][pid]; pB = B_arr[k][pid]; pT = T_arr[k][pid];
                  }
                  // Bilinear lookup of q at (cup + spu*scale_u, cvp + spv*scale_v)
                  double qu_f = cup + brb.spu * scale_u;
                  double qv_f = cvp + brb.spv * scale_v;
                  int iu0 = (int)floor(qu_f), iv0 = (int)floor(qv_f);
                  double fu = qu_f - iu0, fv = qv_f - iv0;
                  double qF = 0.0, qB = 0.0, qT = 0.0;
                  double bws[4] = {(1 - fu) * (1 - fv), fu * (1 - fv), (1 - fu) * fv, fu * fv};
                  int ius[4] = {iu0, iu0 + 1, iu0, iu0 + 1};
                  int ivs[4] = {iv0, iv0, iv0 + 1, iv0 + 1};
                  for (int t = 0; t < 4; t++) {
                    if (bws[t] == 0.0) continue;
                    if (pm.valid(ius[t], ivs[t])) {
                      size_t qid = pm.idx(qx, brb.squ, brb.sqv, ius[t], ivs[t]);
                      qF += bws[t] * F_arr[k][qid];
                      qB += bws[t] * B_arr[k][qid];
                      qT += bws[t] * T_arr[k][qid];
                    } else {
                      qT += bws[t];
                    }
                  }
                  rF += w * (qF + qT * pF);
                  rB += w * (pB + pT * qB);
                  rT += w * (pT * qT);
                }
              }
            }
            size_t cid = cm.idx(ip, Su, Sv, Cu, Cv);
            F_arr[k + 1][cid] = rF;
            B_arr[k + 1][cid] = rB;
            T_arr[k + 1][cid] = rT;
          }
        }
      }, nt);
    }

    // 3. Initialize adjoints at top level K with exact solid-angle & polyline-length weight!
    for (int k = 0; k <= K; k++) {
      fill(f_adj[k].begin(), f_adj[k].end(), 0.0);
      fill(b_adj[k].begin(), b_adj[k].end(), 0.0);
      fill(w_adj[k].begin(), w_adj[k].end(), 0.0);
    }
    {
      const auto& mK = meta[K];
      double u_max = du / dp, v_max = dv / dp; // physical slope range on cube face
      double cell_vol_coarse = dp * (du * mK.Su) * (dv * mK.Sv);
      // Note: each top-level ray has cross-section (Su*du)*(Sv*dv) = Su*Sv fine beams!
      // By exact polyline-length normalization, w_top * L_poly = (dOmega / (4*pi)) * cell_vol_coarse.
      // Check sum of dOmega across 3 axes:
      //   x-axis: [-du/dp, du/dp] x [-dv/dp, dv/dp]
      //   Wait: check that the 3 axes partition the hemisphere EXACTLY (sum = 2*pi)!
      //   For cell-aspect faces:
      //     x-axis: |y/x| <= dy/dx and |z/x| <= dz/dx
      //     y-axis: |x/y| <= dx/dy and |z/y| <= dz/dy
      //     z-axis: |x/z| <= dx/dz and |y/z| <= dy/dz
      //   Those three cones partition ALL of R^3 \ {0} cleanly (a vector (x,y,z) belongs to the
      //   axis maximizing |x|/dx, |y|/dy, |z|/dz)! So the sum of solid angles over the 3 positive
      //   faces equals 2*pi EXACTLY for ANY (dx, dy, dz)!!
      for (int Su = -mK.Au; Su <= mK.Au; Su++) {
        double u0 = (Su == -mK.Au) ? -u_max : ((Su - 0.5) / mK.Au) * u_max;
        double u1 = (Su == mK.Au) ? u_max : ((Su + 0.5) / mK.Au) * u_max;
        for (int Sv = -mK.Av; Sv <= mK.Av; Sv++) {
          double v0 = (Sv == -mK.Av) ? -v_max : ((Sv - 0.5) / mK.Av) * v_max;
          double v1 = (Sv == mK.Av) ? v_max : ((Sv + 0.5) / mK.Av) * v_max;
          double dOmega = rect_solid_angle(u0, u1, v0, v1);
          double Lpoly = L_poly_top[(Su + mK.Au) * mK.nsv + (Sv + mK.Av)];
          double w_top = (dOmega / (4.0 * M_PI)) * (cell_vol_coarse / Lpoly);
          for (int Cu = -mK.pad_u; Cu < mK.Cu + mK.pad_u; Cu++)
            for (int Cv = -mK.pad_v; Cv < mK.Cv + mK.pad_v; Cv++)
              w_adj[K][mK.idx(0, Su, Sv, Cu, Cv)] = w_top;
        }
      }
    }

    // 4. Merge down: k = K-1 down to 0 (EXACT reverse-mode transpose of merge-up!)
    // To parallelize cleanly without data races, parallelize over ip (since px=2*ip and
    // qx=2*ip+1 are completely disjoint across different ip!).
    double E_axis = 0.0;
    for (int k = K - 1; k >= 0; k--) {
      const auto& pm = meta[k];
      const auto& cm = meta[k + 1];
      int fu_sp = cm.Su / pm.Su, fv_sp = cm.Sv / pm.Sv;
      double inv_sub = 1.0 / (fu_sp * fv_sp);
      double scale_u = (double)pm.L / ((double)pm.Au * (double)pm.Su);
      double scale_v = (double)pm.L / ((double)pm.Av * (double)pm.Sv);
      vector<double> E_slab(cm.nslab, 0.0);

      parallel_for(cm.nslab, [&](int ip) {
        int px = 2 * ip, qx = 2 * ip + 1;
        double e_loc = 0.0;
        for (int Su = -cm.Au; Su <= cm.Au; Su++) {
          for (int Sv = -cm.Av; Sv <= cm.Av; Sv++) {
            Branch br[4];
            int nb = get_branches(k, Su, Sv, br);
            for (int Cu = -cm.pad_u; Cu < cm.Cu + cm.pad_u; Cu++) {
              for (int Cv = -cm.pad_v; Cv < cm.Cv + cm.pad_v; Cv++) {
                size_t cid = cm.idx(ip, Su, Sv, Cu, Cv);
                double raf = f_adj[k + 1][cid];
                double rab = b_adj[k + 1][cid];
                double raw = w_adj[k + 1][cid];
                if (raw == 0.0 && raf == 0.0 && rab == 0.0) continue;

                for (int du_i = 0; du_i < fu_sp; du_i++) {
                  int cup = Cu * fu_sp + du_i;
                  for (int dv_i = 0; dv_i < fv_sp; dv_i++) {
                    int cvp = Cv * fv_sp + dv_i;
                    for (int b = 0; b < nb; b++) {
                      const Branch& brb = br[b];
                      double w = brb.c * inv_sub;
                      bool vp = pm.valid(cup, cvp);
                      size_t pid = vp ? pm.idx(px, brb.spu, brb.spv, cup, cvp) : 0;
                      double pF = vp ? F_arr[k][pid] : 0.0;
                      double pT = vp ? T_arr[k][pid] : 1.0;

                      double qu_f = cup + brb.spu * scale_u;
                      double qv_f = cvp + brb.spv * scale_v;
                      int iu0 = (int)floor(qu_f), iv0 = (int)floor(qv_f);
                      double fu = qu_f - iu0, fv = qv_f - iv0;
                      double bws[4] = {(1 - fu) * (1 - fv), fu * (1 - fv), (1 - fu) * fv, fu * fv};
                      int ius[4] = {iu0, iu0 + 1, iu0, iu0 + 1};
                      int ivs[4] = {iv0, iv0, iv0 + 1, iv0 + 1};
                      double qB = 0.0, qT = 0.0;
                      size_t qids[4]; bool vqs[4];
                      for (int t = 0; t < 4; t++) {
                        vqs[t] = (bws[t] != 0.0) && pm.valid(ius[t], ivs[t]);
                        if (vqs[t]) {
                          qids[t] = pm.idx(qx, brb.squ, brb.sqv, ius[t], ivs[t]);
                          qB += bws[t] * B_arr[k][qids[t]];
                          qT += bws[t] * T_arr[k][qids[t]];
                        } else if (bws[t] != 0.0) {
                          qT += bws[t];
                        }
                      }
                      e_loc += w * raw * pF * qB;
                      if (vp) {
                        f_adj[k][pid] += w * (qT * raf + raw * qB);
                        b_adj[k][pid] += w * rab;
                        w_adj[k][pid] += w * raw;
                      }
                      double df_q = w * raf;
                      double db_q = w * (pT * rab + raw * pF);
                      double dw_q = w * raw;
                      for (int t = 0; t < 4; t++) {
                        if (!vqs[t]) continue;
                        size_t qid = qids[t];
                        double wt = bws[t];
                        f_adj[k][qid] += wt * df_q;
                        b_adj[k][qid] += wt * db_q;
                        w_adj[k][qid] += wt * dw_q;
                      }
                    }
                  }
                }
              }
            }
          }
        }
        E_slab[ip] = e_loc;
      }, nt);
      for (double e : E_slab) E_axis += e;
    }

    // 5. Leaf level adjoint -> cell gradient dE/dj_i + optional directional moments
    {
      const auto& m0 = meta[0];
      vector<double> E_slab(Np, 0.0);
      // Parallelize over ip (each primary slab ip is disjoint in the 3D grid!)
      parallel_for(Np, [&](int ip) {
        double e_loc = 0.0;
        for (int su = -1; su <= 1; su++) {
          for (int sv = -1; sv <= 1; sv++) {
            double l = sqrt(dp * dp + (su * du) * (su * du) + (sv * dv) * (sv * dv));
            bool diag = (su != 0 || sv != 0);
            Vec3 d_pos = leaf_dir(su, sv);
            Vec3 d_neg = d_pos * (-1.0);
            for (int cu = -m0.pad_u; cu < m0.Cu + m0.pad_u; cu++) {
              for (int cv = -m0.pad_v; cv < m0.Cv + m0.pad_v; cv++) {
                size_t id = m0.idx(ip, su, sv, cu, cv);
                double raf = f_adj[0][id], rab = b_adj[0][id], raw = w_adj[0][id];
                if (raw == 0.0 && raf == 0.0 && rab == 0.0) continue;
                if (!diag) {
                  if (cu >= 0 && cu < Nu && cv >= 0 && cv < Nv) {
                    int ci = grid_cell(ip, cu, cv, Nx, Ny, Nz);
                    double sig = sigma[ci], em = j_em[ci];
                    double tau = sig * l, a = l * phi_tau(tau), sf = l * l * self_factor(tau);
                    double contrib_pos = a * raf + raw * em * sf; // incident from +d
                    double contrib_neg = a * rab + raw * em * sf; // incident from -d
                    grad[ci] += contrib_pos + contrib_neg;
                    e_loc += raw * em * em * sf;
                    if (sh_out) { (*sh_out)[ci].add(contrib_pos, d_pos); (*sh_out)[ci].add(contrib_neg, d_neg); }
                    if (sec_out) { (*sec_out)[ci].add(contrib_pos, d_pos); (*sec_out)[ci].add(contrib_neg, d_neg); }
                  }
                } else {
                  double hl = 0.5 * l;
                  int cu1 = cu + su, cv1 = cv + sv;
                  bool vp = (cu >= 0 && cu < Nu && cv >= 0 && cv < Nv);
                  bool vq = (cu1 >= 0 && cu1 < Nu && cv1 >= 0 && cv1 < Nv);
                  double Fp = 0, Bp = 0, Tp = 1, ap = 0, sfp = 0, emp = 0;
                  double Fq = 0, Bq = 0, Tq = 1, aq = 0, sfq = 0, emq = 0;
                  int cip = -1, ciq = -1;
                  if (vp) {
                    cip = grid_cell(ip, cu, cv, Nx, Ny, Nz);
                    double tau = sigma[cip] * hl; emp = j_em[cip];
                    ap = hl * phi_tau(tau); sfp = hl * hl * self_factor(tau);
                    Fp = Bp = emp * ap; Tp = exp(-tau);
                  }
                  if (vq) {
                    ciq = grid_cell(ip, cu1, cv1, Nx, Ny, Nz);
                    double tau = sigma[ciq] * hl; emq = j_em[ciq];
                    aq = hl * phi_tau(tau); sfq = hl * hl * self_factor(tau);
                    Fq = Bq = emq * aq; Tq = exp(-tau);
                  }
                  e_loc += raw * Fp * Bq;
                  if (vp) {
                    double cp = ap * (Tq * raf + raw * Bq) + raw * emp * sfp;
                    double cn = ap * rab + raw * emp * sfp;
                    grad[cip] += cp + cn;
                    e_loc += raw * emp * emp * sfp;
                    if (sh_out) { (*sh_out)[cip].add(cp, d_pos); (*sh_out)[cip].add(cn, d_neg); }
                    if (sec_out) { (*sec_out)[cip].add(cp, d_pos); (*sec_out)[cip].add(cn, d_neg); }
                  }
                  if (vq) {
                    double cp = aq * raf + raw * emq * sfq;
                    double cn = aq * (Tp * rab + raw * Fp) + raw * emq * sfq;
                    grad[ciq] += cp + cn;
                    e_loc += raw * emq * emq * sfq;
                    if (sh_out) { (*sh_out)[ciq].add(cp, d_pos); (*sh_out)[ciq].add(cn, d_neg); }
                    if (sec_out) { (*sec_out)[ciq].add(cp, d_pos); (*sec_out)[ciq].add(cn, d_neg); }
                  }
                }
              }
            }
          }
        }
        E_slab[ip] = e_loc;
      }, nt);
      for (double e : E_slab) E_axis += e;
    }
    E_out += E_axis;
  }
};

struct Cascade3D {
  int Nx, Ny, Nz;
  double dx, dy, dz, cellV;
  Cascade3DAxis ax_x, ax_y, ax_z;

  Cascade3D(int nx, int ny, int nz, double dx_, double dy_, double dz_, int delay = 0, int amax = 16)
      : Nx(nx), Ny(ny), Nz(nz), dx(dx_), dy(dy_), dz(dz_), cellV(dx_ * dy_ * dz_),
        ax_x(0, nx, ny, nz, dx_, dy_, dz_, delay, amax),
        ax_y(1, ny, nx, nz, dy_, dx_, dz_, delay, amax),
        ax_z(2, nz, nx, ny, dz_, dx_, dy_, delay, amax) {}

  void apply(const vector<double>& sigma, const vector<double>& j_em,
             vector<double>& J_out, double& E_out,
             vector<SH2>* sh_out = nullptr,
             vector<Sectors4>* sec_out = nullptr,
             int nt = 4) {
    int n = Nx * Ny * Nz;
    vector<double> grad(n, 0.0);
    if (sh_out) { sh_out->assign(n, SH2{}); }
    if (sec_out) { sec_out->assign(n, Sectors4{}); }
    E_out = 0.0;
    ax_x.apply(sigma, j_em, Nx, Ny, Nz, grad, E_out, sh_out, sec_out, nt);
    ax_y.apply(sigma, j_em, Nx, Ny, Nz, grad, E_out, sh_out, sec_out, nt);
    ax_z.apply(sigma, j_em, Nx, Ny, Nz, grad, E_out, sh_out, sec_out, nt);
    double invV = 1.0 / cellV;
    J_out.resize(n);
    for (int i = 0; i < n; i++) J_out[i] = grad[i] * invV;
    if (sh_out) {
      for (int i = 0; i < n; i++)
        for (int k = 0; k < 9; k++) (*sh_out)[i].c[k] *= invV;
    }
    if (sec_out) {
      for (int i = 0; i < n; i++)
        for (int k = 0; k < 4; k++) {
          (*sec_out)[i].mass[k] *= invV;
          (*sec_out)[i].mom[k] = (*sec_out)[i].mom[k] * invV;
        }
    }
  }
};

// Solve J = G(eta + sigma_s * J) via symmetric CG on (I - K) u = b
// where K = diag(sqrt(sigma_s)) G diag(sqrt(sigma_s)) (symmetric on uniform V!),
// u = sqrt(sigma_s) * J, b = sqrt(sigma_s) * J0, J0 = G(eta).
// Then J_ms = J - J0 = G(sigma_s * J) (and we can also get SH2/Sectors4 of J_ms!).
static void solve_ms_cg(Cascade3D& cas, const vector<double>& sigma_t,
                        const vector<double>& sigma_s, const vector<double>& eta,
                        vector<double>& J0_out, vector<double>& Jtot_out,
                        int max_iter, double tol, vector<double>& res_hist, int nt = 4) {
  int n = (int)eta.size();
  double E0 = 0;
  cas.apply(sigma_t, eta, J0_out, E0, nullptr, nullptr, nt);

  vector<double> rt_s(n);
  for (int i = 0; i < n; i++) rt_s[i] = sqrt(max(0.0, sigma_s[i]));

  // RHS b = rt_s * J0; solve (I - K) u = b, starting from u = b (1st Neumann guess!)
  vector<double> b(n), u(n), r(n), p(n), Kp(n), tmp_in(n), tmp_out(n);
  double bnorm2 = 0.0;
  for (int i = 0; i < n; i++) {
    b[i] = rt_s[i] * J0_out[i];
    bnorm2 += b[i] * b[i];
  }
  // Start u = 0 so iter 1 computes K b (order 2), or u = b -> residual r = b - (I-K)b = K b
  // Starting from u = b means r0 = K b, and each CG step costs 1 cascade apply!
  for (int i = 0; i < n; i++) { u[i] = b[i]; tmp_in[i] = rt_s[i] * b[i]; }
  double E_tmp = 0;
  cas.apply(sigma_t, tmp_in, tmp_out, E_tmp, nullptr, nullptr, nt);
  double r2 = 0.0;
  for (int i = 0; i < n; i++) {
    r[i] = rt_s[i] * tmp_out[i]; // b - (b - K b) = K b
    p[i] = r[i];
    r2 += r[i] * r[i];
  }
  res_hist.clear();
  res_hist.push_back(sqrt(r2 / max(bnorm2, 1e-30)));

  for (int it = 0; it < max_iter && sqrt(r2 / max(bnorm2, 1e-30)) > tol; it++) {
    for (int i = 0; i < n; i++) tmp_in[i] = rt_s[i] * p[i];
    cas.apply(sigma_t, tmp_in, tmp_out, E_tmp, nullptr, nullptr, nt);
    double pAp = 0.0;
    for (int i = 0; i < n; i++) {
      double Ap_i = p[i] - rt_s[i] * tmp_out[i];
      Kp[i] = Ap_i;
      pAp += p[i] * Ap_i;
    }
    if (pAp <= 1e-30) break;
    double alpha = r2 / pAp;
    double r2_new = 0.0;
    for (int i = 0; i < n; i++) {
      u[i] += alpha * p[i];
      r[i] -= alpha * Kp[i];
      r2_new += r[i] * r[i];
    }
    res_hist.push_back(sqrt(r2_new / max(bnorm2, 1e-30)));
    double beta = r2_new / max(r2, 1e-30);
    for (int i = 0; i < n; i++) p[i] = r[i] + beta * p[i];
    r2 = r2_new;
  }

  // Final total emission = eta + sigma_s * J_tot = eta + rt_s * u
  // Wait: J_tot = J0 + G(rt_s * u)! Compute J_ms = G(rt_s * u) directly!
  for (int i = 0; i < n; i++) tmp_in[i] = rt_s[i] * u[i];
  vector<double> Jms;
  cas.apply(sigma_t, tmp_in, Jms, E_tmp, nullptr, nullptr, nt);
  Jtot_out.resize(n);
  for (int i = 0; i < n; i++) Jtot_out[i] = J0_out[i] + Jms[i];
}

// Trilinear interpolation (with optional Beer weighting like hvic_interp) from Nx*Ny*Nz grid
static inline double sample_grid_trilin(const vector<double>& arr, const vector<double>& sig_grid,
                                        int Nx, int Ny, int Nz, const Vec3& p, bool beer) {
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
    if (beer) {
      Vec3 cpos{(gx + 0.5) * dx - 4.0, (gy + 0.5) * dx - 4.0, (gz + 0.5) * dz - 0.25};
      double tau = min(16.0, sig_grid[idx] * len(p - cpos));
      w *= exp(-tau);
    }
    sum += w * arr[idx];
    wsum += w;
  }
  return sum / max(wsum, 1e-30);
}

static inline double sample_sh2_trilin(const vector<SH2>& arr, const vector<double>& sig_grid,
                                       int Nx, int Ny, int Nz, const Vec3& p, const Vec3& d, double g, bool beer) {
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
    if (beer) {
      Vec3 cpos{(gx + 0.5) * dx - 4.0, (gy + 0.5) * dx - 4.0, (gz + 0.5) * dz - 0.25};
      double tau = min(16.0, sig_grid[idx] * len(p - cpos));
      w *= exp(-tau);
    }
    sum += w * arr[idx].eval_hg(d, g);
    wsum += w;
  }
  return sum / max(wsum, 1e-30);
}

static inline double sample_sec4_trilin(const vector<Sectors4>& arr, const vector<double>& sig_grid,
                                        int Nx, int Ny, int Nz, const Vec3& p, const Vec3& d, double g, bool beer) {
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
    if (beer) {
      Vec3 cpos{(gx + 0.5) * dx - 4.0, (gy + 0.5) * dx - 4.0, (gz + 0.5) * dz - 0.25};
      double tau = min(16.0, sig_grid[idx] * len(p - cpos));
      w *= exp(-tau);
    }
    sum += w * arr[idx].eval_hg4(d, g);
    wsum += w;
  }
  return sum / max(wsum, 1e-30);
}

int main(int argc, char** argv) {
  if (argc < 8) {
    cerr << "Usage: exp3_3d <scratch_dir> <sites_bin> <Nx> <Nz> <delay> <A_max> <tag>\n";
    return 1;
  }
  string sdir = argv[1], sites_file = argv[2];
  int Nx = atoi(argv[3]);
  int Ny = Nx, Nz = atoi(argv[4]);
  int delay = atoi(argv[5]);
  int A_max = atoi(argv[6]);
  string tag = argv[7];

  // Load 256x256x64 fixture
  vector<Cell> grid256(256 * 256 * 64);
  {
    ifstream f(sdir + "/tmp/grid256", ios::binary);
    if (!f.read((char*)grid256.data(), grid256.size() * sizeof(Cell))) abort();
  }
  Vec3 K_ext, Albedo, G_hg;
  { ifstream f(sdir + "/tmp/opt"); for (int c = 0; c < 3; c++) f >> K_ext[c] >> Albedo[c] >> G_hg[c]; }
  vector<Src> sources;
  {
    ifstream f(sdir + "/tmp/src");
    Src a;
    while (f >> a.p.x >> a.p.y >> a.p.z >> a.r >> a.f.x >> a.f.y >> a.f.z >> a.kind >> a.compact)
      sources.push_back(a);
  }
  Vec3 eye_dirs[96];
  vector<Vec3> probes;
  {
    ifstream f(sites_file, ios::binary);
    int32_t nd = 0, np = 0;
    f.read((char*)&nd, 4); f.read((char*)&np, 4);
    for (int i = 0; i < 96; i++) f.read((char*)&eye_dirs[i], sizeof(Vec3));
    probes.resize(np);
    f.read((char*)probes.data(), np * sizeof(Vec3));
  }

  double dx = 8.0 / Nx, dy = 8.0 / Ny, dz = 0.5 / Nz;
  double cellV = dx * dy * dz;
  int ncell = Nx * Ny * Nz;
  int step_xy = 256 / Nx;
  int step_z = 64 / Nz;

  // Downsample fixture density & diffuse continuum emission conservatively (volume average)
  vector<double> rho_v(ncell, 0.0);
  vector<double> eta_cont[3], eta_all[3];
  for (int c = 0; c < 3; c++) eta_cont[c].assign(ncell, 0.0);
  double inv_sub = 1.0 / (step_xy * step_xy * step_z);
  for (int x = 0; x < Nx; x++) {
    for (int y = 0; y < Ny; y++) {
      for (int z = 0; z < Nz; z++) {
        double rs = 0, er = 0, eg = 0, eb = 0;
        for (int ix = 0; ix < step_xy; ix++)
          for (int iy = 0; iy < step_xy; iy++)
            for (int iz = 0; iz < step_z; iz++) {
              const Cell& cc = grid256[((x * step_xy + ix) * 256 + (y * step_xy + iy)) * 64 + (z * step_z + iz)];
              rs += cc.s; er += cc.r; eg += cc.g; eb += cc.b;
            }
        int id = (x * Ny + y) * Nz + z;
        rho_v[id] = rs * inv_sub;
        eta_cont[0][id] = er * inv_sub;
        eta_cont[1][id] = eg * inv_sub;
        eta_cont[2][id] = eb * inv_sub;
      }
    }
  }
  // Deposit 1,848 discrete stellar packets into eta_all (so higher orders see discrete light too!)
  // Packet luminosity L emits L / (4*pi) per sr, so volumetric emissivity is L / (4*pi * cellV).
  for (int c = 0; c < 3; c++) eta_all[c] = eta_cont[c];
  int in_box = 0;
  for (const auto& s : sources) {
    int ix = (int)floor((s.p.x + 4.0) / dx);
    int iy = (int)floor((s.p.y + 4.0) / dy);
    int iz = (int)floor((s.p.z + 0.25) / dz);
    if (ix >= 0 && ix < Nx && iy >= 0 && iy < Ny && iz >= 0 && iz < Nz) {
      int id = (ix * Ny + iy) * Nz + iz;
      for (int c = 0; c < 3; c++) eta_all[c][id] += s.f[c] / (4.0 * M_PI * cellV);
      in_box++;
    }
  }
  printf("[%s] Grid %dx%dx%d (delay=%d): %d/%zu packets in box\n",
         tag.c_str(), Nx, Ny, Nz, delay, in_box, sources.size());

  Cascade3D cas(Nx, Ny, Nz, dx, dy, dz, delay, A_max);
  printf("[%s] Total segments (3 axes): %zu (x=%zu, y=%zu, z=%zu)\n",
         tag.c_str(),
         cas.ax_x.total_segments() + cas.ax_y.total_segments() + cas.ax_z.total_segments(),
         cas.ax_x.total_segments(), cas.ax_y.total_segments(), cas.ax_z.total_segments());

  // 1. Verify 3D uniform thick medium identity and 3D transpose symmetry!
  {
    vector<double> su(ncell, 40.0), ju(ncell, 8.0), Ju;
    double Eu = 0;
    auto t0 = chrono::steady_clock::now();
    cas.apply(su, ju, Ju, Eu, nullptr, nullptr, 4);
    double dt = chrono::duration<double>(chrono::steady_clock::now() - t0).count();
    int mid = ((Nx / 2) * Ny + (Ny / 2)) * Nz + (Nz / 2);
    printf("[%s] Uniform thick 3D check: center J=%.12f (true=0.200000000000, ratio=%.10f) [1 apply=%.3fs]\n",
           tag.c_str(), Ju[mid], Ju[mid] / 0.2, dt);

    mt19937_64 rng(20261221);
    uniform_real_distribution<double> uni(0.0, 1.0);
    vector<double> u(ncell), v(ncell), sigG(ncell), Gu, Gv;
    for (int i = 0; i < ncell; i++) { u[i] = uni(rng); v[i] = uni(rng); sigG[i] = rho_v[i] * K_ext[1]; }
    double E1 = 0, E2 = 0;
    cas.apply(sigG, u, Gu, E1, nullptr, nullptr, 4);
    cas.apply(sigG, v, Gv, E2, nullptr, nullptr, 4);
    double uv = 0, vu = 0, uu = 0;
    for (int i = 0; i < ncell; i++) {
      uv += u[i] * Gv[i] * cellV;
      vu += Gu[i] * v[i] * cellV;
      uu += u[i] * Gu[i] * cellV;
    }
    printf("[%s] 3D Transpose symmetry: |<u,Gv>-<Gu,v>|/|<u,Gv>| = %.3e, |<u,VGu>-2E|/(2E) = %.3e\n",
           tag.c_str(), fabs(uv - vu) / max(fabs(uv), fabs(vu)),
           fabs(uu - 2.0 * E1) / max(fabs(uu), fabs(2.0 * E1)));
  }

  // 2. Solve all 3 RGB bands for:
  //   (a) Unscaled isotropic MS:  J_ms_iso (isotropic, SH2, and HG4!)
  //   (b) Similarity (delta-isotropic) MS:  J_ms_sim (isotropic, SH2, and HG4!)
  //   (c) Diffuse stellar continuum direct: J_cont (isotropic, SH2, and HG4!)
  int np = (int)probes.size();
  vector<float> out_ms_iso(np * 96 * 3, 0), out_ms_iso_sh2(np * 96 * 3, 0), out_ms_iso_hg4(np * 96 * 3, 0);
  vector<float> out_ms_sim(np * 96 * 3, 0), out_ms_sim_sh2(np * 96 * 3, 0), out_ms_sim_hg4(np * 96 * 3, 0);
  vector<float> out_cont_sh2(np * 96 * 3, 0), out_cont_hg4(np * 96 * 3, 0);

  // Also evaluate cameras for our best variants!
  struct Query { Vec3 p, d, w; };
  vector<vector<Query>> cam_q(3);
  for (int sc = 0; sc < 3; sc++) {
    cam_q[sc].resize(64 * 96 * 32);
    ifstream f(sdir + "/tmp/finequery" + to_string(sc), ios::binary);
    if (!f.read((char*)cam_q[sc].data(), cam_q[sc].size() * sizeof(Query))) abort();
  }
  vector<float> cam_ms_iso[3], cam_ms_sim[3], cam_ms_sim_sh2[3], cam_cont_sh2[3], cam_cont_hg4[3];
  for (int sc = 0; sc < 3; sc++) {
    cam_ms_iso[sc].assign(64 * 96 * 3, 0.0f);
    cam_ms_sim[sc].assign(64 * 96 * 3, 0.0f);
    cam_ms_sim_sh2[sc].assign(64 * 96 * 3, 0.0f);
    cam_cont_sh2[sc].assign(64 * 96 * 3, 0.0f);
    cam_cont_hg4[sc].assign(64 * 96 * 3, 0.0f);
  }

  for (int c = 0; c < 3; c++) {
    double kext = K_ext[c], alb = Albedo[c], g = G_hg[c];
    vector<double> sig_t(ncell), sig_s(ncell), sig_t_sim(ncell), sig_s_sim(ncell);
    for (int i = 0; i < ncell; i++) {
      sig_t[i] = rho_v[i] * kext;
      sig_s[i] = sig_t[i] * alb;
      sig_t_sim[i] = sig_t[i] * (1.0 - alb * g);
      sig_s_sim[i] = sig_t[i] * alb * (1.0 - g);
    }

    // (c) Direct continuum with SH2 & HG4 angular accumulation
    vector<double> J_cont;
    vector<SH2> sh_cont;
    vector<Sectors4> sec_cont;
    double E_c = 0;
    cas.apply(sig_t, eta_cont[c], J_cont, E_c, &sh_cont, &sec_cont, 4);

    // (a) Unscaled isotropic MS via CG (up to 6 iters)
    vector<double> J0_iso, Jtot_iso, res_iso;
    solve_ms_cg(cas, sig_t, sig_s, eta_all[c], J0_iso, Jtot_iso, 6, 1e-4, res_iso, 4);
    vector<double> j_scat_iso(ncell), J_ms_iso;
    vector<SH2> sh_ms_iso;
    vector<Sectors4> sec_ms_iso;
    for (int i = 0; i < ncell; i++) j_scat_iso[i] = sig_s[i] * Jtot_iso[i];
    double E_mi = 0;
    cas.apply(sig_t, j_scat_iso, J_ms_iso, E_mi, &sh_ms_iso, &sec_ms_iso, 4);

    // Energy conservation check for unscaled isotropic MS:
    // Total emitted power P_em = 4*pi * sum(eta_all * V)
    // Total absorbed power P_abs = 4*pi * sum((1-a)*sig_t * Jtot_iso * V)
    // Compare with lightbake forward MC absorbed fractions: 0.189219 / 0.192683 / 0.256928!
    double P_em = 0, P_abs_iso = 0;
    for (int i = 0; i < ncell; i++) {
      P_em += eta_all[c][i] * cellV;
      P_abs_iso += (1.0 - alb) * sig_t[i] * Jtot_iso[i] * cellV;
    }

    // (b) Similarity-scaled (delta-isotropic) MS via CG
    // J_tot* = (I - G* sig_s*)^-1 G*(eta_all)
    // Direct unscaled J0_unscaled = J0_iso = G(eta_all)
    // Wait: for SH2/HG4 of J_ms_sim, compute J_tot* with SH2/HG4 and subtract G(eta_all) SH2/HG4!
    vector<double> J0_sim, Jtot_sim, res_sim;
    solve_ms_cg(cas, sig_t_sim, sig_s_sim, eta_all[c], J0_sim, Jtot_sim, 6, 1e-4, res_sim, 4);
    vector<double> j_tot_sim(ncell), J_tot_sim_check;
    vector<SH2> sh_tot_sim, sh_dir_all;
    vector<Sectors4> sec_tot_sim, sec_dir_all;
    for (int i = 0; i < ncell; i++) j_tot_sim[i] = eta_all[c][i] + sig_s_sim[i] * Jtot_sim[i];
    double E_ms1 = 0, E_ms2 = 0;
    cas.apply(sig_t_sim, j_tot_sim, J_tot_sim_check, E_ms1, &sh_tot_sim, &sec_tot_sim, 4);
    vector<double> J_dir_all_check;
    cas.apply(sig_t, eta_all[c], J_dir_all_check, E_ms2, &sh_dir_all, &sec_dir_all, 4);

    vector<double> J_ms_sim(ncell);
    vector<SH2> sh_ms_sim(ncell);
    vector<Sectors4> sec_ms_sim(ncell);
    double P_abs_sim = 0;
    for (int i = 0; i < ncell; i++) {
      J_ms_sim[i] = max(0.0, J_tot_sim_check[i] - J_dir_all_check[i]);
      P_abs_sim += (1.0 - alb) * sig_t[i] * J_tot_sim_check[i] * cellV;
      for (int k = 0; k < 9; k++) sh_ms_sim[i].c[k] = sh_tot_sim[i].c[k] - sh_dir_all[i].c[k];
      if (sh_ms_sim[i].c[0] < 0.0) sh_ms_sim[i] = SH2{};
      for (int k = 0; k < 4; k++) {
        sec_ms_sim[i].mass[k] = max(0.0, sec_tot_sim[i].mass[k] - sec_dir_all[i].mass[k]);
        sec_ms_sim[i].mom[k] = sec_tot_sim[i].mom[k] - sec_dir_all[i].mom[k];
      }
    }

    printf("[%s] Band %d: CG_iso iters=%zu (res %.2e->%.2e) abs=%.4f | CG_sim iters=%zu (res %.2e->%.2e) abs=%.4f\n",
           tag.c_str(), c, res_iso.size() - 1, res_iso.front(), res_iso.back(), P_abs_iso / P_em,
           res_sim.size() - 1, res_sim.front(), res_sim.back(), P_abs_sim / P_em);

    // Evaluate probes (Beer-weighted trilinear interpolation, matching HVIC)
    parallel_for(np, [&](int i) {
      const Vec3& p = probes[i];
      double m_iso = sample_grid_trilin(J_ms_iso, rho_v, Nx, Ny, Nz, p, true);
      double m_sim = sample_grid_trilin(J_ms_sim, rho_v, Nx, Ny, Nz, p, true);
      for (int j = 0; j < 96; j++) {
        const Vec3& d = eye_dirs[j];
        int off = (i * 96 + j) * 3 + c;
        out_ms_iso[off] = (float)m_iso;
        out_ms_sim[off] = (float)m_sim;
        out_ms_iso_sh2[off] = (float)max(0.0, sample_sh2_trilin(sh_ms_iso, rho_v, Nx, Ny, Nz, p, d, g, true));
        out_ms_iso_hg4[off] = (float)max(0.0, sample_sec4_trilin(sec_ms_iso, rho_v, Nx, Ny, Nz, p, d, g, true));
        out_ms_sim_sh2[off] = (float)max(0.0, sample_sh2_trilin(sh_ms_sim, rho_v, Nx, Ny, Nz, p, d, g, true));
        out_ms_sim_hg4[off] = (float)max(0.0, sample_sec4_trilin(sec_ms_sim, rho_v, Nx, Ny, Nz, p, d, g, true));
        out_cont_sh2[off]   = (float)max(0.0, sample_sh2_trilin(sh_cont, rho_v, Nx, Ny, Nz, p, d, g, true));
        out_cont_hg4[off]   = (float)max(0.0, sample_sec4_trilin(sec_cont, rho_v, Nx, Ny, Nz, p, d, g, true));
      }
    }, 4);

    // Evaluate 3 cameras
    for (int sc = 0; sc < 3; sc++) {
      parallel_for(64 * 96, [&](int pix) {
        double a_iso = 0, a_sim = 0, a_sim_sh2 = 0, a_csh2 = 0, a_chg4 = 0;
        for (int k = 0; k < 32; k++) {
          const Query& qq = cam_q[sc][pix * 32 + k];
          double w = qq.w[c];
          if (w == 0.0) continue;
          a_iso     += w * sample_grid_trilin(J_ms_iso, rho_v, Nx, Ny, Nz, qq.p, true);
          a_sim     += w * sample_grid_trilin(J_ms_sim, rho_v, Nx, Ny, Nz, qq.p, true);
          a_sim_sh2 += w * max(0.0, sample_sh2_trilin(sh_ms_sim, rho_v, Nx, Ny, Nz, qq.p, qq.d, g, true));
          a_csh2    += w * max(0.0, sample_sh2_trilin(sh_cont, rho_v, Nx, Ny, Nz, qq.p, qq.d, g, true));
          a_chg4    += w * max(0.0, sample_sec4_trilin(sec_cont, rho_v, Nx, Ny, Nz, qq.p, qq.d, g, true));
        }
        cam_ms_iso[sc][pix * 3 + c] = (float)a_iso;
        cam_ms_sim[sc][pix * 3 + c] = (float)a_sim;
        cam_ms_sim_sh2[sc][pix * 3 + c] = (float)a_sim_sh2;
        cam_cont_sh2[sc][pix * 3 + c] = (float)a_csh2;
        cam_cont_hg4[sc][pix * 3 + c] = (float)a_chg4;
      }, 4);
    }
  }

  auto save_f32 = [&](const string& name, const vector<float>& v) {
    ofstream f(sdir + "/" + tag + "_" + name + ".bin", ios::binary);
    f.write((char*)v.data(), v.size() * sizeof(float));
  };
  save_f32("ms_iso", out_ms_iso);
  save_f32("ms_iso_sh2", out_ms_iso_sh2);
  save_f32("ms_iso_hg4", out_ms_iso_hg4);
  save_f32("ms_sim", out_ms_sim);
  save_f32("ms_sim_sh2", out_ms_sim_sh2);
  save_f32("ms_sim_hg4", out_ms_sim_hg4);
  save_f32("cont_sh2", out_cont_sh2);
  save_f32("cont_hg4", out_cont_hg4);
  for (int sc = 0; sc < 3; sc++) {
    save_f32("cam" + to_string(sc) + "_ms_iso", cam_ms_iso[sc]);
    save_f32("cam" + to_string(sc) + "_ms_sim", cam_ms_sim[sc]);
    save_f32("cam" + to_string(sc) + "_ms_sim_sh2", cam_ms_sim_sh2[sc]);
    save_f32("cam" + to_string(sc) + "_cont_sh2", cam_cont_sh2[sc]);
    save_f32("cam" + to_string(sc) + "_cont_hg4", cam_cont_hg4[sc]);
  }
  return 0;
}
