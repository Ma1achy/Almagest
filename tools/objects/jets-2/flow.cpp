// Gas flow with a magnetic field on a uniform 3D grid: our own code, compiled and called by flow.py.
// Ideal MHD, second order (slopes limited, half step in primitive variables, HLLD fluxes after Miyoshi & Kusano 2005,
// divergence carried away and damped as in Dedner et al. 2002), one direction at a time. Quiet blocks are skipped.
// Primitive variables are stored: rho, u, v, w, p, Bx, By, Bz, psi, then NS passive scalars. Field in units with p_mag = B^2/2.
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <functional>
#include <thread>
#include <vector>
typedef int64_t I;
static const int W = 16, NM = 9, BL = 16;  // lanes, flow variables, block side
static inline float mx(float a, float b) { return a > b ? a : b; }
static inline float mn(float a, float b) { return a < b ? a : b; }

struct Grid { I nx, ny, nz; int ns; float *q; float gam, rhomin, pmin, vmax; int threads; int bc[6]; const float *pl[6]; uint8_t *act; const uint8_t *shk; };

static void run(int nt, I n, const std::function<void(I)> &f) {
  std::atomic<I> c(0); auto g = [&] { for (I i; (i = c++) < n;) f(i); };
  std::vector<std::thread> t; for (int k = 1; k < nt; k++) t.emplace_back(g); g(); for (auto &x : t) x.join();
}

typedef float L[W];
struct Cons { L d, mu, mv, mw, e, bv, bw; };

