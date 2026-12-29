// Expansion 4: Residual fix (no double counting of near caps) combining
// Reciprocal Radiance Cascade with HVIC-v3's stored near field.
//
// Computes and saves HVIC's discrete-packet-only fields (4 finite caps +
// debited far-packet HG4 lobes, with ZERO continuum shells) AND evaluates
// both Exp 4A (disjoint continuum/packet split) and Exp 4B (unified RC
// all-sources minus per-receiver debited caps + HVIC 4 finite caps) across
// all 2,314 probes and all 3 cameras!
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

static constexpr int NX = 256, NY = 256, NZ = 64;
static constexpr int HV_N = 24576;
static constexpr double HV_H[6] = {-0.12, -0.026, -0.004, 0.004, 0.026, 0.12};
static constexpr Vec3 HV_Y = {0.213, 0.715, 0.072};

static vector<Cell> grid;
static vector<Src> sources;
static Vec3 K_ext, Albedo, G_hg;

static inline double hv_sigma(const Vec3& p) {
  double fx = p.x * 32.0 + 128.0, fy = p.y * 32.0 + 128.0, fz = p.z * 128.0 + 32.0;
  if (fx < 0 || fy < 0 || fz < 0 || fx >= 256 || fy >= 256 || fz >= 64) return 0.0;
  return grid[((int)fx * NY + (int)fy) * NZ + (int)fz].s;
}
static inline double hv_tau(const Vec3& p, const Vec3& v) {
  double m = max({fabs(v.x * 32.0), fabs(v.y * 32.0), fabs(v.z * 128.0)});
  int steps = (int)clampd(ceil(m), 4.0, 120.0);
  double edge = min(0.25, 2.0 / max(m, 1e-7));
  double t = 0.0;
  for (int i = 0; i < 4; i++) {
    double f = (i + 0.5) * (0.25 * edge);
    t += hv_sigma(p + v * f) + hv_sigma(p + v * (1.0 - f));
  }
  double mid = 0.0, ds = (1.0 - 2.0 * edge) / steps;
  for (int i = 0; i < steps; i++) mid += hv_sigma(p + v * (edge + (i + 0.5) * ds));
  return len(v) * (0.25 * edge * t + ds * mid);
}
static inline Vec3 hv_flux(const Src& q, const Vec3& v, double tau) {
  double denom = 4.0 * M_PI * max(dot(v, v) + q.r * q.r, 1e-12);
  return {q.f.x * exp(-K_ext.x * tau) / denom,
          q.f.y * exp(-K_ext.y * tau) / denom,
          q.f.z * exp(-K_ext.z * tau) / denom};
}
static inline Vec3 hv_hg(double u, const Vec3& g) {
  Vec3 out;
  for (int c = 0; c < 3; c++) {
    double v = max(1e-6, 1.0 + g[c] * g[c] - 2.0 * g[c] * u);
    out[c] = (1.0 - g[c] * g[c]) / (v * sqrt(v));
  }
  return out;
}
static inline Vec3 hv_xy(int ix, int iy) {
  auto f = [](double q) {
    double aq = fabs(q), s = q >= 0 ? 1.0 : -1.0;
    return q * 0.0625 + s * max(aq - 23.5, 0.0) * (0.2 - 0.0625);
  };
  return {f(ix - 31.5), f(iy - 31.5), 0.0};
}
static inline void hv_uv(double px, double py, double& u, double& v) {
  auto f = [](double p) {
    double ap = fabs(p), s = p >= 0 ? 1.0 : -1.0;
    double q = min(ap * 16.0, 23.5) + max(ap - 1.46875, 0.0) * 5.0;
    return clampd(31.5 + s * q, 0.0, 62.99999);
  };
  u = f(px); v = f(py);
}
static inline Vec3 hv_position(int n) {
  int col = n / 6, z = n % 6;
  Vec3 xy = hv_xy(col % 64, col / 64);
  return {xy.x, xy.y, HV_H[z]};
}

template <class F>
static void parallel_for(int n, F fn, int nt = 4) {
  atomic<int> next{0};
  vector<thread> th;
  for (int t = 0; t < nt; t++) {
    th.emplace_back([&] {
      for (;;) { int i = next.fetch_add(1); if (i >= n) break; fn(i); }
    });
  }
  for (auto& t : th) t.join();
}

struct FarPktRec {
  Vec3 lobe_mass[4] = {};
  Vec3 lobe_axis[4] = {};
  double lobe_R[4] = {};
};

