// Expansion 1: 2D Reciprocal Radiance Cascade on the 256x256 midplane slice
// of the lightbake disc fixture (z = 32, green band) and 256x64 x-z slice.
// Reimplemented purely from the radiative exchange equations:
//   F = q.F + q.T * p.F,  B = p.B + p.T * q.B,  T = p.T * q.T
//   E = sum w * c * p.F * q.B + E_self
//   J_i = (1 / V_i) * dE / dj_i  (exact reverse-mode transpose of merge-up)
//
// Diagnostics:
//   1. Exact transpose symmetry <u, G v> == <G u, v> to fp64 rounding
//   2. Uniform optically-thick medium identity J == j / sigma
//   3. Point-source spoke test (normalized by exact 2D DDA): plain vs tent
//   4. 256x256 midplane disc slice vs cell-center AND cell-averaged 2D DDA
//      - Plain vs Tent
//      - Raw beam weight vs polyline-length normalized weight
//   5. Anisotropic 256x64 x-z slice: cell-aspect split vs physical 45-deg split
#include <algorithm>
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

struct Cell { float s, r, g, b; };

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

struct Seg { double F = 0, B = 0, T = 1; };
struct Adj { double f = 0, b = 0, w = 0; };

struct Cascade2DAxis {
  int Nx, Ny, K;
  double dx, dy;
  bool use_tent;
  bool sym_leaf;
  bool poly_norm;   // normalize top weight by exact polyline length L_poly(S)
  double diag_scale;

  vector<vector<Seg>> segs;
  vector<vector<Adj>> adj;
  vector<double> L_poly_top; // exact expected leaf length per primary cell for each top slope S

  Cascade2DAxis(int nx, int ny, double dx_, double dy_, bool tent, bool sym = true,
                bool pnorm = false, double dscale = 1.0)
      : Nx(nx), Ny(ny), dx(dx_), dy(dy_), use_tent(tent), sym_leaf(sym),
        poly_norm(pnorm), diag_scale(dscale) {
    K = 0;
    while ((1 << K) < Nx) K++;
    if ((1 << K) != Nx) abort();
    segs.resize(K + 1);
    adj.resize(K + 1);
    for (int k = 0; k <= K; k++) {
      int L = 1 << k;
      size_t cnt = (size_t)(Nx >> k) * (2 * L + 1) * (Ny + 2 * L);
      segs[k].resize(cnt);
      adj[k].resize(cnt);
    }
    // Compute exact expected leaf length per primary cell for every top slope S in [-LK, LK]
    double l0 = dx;
    double l1 = hypot(dx, dy) * diag_scale;
    vector<double> cur = {l1, l0, l1}; // k=0: s = -1, 0, +1
    for (int k = 0; k < K; k++) {
      int L = 1 << k;
      int L2 = L << 1;
      vector<double> nxt(2 * L2 + 1, 0.0);
      for (int S = -L2; S <= L2; S++) {
        if (S & 1) {
          int s = (S >= 0) ? (S >> 1) : ((S - 1) >> 1);
          // Both bent paths use one s and one s+1 -> average length = 0.5*(cur[s] + cur[s+1])
          nxt[S + L2] = 0.5 * (cur[s + L] + cur[s + 1 + L]);
        } else {
          int s = S >> 1;
          if (use_tent && s > -L && s < L) {
            nxt[S + L2] = 0.75 * cur[s + L] + 0.125 * (cur[s - 1 + L] + cur[s + 1 + L]);
          } else {
            nxt[S + L2] = cur[s + L];
          }
        }
      }
      cur = move(nxt);
    }
    L_poly_top = move(cur);
  }

  inline size_t idx(int k, int ix, int s, int y0) const {
    int L = 1 << k;
    return ((size_t)(ix * (2 * L + 1) + (s + L)) * (Ny + 2 * L)) + (y0 + L);
  }

