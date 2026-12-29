// Faithful CPU twin of exp/hvic-v3 (162056b8: hvic.wgsl) on the exact
// 256x256x64 lightbake fixture. Produces separated direct, cap, lobe, and
// higher-order (1D column) outputs at all 2,314 receivers and all 3 cameras
// (589,824 camera scattering points) so reciprocal-cascade components can be
// swapped in cleanly and scored apples-to-apples against the frozen references.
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
  Vec3& operator-=(const Vec3& b) { x -= b.x; y -= b.y; z -= b.z; return *this; }
};

static inline double dot(const Vec3& a, const Vec3& b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline double len(const Vec3& a) { return sqrt(dot(a, a)); }
static inline Vec3 normalize(const Vec3& a) { double l = len(a); return l > 1e-20 ? a * (1.0 / l) : Vec3{0, 0, 1}; }
static inline double clampd(double v, double lo, double hi) { return v < lo ? lo : (v > hi ? hi : v); }
static inline double smoothstep(double a, double b, double x) {
  double u = clampd((x - a) / (b - a), 0.0, 1.0);
  return u * u * (3.0 - 2.0 * u);
}

struct Cell { float s, r, g, b; };
struct Src { Vec3 p; double r; Vec3 f; int kind, compact; };

static constexpr int NX = 256, NY = 256, NZ = 64;
static constexpr int HV_XY = 64, HV_Z = 6, HV_N = HV_XY * HV_XY * HV_Z; // 24,576
static constexpr double HV_H[6] = {-0.12, -0.026, -0.004, 0.004, 0.026, 0.12};
static constexpr double HV_W[6] = {0.1875, 0.046875, 0.015625, 0.015625, 0.046875, 0.1875};
static constexpr double HV_LO[6] = {-0.25, -0.0625, -0.015625, 0.0, 0.015625, 0.0625};
static constexpr Vec3 HV_Y = {0.213, 0.715, 0.072};

static vector<Cell> grid;
static vector<Src> sources;
static Vec3 K_ext, Albedo, G_hg;
static Vec3 eye_dirs[96];

static inline int grid_idx(int x, int y, int z) { return (x * NY + y) * NZ + z; }

static inline double hv_cell(int x, int y, int z) {
  if ((unsigned)x >= NX || (unsigned)y >= NY || (unsigned)z >= NZ) return 0.0;
  return grid[grid_idx(x, y, z)].s;
}

static inline Vec3 hv_star(int x, int y, int z) {
  if ((unsigned)x >= NX || (unsigned)y >= NY || (unsigned)z >= NZ) return {0, 0, 0};
  const Cell& c = grid[grid_idx(x, y, z)];
  return {c.r, c.g, c.b};
}

static inline double hv_sigma(const Vec3& p) {
  double fx = p.x * 32.0 + 128.0;
  double fy = p.y * 32.0 + 128.0;
  double fz = p.z * 128.0 + 32.0;
  if (fx < 0 || fy < 0 || fz < 0 || fx >= 256 || fy >= 256 || fz >= 64) return 0.0;
  return hv_cell((int)fx, (int)fy, (int)fz);
}

static inline double hv_receiver(const Vec3& p) {
  double fx = clampd(p.x * 32.0 + 128.0 - 0.5, 0.0, 254.99999);
  double fy = clampd(p.y * 32.0 + 128.0 - 0.5, 0.0, 254.99999);
  double fz = clampd(p.z * 128.0 + 32.0, 0.0, 63.99999);
  int ix = (int)fx, iy = (int)fy, iz = (int)fz;
  double ax = fx - ix, ay = fy - iy;
  double c00 = hv_cell(ix, iy, iz), c10 = hv_cell(ix + 1, iy, iz);
  double c01 = hv_cell(ix, iy + 1, iz), c11 = hv_cell(ix + 1, iy + 1, iz);
  return (1 - ay) * ((1 - ax) * c00 + ax * c10) + ay * ((1 - ax) * c01 + ax * c11);
}

static inline Vec3 hv_xy(int ix, int iy) {
  auto f = [](double q) {
    double aq = fabs(q);
    double s = q >= 0 ? 1.0 : -1.0;
    return q * 0.0625 + s * max(aq - 23.5, 0.0) * (0.2 - 0.0625);
  };
  return {f(ix - 31.5), f(iy - 31.5), 0.0};
}

static inline void hv_uv(double px, double py, double& u, double& v) {
  auto f = [](double p) {
    double ap = fabs(p);
    double s = p >= 0 ? 1.0 : -1.0;
    double q = min(ap * 16.0, 23.5) + max(ap - 1.46875, 0.0) * 5.0;
    return clampd(31.5 + s * q, 0.0, 62.99999);
  };
  u = f(px);
  v = f(py);
}

static inline Vec3 hv_position(int n) {
  int col = n / 6;
  int z = n % 6;
  Vec3 xy = hv_xy(col % 64, col / 64);
  return {xy.x, xy.y, HV_H[z]};
}

static inline Vec3 hv_dir(int ix, int iy, double n) {
  double u = 1.0 - (2.0 * iy + 1.0) / n;
  double a = M_PI * (ix + 0.5) / n;
  double r = sqrt(max(0.0, 1.0 - u * u));
  return {r * cos(a), r * sin(a), u};
}

static inline Vec3 hv_hg(double u, const Vec3& g) {
  Vec3 out;
  for (int c = 0; c < 3; c++) {
    double v = max(1e-6, 1.0 + g[c] * g[c] - 2.0 * g[c] * u);
    out[c] = (1.0 - g[c] * g[c]) / (v * sqrt(v));
  }
  return out;
}

static inline Vec3 hv_cap_exact(double u, double a) {
  if (a > 0.99999) return hv_hg(u, G_hg);
  double x0 = 1.0, x1 = u, y0 = 1.0, y1 = a;
  Vec3 v{1.0, 1.0, 1.0}, gl = G_hg;
  for (int l = 1; l <= 32; l++) {
    double x2 = ((2.0 * l + 1.0) * u * x1 - l * x0) / (l + 1.0);
    double y2 = ((2.0 * l + 1.0) * a * y1 - l * y0) / (l + 1.0);
    v += gl * (x1 * (y0 - y2) / max(1.0 - a, 1e-6));
    gl = gl * G_hg;
    x0 = x1; x1 = x2; y0 = y1; y1 = y2;
  }
  return v;
}

struct Interval { Vec3 j, tr; };

static inline Interval hv_shell(const Vec3& p, const Vec3& d, double start, double end) {
  double vx = fabs(d.x * 32.0), vy = fabs(d.y * 32.0), vz = fabs(d.z * 128.0);
  double step = 1.0 / max({vx, vy, vz, 1e-12});
  double t = start;
  Vec3 tr{1, 1, 1}, j{0, 0, 0};
  for (int i = 0; i < 392 && t < end; i++) {
    double ds = min(step, end - t);
    Vec3 q = p + d * (t + 0.5 * ds);
    double fx = q.x * 32.0 + 128.0, fy = q.y * 32.0 + 128.0, fz = q.z * 128.0 + 32.0;
    if (fx < 0 || fy < 0 || fz < 0 || fx >= 256 || fy >= 256 || fz >= 64) break;
    int ix = (int)fx, iy = (int)fy, iz = (int)fz;
    double sig = hv_cell(ix, iy, iz);
    Vec3 em = hv_star(ix, iy, iz);
    for (int c = 0; c < 3; c++) {
      double tau = sig * ds * K_ext[c];
      double T = exp(-tau);
      double phi = tau < 0.001 ? (1.0 - 0.5 * tau) : ((1.0 - T) / tau);
      j[c] += em[c] * tr[c] * ds * phi;
      tr[c] *= T;
    }
    t += ds;
  }
  return {j, tr};
}

static inline double hv_tau(const Vec3& p, const Vec3& v) {
  double rx = fabs(v.x * 32.0), ry = fabs(v.y * 32.0), rz = fabs(v.z * 128.0);
  double m = max({rx, ry, rz});
  int steps = (int)clampd(ceil(m), 4.0, 120.0);
  double edge = min(0.25, 2.0 / max(m, 1e-7));
  double t = 0.0;
  for (int i = 0; i < 4; i++) {
    double f = (i + 0.5) * (0.25 * edge);
    t += hv_sigma(p + v * f) + hv_sigma(p + v * (1.0 - f));
  }
  double mid = 0.0;
  double ds = (1.0 - 2.0 * edge) / steps;
  for (int i = 0; i < steps; i++) {
    mid += hv_sigma(p + v * (edge + (i + 0.5) * ds));
  }
  return len(v) * (0.25 * edge * t + ds * mid);
}

static inline Vec3 hv_flux(const Src& q, const Vec3& v, double tau) {
  double denom = 4.0 * M_PI * max(dot(v, v) + q.r * q.r, 1e-12);
  Vec3 out;
  for (int c = 0; c < 3; c++) out[c] = q.f[c] * exp(-K_ext[c] * tau) / denom;
  return out;
}

struct Candidate { double power = 0; int id = 0; double tau = 0; };

struct HvRecord {
  float sigma = 0;
  int cap_id[4] = {0, 0, 0, 0};
  float cap_tau[4] = {0, 0, 0, 0};
  // 4 HG4 lobes (diffuse + non-cap packets)
  Vec3 lobe_mass[4] = {};
  Vec3 lobe_axis[4] = {};
  double lobe_R[4] = {0, 0, 0, 0};
  // Direct mean intensity (for seeding MS)
  Vec3 direct_dc = {};
  // Column-averaged sigma for MS slabs
  double slab_sigma = 0;
  // Higher-order isotropic sum from HVIC-v3 1D column solver
  Vec3 ms_sum = {};
};

static vector<Vec3> outer_grid; // 24*24*6*128
static vector<HvRecord> records;

static inline Vec3 hv_far(const Vec3& p, int z, int bin) {
  double u = clampd(p.x * 3.75 + 11.5, 0.0, 22.99999);
  double v = clampd(p.y * 3.75 + 11.5, 0.0, 22.99999);
  int iu = (int)u, iv = (int)v;
  double fu = u - iu, fv = v - iv;
  auto at = [&](int x, int y) { return outer_grid[((z * 24 + y) * 24 + x) * 128 + bin]; };
  return (at(iu, iv) * (1 - fu) + at(iu + 1, iv) * fu) * (1 - fv) +
         (at(iu, iv + 1) * (1 - fu) + at(iu + 1, iv + 1) * fu) * fv;
}

template <class F>
static void parallel_for(int n, F fn, int nt = 4) {
  atomic<int> next{0};
  vector<thread> th;
  for (int t = 0; t < nt; t++) {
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

static inline Vec3 hv_eval_record(const HvRecord& rec, const Vec3& p, const Vec3& d, const Vec3& delta,
                                  bool include_caps, bool include_lobes, bool include_ms) {
  Vec3 y{0, 0, 0};
  if (include_ms) y += rec.ms_sum;
  if (include_lobes) {
    for (int i = 0; i < 4; i++) {
      double u = dot(rec.lobe_axis[i], d);
      y += rec.lobe_mass[i] * hv_hg(u, G_hg * rec.lobe_R[i]);
    }
  }
  if (include_caps) {
    for (int k = 0; k < 4; k++) {
      int id = rec.cap_id[k];
      if (id <= 0) continue;
      const Src& q = sources[id - 1];
      Vec3 v = q.p - p;
      double r = len(v);
      double r0 = len(v + delta);
      double tau = rec.cap_tau[k] * (r / max(r0, 1e-6) * (1.0 - smoothstep(0.06, 0.24, r0)) + smoothstep(0.06, 0.24, r0));
      double u = dot(normalize(v), d);
      double c = r / max(hypot(r, q.r), 1e-12);
      Vec3 ph = hv_cap_exact(u, c);
      y += hv_flux(q, v, tau) * ph;
    }
  }
  return y;
}

static inline Vec3 hv_interp(const Vec3& p, const Vec3& d,
                             bool include_caps, bool include_lobes, bool include_ms) {
  double u, v;
  hv_uv(p.x, p.y, u, v);
  int iu = (int)u, iv = (int)v;
  double fu = u - iu, fv = v - iv;
  int z = 0;
  for (int i = 1; i < 5; i++) if (p.z > HV_H[i]) z = i;
  double fz = clampd((p.z - HV_H[z]) / (HV_H[z + 1] - HV_H[z]), 0.0, 1.0);
  Vec3 sum{0, 0, 0};
  double total = 0.0;
  for (int i = 0; i < 8; i++) {
    int ox = i & 1, oy = (i >> 1) & 1, oz = (i >> 2) & 1;
    int ix = iu + ox, iy = iv + oy, iz = z + oz;
    int n = 6 * (ix + 64 * iy) + iz;
    Vec3 x = hv_position(n);
    double w = (ox ? fu : 1 - fu) * (oy ? fv : 1 - fv) * (oz ? fz : 1 - fz);
    Vec3 delta = p - x;
    double tau = min(16.0, (double)records[n].sigma * len(delta));
    double weight = w * exp(-tau);
    sum += hv_eval_record(records[n], p, d, delta, include_caps, include_lobes, include_ms) * weight;
    total += weight;
  }
  return sum * (1.0 / max(1e-12, total));
}

int main(int argc, char** argv) {
  if (argc < 3) {
    cerr << "Usage: hvic_baseline <scratch_dir> <sites_bin_or_txt>\n";
    return 1;
  }
  string sdir = argv[1];
  string sites_file = argv[2];

  // Load grid256
  grid.resize(NX * NY * NZ);
  {
    ifstream f(sdir + "/tmp/grid256", ios::binary);
    if (!f.read((char*)grid.data(), grid.size() * sizeof(Cell))) { cerr << "Failed grid256\n"; return 1; }
  }
  // Load opt
  {
    ifstream f(sdir + "/tmp/opt");
    for (int c = 0; c < 3; c++) f >> K_ext[c] >> Albedo[c] >> G_hg[c];
  }
  // Load src
  {
    ifstream f(sdir + "/tmp/src");
    Src a;
    while (f >> a.p.x >> a.p.y >> a.p.z >> a.r >> a.f.x >> a.f.y >> a.f.z >> a.kind >> a.compact)
      sources.push_back(a);
  }
  // Load 96 directions + 2314 probe positions from binary file written by helper
  vector<Vec3> probes;
  {
    ifstream f(sites_file, ios::binary);
    int32_t n_dirs = 0, n_probes = 0;
    f.read((char*)&n_dirs, 4);
    f.read((char*)&n_probes, 4);
    if (n_dirs != 96) { cerr << "Expected 96 dirs\n"; return 1; }
    for (int i = 0; i < 96; i++) f.read((char*)&eye_dirs[i], sizeof(Vec3));
    probes.resize(n_probes);
    f.read((char*)probes.data(), n_probes * sizeof(Vec3));
  }

  auto t0 = chrono::steady_clock::now();
  // 1. Outer shell: 24x24x6 x 128 bins
  outer_grid.resize(24 * 24 * 6 * 128);
  parallel_for(24 * 24 * 6, [&](int idx) {
    int x = idx % 24, y = (idx / 24) % 24, z = idx / (24 * 24);
    Vec3 p{(x - 11.5) / 3.75, (y - 11.5) / 3.75, HV_H[z]};
    for (int bin = 0; bin < 128; bin++) {
      int side = (bin >= 48 && bin < 80) ? 4 : 2;
      Vec3 f{0, 0, 0};
      for (int j = 0; j < side * side; j++) {
        Vec3 d = hv_dir(side * (bin % 16) + (j % side), side * (bin / 16) + (j / side), 8.0 * side);
        f += hv_shell(p, d, 0.16, 14.0).j;
      }
      outer_grid[idx * 128 + bin] = f * (1.0 / (side * side));
    }
  }, 4);
  double t_outer = chrono::duration<double>(chrono::steady_clock::now() - t0).count();
  cerr << "hv_outer done in " << t_outer << " s\n";

  // 2. Gather 24,576 receivers
  records.resize(HV_N);
  parallel_for(HV_N, [&](int n) {
    Vec3 p = hv_position(n);
    int z = n % 6;
    Vec3 sector_mass[4] = {}, sector_mom[4] = {};
    Vec3 diffuse_dc{0, 0, 0};
    for (int h = 0; h < 128; h++) {
      Vec3 d = hv_dir(h % 16, h / 16, 8.0);
      Interval a = hv_shell(p, d, 0.0, 0.04);
      Interval b = hv_shell(p, d, 0.04, 0.16);
      Vec3 far_j = hv_far(p, z, h);
      Vec3 f = (a.j + a.tr * (b.j + b.tr * far_j)) * (1.0 / 128.0);
      diffuse_dc += f;
      int k = (d.y >= 0.0) ? ((d.x >= 0.0) ? 0 : 1) : ((d.x >= 0.0) ? 3 : 2);
      double w = dot(f, HV_Y);
      sector_mass[k] += f;
      sector_mom[k] += d * w;
    }

    // All 1,848 discrete packets
    Vec3 packets_dc{0, 0, 0};
    Candidate best[4];
    for (int j = 0; j < (int)sources.size(); j++) {
      const Src& q = sources[j];
      Vec3 v = q.p - p;
      double d2 = dot(v, v);
      double tau = hv_tau(p, v);
      Vec3 f = hv_flux(q, v, tau);
      Vec3 d = normalize(v);
      double r = sqrt(d2);
      double c = r / max(hypot(r, q.r), 1e-12);
      packets_dc += f;
      int k = (d.y >= 0.0) ? ((d.x >= 0.0) ? 0 : 1) : ((d.x >= 0.0) ? 3 : 2);
      double w = dot(f, HV_Y);
      sector_mass[k] += f;
      sector_mom[k] += d * (w * 0.5 * (1.0 + c));
      double limit = max(0.16, 4.0 * q.r);
      if (d2 < limit * limit) {
        double score = w / sqrt(d2 + 0.00390625);
        Candidate item{score, j + 1, tau};
        for (int i = 0; i < 4; i++) {
          if (item.power > best[i].power || (item.power == best[i].power && item.id < best[i].id)) {
            swap(item, best[i]);
          }
        }
      }
    }
    // Sort winning caps by persistent ID
    sort(best, best + 4, [](const Candidate& a, const Candidate& b) {
      if (a.id == 0) return false;
      if (b.id == 0) return true;
      return a.id < b.id;
    });

    HvRecord& rec = records[n];
    rec.sigma = (float)hv_receiver(p);
    rec.direct_dc = diffuse_dc + packets_dc;

    // Column-averaged sigma in slab z
    int steps = (int)llround(128.0 * HV_W[z]);
    double kappa = 0.0;
    for (int j = 0; j < steps; j++) {
      kappa += hv_receiver({p.x, p.y, HV_LO[z] + (j + 0.5) / 128.0});
    }
    rec.slab_sigma = kappa / steps;

    // Debit top 4 caps from sectors
    for (int k = 0; k < 4; k++) {
      rec.cap_id[k] = best[k].id;
      rec.cap_tau[k] = (float)best[k].tau;
      if (best[k].id > 0) {
        const Src& q = sources[best[k].id - 1];
        Vec3 v = q.p - p;
        Vec3 f = hv_flux(q, v, best[k].tau);
        Vec3 d = normalize(v);
        double r = len(v);
        double c = r / max(hypot(r, q.r), 1e-12);
        int s = (d.y >= 0.0) ? ((d.x >= 0.0) ? 0 : 1) : ((d.x >= 0.0) ? 3 : 2);
        double w = dot(f, HV_Y);
        sector_mass[s] -= f;
        sector_mom[s] -= d * (w * 0.5 * (1.0 + c));
      }
    }
    for (int s = 0; s < 4; s++) {
      for (int c = 0; c < 3; c++) rec.lobe_mass[s][c] = max(0.0, sector_mass[s][c]);
      double W = max(dot(rec.lobe_mass[s], HV_Y), 1e-20);
      rec.lobe_axis[s] = normalize(sector_mom[s]);
      rec.lobe_R[s] = clampd(len(sector_mom[s]) / W, 0.0, 1.0);
    }
  }, 4);
  double t_gather = chrono::duration<double>(chrono::steady_clock::now() - t0).count();
  cerr << "hv_gather done at " << t_gather << " s\n";

  // 3. 10 orders of 1D vertical column MS (exact hv_order)
  vector<Vec3> cur(HV_N), nxt(HV_N);
  for (int i = 0; i < HV_N; i++) { cur[i] = records[i].direct_dc; records[i].ms_sum = {0, 0, 0}; }
  static constexpr double MU[4] = {0.069431844, 0.330009478, 0.669990522, 0.930568156};
  static constexpr double WT[4] = {0.173927423, 0.326072577, 0.326072577, 0.173927423};
  auto phi_fn = [](double t) { return t < 0.001 ? (1.0 - 0.5 * t + t * t / 6.0) : ((1.0 - exp(-t)) / t); };
  for (int ord = 0; ord < 10; ord++) {
    parallel_for(HV_N, [&](int i) {
      int z = i % 6;
      Vec3 v{0, 0, 0};
      for (int c = 0; c < 3; c++) {
        double t = K_ext[c] * records[i].slab_sigma * HV_W[z];
        double src = cur[i][c];
        double acc = 0.0;
        for (int h = 0; h < 4; h++) {
          double phi = phi_fn(t / MU[h]);
          acc += WT[h] * src * (1.0 - phi);
          for (int sgn = -1; sgn <= 1; sgn += 2) {
            double trans = 0.5 * WT[h] * phi;
            for (int j = z + sgn; j >= 0 && j < 6; j += sgn) {
              int l = i - z + j;
              double tau = K_ext[c] * records[l].slab_sigma * HV_W[j] / MU[h];
              double T = exp(-tau);
              acc += cur[l][c] * trans * (1.0 - T);
              trans *= T;
            }
          }
        }
        nxt[i][c] = acc * Albedo[c];
        records[i].ms_sum[c] += nxt[i][c];
      }
    }, 4);
    swap(cur, nxt);
  }
  cerr << "hv_order done at " << chrono::duration<double>(chrono::steady_clock::now() - t0).count() << " s\n";

  // Save records for reuse in Expansion 4
  {
    ofstream f(sdir + "/hvic_records.bin", ios::binary);
    f.write((char*)records.data(), records.size() * sizeof(HvRecord));
  }

  // 4. Evaluate probes: direct_only (caps+lobes), caps_only, ms_only, total
  int np = (int)probes.size();
  vector<float> p_caps(np * 96 * 3), p_lobes(np * 96 * 3), p_ms(np * 96 * 3);
  parallel_for(np, [&](int i) {
    Vec3 p = probes[i];
    // MS is isotropic per record, so we only need to interpolate once per probe!
    Vec3 ms = hv_interp(p, {0, 0, 1}, false, false, true);
    for (int j = 0; j < 96; j++) {
      Vec3 d = eye_dirs[j];
      Vec3 cap = hv_interp(p, d, true, false, false);
      Vec3 lob = hv_interp(p, d, false, true, false);
      int off = (i * 96 + j) * 3;
      for (int c = 0; c < 3; c++) {
        p_caps[off + c] = (float)cap[c];
        p_lobes[off + c] = (float)lob[c];
        p_ms[off + c] = (float)ms[c];
      }
    }
  }, 4);
  auto save_f32 = [&](const string& path, const vector<float>& v) {
    ofstream f(path, ios::binary);
    f.write((char*)v.data(), v.size() * sizeof(float));
  };
  save_f32(sdir + "/hvic_probes_caps.bin", p_caps);
  save_f32(sdir + "/hvic_probes_lobes.bin", p_lobes);
  save_f32(sdir + "/hvic_probes_ms.bin", p_ms);

  // 5. Evaluate 3 cameras (64*96*32 queries each)
  struct Query { Vec3 p, d, w; };
  for (int sc = 0; sc < 3; sc++) {
    vector<Query> q(64 * 96 * 32);
    ifstream f(sdir + "/tmp/finequery" + to_string(sc), ios::binary);
    if (!f.read((char*)q.data(), q.size() * sizeof(Query))) { cerr << "Failed finequery" << sc << "\n"; return 1; }
    vector<float> img_caps(64 * 96 * 3, 0.0f), img_lobes(64 * 96 * 3, 0.0f), img_ms(64 * 96 * 3, 0.0f);
    parallel_for(64 * 96, [&](int pix) {
      Vec3 sc_c{0, 0, 0}, sc_l{0, 0, 0}, sc_m{0, 0, 0};
      for (int k = 0; k < 32; k++) {
        const Query& qq = q[pix * 32 + k];
        if (qq.w.x == 0 && qq.w.y == 0 && qq.w.z == 0) continue;
        sc_c += hv_interp(qq.p, qq.d, true, false, false) * qq.w;
        sc_l += hv_interp(qq.p, qq.d, false, true, false) * qq.w;
        sc_m += hv_interp(qq.p, qq.d, false, false, true) * qq.w;
      }
      for (int c = 0; c < 3; c++) {
        img_caps[pix * 3 + c] = (float)sc_c[c];
        img_lobes[pix * 3 + c] = (float)sc_l[c];
        img_ms[pix * 3 + c] = (float)sc_m[c];
      }
    }, 4);
    save_f32(sdir + "/hvic_cam" + to_string(sc) + "_caps.bin", img_caps);
    save_f32(sdir + "/hvic_cam" + to_string(sc) + "_lobes.bin", img_lobes);
    save_f32(sdir + "/hvic_cam" + to_string(sc) + "_ms.bin", img_ms);
  }
  cerr << "All done in " << chrono::duration<double>(chrono::steady_clock::now() - t0).count() << " s\n";
  return 0;
}
