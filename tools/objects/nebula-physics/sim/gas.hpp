// Small gas code: finite volumes, piecewise linear reconstruction, half-step predictor (MUSCL-Hancock), HLLC fluxes with
// HLL inside strong shocks, one direction at a time in alternating order. 1, 2 or 3 dimensions; the first may be a radius
// (area ~ x^alpha: 0 flat, 1 cylinder, 2 sphere). Written from the standard textbook formulas. Single precision.
#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <string>
#include <vector>
#include <omp.h>
enum { RHO, MX, MY, MZ, EN, TR, NV };   // TR: density of a marker carried with the gas (wind gas, or ionised gas)
enum Edge { OPEN, MIRROR, LOOP };
constexpr int LANES = 16, G = 2;
struct Gas {
  int n[3]; float dx, x0 = 0, gamma = 5 / 3.f, floorP = 1e-20f, floorRho = 1e-8f; int alpha = 0;
  Edge lo[3] = {OPEN, OPEN, OPEN}, hi[3] = {OPEN, OPEN, OPEN};
  std::vector<float> q[NV]; std::vector<uint8_t> shock; double t = 0; long step = 0;
  Gas(int a, int b, int c, float dx) : n{a, b, c}, dx(dx) { for (auto& v : q) v.assign(size(), 0.f); shock.assign(size(), 0); }
  size_t size() const { return size_t(n[0]) * n[1] * n[2]; }
  size_t at(int i, int j, int k) const { return i + size_t(n[0]) * (j + size_t(n[1]) * k); }
  float pos(int i) const { return x0 + (i + .5f) * dx; }
  float pressure(size_t o) const { return std::max(floorP, (gamma - 1) * (q[EN][o] - .5f * (q[MX][o] * q[MX][o] + q[MY][o] * q[MY][o] + q[MZ][o] * q[MZ][o]) / q[RHO][o])); }
  void set(size_t o, float r, float u, float v, float w, float p, float tr) { q[RHO][o] = r; q[MX][o] = r * u; q[MY][o] = r * v; q[MZ][o] = r * w; q[EN][o] = p / (gamma - 1) + .5f * r * (u * u + v * v + w * w); q[TR][o] = tr; }
  void setPressure(size_t o, float p) { q[EN][o] = p / (gamma - 1) + .5f * (q[MX][o] * q[MX][o] + q[MY][o] * q[MY][o] + q[MZ][o] * q[MZ][o]) / q[RHO][o]; }
  int dims() const { return n[2] > 1 ? 3 : n[1] > 1 ? 2 : 1; }
  float dtMax(float cfl) const {
    float m = 0; const int D = dims();
#pragma omp parallel for reduction(max : m)
    for (size_t o = 0; o < size(); o++) { float c = std::sqrt(gamma * pressure(o) / q[RHO][o]), r = 1 / q[RHO][o], s = std::fabs(q[MX][o]) * r; if (D > 1) s = std::max(s, std::fabs(q[MY][o]) * r); if (D > 2) s = std::max(s, std::fabs(q[MZ][o]) * r); m = std::max(m, s + c); }
    return cfl * dx / m;
  }
  // Cells beside a strong pressure jump: HLL there in every direction keeps grid-aligned shocks from tearing.
  void findShocks() {
    const int D = dims(); static std::vector<float> P; P.resize(size());
#pragma omp parallel for
    for (size_t o = 0; o < size(); o++) P[o] = pressure(o);
#pragma omp parallel for collapse(2)
    for (int k = 0; k < n[2]; k++) for (int j = 0; j < n[1]; j++) for (int i = 0; i < n[0]; i++) {
      size_t o = at(i, j, k); float lo = P[o], hi = P[o];
      auto see = [&](int a, int b, int c) { if (a < 0 || b < 0 || c < 0 || a >= n[0] || b >= n[1] || c >= n[2]) return; float p = P[at(a, b, c)]; lo = std::min(lo, p); hi = std::max(hi, p); };
      see(i - 1, j, k); see(i + 1, j, k); if (D > 1) { see(i, j - 1, k); see(i, j + 1, k); } if (D > 2) { see(i, j, k - 1); see(i, j, k + 1); }
      shock[o] = hi > 3 * lo;
    }
  }
  template <int DIR> void sweep(float dt) {
    const int N = n[DIR], A = DIR == 0 ? 1 : 0, B = DIR == 2 ? 1 : 2, na = n[A], nb = n[B]; const size_t str[3] = {1, size_t(n[0]), size_t(n[0]) * n[1]};
    const size_t s = str[DIR], sa = str[A], sb = str[B]; const float g = gamma, lam = dt / dx; const int un = MX + DIR, ut = MX + (DIR + 1) % 3, uu = MX + (DIR + 2) % 3;
    const int geo = DIR == 0 ? alpha : 0;
#pragma omp parallel
    {
      typedef float Line[LANES]; std::vector<float> mem(size_t(N + 2 * G) * LANES * (NV * 4 + 1) + 64); float* m0 = mem.data(); size_t L = size_t(N + 2 * G);
      auto arr = [&](int k) { return reinterpret_cast<Line*>(m0 + size_t(k) * L * LANES); };
      Line *W[NV], *Lf[NV], *Rt[NV], *F[NV]; for (int v = 0; v < NV; v++) { W[v] = arr(v); Lf[v] = arr(NV + v); Rt[v] = arr(2 * NV + v); F[v] = arr(3 * NV + v); } Line* S = arr(4 * NV);
#pragma omp for collapse(2) schedule(static)
      for (int b = 0; b < nb; b++) for (int a0 = 0; a0 < na; a0 += LANES) {
        const int w = std::min(LANES, na - a0);
        for (int i = 0; i < N; i++) { const size_t o0 = b * sb + a0 * sa + i * s;
          for (int l = 0; l < LANES; l++) { const size_t o = o0 + std::min(l, w - 1) * sa; const float r = std::max(q[RHO][o], floorRho), ir = 1 / r, u = q[un][o] * ir, v = q[ut][o] * ir, z = q[uu][o] * ir;
            W[0][i + G][l] = r; W[1][i + G][l] = u; W[2][i + G][l] = v; W[3][i + G][l] = z; W[4][i + G][l] = std::max(floorP, (g - 1) * (q[EN][o] - .5f * r * (u * u + v * v + z * z))); W[5][i + G][l] = q[TR][o] * ir; S[i + G][l] = shock[o]; } }
        for (int e = 0; e < G; e++) for (int v = 0; v < NV; v++) for (int l = 0; l < LANES; l++) {
          int sl = lo[DIR] == OPEN ? G : lo[DIR] == MIRROR ? G + e : N + G - 1 - e, sh = hi[DIR] == OPEN ? N + G - 1 : hi[DIR] == MIRROR ? N + G - 1 - e : G + e;
          float f1 = lo[DIR] == MIRROR && v == 1 ? -1 : 1, f2 = hi[DIR] == MIRROR && v == 1 ? -1 : 1;
          W[v][G - 1 - e][l] = f1 * W[v][sl][l]; W[v][N + G + e][l] = f2 * W[v][sh][l]; S[G - 1 - e][l] = S[G][l]; S[N + G + e][l] = S[N + G - 1][l]; }
        for (int i = 1; i < N + 2 * G - 1; i++) {
          const float x = geo ? x0 + (i - G + .5f) * dx : 1, gm = geo / std::max(std::fabs(x), .5f * dx) * (x < 0 ? -1 : 1);
#pragma omp simd
          for (int l = 0; l < LANES; l++) {
            float d[NV], c[NV]; for (int v = 0; v < NV; v++) { c[v] = W[v][i][l]; float a = c[v] - W[v][i - 1][l], b = W[v][i + 1][l] - c[v], m = .5f * (a + b), lim = std::min(std::min(1.5f * std::fabs(a), 1.5f * std::fabs(b)), std::fabs(m)); d[v] = a * b > 0 ? (m > 0 ? lim : -lim) : 0.f; }
            const float r = c[0], u = c[1], p = c[4], h = .5f * lam, src = .5f * dt * gm * u;
            float e[NV]; e[0] = r - h * (u * d[0] + r * d[1]) - src * r; e[1] = u - h * (u * d[1] + d[4] / r); e[2] = c[2] - h * u * d[2]; e[3] = c[3] - h * u * d[3]; e[4] = p - h * (u * d[4] + g * p * d[1]) - src * g * p; e[5] = c[5] - h * u * d[5];
            e[0] = std::max(e[0], .2f * r); e[4] = std::max(e[4], .1f * p);
            for (int v = 0; v < NV; v++) { Lf[v][i][l] = e[v] - .5f * d[v]; Rt[v][i][l] = e[v] + .5f * d[v]; }
          }
        }
        for (int i = G; i <= N + G; i++) {   // face between i-1 and i
#pragma omp simd
          for (int l = 0; l < LANES; l++) {
            const float rL = Rt[0][i - 1][l], uL = Rt[1][i - 1][l], pL = Rt[4][i - 1][l], rR = Lf[0][i][l], uR = Lf[1][i][l], pR = Lf[4][i][l];
            const float vL = Rt[2][i - 1][l], wL = Rt[3][i - 1][l], vR = Lf[2][i][l], wR = Lf[3][i][l], sL0 = Rt[5][i - 1][l], sR0 = Lf[5][i][l];
            const float cL = std::sqrt(g * pL / rL), cR = std::sqrt(g * pR / rR), SL = std::min(uL - cL, uR - cR), SR = std::max(uL + cL, uR + cR);
            const float EL = pL / (g - 1) + .5f * rL * (uL * uL + vL * vL + wL * wL), ER = pR / (g - 1) + .5f * rR * (uR * uR + vR * vR + wR * wR);
            const float dL = rL * (SL - uL), dR = rR * (SR - uR), SM = (pR - pL + dL * uL - dR * uR) / (dL - dR), pS = pL + dL * (SM - uL);
            // HLLC
            const bool left = SM > 0; const float rK = left ? rL : rR, uK = left ? uL : uR, pK = left ? pL : pR, vK = left ? vL : vR, wK = left ? wL : wR, EK = left ? EL : ER, tK = left ? sL0 : sR0, SK = left ? SL : SR, dK = left ? dL : dR;
            const float rs = dK / (SK - SM), Es = ((SK - uK) * EK - pK * uK + pS * SM) / (SK - SM); const bool star = left ? SL < 0 : SR > 0;
            const float fr = star ? rs * SM : rK * uK, fp = star ? rs * SM * SM + pS : rK * uK * uK + pK, fe = star ? SM * (Es + pS) : uK * (EK + pK);
            // HLL
            const float a = std::min(SL, 0.f), z = std::max(SR, 0.f), id = 1 / (z - a);
            auto hll = [&](float UL, float FL, float UR, float FR) { return (z * FL - a * FR + a * z * (UR - UL)) * id; };
            const float hr = hll(rL, rL * uL, rR, rR * uR); const bool strong = S[i - 1][l] + S[i][l] > .5f || !(pS > 0.f && rs > 0.f);
            const float f0 = strong ? hr : fr; F[0][i][l] = f0;
            F[1][i][l] = strong ? hll(rL * uL, rL * uL * uL + pL, rR * uR, rR * uR * uR + pR) : fp;
            F[2][i][l] = strong ? hll(rL * vL, rL * uL * vL, rR * vR, rR * uR * vR) : fr * vK; F[3][i][l] = strong ? hll(rL * wL, rL * uL * wL, rR * wR, rR * uR * wR) : fr * wK;
            F[4][i][l] = strong ? hll(EL, uL * (EL + pL), ER, uR * (ER + pR)) : fe; F[5][i][l] = f0 * (f0 > 0 ? sL0 : sR0);
          }
        }
        for (int i = 0; i < N; i++) { const size_t o0 = b * sb + a0 * sa + i * s; float k0 = lam, k1 = lam, press = 0;
          if (geo) { double a = x0 + i * dx, b = a + dx, Aa = std::pow(std::fabs(a), geo), Ab = std::pow(b, geo), V = (std::pow(b, geo + 1) - std::pow(std::fabs(a), geo + 1)) / (geo + 1); k0 = dt * Aa / V; k1 = dt * Ab / V; press = k1 - k0; }
          for (int l = 0; l < w; l++) { const size_t o = o0 + l * sa; auto up = [&](int Q, int v) { q[Q][o] -= k1 * F[v][i + G + 1][l] - k0 * F[v][i + G][l]; };
            const float pc = W[4][i + G][l]; up(RHO, 0); up(un, 1); up(ut, 2); up(uu, 3); up(EN, 4); up(TR, 5); if (geo) q[un][o] += press * pc;
            if (q[RHO][o] < floorRho) q[RHO][o] = floorRho;
            const float kin = .5f * (q[MX][o] * q[MX][o] + q[MY][o] * q[MY][o] + q[MZ][o] * q[MZ][o]) / q[RHO][o]; q[EN][o] = std::max(q[EN][o], kin + floorP / (g - 1)); } }
      }
    }
  }
  void advance(float dt) {
    findShocks(); const int D = dims(); const int o = step % 2;
    for (int k = 0; k < D; k++) { int d = o ? D - 1 - k : k; if (d == 0) sweep<0>(dt); else if (d == 1) sweep<1>(dt); else sweep<2>(dt); }
    t += dt; step++;
  }
  void pull(int dir, float g, float dt) {   // steady acceleration
#pragma omp parallel for
    for (size_t o = 0; o < size(); o++) { float m = q[MX + dir][o], m2 = m + dt * g * q[RHO][o]; q[EN][o] += .5f * (m2 * m2 - m * m) / q[RHO][o]; q[MX + dir][o] = m2; }
  }
  void save(const std::string& f, std::vector<int> what = {RHO, MX, MY, MZ, EN, TR}) const { FILE* o = fopen(f.c_str(), "wb"); int h[8] = {n[0], n[1], n[2], int(what.size())}; float g[4] = {dx, float(t), x0, gamma}; std::memcpy(h + 4, g, 16); fwrite(h, 4, 8, o); for (int v : what) fwrite(q[v].data(), 4, size(), o); fclose(o); }
};
// Smooth cooling of gas at cosmic abundances, erg cm^3/s, joined power laws through the usual curve (peak near 1e5.4 K) [PRIOR].
inline double coolingRate(double T) {
  static const double lt[] = {4.0, 4.2, 4.5, 5.0, 5.4, 5.8, 6.2, 6.6, 7.0, 7.4, 8.5}, ll[] = {-24.0, -22.0, -21.75, -21.15, -21.05, -21.55, -22.0, -22.25, -22.6, -22.6, -22.05};
  double x = std::log10(T); if (x <= lt[0]) return 0; int i = 0; while (i < 9 && x > lt[i + 1]) i++; return std::pow(10., ll[i] + (ll[i + 1] - ll[i]) * (x - lt[i]) / (lt[i + 1] - lt[i]));
}
