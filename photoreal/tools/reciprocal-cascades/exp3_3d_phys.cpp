// Expansion 3 & 4 (Physical 45-deg Cube-Face 3D Reciprocal Radiance Cascade):
// Fixes the 4:1 anisotropic disc zigzag inflation by partitioning the hemisphere
// into three equal 2*pi/3 sr physical cube faces on the Nx x Ny x Nz grid
// (dx = dy = h, dz = h / 4):
//   - Cone X (|wy|,|wz| <= |wx|): primary step h (1 x-cell), sy in [-1,1], sz in [-4,4]
//   - Cone Y (|wx|,|wz| <= |wy|): primary step h (1 y-cell), sx in [-1,1], sz in [-4,4]
//   - Cone Z (|wx|,|wy| <= |wz|): primary step h (4 z-cells = 1 physical cube!), sx,sy in [-1,1]
// Every Level-0 leaf is an exact short 3D DDA chain (1-6 sub-segments) across one
// physical cube of edge h, composed with exact forward & exact reverse-mode transpose!
//
// Also tests:
//   - Self-seeded MS vs HVIC-direct-seeded MS (leaving direct light to HVIC)
//   - Forward-scattering approximations: f = 0 (unscaled isotropic),
//     f = g^2 (delta-Eddington transport), f = g (delta-isotropic similarity)
//   - Angular moment accumulation in merge-down: Isotropic, L2 SH, 4 HG lobes
//   - Expansion 4: Residual fix (combining RC diffuse continuum + RC MS with HVIC near caps)
#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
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

// Must match hvic_baseline.cpp HvRecord layout exactly!
struct HvRecord {
  float sigma;
  int cap_id[4];
  float cap_tau[4];
  Vec3 lobe_mass[4];
  Vec3 lobe_axis[4];
  double lobe_R[4];
  Vec3 direct_dc;
  double slab_sigma;
  Vec3 ms_sum;
};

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

static inline double rect_solid_angle(double u0, double u1, double v0, double v1) {
  auto F = [](double u, double v) { return atan2(u * v, sqrt(1.0 + u * u + v * v)); };
  return F(u1, v1) - F(u0, v1) - F(u1, v0) + F(u0, v0);
}

struct SH2 {
  double c[9] = {};
  void add(double val, const Vec3& d) {
    c[0] += val;
    c[1] += val * d.x; c[2] += val * d.y; c[3] += val * d.z;
    c[4] += val * (d.x * d.y); c[5] += val * (d.y * d.z); c[6] += val * (d.z * d.x);
    c[7] += val * (d.x * d.x - d.y * d.y); c[8] += val * (3.0 * d.z * d.z - 1.0);
  }
  double eval_hg(const Vec3& d, double g) const {
    double dip = c[1] * d.x + c[2] * d.y + c[3] * d.z;
    double quad = 3.0 * (c[4] * d.x * d.y + c[5] * d.y * d.z + c[6] * d.z * d.x)
                + 0.75 * c[7] * (d.x * d.x - d.y * d.y)
                + 0.25 * c[8] * (3.0 * d.z * d.z - 1.0);
    return c[0] + 3.0 * g * dip + 5.0 * g * g * quad;
  }
};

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
      double u = dot(ax, d), gr = g * R;
      double v = max(1e-6, 1.0 + gr * gr - 2.0 * gr * u);
      sum += mass[k] * (1.0 - gr * gr) / (v * sqrt(v));
    }
    return sum;
  }
};

// Precomputed exact short DDA chain across a single level-0 physical cube of edge h:
// Moves from (0, 0.5, 0.5) to (dp_cells, 0.5 + su, 0.5 + sv) in cell coordinates.
// Each step stores integer cell offset (op, ou, ov) and fractional chord length ds (in physical units).
struct DDAStep { int op, ou, ov; double ds; };
struct LeafChain {
  int n = 0;
  DDAStep steps[10];
  double total_len = 0.0;
};

static LeafChain build_leaf_chain(int dp_cells, int su, int sv, double cp, double cu, double cv) {
  // Trace exact line segment r(t) = (0, 0.5, 0.5) + t * (dp_cells, su, sv) for t in [0, 1]
  // in cell-index coordinates. Collect all unique plane crossings in (0, 1), sort them,
  // and evaluate midpoint cell indices (exact 100% reversal symmetry!).
  vector<double> ts;
  ts.push_back(0.0);
  ts.push_back(1.0);
  // Primary planes: p = 1 .. dp_cells - 1
  for (int i = 1; i < dp_cells; i++) ts.push_back((double)i / dp_cells);
  // Transverse u planes: u = 0.5 + t * su crosses integer boundaries
  if (su > 0) {
    for (int i = 1; i <= su; i++) ts.push_back((i - 0.5) / su);
  } else if (su < 0) {
    for (int i = 0; i > su; i--) ts.push_back((i - 0.5) / su);
  }
  // Transverse v planes
  if (sv > 0) {
    for (int i = 1; i <= sv; i++) ts.push_back((i - 0.5) / sv);
  } else if (sv < 0) {
    for (int i = 0; i > sv; i--) ts.push_back((i - 0.5) / sv);
  }
  sort(ts.begin(), ts.end());
  double phys_len = sqrt((dp_cells * cp) * (dp_cells * cp) + (su * cu) * (su * cu) + (sv * cv) * (sv * cv));
  LeafChain ch;
  ch.total_len = phys_len;
  for (size_t i = 0; i + 1 < ts.size(); i++) {
    double dt = ts[i + 1] - ts[i];
    if (dt < 1e-12) continue;
    double tm = 0.5 * (ts[i] + ts[i + 1]);
    int op = (int)floor(tm * dp_cells);
    int ou = (int)floor(0.5 + tm * su);
    int ov = (int)floor(0.5 + tm * sv);
    ch.steps[ch.n++] = {op, ou, ov, dt * phys_len};
  }
  return ch;
}

