// Rays through a volume of cells: emission and absorption, many channels at once. Our own code; called by march.py.
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <functional>
#include <thread>
#include <vector>
typedef int64_t I;
static void run(int nt, I n, const std::function<void(I)> &f) { std::atomic<I> c(0); auto g = [&] { for (I i; (i = c++) < n;) f(i); }; std::vector<std::thread> t; for (int k = 1; k < nt; k++) t.emplace_back(g); g(); for (auto &x : t) x.join(); }
static inline uint32_t hs(uint32_t x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; return x ^ (x >> 16); }
static inline float rnd(uint32_t &s) { s = hs(s + 0x9e3779b9u); return (s >> 8) * (1.f / 16777216.f); }

struct Vol { const float *v; I nx, ny, nz; int nc; };
typedef float V8 __attribute__((vector_size(32), aligned(4)));  // eight channels at once
// value of eight channels at p (cells, centre of cell 0 at 0.5); clamped at the border
static inline V8 tri8(const Vol &G, float x, float y, float z) {
  x = std::min(std::max(x - .5f, 0.f), G.nx - 1.001f); y = std::min(std::max(y - .5f, 0.f), G.ny - 1.001f); z = std::min(std::max(z - .5f, 0.f), G.nz - 1.001f);
  const I i = (I)x, j = (I)y, k = (I)z; const float a = x - i, b = y - j, c = z - k; const I sy = G.nx, sz = G.ny * sy; const V8 *p = (const V8 *)G.v + k * sz + j * sy + i;
  const V8 u = (p[0] + (p[1] - p[0]) * a) * (1 - b) + (p[sy] + (p[sy + 1] - p[sy]) * a) * b, v = (p[sz] + (p[sz + 1] - p[sz]) * a) * (1 - b) + (p[sz + sy] + (p[sz + sy + 1] - p[sz + sy]) * a) * b; return u + (v - u) * c;
}
static inline float tri1(const Vol &G, float x, float y, float z) {
  x = std::min(std::max(x - .5f, 0.f), G.nx - 1.001f); y = std::min(std::max(y - .5f, 0.f), G.ny - 1.001f); z = std::min(std::max(z - .5f, 0.f), G.nz - 1.001f);
  const I i = (I)x, j = (I)y, k = (I)z; const float a = x - i, b = y - j, c = z - k; const I sy = G.nx, sz = G.ny * sy; const float *p = G.v + k * sz + j * sy + i;
  const float u = (p[0] + (p[1] - p[0]) * a) * (1 - b) + (p[sy] + (p[sy + 1] - p[sy]) * a) * b, v = (p[sz] + (p[sz + 1] - p[sz]) * a) * (1 - b) + (p[sz + sy] + (p[sz + sy + 1] - p[sz + sy]) * a) * b; return u + (v - u) * c;
}
// smooth cubic B-spline as eight linear reads: no diamond pattern when a cell covers several pixels
static inline V8 cub8(const Vol &G, float x, float y, float z) {
  float g0[3], h0[3], h1[3]; const float c[3] = {x - .5f, y - .5f, z - .5f};
  for (int d = 0; d < 3; d++) { float f = std::floor(c[d]), t = c[d] - f, t2 = t * t, t3 = t2 * t, w0 = (1 - t) * (1 - t) * (1 - t) / 6, w1 = (4 - 6 * t2 + 3 * t3) / 6, w3 = t3 / 6, w2 = 1 - w0 - w1 - w3; (void)w2; g0[d] = w0 + w1; h0[d] = f - 1 + w1 / g0[d] + .5f; h1[d] = f + 1 + w3 / (1 - g0[d]) + .5f; }
  V8 o = {}; for (int m = 0; m < 8; m++) o += tri8(G, m & 1 ? h1[0] : h0[0], m & 2 ? h1[1] : h0[1], m & 4 ? h1[2] : h0[2]) * ((m & 1 ? 1 - g0[0] : g0[0]) * (m & 2 ? 1 - g0[1] : g0[1]) * (m & 4 ? 1 - g0[2] : g0[2])); return o;
}
static bool clipbox(const float *o, const float *d, const float *hi, float &a, float &b) { for (int k = 0; k < 3; k++) { float i = 1 / (std::fabs(d[k]) < 1e-9f ? 1e-9f : d[k]), t0 = -o[k] * i, t1 = (hi[k] - o[k]) * i; if (t0 > t1) std::swap(t0, t1); a = std::max(a, t0); b = std::min(b, t1); } return a < b; }

