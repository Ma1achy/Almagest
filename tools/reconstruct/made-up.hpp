// A made-up view with a known answer: two sheets of dust at depths 1 and 3, a glow between and behind them, small galaxies infinitely
// far away, and stars. It is marched as the renderer does it: a ray for 2 x 2 pixels at a jittered place, with a zero-mean error of each step.
#pragma once
#include "rt.hpp"
struct F3 { float x, y, z; };
static inline F3 operator+(F3 a, F3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static inline F3 operator*(F3 a, float k) { return {a.x * k, a.y * k, a.z * k}; }
static inline F3 operator*(F3 a, F3 b) { return {a.x * b.x, a.y * b.y, a.z * b.z}; }
static uint32_t mixh(uint32_t h) { h = (h ^ (h >> 15)) * 2246822519u; h = (h ^ (h >> 13)) * 3266489917u; return h ^ (h >> 16); }
static float h2(int x, int y, int s) { return (mixh(x * 1597334677u ^ y * 3812015801u ^ s * 2798796415u) >> 8) / 16777216.f; }
static float value(float x, float y, int s) {
  float i = floorf(x), j = floorf(y), f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); int a = (int)i, b = (int)j;
  return (h2(a, b, s) * (1 - f) + h2(a + 1, b, s) * f) * (1 - g) + (h2(a, b + 1, s) * (1 - f) + h2(a + 1, b + 1, s) * f) * g;
}
struct Cam { float x, y, turn; };           // sideways, and a turn in pixels
static const int W = 160, H = 120; static const float FOC = 700;
static const F3 K = {0.75f, 1.0f, 1.32f};   // opacity of the three bands
static const float DEPTH[2] = {1.f, 3.f};
// Dust of sheet i at a place on it: broad clouds with thin threads, some a pixel or two wide.
static float dust(int i, float X, float Y) {
  float k = FOC / DEPTH[i]; X *= k; Y *= k;     // now in pixels
  float c = value(X / 40, Y / 40, 7 + i) * .6f + value(X / 17, Y / 17, 9 + i) * .4f, t = 0;
  for (int o = 0; o < 2; o++) { float s = o ? 13.f : 30.f, r = fabsf(value(X / s, Y / s, 20 + 3 * o + i) - .5f) * s; t += expf(-r * r / (2 * .9f * .9f)); }
  return (i ? .9f : .7f) * fmaxf(0, c - .35f) * 2.f + (i ? .9f : 1.1f) * t * c;
}
struct Seen { float tau[2]; F3 e; F3 sky; };
static F3 trans(float t) { return {expf(-K.x * t), expf(-K.y * t), expf(-K.z * t)}; }
static F3 background(float px, float py) { // direction in pixels
  float v = 0; for (int s = 0; s < 14; s++) { float X = 300 * h2(s, 1, 3) - 70, Y = 200 * h2(s, 2, 3) - 40, r2 = (px - X) * (px - X) + (py - Y) * (py - Y); v += expf(-r2 / (2 * 1.6f * 1.6f)) * (.2f + h2(s, 3, 3)); }
  return F3{.9f, .8f, .7f} * (.6f * v + .02f);
}
/** The light at a point of the picture; `noise`: relative error of each sheet's dust. */
static Seen look(const Cam& c, float px, float py, float n0 = 0, float n1 = 0) {
  float a = (px - .5f * W + c.turn) / FOC, b = (py - .5f * H) / FOC; Seen s;
  float n[2] = {n0, n1}; F3 T{1, 1, 1}, e{0, 0, 0};
  for (int i = 0; i < 2; i++) {
    float t = s.tau[i] = dust(i, c.x + a * DEPTH[i], c.y + b * DEPTH[i]) * (1 + n[i]); F3 q = trans(t);
    F3 own = i ? F3{.20f, .16f, .13f} : F3{.07f, .065f, .07f};
    e = e + T * own * F3{1 - q.x, 1 - q.y, 1 - q.z}; T = T * q;
    e = e + T * (i ? F3{.10f, .09f, .075f} : F3{.14f, .12f, .095f});
  }
  s.e = e; s.sky = T * background(px + c.turn, py); return s;
}
static float GRAIN = .55f; // largest relative error of a step
static float step_error(int g, int i, float phase, int place) { float f = phase + h2(g, i, place); return GRAIN * (2 * (f - floorf(f)) - 1); }
struct Star { float X, Y, z; F3 f; };
static std::vector<Star> stars_of(const Cam& mid) {
  std::vector<Star> v; for (int i = 0; i < 26; i++) { float z = i % 3 ? 2.f : 40.f; v.push_back({mid.x + (h2(i, 5, 1) * 1.6f - .8f) * W / FOC * z, mid.y + (h2(i, 6, 1) - .5f) * H / FOC * z, z, F3{1.f, .9f, .75f} * (.4f + 5 * powf(h2(i, 7, 1), 4))}); } return v;
}
static float spline(float o) { float x = fabsf(o), t = fmaxf(0, 2 - x); return (x < 1 ? 4 - x * x * (6 - 3 * x) : t * t * t) / 6; }
static float level(float v) { return 255 * asinhf(12 * v) / asinhf(12.f); }
