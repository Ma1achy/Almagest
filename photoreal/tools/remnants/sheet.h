// A shock front as a height map over directions, and its light along a ray. CPU study behind the renderer's
// remnants (src/photometric/volume/remnant-*.ts, src/shaders/photometric/volume/remnant-*.wgsl).
#pragma once
#include "gas.h"
#include <cstring>
#include <omp.h>
inline V3 octDir(float u, float v) {
  float x = 2 * u - 1, y = 2 * v - 1, z = 1 - std::fabs(x) - std::fabs(y);
  if (z < 0) { float a = (1 - std::fabs(y)) * (x >= 0 ? 1 : -1), b = (1 - std::fabs(x)) * (y >= 0 ? 1 : -1); x = a; y = b; }
  return norm({x, y, z});
}
inline void octUv(V3 d, float& u, float& v) {
  float s = 1 / std::max(std::fabs(d.x) + std::fabs(d.y) + std::fabs(d.z), 1e-20f), x = d.x * s, y = d.y * s;
  if (d.z < 0) { float a = (1 - std::fabs(y)) * (x >= 0 ? 1 : -1), b = (1 - std::fabs(x)) * (y >= 0 ? 1 : -1); x = a; y = b; }
  u = 0.5f * x + 0.5f; v = 0.5f * y + 0.5f;
}
// N x N map of C channels with a border of B texels wrapped over the octahedron's edges.
struct Map {
  static const int B = 6;
  int n, c, w; std::vector<float> a;
  Map(int n = 0, int c = 1) : n(n), c(c), w(n + 2 * B), a(size_t(w) * w * c) {}
  float* at(int i, int j) { return &a[(size_t(j + B) * w + i + B) * c]; }
  const float* at(int i, int j) const { return &a[(size_t(j + B) * w + i + B) * c]; }
  void wrap() {
    for (int j = -B; j < n + B; j++) for (int i = -B; i < n + B; i++) {
      if (i >= 0 && j >= 0 && i < n && j < n) { i = n - 1; continue; }
      int p = i, q = j;
      if (p < 0) { p = -1 - p; q = n - 1 - q; } else if (p >= n) { p = 2 * n - 1 - p; q = n - 1 - q; }
      if (q < 0) { p = n - 1 - p; q = -1 - q; } else if (q >= n) { p = n - 1 - p; q = 2 * n - 1 - q; }
      std::memcpy(at(i, j), at(p, q), c * sizeof(float));
    }
  }
  // Cubic B-spline read: no creases at texel edges, which would show as false filaments.
  void read(V3 d, float* o) const {
    float u, v; octUv(d, u, v);
    float x = u * n - 0.5f, y = v * n - 0.5f; int i = int(std::floor(x)), j = int(std::floor(y)); float f = x - i, g = y - j;
    auto w4 = [](float t, float* q) { float s = 1 - t; q[0] = s * s * s / 6; q[1] = (4 - 6 * t * t + 3 * t * t * t) / 6; q[2] = (4 - 6 * s * s + 3 * s * s * s) / 6; q[3] = t * t * t / 6; };
    float a4[4], b4[4]; w4(f, a4); w4(g, b4);
    for (int k = 0; k < c; k++) o[k] = 0;
    for (int m = 0; m < 4; m++) { const float* r = at(i - 1, j - 1 + m); for (int l = 0; l < 4; l++) { float q = a4[l] * b4[m]; for (int k = 0; k < c; k++) o[k] += q * r[l * c + k]; } }
  }
  void blur(int ch, float s) {
    int R = std::min(B, int(std::ceil(2.5f * s))); std::vector<float> k(R + 1), t(size_t(n) * n);
    float sum = 0; for (int i = 0; i <= R; i++) { k[i] = std::exp(-0.5f * i * i / (s * s)); sum += (i ? 2 : 1) * k[i]; }
    for (int ax = 0; ax < 2; ax++) {
      wrap();
#pragma omp parallel for
      for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) { float q = 0; for (int e = -R; e <= R; e++) q += k[std::abs(e)] * (ax ? at(i, j + e) : at(i + e, j))[ch]; t[size_t(j) * n + i] = q / sum; }
#pragma omp parallel for
      for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) at(i, j)[ch] = t[size_t(j) * n + i];
    }
    wrap();
  }
};
inline float phiCdf(float x) { return 0.5f * std::erf(x * 0.70710678f); }
// Mean of a unit Gaussian layer of width d over a piece on which the distance runs straight from a to b.
inline float layer(float a, float b, float d) {
  float e = b - a;
  if (std::fabs(e) < 1e-2f * d) { float m = 0.5f * (a + b) / d; return 0.39894228f / d * std::exp(-0.5f * m * m); }
  return (phiCdf(b / d) - phiCdf(a / d)) / e;
}