// HLLD flux at one row of faces. l, r: rho u v w p Bx By Bz psi. F the same order in conserved form.
static void hlld(const L *__restrict l, const L *__restrict r, L *__restrict F, float gam, float ch, const L &hll, L &star) {
  const float ig = 1.f / (gam - 1);
#pragma omp simd
  for (int i = 0; i < W; i++) {
    float bl = l[5][i], br = r[5][i], pl = l[8][i], pr = r[8][i];
    float bx = .5f * (bl + br) - .5f / ch * (pr - pl), ps = .5f * (pl + pr) - .5f * ch * (br - bl); float bx2 = bx * bx;
    float rl = l[0][i], ul = l[1][i], vl = l[2][i], wl = l[3][i], pgl = l[4][i], byl = l[6][i], bzl = l[7][i];
    float rr = r[0][i], ur = r[1][i], vr = r[2][i], wr = r[3][i], pgr = r[4][i], byr = r[6][i], bzr = r[7][i];
    float b2l = bx2 + byl * byl + bzl * bzl, b2r = bx2 + byr * byr + bzr * bzr, ptl = pgl + .5f * b2l, ptr = pgr + .5f * b2r;
    float gl = gam * pgl, gr = gam * pgr;
    float dl = gl + b2l, dr = gr + b2r;
    float cfl = std::sqrt(.5f * (dl + std::sqrt(mx(dl * dl - 4 * gl * bx2, 0.f))) / rl), cfr = std::sqrt(.5f * (dr + std::sqrt(mx(dr * dr - 4 * gr * bx2, 0.f))) / rr);
    float cm = mx(cfl, cfr), sl = mn(ul, ur) - cm, sr = mx(ul, ur) + cm;
    float el = pgl * ig + .5f * (rl * (ul * ul + vl * vl + wl * wl) + b2l), er = pgr * ig + .5f * (rr * (ur * ur + vr * vr + wr * wr) + b2r);
    float al = rl * (sl - ul), ar = rr * (sr - ur), sm = (ar * ur - al * ul - ptr + ptl) / (ar - al);
    float pt = (ar * ptl - al * ptr + al * ar * (ur - ul)) / (ar - al); pt = mx(pt, 0.f);
    // outer star states
    float rsl = al / (sl - sm), rsr = ar / (sr - sm);
    float nl = al * (sl - sm) - bx2, nr = ar * (sr - sm) - bx2;
    const bool gl_ = std::fabs(nl) > 1e-4f * (al * (sl - sm) + bx2 + 1e-30f), gr_ = std::fabs(nr) > 1e-4f * (ar * (sr - sm) + bx2 + 1e-30f);
    float il = gl_ ? 1 / nl : 0.f, ir = gr_ ? 1 / nr : 0.f;
    float kl = bx * (sm - ul) * il, kr = bx * (sm - ur) * ir;
    float vsl = vl - byl * kl, wsl = wl - bzl * kl, vsr = vr - byr * kr, wsr = wr - bzr * kr;
    float ml = gl_ ? (al * (sl - ul) - bx2) * il : 1.f, mr = gr_ ? (ar * (sr - ur) - bx2) * ir : 1.f;
    float bysl = byl * ml, bzsl = bzl * ml, bysr = byr * mr, bzsr = bzr * mr;
    float vbl = ul * bx + vl * byl + wl * bzl, vbr = ur * bx + vr * byr + wr * bzr;
    float vbsl = sm * bx + vsl * bysl + wsl * bzsl, vbsr = sm * bx + vsr * bysr + wsr * bzsr;
    float esl = ((sl - ul) * el - ptl * ul + pt * sm + bx * (vbl - vbsl)) / (sl - sm), esr = ((sr - ur) * er - ptr * ur + pt * sm + bx * (vbr - vbsr)) / (sr - sm);
    // inner states
    float ql = std::sqrt(rsl), qr = std::sqrt(rsr), sg = bx > 0 ? 1.f : -1.f, iq = 1 / (ql + qr), ab = std::fabs(bx);
    float sll = sm - ab / ql, srr = sm + ab / qr;
    float vss = (ql * vsl + qr * vsr + (bysr - bysl) * sg) * iq, wss = (ql * wsl + qr * wsr + (bzsr - bzsl) * sg) * iq;
    float bys = (ql * bysr + qr * bysl + ql * qr * (vsr - vsl) * sg) * iq, bzs = (ql * bzsr + qr * bzsl + ql * qr * (wsr - wsl) * sg) * iq;
    float vbs = sm * bx + vss * bys + wss * bzs;
    float essl = esl - ql * (vbsl - vbs) * sg, essr = esr + qr * (vbsr - vbs) * sg;
    // choose side
    bool left = sm >= 0;
    float R = left ? rl : rr, U = left ? ul : ur, V = left ? vl : vr, Z = left ? wl : wr, B = left ? byl : byr, C = left ? bzl : bzr, E = left ? el : er, P = left ? ptl : ptr, VB = left ? vbl : vbr;
    float RS = left ? rsl : rsr, VS = left ? vsl : vsr, ZS = left ? wsl : wsr, BS = left ? bysl : bysr, CS = left ? bzsl : bzsr, ES = left ? esl : esr, S = left ? sl : sr;
    float ESS = left ? essl : essr, SS = left ? sll : srr;
    float s1 = left ? mn(S, 0.f) : mx(S, 0.f), s2 = left ? mn(SS, 0.f) : mx(SS, 0.f); // a wave moving away from the face adds nothing
    // F = F(U) + S (U* - U) + SS (U** - U*)
    float dd = s1 * (RS - R), fm = R * U;
    F[0][i] = fm + dd;
    F[1][i] = fm * U + P - bx2 + s1 * (RS * sm - R * U);
    F[2][i] = fm * V - bx * B + s1 * (RS * VS - R * V) + s2 * RS * (vss - VS);
    F[3][i] = fm * Z - bx * C + s1 * (RS * ZS - R * Z) + s2 * RS * (wss - ZS);
    F[4][i] = (E + P) * U - bx * VB + s1 * (ES - E) + s2 * (ESS - ES);
    F[5][i] = ps;
    F[6][i] = B * U - bx * V + s1 * (BS - B) + s2 * (bys - BS);
    F[7][i] = C * U - bx * Z + s1 * (CS - C) + s2 * (bzs - CS);
    F[8][i] = ch * ch * bx;
    { // next to strong shocks: the plain two-wave flux, which cannot grow the odd-even ripple that HLLD allows along a shock
      const float a = mn(sl, 0.f), b = mx(sr, 0.f), iq2 = 1 / (b - a), h = hll[i], g = 1 - h; auto X = [&](float fl, float fr, float dU) { return (b * fl - a * fr + a * b * dU) * iq2; };
      F[0][i] = g * F[0][i] + h * X(rl * ul, rr * ur, rr - rl); F[1][i] = g * F[1][i] + h * X(rl * ul * ul + ptl - bx2, rr * ur * ur + ptr - bx2, rr * ur - rl * ul);
      F[2][i] = g * F[2][i] + h * X(rl * ul * vl - bx * byl, rr * ur * vr - bx * byr, rr * vr - rl * vl); F[3][i] = g * F[3][i] + h * X(rl * ul * wl - bx * bzl, rr * ur * wr - bx * bzr, rr * wr - rl * wl);
      F[4][i] = g * F[4][i] + h * X((el + ptl) * ul - bx * vbl, (er + ptr) * ur - bx * vbr, er - el); F[6][i] = g * F[6][i] + h * X(byl * ul - bx * vl, byr * ur - bx * vr, byr - byl); F[7][i] = g * F[7][i] + h * X(bzl * ul - bx * wl, bzr * ur - bx * wr, bzr - bzl); }
    star[i] = F[0][i];
  }
}