struct PhysCascade3DAxis {
  int axis; // 0=x, 1=y, 2=z
  int Np_slabs; // number of level-0 primary slabs (Nx, Ny, or Nz/4)
  int dp_cells; // number of fine grid cells per level-0 primary slab (1 for x,y; 4 for z)
  int Nu, Nv, K;
  double cp, cu, cv; // fine grid cell sizes along (p, u, v)
  double h_phys;     // physical cube edge = dp_cells * cp == h
  int Au0, Av0;      // level-0 slope range (1,4 for x,y; 1,1 for z)
  int coarse_delay, A_max;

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
  vector<LeafChain> chains; // indexed by (su + Au0) * (2*Av0+1) + (sv + Av0)
  vector<vector<double>> F_arr, B_arr, T_arr;
  vector<vector<double>> f_adj, b_adj, w_adj;
  vector<double> L_poly_top;

  PhysCascade3DAxis(int ax, int Nx, int Ny, int Nz, double dx, double dy, double dz,
                    int delay, int amax)
      : axis(ax), coarse_delay(delay), A_max(amax) {
    h_phys = dx; // dx == dy == 4*dz
    if (ax == 0) {
      Np_slabs = Nx; dp_cells = 1; Nu = Ny; Nv = Nz; cp = dx; cu = dy; cv = dz;
      Au0 = 1; Av0 = 4;
    } else if (ax == 1) {
      Np_slabs = Ny; dp_cells = 1; Nu = Nx; Nv = Nz; cp = dy; cu = dx; cv = dz;
      Au0 = 1; Av0 = 4;
    } else {
      Np_slabs = Nz / 4; dp_cells = 4; Nu = Nx; Nv = Ny; cp = dz; cu = dx; cv = dy;
      Au0 = 1; Av0 = 1;
    }
    K = 0;
    while ((1 << K) < Np_slabs) K++;
    if ((1 << K) != Np_slabs) abort();

    // Precompute exact DDA leaf chains for all level-0 slopes
    int nsu0 = 2 * Au0 + 1, nsv0 = 2 * Av0 + 1;
    chains.resize(nsu0 * nsv0);
    for (int su = -Au0; su <= Au0; su++)
      for (int sv = -Av0; sv <= Av0; sv++)
        chains[(su + Au0) * nsv0 + (sv + Av0)] = build_leaf_chain(dp_cells, su, sv, cp, cu, cv);

    meta.resize(K + 1);
    F_arr.resize(K + 1); B_arr.resize(K + 1); T_arr.resize(K + 1);
    f_adj.resize(K + 1); b_adj.resize(K + 1); w_adj.resize(K + 1);
    for (int k = 0; k <= K; k++) {
      int L = 1 << k; // span in physical cubes (physical length L * h_phys)
      int Su = min(Nu, 1 << max(0, k - coarse_delay));
      // For v in Cone X/Y, fine cell size is dz = h/4; coarsen v at the SAME physical rate
      // or matched rate! Keep Sv = min(Nv, 1 << max(0, k - coarse_delay)) (or wait:
      // at L physical cubes, max physical transverse v shift is L*h = 4*L fine z-cells = 4*L/Sv coarse cells!)
      int Sv = min(Nv, 1 << max(0, k - coarse_delay));
      int Cu = Nu / Su, Cv = Nv / Sv;
      // Angular slopes covering [-1, +1] physical slope:
      // At k=0: Au = Au0, Av = Av0. Double up to max(Au0, A_max) and max(Av0, A_max)!
      int Au = min(Au0 * L, max(Au0, A_max));
      int Av = min(Av0 * L, max(Av0, A_max));
      // Max transverse fine-cell shift over span L physical cubes:
      //   u: L * Au0 fine cells -> ceil(L * Au0 / Su) coarse cells
      //   v: L * Av0 fine cells -> ceil(L * Av0 / Sv) coarse cells
      int pad_u = (L * Au0 + Su - 1) / Su + 1;
      int pad_v = (L * Av0 + Sv - 1) / Sv + 1;
      int nu_tot = Cu + 2 * pad_u;
      int nv_tot = Cv + 2 * pad_v;
      int nsu = 2 * Au + 1, nsv = 2 * Av + 1;
      size_t cnt = (size_t)(Np_slabs >> k) * nsu * nsv * nu_tot * nv_tot;
      meta[k] = {L, Np_slabs >> k, Su, Sv, Cu, Cv, Au, Av, pad_u, pad_v, nu_tot, nv_tot, nsu, nsv, cnt};
      F_arr[k].resize(cnt); B_arr[k].resize(cnt); T_arr[k].resize(cnt);
      f_adj[k].resize(cnt); b_adj[k].resize(cnt); w_adj[k].resize(cnt);
    }

    // Exact expected leaf length per physical primary cube for each top slope (Su, Sv)
    vector<double> cur(nsu0 * nsv0);
    for (int i = 0; i < nsu0 * nsv0; i++) cur[i] = chains[i].total_len;
    for (int k = 0; k < K; k++) {
      const auto& pm = meta[k];
      const auto& cm = meta[k + 1];
      vector<double> nxt(cm.nsu * cm.nsv, 0.0);
      bool gu = (cm.Au > pm.Au), gv = (cm.Av > pm.Av);
      for (int Su = -cm.Au; Su <= cm.Au; Su++) {
        int su0, su1; bool odd_u = false;
        if (gu && (Su & 1)) { su0 = (Su >= 0) ? (Su >> 1) : ((Su - 1) >> 1); su1 = su0 + 1; odd_u = true; }
        else { su0 = gu ? (Su >> 1) : Su; su1 = su0; }
        for (int Sv = -cm.Av; Sv <= cm.Av; Sv++) {
          int sv0, sv1; bool odd_v = false;
          if (gv && (Sv & 1)) { sv0 = (Sv >= 0) ? (Sv >> 1) : ((Sv - 1) >> 1); sv1 = sv0 + 1; odd_v = true; }
          else { sv0 = gv ? (Sv >> 1) : Sv; sv1 = sv0; }
          auto avg2 = [&](int spu, int squ, int spv, int sqv) {
            return 0.5 * (cur[(spu + pm.Au) * pm.nsv + (spv + pm.Av)]
                        + cur[(squ + pm.Au) * pm.nsv + (sqv + pm.Av)]);
          };
          double val = 0.0;
          if (!odd_u && !odd_v) val = avg2(su0, su0, sv0, sv0);
          else if (odd_u && !odd_v) val = 0.5 * (avg2(su0, su1, sv0, sv0) + avg2(su1, su0, sv0, sv0));
          else if (!odd_u && odd_v) val = 0.5 * (avg2(su0, su0, sv0, sv1) + avg2(su0, su0, sv1, sv0));
          else val = 0.25 * (avg2(su0, su1, sv0, sv1) + avg2(su0, su1, sv1, sv0)
                           + avg2(su1, su0, sv0, sv1) + avg2(su1, su0, sv1, sv0));
          nxt[(Su + cm.Au) * cm.nsv + (Sv + cm.Av)] = val;
        }
      }
      cur = std::move(nxt);
    }
    L_poly_top = std::move(cur);
  }