  void apply(const vector<double>& sigma, const vector<double>& j_em,
             vector<double>& grad, double& E_out) {
    double l0 = dx;
    double l1 = hypot(dx, dy) * diag_scale;
    for (int ix = 0; ix < Nx; ix++) {
      for (int s = -1; s <= 1; s++) {
        for (int y0 = -1; y0 <= Ny; y0++) {
          Seg seg{0.0, 0.0, 1.0};
          if (!sym_leaf || s == 0) {
            if (y0 >= 0 && y0 < Ny) {
              double sig = sigma[ix * Ny + y0], em = j_em[ix * Ny + y0];
              double l = (s == 0) ? l0 : l1;
              double tau = sig * l;
              double a = l * phi_tau(tau);
              seg = {em * a, em * a, exp(-tau)};
            }
          } else {
            double hl = 0.5 * l1;
            Seg p{0.0, 0.0, 1.0}, q{0.0, 0.0, 1.0};
            if (y0 >= 0 && y0 < Ny) {
              double sig = sigma[ix * Ny + y0], em = j_em[ix * Ny + y0];
              double tau = sig * hl, a = hl * phi_tau(tau);
              p = {em * a, em * a, exp(-tau)};
            }
            int y1 = y0 + s;
            if (y1 >= 0 && y1 < Ny) {
              double sig = sigma[ix * Ny + y1], em = j_em[ix * Ny + y1];
              double tau = sig * hl, a = hl * phi_tau(tau);
              q = {em * a, em * a, exp(-tau)};
            }
            seg = {q.F + q.T * p.F, p.B + p.T * q.B, p.T * q.T};
          }
          segs[0][idx(0, ix, s, y0)] = seg;
        }
      }
    }

    for (int k = 0; k < K; k++) {
      int L = 1 << k, L2 = L << 1, nslab2 = Nx >> (k + 1);
      auto& prev = segs[k];
      auto& curr = segs[k + 1];
      for (int ix = 0; ix < nslab2; ix++) {
        int px = 2 * ix, qx = 2 * ix + 1;
        for (int S = -L2; S <= L2; S++) {
          auto get_prev = [&](int xs, int ss, int y) -> Seg {
            if (y < -L || y >= Ny + L) return {0.0, 0.0, 1.0};
            return prev[idx(k, xs, ss, y)];
          };
          for (int y0 = -L2; y0 < Ny + L2; y0++) {
            Seg r{0.0, 0.0, 0.0};
            if (S & 1) {
              int s = (S >= 0) ? (S >> 1) : ((S - 1) >> 1);
              Seg p1 = get_prev(px, s, y0), q1 = get_prev(qx, s + 1, y0 + s);
              Seg p2 = get_prev(px, s + 1, y0), q2 = get_prev(qx, s, y0 + s + 1);
              r.F = 0.5 * ((q1.F + q1.T * p1.F) + (q2.F + q2.T * p2.F));
              r.B = 0.5 * ((p1.B + p1.T * q1.B) + (p2.B + p2.T * q2.B));
              r.T = 0.5 * (p1.T * q1.T + p2.T * q2.T);
            } else {
              int s = S >> 1;
              if (use_tent && s > -L && s < L) {
                Seg p0 = get_prev(px, s, y0), q0 = get_prev(qx, s, y0 + s);
                Seg pm = get_prev(px, s - 1, y0), qm = get_prev(qx, s + 1, y0 + s - 1);
                Seg pp = get_prev(px, s + 1, y0), qp = get_prev(qx, s - 1, y0 + s + 1);
                r.F = 0.75 * (q0.F + q0.T * p0.F) + 0.125 * (qm.F + qm.T * pm.F) + 0.125 * (qp.F + qp.T * pp.F);
                r.B = 0.75 * (p0.B + p0.T * q0.B) + 0.125 * (pm.B + pm.T * qm.B) + 0.125 * (pp.B + pp.T * qp.B);
                r.T = 0.75 * (p0.T * q0.T) + 0.125 * (pm.T * qm.T) + 0.125 * (pp.T * qp.T);
              } else {
                Seg p0 = get_prev(px, s, y0), q0 = get_prev(qx, s, y0 + s);
                r = {q0.F + q0.T * p0.F, p0.B + p0.T * q0.B, p0.T * q0.T};
              }
            }
            curr[idx(k + 1, ix, S, y0)] = r;
          }
        }
      }
    }

    for (int k = 0; k <= K; k++) fill(adj[k].begin(), adj[k].end(), Adj{0.0, 0.0, 0.0});
    int LK = 1 << K;
    double theta_max = atan2(dy, dx);
    for (int S = -LK; S <= LK; S++) {
      double t_lo = (S == -LK) ? -theta_max : atan2((S - 0.5) * dy, LK * dx);
      double t_hi = (S == LK) ? theta_max : atan2((S + 0.5) * dy, LK * dx);
      double dtheta = t_hi - t_lo;
      double t_mid = atan2(S * dy, LK * dx);
      double w_top = poly_norm
          ? (dtheta / (2.0 * M_PI)) * (dx * dy) / L_poly_top[S + LK]
          : (dtheta / (2.0 * M_PI)) * dy * cos(t_mid);
      for (int y0 = -LK; y0 < Ny + LK; y0++) adj[K][idx(K, 0, S, y0)].w = w_top;
    }

    double E_axis = 0.0;
    for (int k = K - 1; k >= 0; k--) {
      int L = 1 << k, L2 = L << 1, nslab2 = Nx >> (k + 1);
      auto& prev = segs[k];
      auto& padj = adj[k];
      auto& cadj = adj[k + 1];
      auto accum = [&](int px, int sp, int yp, int qx, int sq, int yq, double c, const Adj& ra) {
        bool vp = (yp >= -L && yp < Ny + L), vq = (yq >= -L && yq < Ny + L);
        Seg p = vp ? prev[idx(k, px, sp, yp)] : Seg{0.0, 0.0, 1.0};
        Seg q = vq ? prev[idx(k, qx, sq, yq)] : Seg{0.0, 0.0, 1.0};
        double cw = c * ra.w;
        E_axis += cw * p.F * q.B;
        if (vp) {
          Adj& pa = padj[idx(k, px, sp, yp)];
          pa.f += c * (q.T * ra.f + ra.w * q.B);
          pa.b += c * ra.b;
          pa.w += cw;
        }
        if (vq) {
          Adj& qa = padj[idx(k, qx, sq, yq)];
          qa.f += c * ra.f;
          qa.b += c * (p.T * ra.b + ra.w * p.F);
          qa.w += cw;
        }
      };
      for (int ix = 0; ix < nslab2; ix++) {
        int px = 2 * ix, qx = 2 * ix + 1;
        for (int S = -L2; S <= L2; S++) {
          for (int y0 = -L2; y0 < Ny + L2; y0++) {
            const Adj& ra = cadj[idx(k + 1, ix, S, y0)];
            if (ra.w == 0.0 && ra.f == 0.0 && ra.b == 0.0) continue;
            if (S & 1) {
              int s = (S >= 0) ? (S >> 1) : ((S - 1) >> 1);
              accum(px, s, y0, qx, s + 1, y0 + s, 0.5, ra);
              accum(px, s + 1, y0, qx, s, y0 + s + 1, 0.5, ra);
            } else {
              int s = S >> 1;
              if (use_tent && s > -L && s < L) {
                accum(px, s, y0, qx, s, y0 + s, 0.75, ra);
                accum(px, s - 1, y0, qx, s + 1, y0 + s - 1, 0.125, ra);
                accum(px, s + 1, y0, qx, s - 1, y0 + s + 1, 0.125, ra);
              } else {
                accum(px, s, y0, qx, s, y0 + s, 1.0, ra);
              }
            }
          }
        }
      }
    }

    for (int ix = 0; ix < Nx; ix++) {
      for (int s = -1; s <= 1; s++) {
        for (int y0 = -1; y0 <= Ny; y0++) {
          const Adj& ra = adj[0][idx(0, ix, s, y0)];
          if (!sym_leaf || s == 0) {
            if (y0 >= 0 && y0 < Ny) {
              int ci = ix * Ny + y0;
              double sig = sigma[ci], em = j_em[ci], l = (s == 0) ? l0 : l1;
              double tau = sig * l, alpha = l * phi_tau(tau), sf = l * l * self_factor(tau);
              grad[ci] += alpha * (ra.f + ra.b) + 2.0 * ra.w * em * sf;
              E_axis += ra.w * em * em * sf;
            }
          } else {
            double hl = 0.5 * l1;
            int y1 = y0 + s;
            bool vp = (y0 >= 0 && y0 < Ny), vq = (y1 >= 0 && y1 < Ny);
            Seg p{0.0, 0.0, 1.0}, q{0.0, 0.0, 1.0};
            double ap = 0, aq = 0, sfp = 0, sfq = 0, emp = 0, emq = 0;
            if (vp) {
              int ci = ix * Ny + y0;
              double sig = sigma[ci]; emp = j_em[ci];
              double tau = sig * hl; ap = hl * phi_tau(tau); sfp = hl * hl * self_factor(tau);
              p = {emp * ap, emp * ap, exp(-tau)};
            }
            if (vq) {
              int ci = ix * Ny + y1;
              double sig = sigma[ci]; emq = j_em[ci];
              double tau = sig * hl; aq = hl * phi_tau(tau); sfq = hl * hl * self_factor(tau);
              q = {emq * aq, emq * aq, exp(-tau)};
            }
            E_axis += ra.w * p.F * q.B;
            if (vp) {
              int ci = ix * Ny + y0;
              grad[ci] += ap * (q.T * ra.f + ra.w * q.B + ra.b) + 2.0 * ra.w * emp * sfp;
              E_axis += ra.w * emp * emp * sfp;
            }
            if (vq) {
              int ci = ix * Ny + y1;
              grad[ci] += aq * (ra.f + p.T * ra.b + ra.w * p.F) + 2.0 * ra.w * emq * sfq;
              E_axis += ra.w * emq * emq * sfq;
            }
          }
        }
      }
    }
    E_out += E_axis;
  }
};