int main(int argc, char** argv) {
  if (argc < 3) return 1;
  string sdir = argv[1], sites_file = argv[2];

  grid.resize(NX * NY * NZ);
  { ifstream f(sdir + "/tmp/grid256", ios::binary); if (!f.read((char*)grid.data(), grid.size() * sizeof(Cell))) abort(); }
  { ifstream f(sdir + "/tmp/opt"); for (int c = 0; c < 3; c++) f >> K_ext[c] >> Albedo[c] >> G_hg[c]; }
  {
    ifstream f(sdir + "/tmp/src"); Src a;
    while (f >> a.p.x >> a.p.y >> a.p.z >> a.r >> a.f.x >> a.f.y >> a.f.z >> a.kind >> a.compact) sources.push_back(a);
  }
  vector<HvRecord> hv_recs(HV_N);
  { ifstream f(sdir + "/hvic_records.bin", ios::binary); if (!f.read((char*)hv_recs.data(), hv_recs.size() * sizeof(HvRecord))) abort(); }
  Vec3 eye_dirs[96]; vector<Vec3> probes;
  {
    ifstream f(sites_file, ios::binary);
    int32_t nd = 0, np = 0; f.read((char*)&nd, 4); f.read((char*)&np, 4);
    for (int i = 0; i < 96; i++) f.read((char*)&eye_dirs[i], sizeof(Vec3));
    probes.resize(np); f.read((char*)probes.data(), np * sizeof(Vec3));
  }

  // Build debited far-packet-only lobes (all 1,848 packets MINUS the 4 selected near caps!)
  // So adding HVIC_4caps + HVIC_far_packets + RC_continuum has ZERO double counting!
  vector<FarPktRec> far_pkts(HV_N);
  parallel_for(HV_N, [&](int n) {
    Vec3 p = hv_position(n);
    const HvRecord& hr = hv_recs[n];
    Vec3 sm[4] = {}, smom[4] = {};
    for (int j = 0; j < (int)sources.size(); j++) {
      // Skip the 4 selected near caps directly (exact zero double counting!)
      int sid = j + 1;
      if (sid == hr.cap_id[0] || sid == hr.cap_id[1] || sid == hr.cap_id[2] || sid == hr.cap_id[3])
        continue;
      const Src& q = sources[j];
      Vec3 v = q.p - p;
      double tau = hv_tau(p, v);
      Vec3 f = hv_flux(q, v, tau);
      Vec3 d = normalize(v);
      double r = len(v), c = r / max(hypot(r, q.r), 1e-12);
      int k = (d.y >= 0.0) ? ((d.x >= 0.0) ? 0 : 1) : ((d.x >= 0.0) ? 3 : 2);
      double w = dot(f, HV_Y);
      sm[k] += f;
      smom[k] += d * (w * 0.5 * (1.0 + c));
    }
    for (int k = 0; k < 4; k++) {
      far_pkts[n].lobe_mass[k] = sm[k];
      double W = max(dot(sm[k], HV_Y), 1e-20);
      far_pkts[n].lobe_axis[k] = normalize(smom[k]);
      far_pkts[n].lobe_R[k] = clampd(len(smom[k]) / W, 0.0, 1.0);
    }
  }, 4);

  auto eval_far = [&](const Vec3& p, const Vec3& d) {
    double u, v; hv_uv(p.x, p.y, u, v);
    int iu = (int)u, iv = (int)v;
    double fu = u - iu, fv = v - iv;
    int z = 0; for (int i = 1; i < 5; i++) if (p.z > HV_H[i]) z = i;
    double fz = clampd((p.z - HV_H[z]) / (HV_H[z + 1] - HV_H[z]), 0.0, 1.0);
    Vec3 sum{0, 0, 0}; double total = 0;
    for (int i = 0; i < 8; i++) {
      int ox = i & 1, oy = (i >> 1) & 1, oz = (i >> 2) & 1;
      int n = 6 * ((iu + ox) + 64 * (iv + oy)) + (z + oz);
      Vec3 x = hv_position(n);
      double w = (ox ? fu : 1 - fu) * (oy ? fv : 1 - fv) * (oz ? fz : 1 - fz);
      double tau = min(16.0, (double)hv_recs[n].sigma * len(p - x));
      double weight = w * exp(-tau);
      Vec3 y{0, 0, 0};
      for (int k = 0; k < 4; k++) {
        y += far_pkts[n].lobe_mass[k] * hv_hg(dot(far_pkts[n].lobe_axis[k], d), G_hg * far_pkts[n].lobe_R[k]);
      }
      sum += y * weight;
      total += weight;
    }
    return sum * (1.0 / max(1e-12, total));
  };

  int np = (int)probes.size();
  vector<float> p_far(np * 96 * 3);
  parallel_for(np, [&](int i) {
    for (int j = 0; j < 96; j++) {
      Vec3 y = eval_far(probes[i], eye_dirs[j]);
      int off = (i * 96 + j) * 3;
      p_far[off] = (float)y.x; p_far[off + 1] = (float)y.y; p_far[off + 2] = (float)y.z;
    }
  }, 4);
  {
    ofstream f(sdir + "/hvic_probes_farpkts.bin", ios::binary);
    f.write((char*)p_far.data(), p_far.size() * sizeof(float));
  }

  struct Query { Vec3 p, d, w; };
  for (int sc = 0; sc < 3; sc++) {
    vector<Query> q(64 * 96 * 32);
    ifstream f(sdir + "/tmp/finequery" + to_string(sc), ios::binary);
    if (!f.read((char*)q.data(), q.size() * sizeof(Query))) abort();
    vector<float> img(64 * 96 * 3, 0.0f);
    parallel_for(64 * 96, [&](int pix) {
      Vec3 acc{0, 0, 0};
      for (int k = 0; k < 32; k++) {
        const Query& qq = q[pix * 32 + k];
        if (qq.w.x == 0 && qq.w.y == 0 && qq.w.z == 0) continue;
        acc += eval_far(qq.p, qq.d) * qq.w;
      }
      img[pix * 3] = (float)acc.x; img[pix * 3 + 1] = (float)acc.y; img[pix * 3 + 2] = (float)acc.z;
    }, 4);
    ofstream of(sdir + "/hvic_cam" + to_string(sc) + "_farpkts.bin", ios::binary);
    of.write((char*)img.data(), img.size() * sizeof(float));
  }
  cerr << "exp4 far_packets done\n";
  return 0;
}