static void sweep(Grid &G, int dir, float dt, float dx, float ch) {
  const I n[3] = {G.nx, G.ny, G.nz}, st[3] = {1, G.nx, G.nx * G.ny}, N = G.nx * G.ny * G.nz; const int nv = NM + G.ns;
  const int a = dir, b = dir == 0 ? 1 : 0, c = dir == 2 ? 1 : 2; // a along, b the lanes, c the other
  // order in which vector components are read so that component 1 is along the sweep
  int mp[NM] = {0, 1, 2, 3, 4, 5, 6, 7, 8}; if (dir == 1) { mp[1] = 2; mp[2] = 1; mp[5] = 6; mp[6] = 5; } if (dir == 2) { mp[1] = 3; mp[3] = 1; mp[5] = 7; mp[7] = 5; }
  const I nb = (n[b] + W - 1) / W, bx = (G.nx + BL - 1) / BL, by = (G.ny + BL - 1) / BL; const float k = dt / dx, gam = G.gam, ig = 1 / (gam - 1);
  const I bst[3] = {1, bx, bx * by};
  run(G.threads, nb * n[c], [&](I job) {
    const I ib = (job % nb) * W, ic = job / nb, n0 = n[a]; const int lanes = (int)std::min<I>(W, n[b] - ib);
    I lo = n0, hi = 0;
    if (G.act) { const I o = (ib / BL) * bst[b] + (ic / BL) * bst[c]; for (I s = 0; s * BL < n0; s++) if (G.act[o + s * bst[a]]) { lo = std::min(lo, s * BL); hi = std::min(n0, (s + 1) * BL); } if (lo >= hi) return; }
    else { lo = 0; hi = n0; }
    const I m = hi - lo; static thread_local std::vector<float> mem; mem.resize((size_t)(nv * W) * (m + 6) * 4 + 64);
    float *base = mem.data(); const I sz = nv * W; 
    auto Q = [&](I s) { return (L *)(base + (s + 2) * sz); }; float *b2 = base + (m + 4) * sz, *b3 = b2 + (m + 4) * sz, *b4 = b3 + (m + 4) * sz;
    auto QL = [&](I s) { return (L *)(b2 + (s + 1) * sz); }; auto QR = [&](I s) { return (L *)(b3 + (s + 1) * sz); }; auto FL = [&](I s) { return (L *)(b4 + s * sz); };
    static thread_local std::vector<uint8_t> hm; hm.assign((m + 4) * W, 0); uint8_t *H = hm.data(); if (G.shk) for (I s = -1; s <= m; s++) { const I g = std::min(std::max<I>(lo + s, 0), n0 - 1), o = g * st[a] + ib * st[b] + ic * st[c]; for (int i = 0; i < lanes; i++) H[(s + 1) * W + i] = G.shk[o + i * st[b]]; }
    for (I s = -2; s < m + 2; s++) {
      I g = lo + s; int face = -1; if (g < 0) { face = 2 * a; } else if (g >= n0) { face = 2 * a + 1; }
      L *q = Q(s);
      if (face >= 0 && G.bc[face] == 1) { // fixed plane, stored [nv][c][b]
        const float *P = G.pl[face]; for (int v = 0; v < nv; v++) { int sv = v < NM ? mp[v] : v; const float *p = P + sv * n[b] * n[c] + ic * n[b] + ib; for (int i = 0; i < W; i++) q[v][i] = p[std::min(i, lanes - 1)]; }
        continue; }
      I gg = g; float sg = 1; if (face >= 0) { if (G.bc[face] == 2) { gg = g < 0 ? -1 - g : 2 * n0 - 1 - g; sg = -1; } else gg = g < 0 ? 0 : n0 - 1; }
      const I o = gg * st[a] + ib * st[b] + ic * st[c];
      for (int v = 0; v < nv; v++) { const float *p = G.q + (v < NM ? mp[v] : v) * N + o; const I sb = st[b]; if (lanes == W && sb == 1) std::memcpy(q[v], p, sizeof(L)); else if (lanes == W) for (int i = 0; i < W; i++) q[v][i] = p[i * sb]; else for (int i = 0; i < W; i++) q[v][i] = p[std::min(i, lanes - 1) * sb]; }
      if (sg < 0) for (int i = 0; i < W; i++) { q[1][i] = -q[1][i]; q[5][i] = -q[5][i]; }
      if (face >= 0 && G.bc[face] == 0) for (int i = 0; i < W; i++) q[1][i] = face & 1 ? mx(q[1][i], 0.f) : mn(q[1][i], 0.f); // nothing drawn in from outside
    }
    for (I s = -1; s <= m; s++) {
      const L *__restrict qm = Q(s - 1), *__restrict q0 = Q(s), *__restrict qp = Q(s + 1); L *__restrict wl = QL(s), *__restrict wr = QR(s); float d[NM + 8][W], th[W];
      for (int i = 0; i < W; i++) { float hi_ = mx(qp[4][i], qm[4][i]), lo_ = mn(qp[4][i], qm[4][i]); th[i] = hi_ > 3 * lo_ && qp[1][i] < qm[1][i] ? 1.f : 1.7f; } // sharper limiter away from strong shocks
      for (int v = 0; v < nv; v++) for (int i = 0; i < W; i++) { float x = q0[v][i] - qm[v][i], y = qp[v][i] - q0[v][i]; float z = .5f * (x + y), ax = th[i] * std::fabs(x), ay = th[i] * std::fabs(y), az = std::fabs(z); float t = mn(az, mn(ax, ay)); d[v][i] = x * y > 0 ? (z > 0 ? t : -t) : 0.f; }
      const float h = .5f * k;
#pragma omp simd
      for (int i = 0; i < W; i++) {
        float r = q0[0][i], u = q0[1][i], p = q0[4][i], B1 = q0[5][i], B2 = q0[6][i], B3 = q0[7][i], ir = 1 / r, du = d[1][i];
        float r1 = r - h * (u * d[0][i] + r * du), p1 = p - h * (u * d[4][i] + gam * p * du); r1 = mx(r1, .2f * r); p1 = mx(p1, .2f * p);
        float u1 = u - h * (u * du + (d[4][i] + B2 * d[6][i] + B3 * d[7][i]) * ir), v1 = q0[2][i] - h * (u * d[2][i] - B1 * d[6][i] * ir), w1 = q0[3][i] - h * (u * d[3][i] - B1 * d[7][i] * ir);
        float b21 = B2 - h * (u * d[6][i] + B2 * du - B1 * d[2][i]), b31 = B3 - h * (u * d[7][i] + B3 * du - B1 * d[3][i]);
        float dr = d[0][i], dp = d[4][i]; dr = mx(mn(dr, 1.6f * r1), -1.6f * r1); dp = mx(mn(dp, 1.6f * p1), -1.6f * p1);
        wl[0][i] = r1 - .5f * dr; wr[0][i] = r1 + .5f * dr; wl[1][i] = u1 - .5f * du; wr[1][i] = u1 + .5f * du; wl[2][i] = v1 - .5f * d[2][i]; wr[2][i] = v1 + .5f * d[2][i]; wl[3][i] = w1 - .5f * d[3][i]; wr[3][i] = w1 + .5f * d[3][i];
        wl[4][i] = p1 - .5f * dp; wr[4][i] = p1 + .5f * dp; { const float c1 = B1 - h * d[8][i], s1 = q0[8][i] - h * ch * ch * d[5][i]; wl[5][i] = c1 - .5f * d[5][i]; wr[5][i] = c1 + .5f * d[5][i]; wl[8][i] = s1 - .5f * d[8][i]; wr[8][i] = s1 + .5f * d[8][i]; } // the cleaning pair needs its half step too, or it grows
         wl[6][i] = b21 - .5f * d[6][i]; wr[6][i] = b21 + .5f * d[6][i]; wl[7][i] = b31 - .5f * d[7][i]; wr[7][i] = b31 + .5f * d[7][i];
      }
      for (int v = NM; v < nv; v++) for (int i = 0; i < W; i++) { float z = q0[v][i] - h * q0[1][i] * d[v][i]; wl[v][i] = z - .5f * d[v][i]; wr[v][i] = z + .5f * d[v][i]; }
    }
    for (I s = 0; s <= m; s++) { // face between cells s-1 and s
      const L *l = QR(s - 1), *r = QL(s); L *F = FL(s); L mf, sh; const uint8_t *ha = H + (s + 1) * W; for (int i = 0; i < W; i++) sh[i] = float(ha[i] | ha[i + W]); hlld(l, r, F, gam, ch, sh, mf);
      for (int v = NM; v < nv; v++) for (int i = 0; i < W; i++) F[v][i] = mf[i] * (mf[i] > 0 ? l[v][i] : r[v][i]);
    }
    for (I s = 0; s < m; s++) {
      const L *__restrict q = Q(s), *__restrict f0 = FL(s), *__restrict f1 = FL(s + 1); float o[NM + 8][W];
#pragma omp simd
      for (int i = 0; i < W; i++) {
        float r = q[0][i], u = q[1][i], v = q[2][i], w = q[3][i], B1 = q[5][i], B2 = q[6][i], B3 = q[7][i], e = q[4][i] * ig + .5f * (r * (u * u + v * v + w * w) + B1 * B1 + B2 * B2 + B3 * B3);
        float R = r - k * (f1[0][i] - f0[0][i]), U = r * u - k * (f1[1][i] - f0[1][i]), V = r * v - k * (f1[2][i] - f0[2][i]), Z = r * w - k * (f1[3][i] - f0[3][i]), E = e - k * (f1[4][i] - f0[4][i]);
        float C1 = B1 - k * (f1[5][i] - f0[5][i]), C2 = B2 - k * (f1[6][i] - f0[6][i]), C3 = B3 - k * (f1[7][i] - f0[7][i]);
        E += .5f * (C1 * C1 - B1 * B1); // the cleaning wave moves field, not heat
        float iR = 1 / mx(R, G.rhomin); U *= iR; V *= iR; Z *= iR; R = mx(R, G.rhomin); float vv = std::sqrt(U * U + V * V + Z * Z), cl = vv > G.vmax ? G.vmax / vv : 1.f; U *= cl; V *= cl; Z *= cl; vv *= cl;
        float P = (gam - 1) * (E - .5f * R * vv * vv - .5f * (C1 * C1 + C2 * C2 + C3 * C3)); P = mx(P, G.pmin * mx(R, 1e-6f));
        o[0][i] = R; o[1][i] = U; o[2][i] = V; o[3][i] = Z; o[4][i] = P; o[5][i] = C1; o[6][i] = C2; o[7][i] = C3; o[8][i] = q[8][i] - k * (f1[8][i] - f0[8][i]);
      }
      for (int v = NM; v < nv; v++) for (int i = 0; i < W; i++) o[v][i] = (q[0][i] * q[v][i] - k * (f1[v][i] - f0[v][i])) / o[0][i];
      const I oo = (lo + s) * st[a] + ib * st[b] + ic * st[c], sb = st[b];
      for (int v = 0; v < nv; v++) { float *p = G.q + (v < NM ? mp[v] : v) * N + oo; if (lanes == W && sb == 1) std::memcpy(p, o[v], sizeof(L)); else for (int i = 0; i < lanes; i++) p[i * sb] = o[v][i]; }
    }
  });
}

