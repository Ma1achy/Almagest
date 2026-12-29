// The galaxy's own gas field (physics/dust/gamer.ts, dust-field.wgsl) for the CPU study of remnants.
// Constants come from the renderer's own code through dump.test.ts, not from a copy typed in here.
#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <vector>
struct V3 { float x, y, z; };
inline V3 operator+(V3 a, V3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
inline V3 operator-(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
inline V3 operator*(V3 a, float s) { return {a.x * s, a.y * s, a.z * s}; }
inline float dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline float len(V3 a) { return std::sqrt(dot(a, a)); }
inline V3 norm(V3 a) { return a * (1 / std::max(len(a), 1e-20f)); }
inline V3 cross(V3 a, V3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
inline float clampf(float x, float a, float b) { return std::min(b, std::max(a, x)); }
inline float smooth(float a, float b, float x) { float t = clampf((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

struct Gas {
  float u[32], rot[16][9], lac[16], off[16][3], lut[4][64][64];
  bool load(const char* path) {
    FILE* f = fopen(path, "rb"); if (!f) return false;
    size_t n = fread(u, 4, 32, f) + fread(rot, 4, 144, f) + fread(lac, 4, 16, f) + fread(off, 4, 48, f) + fread(lut, 4, 16384, f);
    fclose(f); return n == 16624;
  }
  static float noise(float px, float py, float pz) {
    float cx = std::floor(px), cy = std::floor(py), cz = std::floor(pz), x = px - cx, y = py - cy, z = pz - cz;
    auto fade = [](float t) { return t * t * t * (t * (t * 6 - 15) + 10); };
    float a = fade(x), b = fade(y), c = fade(z);
    const uint32_t PX = 0x8da6b343u, PY = 0xd8163841u, PZ = 0xcb1ab31fu;
    uint32_t base = uint32_t(int32_t(cx)) * PX + uint32_t(int32_t(cy)) * PY + uint32_t(int32_t(cz)) * PZ;
    float v[8];
    for (int i = 0; i < 8; i++) {
      uint32_t h = base + (i & 1) * PX + ((i >> 1) & 1) * PY + (i >> 2) * PZ;
      h = (h ^ (h >> 16)) * 0x7feb352du; h = (h ^ (h >> 15)) * 0x846ca68bu; h ^= h >> 16;
      float dx = x - (i & 1), dy = y - ((i >> 1) & 1), dz = z - (i >> 2);
      uint32_t q = (h >> 2) % 3;
      float g = q == 2 ? dy : dx, e = q == 0 ? dy : dz;
      v[i] = (h & 1 ? -g : g) + (h & 2 ? -e : e);
    }
    float m[4];
    for (int i = 0; i < 4; i++) m[i] = v[i] + c * (v[i + 4] - v[i]);
    float p = m[0] + b * (m[2] - m[0]), q = m[1] + b * (m[3] - m[1]);
    return p + a * (q - p);
  }
  // World in kpc, footprint kpc. Unit mean density (dustField).
  float at(double wx, double wy, double wz, float fp, int band0 = 0) const {
    const float top = u[0], ratio = u[1], mult = u[2], vert = u[3], core = u[5], rms = u[29];
    double r2 = wx * wx + wy * wy, c2 = core * core, ang = 0.5 * std::log((r2 + c2) / c2) * mult, st = r2 / (r2 + c2) * mult;
    double c = std::cos(ang), s = std::sin(ang);
    float stretch = std::max(float(0.5 * (std::fabs(st) + std::sqrt(4 + st * st))), vert);
    double qx = (c * wx - s * wy) / top, qy = (s * wx + c * wy) / top, qz = wz * vert / top;
    float phi = 0, f = 1; fp /= top;
    for (int b = 0; b < 4; b++) {
      float sum = 0, un = 0; bool any = false;
      for (int j = 0; j < 4; j++) {
        int k = 4 * b + j; float ak = u[12 + k], wd = fp * stretch * f, t = clampf((wd - 0.25f) / 0.25f, 0, 1), w = 1 - t * t * (3 - 2 * t);
        un += (1 - w * w) * ak * ak;
        if (w > 0) {
          any = true; const float* R = rot[k]; double x = qx * f, y = qy * f, z = qz * f;
          if (b >= band0) sum += w * ak * noise(R[0] * x + R[1] * y + R[2] * z + 17 * off[k][0] + 31 * u[8], R[3] * x + R[4] * y + R[5] * z + 17 * off[k][1] + 31 * u[9],
            R[6] * x + R[7] * y + R[8] * z + 17 * off[k][2] + 31 * u[10]);
        }
        f *= ratio * lac[k];
      }
      if (!any) break;
      if (b < band0) continue;
      float su = std::min(1.f, std::sqrt(un) * rms) * 63, g = clampf(std::sqrt(std::min(std::fabs(sum), 8.f) / 8) * 64 - 0.5f, 0, 63);
      int i = std::min(62, int(g)), j = std::min(62, int(su)); float a = g - i, e = su - j;
      phi += (lut[b][j][i] * (1 - a) + lut[b][j][i + 1] * a) * (1 - e) + (lut[b][j + 1][i] * (1 - a) + lut[b][j + 1][i + 1] * a) * e;
    }
    return std::exp(phi);
  }
};