struct Cascade2D {
  int Nx, Ny;
  double dx, dy;
  Cascade2DAxis ax_x, ax_y;
  Cascade2D(int nx, int ny, double dx_, double dy_, bool tent, bool sym = true,
            bool pnorm = false, double dscale = 1.0)
      : Nx(nx), Ny(ny), dx(dx_), dy(dy_),
        ax_x(nx, ny, dx_, dy_, tent, sym, pnorm, dscale),
        ax_y(ny, nx, dy_, dx_, tent, sym, pnorm, dscale) {}

  void solve(const vector<double>& sigma, const vector<double>& j_em,
             vector<double>& J_out, double& E_out) {
    int n = Nx * Ny;
    vector<double> grad(n, 0.0);
    E_out = 0.0;
    ax_x.apply(sigma, j_em, grad, E_out);
    vector<double> sig_t(n), j_t(n), grad_t(n, 0.0);
    for (int x = 0; x < Nx; x++)
      for (int y = 0; y < Ny; y++) {
        sig_t[y * Nx + x] = sigma[x * Ny + y];
        j_t[y * Nx + x] = j_em[x * Ny + y];
      }
    ax_y.apply(sig_t, j_t, grad_t, E_out);
    double invV = 1.0 / (dx * dy);
    J_out.resize(n);
    for (int x = 0; x < Nx; x++)
      for (int y = 0; y < Ny; y++)
        J_out[x * Ny + y] = (grad[x * Ny + y] + grad_t[y * Nx + x]) * invV;
  }
};