  size_t total_segments() const {
    size_t s = 0; for (const auto& m : meta) s += m.count; return s;
  }
  size_t stored_segments_fused_l0() const {
    size_t s = 0; for (size_t k = 1; k < meta.size(); k++) s += meta[k].count; return s;
  }

  inline int grid_cell(int p_fine, int u_fine, int v_fine, int Nx, int Ny, int Nz) const {
    if (axis == 0) return (p_fine * Ny + u_fine) * Nz + v_fine;
    if (axis == 1) return (u_fine * Ny + p_fine) * Nz + v_fine;
    return (u_fine * Ny + v_fine) * Nz + p_fine;
  }

  inline Vec3 leaf_dir(int su, int sv) const {
    double a = dp_cells * cp, b = su * cu, c = sv * cv;
    Vec3 d = (axis == 0) ? Vec3{a, b, c} : (axis == 1) ? Vec3{b, a, c} : Vec3{b, c, a};
    return normalize(d);
  }

  void apply(const vector<double>& sigma, const vector<double>& j_em,
             int Nx, int Ny, int Nz,
             vector<double>& grad, double& E_out,
             vector<SH2>* sh_out = nullptr,
             vector<Sectors4>* sec_out = nullptr,
             int nt = 4) {
    // 1. Level 0 leaves via exact short DDA chain across physical cube
    {
      const auto& m0 = meta[0];
      int nsv0 = m0.nsv;
      parallel_for(Np_slabs, [&](int ip) {
        int p0 = ip * dp_cells;
        for (int su = -Au0; su <= Au0; su++) {
          for (int sv = -Av0; sv <= Av0; sv++) {
            const LeafChain& ch = chains[(su + Au0) * nsv0 + (sv + Av0)];
            for (int cu_i = -m0.pad_u; cu_i < m0.Cu + m0.pad_u; cu_i++) {
              for (int cv_i = -m0.pad_v; cv_i < m0.Cv + m0.pad_v; cv_i++) {
                double F = 0.0, B = 0.0, T = 1.0;
                for (int s = 0; s < ch.n; s++) {
                  int pf = p0 + ch.steps[s].op;
                  int uf = cu_i + ch.steps[s].ou;
                  int vf = cv_i + ch.steps[s].ov;
                  if (uf >= 0 && uf < Nu && vf >= 0 && vf < Nv) {
                    int ci = grid_cell(pf, uf, vf, Nx, Ny, Nz);
                    double ds = ch.steps[s].ds;
                    double tau = sigma[ci] * ds;
                    double Ts = exp(-tau);
                    double es = j_em[ci] * ds * phi_tau(tau);
                    F = es + Ts * F;
                    B = B + T * es;
                    T = T * Ts;
                  }
                }
                size_t id = m0.idx(ip, su, sv, cu_i, cv_i);
                F_arr[0][id] = F; B_arr[0][id] = B; T_arr[0][id] = T;
              }
            }
          }
        }
      }, nt);
    }

    struct Branch { int spu, squ, spv, sqv; double c; };
    auto get_branches = [&](int k, int Su, int Sv, Branch br[4]) -> int {
      const auto& pm = meta[k]; const auto& cm = meta[k + 1];
      bool gu = (cm.Au > pm.Au), gv = (cm.Av > pm.Av);
      int su0, su1; bool odd_u = false;
      if (gu && (Su & 1)) { su0 = (Su >= 0) ? (Su >> 1) : ((Su - 1) >> 1); su1 = su0 + 1; odd_u = true; }
      else { su0 = gu ? (Su >> 1) : Su; su1 = su0; }
      int sv0, sv1; bool odd_v = false;
      if (gv && (Sv & 1)) { sv0 = (Sv >= 0) ? (Sv >> 1) : ((Sv - 1) >> 1); sv1 = sv0 + 1; odd_v = true; }
      else { sv0 = gv ? (Sv >> 1) : Sv; sv1 = sv0; }
      if (!odd_u && !odd_v) { br[0] = {su0, su0, sv0, sv0, 1.0}; return 1; }
      if (odd_u && !odd_v) { br[0] = {su0, su1, sv0, sv0, 0.5}; br[1] = {su1, su0, sv0, sv0, 0.5}; return 2; }
      if (!odd_u && odd_v) { br[0] = {su0, su0, sv0, sv1, 0.5}; br[1] = {su0, su0, sv1, sv0, 0.5}; return 2; }
      br[0] = {su0, su1, sv0, sv1, 0.25}; br[1] = {su0, su1, sv1, sv0, 0.25};
      br[2] = {su1, su0, sv0, sv1, 0.25}; br[3] = {su1, su0, sv1, sv0, 0.25}; return 4;
    };

    // 2. Merge up
    for (int k = 0; k < K; k++) {
      const auto& pm = meta[k]; const auto& cm = meta[k + 1];
      int fu_sp = cm.Su / pm.Su, fv_sp = cm.Sv / pm.Sv;
      double inv_sub = 1.0 / (fu_sp * fv_sp);
      // Physical displacement over span pm.L physical cubes for slope s in [-pm.Au, pm.Au]:
      //   disp_fine_u = (s / pm.Au) * (pm.L * Au0)
      //   disp_coarse_u = disp_fine_u / pm.Su
      double scale_u = (double)(pm.L * Au0) / ((double)pm.Au * (double)pm.Su);
      double scale_v = (double)(pm.L * Av0) / ((double)pm.Av * (double)pm.Sv);

      int total_work = cm.nslab * cm.nsu * cm.nsv;
      parallel_for(total_work, [&](int job) {
        int ip = job / (cm.nsu * cm.nsv);
        int rem = job % (cm.nsu * cm.nsv);
        int Su = (rem / cm.nsv) - cm.Au;
        int Sv = (rem % cm.nsv) - cm.Av;
        int px = 2 * ip, qx = 2 * ip + 1;
        Branch br[4]; int nb = get_branches(k, Su, Sv, br);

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
                  double pF = 0, pB = 0, pT = 1;
                  if (pm.valid(cup, cvp)) {
                    size_t pid = pm.idx(px, brb.spu, brb.spv, cup, cvp);
                    pF = F_arr[k][pid]; pB = B_arr[k][pid]; pT = T_arr[k][pid];
                  }
                  double qu_f = cup + brb.spu * scale_u;
                  double qv_f = cvp + brb.spv * scale_v;
                  int iu0 = (int)floor(qu_f), iv0 = (int)floor(qv_f);
                  double fu = qu_f - iu0, fv = qv_f - iv0;
                  double bws[4] = {(1 - fu) * (1 - fv), fu * (1 - fv), (1 - fu) * fv, fu * fv};
                  int ius[4] = {iu0, iu0 + 1, iu0, iu0 + 1};
                  int ivs[4] = {iv0, iv0, iv0 + 1, iv0 + 1};
                  double qF = 0, qB = 0, qT = 0;
                  for (int t = 0; t < 4; t++) {
                    if (bws[t] == 0.0) continue;
                    if (pm.valid(ius[t], ivs[t])) {
                      size_t qid = pm.idx(qx, brb.squ, brb.sqv, ius[t], ivs[t]);
                      qF += bws[t] * F_arr[k][qid];
                      qB += bws[t] * B_arr[k][qid];
                      qT += bws[t] * T_arr[k][qid];
                    } else qT += bws[t];
                  }
                  rF += w * (qF + qT * pF);
                  rB += w * (pB + pT * qB);
                  rT += w * (pT * qT);
                }
              }
            }
            size_t cid = cm.idx(ip, Su, Sv, Cu, Cv);
            F_arr[k + 1][cid] = rF; B_arr[k + 1][cid] = rB; T_arr[k + 1][cid] = rT;
          }
        }
      }, nt);
    }

    // 3. Initialize adjoints at top level K: EXACT [-1, +1] x [-1, +1] cube face!
    for (int k = 0; k <= K; k++) {
      fill(f_adj[k].begin(), f_adj[k].end(), 0.0);
      fill(b_adj[k].begin(), b_adj[k].end(), 0.0);
      fill(w_adj[k].begin(), w_adj[k].end(), 0.0);
    }
    {
      const auto& mK = meta[K];
      // Volume of one coarse primary slab beam = (dp_cells * cp) * (Su * cu) * (Sv * cv)
      double slab_vol_coarse = h_phys * (mK.Su * cu) * (mK.Sv * cv);
      for (int Su = -mK.Au; Su <= mK.Au; Su++) {
        double u0 = (Su == -mK.Au) ? -1.0 : ((Su - 0.5) / mK.Au);
        double u1 = (Su == mK.Au) ? 1.0 : ((Su + 0.5) / mK.Au);
        for (int Sv = -mK.Av; Sv <= mK.Av; Sv++) {
          double v0 = (Sv == -mK.Av) ? -1.0 : ((Sv - 0.5) / mK.Av);
          double v1 = (Sv == mK.Av) ? 1.0 : ((Sv + 0.5) / mK.Av);
          double dOmega = rect_solid_angle(u0, u1, v0, v1);
          double Lpoly = L_poly_top[(Su + mK.Au) * mK.nsv + (Sv + mK.Av)];
          double w_top = (dOmega / (4.0 * M_PI)) * (slab_vol_coarse / Lpoly);
          for (int Cu = -mK.pad_u; Cu < mK.Cu + mK.pad_u; Cu++)
            for (int Cv = -mK.pad_v; Cv < mK.Cv + mK.pad_v; Cv++)
              w_adj[K][mK.idx(0, Su, Sv, Cu, Cv)] = w_top;
        }
      }
    }

    // 4. Merge down (EXACT transpose of merge up)
    double E_axis = 0.0;
    for (int k = K - 1; k >= 0; k--) {
      const auto& pm = meta[k]; const auto& cm = meta[k + 1];
      int fu_sp = cm.Su / pm.Su, fv_sp = cm.Sv / pm.Sv;
      double inv_sub = 1.0 / (fu_sp * fv_sp);
      double scale_u = (double)(pm.L * Au0) / ((double)pm.Au * (double)pm.Su);
      double scale_v = (double)(pm.L * Av0) / ((double)pm.Av * (double)pm.Sv);
      vector<double> E_slab(cm.nslab, 0.0);

      parallel_for(cm.nslab, [&](int ip) {
        int px = 2 * ip, qx = 2 * ip + 1;
        double e_loc = 0.0;
        for (int Su = -cm.Au; Su <= cm.Au; Su++) {
          for (int Sv = -cm.Av; Sv <= cm.Av; Sv++) {
            Branch br[4]; int nb = get_branches(k, Su, Sv, br);
            for (int Cu = -cm.pad_u; Cu < cm.Cu + cm.pad_u; Cu++) {
              for (int Cv = -cm.pad_v; Cv < cm.Cv + cm.pad_v; Cv++) {
                size_t cid = cm.idx(ip, Su, Sv, Cu, Cv);
                double raf = f_adj[k + 1][cid], rab = b_adj[k + 1][cid], raw = w_adj[k + 1][cid];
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
                      double qB = 0, qT = 0;
                      size_t qids[4]; bool vqs[4];
                      for (int t = 0; t < 4; t++) {
                        vqs[t] = (bws[t] != 0.0) && pm.valid(ius[t], ivs[t]);
                        if (vqs[t]) {
                          qids[t] = pm.idx(qx, brb.squ, brb.sqv, ius[t], ivs[t]);
                          qB += bws[t] * B_arr[k][qids[t]];
                          qT += bws[t] * T_arr[k][qids[t]];
                        } else if (bws[t] != 0.0) qT += bws[t];
                      }
                      e_loc += w * raw * pF * qB;
                      if (vp) {
                        f_adj[k][pid] += w * (qT * raf + raw * qB);
                        b_adj[k][pid] += w * rab;
                        w_adj[k][pid] += w * raw;
                      }
                      double df_q = w * raf, db_q = w * (pT * rab + raw * pF), dw_q = w * raw;
                      for (int t = 0; t < 4; t++) {
                        if (!vqs[t]) continue;
                        size_t qid = qids[t]; double wt = bws[t];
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

    // 5. Exact reverse-mode adjoint over the DDA chain at Level 0!
    // Each slab ip touches disjoint primary cells [ip*dp_cells .. (ip+1)*dp_cells - 1],
    // so parallelizing over ip is 100% race-free!
    {
      const auto& m0 = meta[0];
      int nsv0 = m0.nsv;
      vector<double> E_slab(Np_slabs, 0.0);
      parallel_for(Np_slabs, [&](int ip) {
        int p0 = ip * dp_cells;
        double e_loc = 0.0;
        for (int su = -Au0; su <= Au0; su++) {
          for (int sv = -Av0; sv <= Av0; sv++) {
            const LeafChain& ch = chains[(su + Au0) * nsv0 + (sv + Av0)];
            Vec3 d_pos = leaf_dir(su, sv);
            Vec3 d_neg = d_pos * (-1.0);
            for (int cu_i = -m0.pad_u; cu_i < m0.Cu + m0.pad_u; cu_i++) {
              for (int cv_i = -m0.pad_v; cv_i < m0.Cv + m0.pad_v; cv_i++) {
                size_t id = m0.idx(ip, su, sv, cu_i, cv_i);
                double raf = f_adj[0][id], rab = b_adj[0][id], raw = w_adj[0][id];
                if (raw == 0.0 && raf == 0.0 && rab == 0.0) continue;

                // Forward cache of the n sub-segments (n <= 10)
                int cis[10]; double as[10], Ts[10], es[10], sfs[10], ems[10];
                double F_pre[11]; // F accumulated from 0..s-1 (entering s from left!)
                F_pre[0] = 0.0;
                for (int s = 0; s < ch.n; s++) {
                  int pf = p0 + ch.steps[s].op;
                  int uf = cu_i + ch.steps[s].ou;
                  int vf = cv_i + ch.steps[s].ov;
                  if (uf >= 0 && uf < Nu && vf >= 0 && vf < Nv) {
                    int ci = grid_cell(pf, uf, vf, Nx, Ny, Nz);
                    double ds = ch.steps[s].ds;
                    double tau = sigma[ci] * ds;
                    cis[s] = ci;
                    as[s] = ds * phi_tau(tau);
                    Ts[s] = exp(-tau);
                    ems[s] = j_em[ci];
                    es[s] = ems[s] * as[s];
                    sfs[s] = ds * ds * self_factor(tau);
                  } else {
                    cis[s] = -1; as[s] = 0; Ts[s] = 1; ems[s] = 0; es[s] = 0; sfs[s] = 0;
                  }
                  F_pre[s + 1] = es[s] + Ts[s] * F_pre[s];
                }
                // Backward sweep over sub-segments: B_suf = B accumulated from s+1..n-1 (entering s from right!)
                // Exact incoming radiance from left into s = T_left * rab + raw * F_pre[s]
                // Exact incoming radiance from right into s = T_right * raf + raw * B_suf
                double T_left[11]; T_left[0] = 1.0;
                for (int s = 0; s < ch.n; s++) T_left[s + 1] = T_left[s] * Ts[s];
                double B_suf = 0.0, T_right = 1.0;
                for (int s = ch.n - 1; s >= 0; s--) {
                  // Cross exchange between prefix 0..s-1 and step s:
                  e_loc += raw * F_pre[s] * es[s];
                  if (cis[s] >= 0) {
                    int ci = cis[s];
                    double inc_pos = T_right * raf + raw * B_suf;    // from +d
                    double inc_neg = T_left[s] * rab + raw * F_pre[s]; // from -d
                    double self_half = raw * ems[s] * sfs[s];
                    double cp = as[s] * inc_pos + self_half;
                    double cn = as[s] * inc_neg + self_half;
                    grad[ci] += cp + cn;
                    e_loc += raw * ems[s] * ems[s] * sfs[s];
                    if (sh_out) { (*sh_out)[ci].add(cp, d_pos); (*sh_out)[ci].add(cn, d_neg); }
                    if (sec_out) { (*sec_out)[ci].add(cp, d_pos); (*sec_out)[ci].add(cn, d_neg); }
                  }
                  B_suf = es[s] + Ts[s] * B_suf;
                  T_right *= Ts[s];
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

struct PhysCascade3D {
  int Nx, Ny, Nz;
  double dx, dy, dz, cellV;
  PhysCascade3DAxis ax_x, ax_y, ax_z;

  PhysCascade3D(int nx, int ny, int nz, double dx_, double dy_, double dz_, int delay, int amax)
      : Nx(nx), Ny(ny), Nz(nz), dx(dx_), dy(dy_), dz(dz_), cellV(dx_ * dy_ * dz_),
        ax_x(0, nx, ny, nz, dx_, dy_, dz_, delay, amax),
        ax_y(1, nx, ny, nz, dx_, dy_, dz_, delay, amax),
        ax_z(2, nx, ny, nz, dx_, dy_, dz_, delay, amax) {}

  void apply(const vector<double>& sigma, const vector<double>& j_em,
             vector<double>& J_out, double& E_out,
             vector<SH2>* sh_out = nullptr,
             vector<Sectors4>* sec_out = nullptr,
             int nt = 4) {
    int n = Nx * Ny * Nz;
    vector<double> grad(n, 0.0);
    if (sh_out) sh_out->assign(n, SH2{});
    if (sec_out) sec_out->assign(n, Sectors4{});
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

// Solve (I - G sigma_s) J_ms = G (sigma_s * J0) via symmetric CG on (I - K) u = b
// where K = diag(sqrt(sigma_s)) G diag(sqrt(sigma_s)), u = sqrt(sigma_s) * (J0 + J_ms),
// b = sqrt(sigma_s) * J0. Returns J_ms = G(sigma_s * (J0 + J_ms)) AND optional SH2/Sectors4!
static void solve_ms_from_seed(PhysCascade3D& cas, const vector<double>& sigma_t,
                               const vector<double>& sigma_s, const vector<double>& J0,
                               vector<double>& Jms_out,
                               vector<SH2>* sh_out, vector<Sectors4>* sec_out,
                               int max_iter, double tol, vector<double>& res_hist, int nt = 4) {
  int n = (int)J0.size();
  vector<double> rt_s(n);
  for (int i = 0; i < n; i++) rt_s[i] = sqrt(max(0.0, sigma_s[i]));

  vector<double> b(n), u(n), r(n), p(n), Ap(n), tmp_in(n), tmp_out(n);
  double bnorm2 = 0.0;
  for (int i = 0; i < n; i++) { b[i] = rt_s[i] * J0[i]; bnorm2 += b[i] * b[i]; }
  // Start u = b => r = b - (I - K)b = K b
  for (int i = 0; i < n; i++) { u[i] = b[i]; tmp_in[i] = rt_s[i] * b[i]; }
  double Et = 0;
  cas.apply(sigma_t, tmp_in, tmp_out, Et, nullptr, nullptr, nt);
  double r2 = 0.0;
  for (int i = 0; i < n; i++) { r[i] = rt_s[i] * tmp_out[i]; p[i] = r[i]; r2 += r[i] * r[i]; }
  res_hist.clear();
  res_hist.push_back(sqrt(r2 / max(bnorm2, 1e-30)));

  for (int it = 0; it < max_iter && sqrt(r2 / max(bnorm2, 1e-30)) > tol; it++) {
    for (int i = 0; i < n; i++) tmp_in[i] = rt_s[i] * p[i];
    cas.apply(sigma_t, tmp_in, tmp_out, Et, nullptr, nullptr, nt);
    double pAp = 0.0;
    for (int i = 0; i < n; i++) {
      Ap[i] = p[i] - rt_s[i] * tmp_out[i];
      pAp += p[i] * Ap[i];
    }
    if (pAp <= 1e-30) break;
    double alpha = r2 / pAp, r2_new = 0.0;
    for (int i = 0; i < n; i++) {
      u[i] += alpha * p[i];
      r[i] -= alpha * Ap[i];
      r2_new += r[i] * r[i];
    }
    res_hist.push_back(sqrt(r2_new / max(bnorm2, 1e-30)));
    double beta = r2_new / max(r2, 1e-30);
    for (int i = 0; i < n; i++) p[i] = r[i] + beta * p[i];
    r2 = r2_new;
  }

  for (int i = 0; i < n; i++) tmp_in[i] = rt_s[i] * u[i];
  cas.apply(sigma_t, tmp_in, Jms_out, Et, sh_out, sec_out, nt);
}

// HVIC lattice lookup to resample HVIC's direct_dc onto the cascade grid
static constexpr double HV_H[6] = {-0.12, -0.026, -0.004, 0.004, 0.026, 0.12};
static inline void hv_uv(double px, double py, double& u, double& v) {
  auto f = [](double p) {
    double ap = fabs(p), s = p >= 0 ? 1.0 : -1.0;
    double q = min(ap * 16.0, 23.5) + max(ap - 1.46875, 0.0) * 5.0;
    return clampd(31.5 + s * q, 0.0, 62.99999);
  };
  u = f(px); v = f(py);
}
static inline Vec3 sample_hvic_direct_dc(const vector<HvRecord>& recs, const Vec3& p) {
  double u, v; hv_uv(p.x, p.y, u, v);
  int iu = (int)u, iv = (int)v;
  double fu = u - iu, fv = v - iv;
  int z = 0; for (int i = 1; i < 5; i++) if (p.z > HV_H[i]) z = i;
  double fz = clampd((p.z - HV_H[z]) / (HV_H[z + 1] - HV_H[z]), 0.0, 1.0);
  Vec3 sum{0, 0, 0}; double tot = 0;
  for (int i = 0; i < 8; i++) {
    int ox = i & 1, oy = (i >> 1) & 1, oz = (i >> 2) & 1;
    int n = 6 * ((iu + ox) + 64 * (iv + oy)) + (z + oz);
    double w = (ox ? fu : 1 - fu) * (oy ? fv : 1 - fv) * (oz ? fz : 1 - fz);
    sum += recs[n].direct_dc * w;
    tot += w;
  }
  return sum * (1.0 / max(tot, 1e-30));
}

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
  if (argc < 7) {
    cerr << "Usage: exp3_3d_phys <scratch_dir> <sites_bin> <Nx> <delay> <A_max> <tag>\n";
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
  size_t tot_seg = cas.ax_x.total_segments() + cas.ax_y.total_segments() + cas.ax_z.total_segments();
  size_t fus_seg = cas.ax_x.stored_segments_fused_l0() + cas.ax_y.stored_segments_fused_l0() + cas.ax_z.stored_segments_fused_l0();
  printf("[%s] Phys45 %dx%dx%d (delay=%d, A_max=%d): total=%zu (fusedL0=%zu: x=%zu, y=%zu, z=%zu)\n",
         tag.c_str(), Nx, Ny, Nz, delay, A_max, tot_seg, fus_seg,
         cas.ax_x.stored_segments_fused_l0(), cas.ax_y.stored_segments_fused_l0(), cas.ax_z.stored_segments_fused_l0());

  // 1. Uniform thick check + 3D transpose symmetry check
  {
    vector<double> su(ncell, 40.0), ju(ncell, 8.0), Ju;
    double Eu = 0;
    auto t0 = chrono::steady_clock::now();
    cas.apply(su, ju, Ju, Eu, nullptr, nullptr, 4);
    double dt = chrono::duration<double>(chrono::steady_clock::now() - t0).count();
    int mid = ((Nx / 2) * Ny + (Ny / 2)) * Nz + (Nz / 2);
    printf("[%s] Uniform thick 3D: center J=%.12f (ratio=%.10f) [1 apply=%.3fs]\n",
           tag.c_str(), Ju[mid], Ju[mid] / 0.2, dt);

    mt19937_64 rng(20261221); uniform_real_distribution<double> uni(0.0, 1.0);
    vector<double> u(ncell), v(ncell), sigG(ncell), Gu, Gv;
    for (int i = 0; i < ncell; i++) { u[i] = uni(rng); v[i] = uni(rng); sigG[i] = rho_v[i] * K_ext[1]; }
    double E1 = 0, E2 = 0;
    cas.apply(sigG, u, Gu, E1, nullptr, nullptr, 4);
    cas.apply(sigG, v, Gv, E2, nullptr, nullptr, 4);
    double uv = 0, vu = 0, uu = 0;
    for (int i = 0; i < ncell; i++) {
      uv += u[i] * Gv[i] * cellV; vu += Gu[i] * v[i] * cellV; uu += u[i] * Gu[i] * cellV;
    }
    printf("[%s] 3D Transpose symmetry: sym=%.3e  energy=%.3e\n",
           tag.c_str(), fabs(uv - vu) / max(fabs(uv), fabs(vu)), fabs(uu - 2.0 * E1) / max(fabs(uu), fabs(2.0 * E1)));
  }

  int np = (int)probes.size();
  // Outputs to save for scoring:
  //   1. ms_iso, ms_iso_sh2, ms_iso_hg4       (self-seeded, f = 0)
  //   2. ms_hvseed, ms_hvseed_sh2, ms_hvseed_hg4 (HVIC-direct-seeded, f = 0)
  //   3. ms_edd, ms_edd_sh2                   (delta-Eddington f = g^2)
  //   4. ms_sim, ms_sim_sh2                   (full similarity f = g)
  //   5. cont_sh2, cont_hg4                   (diffuse continuum direct)
  vector<float> p_iso(np*96*3), p_iso_sh2(np*96*3), p_iso_hg4(np*96*3);
  vector<float> p_hvs(np*96*3), p_hvs_sh2(np*96*3), p_hvs_hg4(np*96*3);
  vector<float> p_edd(np*96*3), p_edd_sh2(np*96*3);
  vector<float> p_sim(np*96*3), p_sim_sh2(np*96*3);
  vector<float> p_csh2(np*96*3), p_chg4(np*96*3);

  struct Query { Vec3 p, d, w; };
  vector<vector<Query>> cam_q(3);
  for (int sc = 0; sc < 3; sc++) {
    cam_q[sc].resize(64 * 96 * 32);
    ifstream f(sdir + "/tmp/finequery" + to_string(sc), ios::binary);
    if (!f.read((char*)cam_q[sc].data(), cam_q[sc].size() * sizeof(Query))) abort();
  }
  vector<float> cam_iso_sh2[3], cam_hvs_sh2[3], cam_hvs_iso[3], cam_csh2[3];
  for (int sc = 0; sc < 3; sc++) {
    cam_iso_sh2[sc].assign(64 * 96 * 3, 0.0f);
    cam_hvs_sh2[sc].assign(64 * 96 * 3, 0.0f);
    cam_hvs_iso[sc].assign(64 * 96 * 3, 0.0f);
    cam_csh2[sc].assign(64 * 96 * 3, 0.0f);
  }

  for (int c = 0; c < 3; c++) {
    double kext = K_ext[c], alb = Albedo[c], g = G_hg[c];
    vector<double> sig_t(ncell), sig_s(ncell);
    for (int i = 0; i < ncell; i++) { sig_t[i] = rho_v[i] * kext; sig_s[i] = sig_t[i] * alb; }

    // Diffuse continuum direct
    vector<double> J_cont; vector<SH2> sh_cont; vector<Sectors4> sec_cont; double Ec = 0;
    cas.apply(sig_t, eta_cont[c], J_cont, Ec, &sh_cont, &sec_cont, 4);

    // Direct all (for self-seeded MS and delta-split subtraction)
    vector<double> J0_self; vector<SH2> sh_dir_all; double Ed = 0;
    cas.apply(sig_t, eta_all[c], J0_self, Ed, &sh_dir_all, nullptr, 4);

    // (1) Self-seeded unscaled isotropic MS (f = 0)
    vector<double> Jms_iso, res_iso; vector<SH2> sh_iso; vector<Sectors4> sec_iso;
    solve_ms_from_seed(cas, sig_t, sig_s, J0_self, Jms_iso, &sh_iso, &sec_iso, 6, 1e-4, res_iso, 4);

    // (2) HVIC-direct-seeded unscaled isotropic MS (f = 0)
    vector<double> Jms_hvs, res_hvs; vector<SH2> sh_hvs; vector<Sectors4> sec_hvs;
    solve_ms_from_seed(cas, sig_t, sig_s, hv_j0[c], Jms_hvs, &sh_hvs, &sec_hvs, 6, 1e-4, res_hvs, 4);

    // Energy conservation ledger (self-seeded f=0)
    double P_em = 0, P_abs_iso = 0;
    for (int i = 0; i < ncell; i++) {
      P_em += eta_all[c][i] * cellV;
      P_abs_iso += (1.0 - alb) * sig_t[i] * (J0_self[i] + Jms_iso[i]) * cellV;
    }

    // (3) Delta-Eddington (f = g^2) and (4) Full similarity (f = g)
    auto run_delta = [&](double f_delta, vector<double>& Jms_out, vector<SH2>& sh_out, double& abs_frac) {
      vector<double> st(ncell), ss(ncell);
      for (int i = 0; i < ncell; i++) {
        st[i] = sig_t[i] * (1.0 - alb * f_delta);
        ss[i] = sig_t[i] * alb * (1.0 - f_delta);
      }
      vector<double> J0_d, Jms_d, res_d; double Et = 0;
      cas.apply(st, eta_all[c], J0_d, Et, nullptr, nullptr, 4);
      solve_ms_from_seed(cas, st, ss, J0_d, Jms_d, nullptr, nullptr, 6, 1e-4, res_d, 4);
      vector<double> jtot(ncell), Jtot_d; vector<SH2> sh_tot;
      for (int i = 0; i < ncell; i++) jtot[i] = eta_all[c][i] + ss[i] * (J0_d[i] + Jms_d[i]);
      cas.apply(st, jtot, Jtot_d, Et, &sh_tot, nullptr, 4);
      Jms_out.resize(ncell); sh_out.resize(ncell);
      double P_abs = 0;
      for (int i = 0; i < ncell; i++) {
        Jms_out[i] = max(0.0, Jtot_d[i] - J0_self[i]);
        P_abs += (1.0 - alb) * sig_t[i] * Jtot_d[i] * cellV;
        for (int k = 0; k < 9; k++) sh_out[i].c[k] = sh_tot[i].c[k] - sh_dir_all[i].c[k];
        if (sh_out[i].c[0] < 0.0) sh_out[i] = SH2{};
      }
      abs_frac = P_abs / P_em;
    };
    vector<double> Jms_edd, Jms_sim; vector<SH2> sh_edd, sh_sim;
    double abs_edd = 0, abs_sim = 0;
    run_delta(g * g, Jms_edd, sh_edd, abs_edd);
    run_delta(g,     Jms_sim, sh_sim, abs_sim);

    printf("[%s] Band %d: CG_iso=%zu(%.1e) abs=%.4f | CG_hvs=%zu(%.1e) | abs_edd=%.4f | abs_sim=%.4f\n",
           tag.c_str(), c, res_iso.size() - 1, res_iso.back(), P_abs_iso / P_em,
           res_hvs.size() - 1, res_hvs.back(), abs_edd, abs_sim);

    parallel_for(np, [&](int i) {
      const Vec3& p = probes[i];
      double mi = sample_grid_trilin(Jms_iso, rho_v, Nx, Ny, Nz, p, true);
      double mh = sample_grid_trilin(Jms_hvs, rho_v, Nx, Ny, Nz, p, true);
      double me = sample_grid_trilin(Jms_edd, rho_v, Nx, Ny, Nz, p, true);
      double ms = sample_grid_trilin(Jms_sim, rho_v, Nx, Ny, Nz, p, true);
      for (int j = 0; j < 96; j++) {
        const Vec3& d = eye_dirs[j];
        int off = (i * 96 + j) * 3 + c;
        p_iso[off]     = (float)mi;
        p_iso_sh2[off] = (float)max(0.0, sample_sh2_trilin(sh_iso, rho_v, Nx, Ny, Nz, p, d, g, true));
        p_iso_hg4[off] = (float)max(0.0, sample_sec4_trilin(sec_iso, rho_v, Nx, Ny, Nz, p, d, g, true));
        p_hvs[off]     = (float)mh;
        p_hvs_sh2[off] = (float)max(0.0, sample_sh2_trilin(sh_hvs, rho_v, Nx, Ny, Nz, p, d, g, true));
        p_hvs_hg4[off] = (float)max(0.0, sample_sec4_trilin(sec_hvs, rho_v, Nx, Ny, Nz, p, d, g, true));
        p_edd[off]     = (float)me;
        p_edd_sh2[off] = (float)max(0.0, sample_sh2_trilin(sh_edd, rho_v, Nx, Ny, Nz, p, d, g, true));
        p_sim[off]     = (float)ms;
        p_sim_sh2[off] = (float)max(0.0, sample_sh2_trilin(sh_sim, rho_v, Nx, Ny, Nz, p, d, g, true));
        p_csh2[off]    = (float)max(0.0, sample_sh2_trilin(sh_cont, rho_v, Nx, Ny, Nz, p, d, g, true));
        p_chg4[off]    = (float)max(0.0, sample_sec4_trilin(sec_cont, rho_v, Nx, Ny, Nz, p, d, g, true));
      }
    }, 4);

    for (int sc = 0; sc < 3; sc++) {
      parallel_for(64 * 96, [&](int pix) {
        double a1 = 0, a2 = 0, a3 = 0, a4 = 0;
        for (int k = 0; k < 32; k++) {
          const Query& qq = cam_q[sc][pix * 32 + k];
          double w = qq.w[c]; if (w == 0.0) continue;
          a1 += w * max(0.0, sample_sh2_trilin(sh_iso, rho_v, Nx, Ny, Nz, qq.p, qq.d, g, true));
          a2 += w * max(0.0, sample_sh2_trilin(sh_hvs, rho_v, Nx, Ny, Nz, qq.p, qq.d, g, true));
          a3 += w * sample_grid_trilin(Jms_hvs, rho_v, Nx, Ny, Nz, qq.p, true);
          a4 += w * max(0.0, sample_sh2_trilin(sh_cont, rho_v, Nx, Ny, Nz, qq.p, qq.d, g, true));
        }
        cam_iso_sh2[sc][pix * 3 + c] = (float)a1;
        cam_hvs_sh2[sc][pix * 3 + c] = (float)a2;
        cam_hvs_iso[sc][pix * 3 + c] = (float)a3;
        cam_csh2[sc][pix * 3 + c] = (float)a4;
      }, 4);
    }
  }

  auto save_f32 = [&](const string& name, const vector<float>& v) {
    ofstream f(sdir + "/" + tag + "_" + name + ".bin", ios::binary);
    f.write((char*)v.data(), v.size() * sizeof(float));
  };
  save_f32("ms_iso", p_iso); save_f32("ms_iso_sh2", p_iso_sh2); save_f32("ms_iso_hg4", p_iso_hg4);
  save_f32("ms_hvs", p_hvs); save_f32("ms_hvs_sh2", p_hvs_sh2); save_f32("ms_hvs_hg4", p_hvs_hg4);
  save_f32("ms_edd", p_edd); save_f32("ms_edd_sh2", p_edd_sh2);
  save_f32("ms_sim", p_sim); save_f32("ms_sim_sh2", p_sim_sh2);
  save_f32("cont_sh2", p_csh2); save_f32("cont_hg4", p_chg4);
  for (int sc = 0; sc < 3; sc++) {
    save_f32("cam" + to_string(sc) + "_ms_iso_sh2", cam_iso_sh2[sc]);
    save_f32("cam" + to_string(sc) + "_ms_hvs_sh2", cam_hvs_sh2[sc]);
    save_f32("cam" + to_string(sc) + "_ms_hvs_iso", cam_hvs_iso[sc]);
    save_f32("cam" + to_string(sc) + "_cont_sh2", cam_csh2[sc]);
  }
  return 0;
}