extern "C" {
// vol: [z][y][x][nc], nc = 8; the last channel is extinction per cell at reference; ext[c] scales it for channel c (0 for the last). mask: blocks of 8 cells that hold anything.
// cam: origin(3), right*tan(3), up*tan(3), forward(3) in cell units. out: [h][w][nc]: channels of light, last one the reference column.
void march(const float *vol, I nx, I ny, I nz, int nc, const uint8_t *mask, const float *ext, const float *cam, int w, int h, int spp, float dstep, int cubic, float *out, int threads, float ortho) {
  const Vol G{vol, nx, ny, nz, nc}; const float hi[3] = {(float)nx, (float)ny, (float)nz}; const I bx = (nx + 7) / 8, by = (ny + 7) / 8;
  run(threads, h, [&](I y) { for (int x = 0; x < w; x++) { float *o = out + (y * w + x) * nc; std::fill(o, o + nc, 0.f); uint32_t sd = hs(uint32_t(y * w + x) * 2654435761u + 7u);
      for (int k = 0; k < spp; k++) { const float u = (x + (k + rnd(sd)) / spp) * 2 / w - 1, v = (1 - (y + (std::fmod(k * .618034f + rnd(sd) / spp, 1.f))) * 2 / h) * h / w; float O[3], D[3], n = 0; for (int c = 0; c < 3; c++) { D[c] = cam[9 + c] + (ortho > 0 ? 0 : u * cam[3 + c] + v * cam[6 + c]); O[c] = cam[c] + (ortho > 0 ? ortho * (u * cam[3 + c] + v * cam[6 + c]) : 0); n += D[c] * D[c]; } n = std::sqrt(n); for (auto &d : D) d /= n;
        float a = 0, b = 1e9f; if (!clipbox(O, D, hi, a, b)) continue; V8 A = {}; const V8 ex = *(const V8 *)ext; float t = a + rnd(sd) * dstep;
        while (t < b) { const float p[3] = {O[0] + t * D[0], O[1] + t * D[1], O[2] + t * D[2]}; const I i = std::min<I>(std::max<I>((I)p[0] >> 3, 0), bx - 1), j = std::min<I>(std::max<I>((I)p[1] >> 3, 0), by - 1), l = std::min<I>(std::max<I>((I)p[2] >> 3, 0), (nz + 7) / 8 - 1);
          if (!mask[(l * by + j) * bx + i]) { float e = 1e9f; const I bi[3] = {i, j, l}; for (int c = 0; c < 3; c++) if (std::fabs(D[c]) > 1e-6f) e = std::min(e, ((bi[c] + (D[c] > 0)) * 8 - p[c]) / D[c]); const float m = std::ceil(std::max(e, 0.f) / dstep + 1e-3f); t += std::max(1.f, m) * dstep; continue; }
          const V8 s = cubic ? cub8(G, p[0], p[1], p[2]) : tri8(G, p[0], p[1], p[2]); const V8 q = ex * -(A[7] + .5f * s[7] * dstep); V8 T; for (int c = 0; c < 8; c++) T[c] = std::exp(q[c]);
          A += s * T * dstep; t += dstep; }
        for (int c = 0; c < nc; c++) o[c] += A[c] / spp; } } });
}
// column of rho from a point to every cell: [z][y][x]
void column(const float *rho, I nx, I ny, I nz, const float *c, float dstep, float *out, int threads) {
  const Vol G{rho, nx, ny, nz, 1}; run(threads, nz, [&](I z) { for (I y = 0; y < ny; y++) for (I x = 0; x < nx; x++) { float d[3] = {x + .5f - c[0], y + .5f - c[1], z + .5f - c[2]}, r = std::sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) + 1e-6f, s = 0; const int n = (int)(r / dstep) + 1; for (int k = 0; k < n; k++) { float t = (k + .5f) / n; s += tri1(G, c[0] + t * d[0], c[1] + t * d[1], c[2] + t * d[2]); } out[(z * ny + y) * nx + x] = s * r / n; } });
}
}