// Exact 2D brute-force DDA ray integration.
// sub = 1 -> cell center; sub = 3 -> 3x3 Gauss/midpoint cell average.
static vector<double> brute_force_2d(int Nx, int Ny, double dx, double dy,
                                     const vector<double>& sigma, const vector<double>& j_em,
                                     int n_angles, int sub = 1) {
  vector<double> J(Nx * Ny, 0.0);
  vector<double> cs(n_angles), sn(n_angles);
  for (int a = 0; a < n_angles; a++) {
    double th = (2.0 * M_PI * (a + 0.5)) / n_angles;
    cs[a] = cos(th); sn[a] = sin(th);
  }
  parallel_for(Nx * Ny, [&](int idx) {
    int cx = idx / Ny, cy = idx % Ny;
    double sum = 0.0;
    for (int sx_i = 0; sx_i < sub; sx_i++) {
      for (int sy_i = 0; sy_i < sub; sy_i++) {
        double fx = (sx_i + 0.5) / sub;
        double fy = (sy_i + 0.5) / sub;
        for (int a = 0; a < n_angles; a++) {
          double rx = cs[a], ry = sn[a];
          int ix = cx, iy = cy;
          int sx = rx >= 0 ? 1 : -1, sy = ry >= 0 ? 1 : -1;
          double dtx = dx / max(1e-30, fabs(rx));
          double dty = dy / max(1e-30, fabs(ry));
          double tx = (sx > 0 ? (1.0 - fx) : fx) * dtx;
          double ty = (sy > 0 ? (1.0 - fy) : fy) * dty;
          double t = 0.0, T = 1.0, L = 0.0;
          for (;;) {
            double tn = min(tx, ty);
            double ds = tn - t;
            double sig = sigma[ix * Ny + iy], em = j_em[ix * Ny + iy];
            double tau = sig * ds;
            L += T * em * ds * phi_tau(tau);
            T *= exp(-tau);
            if (T < 1e-12) break;
            t = tn;
            if (tx < ty) { ix += sx; if ((unsigned)ix >= (unsigned)Nx) break; tx += dtx; }
            else { iy += sy; if ((unsigned)iy >= (unsigned)Ny) break; ty += dty; }
          }
          sum += L;
        }
      }
    }
    J[idx] = sum / (n_angles * sub * sub);
  }, 4);
  return J;
}