struct Src { // cooling and other local terms; see flow.py for units
  float Tu;       // temperature of p/rho = 1, K
  float kc;       // cooling: de/dt = -kc rho^2 L(T)
  float Tfl;      // floor, K
  float tmin;     // shortest cooling time allowed, so that layers stay resolved
  float gc, grc, cx, cy, cz; // gravity: acc = -gc x / (|x|^2 + grc^2)
  float loss0;    // field-free energy loss rate of electrons (microwave light), in B^2 units
  float reacc;    // convergence of the flow over a cell, in sound speeds, above which electrons are made young again
};

static inline float lam(float T) { // cooling per n^2 in 1e-22 erg cm3/s; smooth fit to the usual solar curve (approximate)
  float t = T * 1e-4f; if (t < 1) return .25f * t * t * t * t * std::exp(-1.f / mx(t, .05f) + 1); if (t < 10) { float x = std::log10(t); return .25f * std::pow(10.f, 1.4f * x); } if (t < 1e3f) return 6.3f * std::pow(t * .1f, -.8f); return .16f * std::pow(t * 1e-3f, .5f);
}

extern "C" {
void step(I nx, I ny, I nz, int ns, float *q, float dt, float dx, float ch, float gam, float rhomin, float pmin, float vmax, int threads, const int *bc, const float **pl, uint8_t *act, uint8_t *shk, int order) {
  Grid G{nx, ny, nz, ns, q, gam, rhomin, pmin, vmax, threads, {bc[0], bc[1], bc[2], bc[3], bc[4], bc[5]}, {pl[0], pl[1], pl[2], pl[3], pl[4], pl[5]}, act, shk};
  if (shk) { const I bx = (nx + BL - 1) / BL, by = (ny + BL - 1) / BL, sy = nx, sz = nx * ny; const float *p = q + 4 * nx * ny * nz, *u = q + nx * ny * nz, *v = u + nx * ny * nz, *w = v + nx * ny * nz, th = 2.f; run(threads, nz, [&](I z) { for (I y = 0; y < ny; y++) { const I o = (z * ny + y) * nx; std::memset(shk + o, 0, nx); if (z == 0 || y == 0 || z == nz - 1 || y == ny - 1) continue; for (I b = 0; b < bx; b++) { if (act && !act[((z / BL) * by + y / BL) * bx + b]) continue; const I e = std::min(nx - 1, (b + 1) * BL);
#pragma omp simd
        for (I x = std::max<I>(1, b * BL); x < e; x++) { const I i = o + x; const float a = mx(mx(p[i + 1], p[i - 1]), mx(mx(p[i + sy], p[i - sy]), mx(p[i + sz], p[i - sz]))), c = mn(mn(p[i + 1], p[i - 1]), mn(mn(p[i + sy], p[i - sy]), mn(p[i + sz], p[i - sz]))), d = u[i + 1] - u[i - 1] + v[i + sy] - v[i - sy] + w[i + sz] - w[i - sz]; shk[i] = (a > th * c) & (d < 0); } } } });
    for (I z = 0; z < nz; z++) { std::memcpy(shk + z * sz, shk + z * sz + nx, nx); std::memcpy(shk + z * sz + (ny - 1) * nx, shk + z * sz + (ny - 2) * nx, nx); } std::memcpy(shk, shk + sz, sz); std::memcpy(shk + (nz - 1) * sz, shk + (nz - 2) * sz, sz); }
  static const int o[6][3] = {{0, 1, 2}, {2, 1, 0}, {1, 2, 0}, {0, 2, 1}, {2, 0, 1}, {1, 0, 2}}; for (int k = 0; k < 3; k++) sweep(G, o[order % 6][k], dt, dx, ch);
  const float dmp = std::exp(-dt * ch / dx * .18f); const I N = nx * ny * nz; float *psi = q + 8 * N; run(threads, nz, [&](I z) { for (I i = z * nx * ny; i < (z + 1) * nx * ny; i++) psi[i] *= dmp; });
}

// Largest signal speed. Also marks blocks that move, or whose pressure is not p0 (p0 = 0: speed alone; p0 < 0: mark all), widened by one block.
float speed(I nx, I ny, I nz, const float *q, float gam, int threads, uint8_t *act, float p0, float eps) {
  const I N = nx * ny * nz, bx = (nx + BL - 1) / BL, by = (ny + BL - 1) / BL, bz = (nz + BL - 1) / BL; std::vector<float> m(bz, 0); std::vector<uint8_t> A(bx * by * bz, 0);
  run(threads, bz, [&](I k) { float M = 0; for (I z = k * BL; z < std::min(nz, (k + 1) * BL); z++) for (I y = 0; y < ny; y++) { const I o = (z * ny + y) * nx; for (I b = 0; b < bx; b++) { float mm = 0, dv = 0; for (I x = b * BL; x < std::min(nx, (b + 1) * BL); x++) { const I i = o + x; float r = q[i], u = std::fabs(q[N + i]), v = std::fabs(q[2 * N + i]), w = std::fabs(q[3 * N + i]), p = q[4 * N + i], b2 = q[5 * N + i] * q[5 * N + i] + q[6 * N + i] * q[6 * N + i] + q[7 * N + i] * q[7 * N + i]; float s = mx(u, mx(v, w)); mm = mx(mm, s + std::sqrt((gam * p + b2) / r)); dv = mx(dv, p0 > 0 ? mx(s, std::fabs(p / p0 - 1)) : s); }
          M = mx(M, mm); if (dv > eps || p0 < 0) A[(k * by + y / BL) * bx + b] = 1; } } m[k] = M; });
  if (act) { std::memset(act, 0, bx * by * bz); for (I z = 0; z < bz; z++) for (I y = 0; y < by; y++) for (I x = 0; x < bx; x++) if (A[(z * by + y) * bx + x]) for (I c = std::max<I>(0, z - 1); c < std::min(bz, z + 2); c++) for (I b = std::max<I>(0, y - 1); b < std::min(by, y + 2); b++) for (I a = std::max<I>(0, x - 1); a < std::min(bx, x + 2); a++) act[(c * by + b) * bx + a] = 1; }
  return *std::max_element(m.begin(), m.end());
}

// Local terms. Scalars used: s0 share of jet gas, s1 loss integral of its electrons; with exactly three scalars, s2 is the share of gas whose electrons shine: little in the untouched beam, all of it after a shock. light: 3 arrays that receive the energy
// radiated per volume and time this step, split by the temperature at which it left: above 6e4 K, 1.2e4-6e4 K, below. May be null.
void sources(I nx, I ny, I nz, int ns, float *q, float dt, float dx, float gam, const Src *s, float *light, uint8_t *act, int threads) {
  const I N = nx * ny * nz, bx = (nx + BL - 1) / BL, by = (ny + BL - 1) / BL; const float ig = 1 / (gam - 1);
  run(threads, nz, [&](I z) { for (I y = 0; y < ny; y++) for (I x = 0; x < nx; x++) { const I i = (z * ny + y) * nx + x; if (act && !act[((z / BL) * by + y / BL) * bx + x / BL]) { if (light) light[i] = light[N + i] = light[2 * N + i] = 0; x = (x / BL + 1) * BL - 1; if (light) { for (I j = i; j < (z * ny + y) * nx + std::min(nx, x + 1); j++) light[j] = light[N + j] = light[2 * N + j] = 0; } continue; }
      float r = q[i], &p = q[4 * N + i];
      if (s->gc != 0) { float X = (x + .5f) * dx - s->cx, Y = (y + .5f) * dx - s->cy, Z = (z + .5f) * dx - s->cz, a = -s->gc * dt / (X * X + Y * Y + Z * Z + s->grc * s->grc); q[N + i] += a * X; q[2 * N + i] += a * Y; q[3 * N + i] += a * Z; }
      if (s->kc > 0) { float T = p / r * s->Tu, e0 = p * ig, q0 = 0, q1 = 0, q2 = 0;
        if (T > s->Tfl * 1.001f) { const int sub = T > 2e4f ? 4 : 2; for (int k = 0; k < sub; k++) { float e = p * ig, tc = mx(e / (s->kc * r * r * lam(T) + 1e-30f), s->tmin * (T > 2e4f ? 1.f : 2.5f)), ef = r * s->Tfl / s->Tu * ig; float en = ef + (e - ef) * std::exp(-dt / sub / tc), de = (e - en) / dt; if (T > 6e4f) q0 += de; else if (T > 1.2e4f) q1 += de; else q2 += de; p = en * (gam - 1); T = p / r * s->Tu; } }
        (void)e0; if (light) { light[i] = q0; light[N + i] = q1; light[2 * N + i] = q2; } }
      if (ns > 1) { float b2 = q[5 * N + i] * q[5 * N + i] + q[6 * N + i] * q[6 * N + i] + q[7 * N + i] * q[7 * N + i]; float &a = q[10 * N + i]; a += dt * (b2 + s->loss0);
        if (s->reacc > 0 && x > 0 && x < nx - 1 && y > 0 && y < ny - 1 && z > 0 && z < nz - 1) { const I sy = nx, sz = nx * ny; float dv = .5f * (q[N + i + 1] - q[N + i - 1] + q[2 * N + i + sy] - q[2 * N + i - sy] + q[3 * N + i + sz] - q[3 * N + i - sz]), cs = std::sqrt(gam * p / r); if (dv < -s->reacc * cs) { a *= .5f; if (ns == 3) { float &y = q[11 * N + i]; const float j = q[9 * N + i]; if (y < j) y += .5f * (j - y); } } } }
    } });
}
}