static void report_err(const string& label, const vector<double>& est, const vector<double>& ref,
                       int lane_idx) {
  int n = (int)ref.size();
  double num = 0, den = 0, sum_e = 0, sum_r = 0;
  vector<double> rels;
  rels.reserve(n);
  for (int i = 0; i < n; i++) {
    double d = est[i] - ref[i];
    num += d * d; den += ref[i] * ref[i];
    sum_e += est[i]; sum_r += ref[i];
    if (ref[i] > 1e-12) rels.push_back(fabs(d) / ref[i]);
  }
  sort(rels.begin(), rels.end());
  double l2 = 100.0 * sqrt(num / den);
  double bias = 100.0 * (sum_e / sum_r - 1.0);
  double p50 = 100.0 * rels[rels.size() / 2];
  double p99 = 100.0 * rels[(size_t)(0.99 * rels.size())];
  double lane_rel = 100.0 * (est[lane_idx] / ref[lane_idx] - 1.0);
  printf("%-30s L2=%6.2f%%  p50=%5.2f%%  p99=%6.2f%%  bias=%+6.2f%%  lane=%+6.2f%%\n",
         label.c_str(), l2, p50, p99, bias, lane_rel);
}

int main(int argc, char** argv) {
  if (argc < 3) return 1;
  string sdir = argv[1], odir = argv[2];
  vector<Cell> grid(256 * 256 * 64);
  {
    ifstream f(sdir + "/tmp/grid256", ios::binary);
    if (!f.read((char*)grid.data(), grid.size() * sizeof(Cell))) abort();
  }
  double K[3], A[3], G[3];
  { ifstream f(sdir + "/tmp/opt"); for (int c = 0; c < 3; c++) f >> K[c] >> A[c] >> G[c]; }
  double kG = K[1];

  const int N = 256;
  const double dx = 8.0 / N;
  vector<double> sig(N * N), jem(N * N);
  for (int x = 0; x < N; x++) for (int y = 0; y < N; y++) {
    const Cell& c = grid[(x * 256 + y) * 64 + 32];
    sig[x * N + y] = c.s * kG;
    jem[x * N + y] = c.g;
  }
  int lane_x = (int)floor((1.388022806 + 4.0) / dx);
  int lane_y = (int)floor((-0.182736669 + 4.0) / dx);
  int lane_idx = lane_x * N + lane_y;

  // 1. Uniform thick medium check (64x64): raw vs polyline-normalized
  {
    const int Nu = 64; double du = 8.0 / Nu;
    vector<double> su(Nu * Nu, 20.0), ju(Nu * Nu, 4.0);
    for (bool pnorm : {false, true}) {
      for (bool tent : {false, true}) {
        Cascade2D c(Nu, Nu, du, du, tent, true, pnorm, 1.0);
        vector<double> J; double E = 0;
        c.solve(su, ju, J, E);
        double center = J[(Nu / 2) * Nu + (Nu / 2)];
        printf("Uniform thick (pnorm=%d, tent=%d): ratio = %.12f\n", (int)pnorm, (int)tent, center / 0.2);
      }
    }
  }

  // 2. Transpose symmetry (256x256)
  mt19937_64 rng(20261221);
  uniform_real_distribution<double> uni(0.0, 1.0);
  for (bool tent : {false, true}) {
    Cascade2D c(N, N, dx, dx, tent, true, true, 1.0);
    vector<double> u(N * N), v(N * N), Gu, Gv;
    for (int i = 0; i < N * N; i++) { u[i] = uni(rng); v[i] = uni(rng); }
    double Eu = 0, Ev = 0;
    c.solve(sig, u, Gu, Eu);
    c.solve(sig, v, Gv, Ev);
    double uv = 0, vu = 0, uu = 0;
    for (int i = 0; i < N * N; i++) {
      uv += u[i] * Gv[i] * dx * dx;
      vu += Gu[i] * v[i] * dx * dx;
      uu += u[i] * Gu[i] * dx * dx;
    }
    printf("256x256 Symmetry (pnorm=1, tent=%d): sym=%.3e  energy=%.3e\n",
           (int)tent, fabs(uv - vu) / max(fabs(uv), fabs(vu)),
           fabs(uu - 2.0 * Eu) / max(fabs(uu), fabs(2.0 * Eu)));
  }

  // 3. Point-source spoke test: measure CV and peak-to-peak of RATIO J_cascade / J_ref on ring
  {
    const int Ns = 128; double ds = 8.0 / Ns;
    vector<double> ss(Ns * Ns, 0.5), js(Ns * Ns, 0.0);
    js[(Ns / 2) * Ns + (Ns / 2)] = 1.0;
    auto J_ref = brute_force_2d(Ns, Ns, ds, ds, ss, js, 512, 2);
    for (bool tent : {false, true}) {
      Cascade2D c(Ns, Ns, ds, ds, tent, true, true, 1.0);
      vector<double> J; double E = 0;
      c.solve(ss, js, J, E);
      for (int r : {24, 48}) {
        vector<double> ratios;
        for (int x = 0; x < Ns; x++) for (int y = 0; y < Ns; y++) {
          double d = hypot(x - Ns / 2, y - Ns / 2);
          if (fabs(d - r) < 0.75) ratios.push_back(J[x * Ns + y] / J_ref[x * Ns + y]);
        }
        double m = 0, v = 0, mn = 1e30, mx = -1e30;
        for (double x : ratios) { m += x; mn = min(mn, x); mx = max(mx, x); }
        m /= ratios.size();
        for (double x : ratios) v += (x - m) * (x - m);
        printf("Spoke ratio J/Jref r=%2d (tent=%d): mean=%.4f  CV=%.2f%%  peak-to-peak=%.2f%%\n",
               r, (int)tent, m, 100 * sqrt(v / ratios.size()) / m, 100 * (mx - mn) / m);
      }
    }
  }

  // 4. 256x256 Midplane Disc Slice: Cell-Center vs Cell-Averaged (2x2) brute-force
  vector<double> J_center(N * N);
  {
    ifstream f(sdir + "/exp1_bf256.bin", ios::binary);
    f.read((char*)J_center.data(), N * N * sizeof(double));
  }
  auto J_cellavg = brute_force_2d(N, N, dx, dx, sig, jem, 128, 3);
  printf("Cell-avg (3x3) vs Cell-center at lane: %+.2f%%\n",
         100.0 * (J_cellavg[lane_idx] / J_center[lane_idx] - 1.0));

  struct Cfg { string name; bool tent; bool pnorm; };
  vector<Cfg> cfgs = {
    {"Plain (raw weight)",      false, false},
    {"Tent  (raw weight)",      true,  false},
    {"Plain (poly-len norm)",   false, true},
    {"Tent  (poly-len norm)",   true,  true},
  };
  printf("\n--- vs Cell-Averaged 2D DDA (matched observable) ---\n");
  for (const auto& cfg : cfgs) {
    Cascade2D c(N, N, dx, dx, cfg.tent, true, cfg.pnorm, 1.0);
    vector<double> J; double E = 0;
    c.solve(sig, jem, J, E);
    report_err(cfg.name, J, J_cellavg, lane_idx);
  }
  printf("\n--- vs Cell-Center 2D DDA ---\n");
  for (const auto& cfg : cfgs) {
    Cascade2D c(N, N, dx, dx, cfg.tent, true, cfg.pnorm, 1.0);
    vector<double> J; double E = 0;
    c.solve(sig, jem, J, E);
    report_err(cfg.name, J, J_center, lane_idx);
  }

  // 5. Anisotropic 256x64 XZ slice with polyline-length normalization
  {
    const int Nx = 256, Nz = 64;
    const double dz = 0.5 / Nz;
    vector<double> sig_xz(Nx * Nz), jem_xz(Nx * Nz);
    for (int x = 0; x < Nx; x++) for (int z = 0; z < Nz; z++) {
      const Cell& c = grid[(x * 256 + lane_y) * 64 + z];
      sig_xz[x * Nz + z] = c.s * kG;
      jem_xz[x * Nz + z] = c.g;
    }
    auto J_xz_avg = brute_force_2d(Nx, Nz, dx, dz, sig_xz, jem_xz, 128, 3);
    int xz_lane = lane_x * Nz + 32;
    printf("\n--- Anisotropic 256x64 XZ slice vs Cell-Averaged 2D DDA ---\n");
    for (bool pnorm : {false, true}) {
      for (bool tent : {false, true}) {
        Cascade2D c(Nx, Nz, dx, dz, tent, true, pnorm, 1.0);
        vector<double> J; double E = 0;
        c.solve(sig_xz, jem_xz, J, E);
        char buf[64];
        snprintf(buf, sizeof(buf), "XZ pnorm=%d tent=%d", (int)pnorm, (int)tent);
        report_err(buf, J, J_xz_avg, xz_lane);
      }
    }
  }
  return 0;
}
