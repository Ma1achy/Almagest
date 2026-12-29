// How well the picture's average does in motion, by the shader's own text. average <out dir>: a table, and pictures as raw floats.
#include "made-up.hpp"
struct FTex { int w = 0, h = 0; std::vector<float4> p; }; struct UTex { int w = 0, h = 0; std::vector<uint> p; };
namespace w {
static inline uint2 textureDimensions(const FTex& t) { return uint2{(uint)t.w, (uint)t.h}; }
static inline float4 textureLoad(const FTex& t, int2 a, int) { return t.p[(size_t)a.y * t.w + a.x]; }
static inline float4 textureLoad(const FTex& t, uint2 a, int) { return t.p[(size_t)a.y * t.w + a.x]; }
static inline uint4 textureLoad(const UTex& t, int2 a, int) { return uint4{t.p[(size_t)a.y * t.w + a.x], 0, 0, 0}; }
static inline uint4 textureLoad(const UTex& t, uint2 a, int) { return uint4{t.p[(size_t)a.y * t.w + a.x], 0, 0, 0}; }
static inline void textureStore(UTex& t, uint2 a, uint4 v) { t.p[(size_t)a.y * t.w + a.x] = v.x; }
static inline int2 mk2i(float2 a) { return __builtin_convertvector(a, int2); }
static inline uint2 mk2u(int2 a) { return __builtin_convertvector(a, uint2); }
static inline uint3 mk3u(float3 a) { return __builtin_convertvector(a, uint3); }
static inline uint3 mk3u(uint a, uint b, uint c) { return uint3{a, b, c}; }
static inline float4 mk4f(float2 a, float b, float c) { return float4{a.x, a.y, b, c}; }
using ::mk4f; using ::mk3u; using ::mk2u; using ::mk2i;
}
#include "build/taa.gen.hpp"
#include <sys/stat.h>
typedef std::vector<F3> Pic;
static float halton(int i, int b) { float f = 1, r = 0; for (; i; i /= b) { f /= b; r += f * (i % b); } return r; }
struct Planes { FTex a, b, t; };
static const int HW = W / 2, HH = H / 2;
static void one_march(const Cam& c, int phase, Planes& P) {
  phase %= 16; for (FTex* t : {&P.a, &P.b, &P.t}) { t->w = HW; t->h = HH; t->p.assign(HW * HH, float4{0, 0, 0, 0}); }
  float J[3] = {halton(phase + 1, 5), halton(phase + 1, 2), halton(phase + 1, 3)};
  for (int y = 0; y < HH; y++) for (int x = 0; x < HW; x++) {
    float j[3]; for (int d = 0; d < 3; d++) { j[d] = J[d] + h2(x, y, 31 + d); j[d] -= floorf(j[d]); }
    float px = 2 * x + 2 * j[1], py = 2 * y + 2 * j[2];
    Seen s = look(c, px, py, step_error(x, y, j[0], 41), step_error(x, y, j[0], 43));
    float tau = s.tau[0] + s.tau[1]; int i = y * HW + x; P.t.p[i] = float4{tau, s.e.x, s.e.y, s.e.z};
    float r = w::dv_knot_ratio(tau), k[8];
    for (int q = 0; q < 8; q++) k[q] = w::dv_knot(r, q) <= s.tau[0] + 1e-6f ? DEPTH[0] : DEPTH[1];
    P.a.p[i] = float4{k[0], k[1], k[2], k[3]}; P.b.p[i] = float4{k[4], k[5], k[6], k[7]};
  }
}
static Planes tent(const Planes& P) { // dust-volume-spatial.wgsl
  Planes Q = P;
  for (int y = 0; y < HH; y++) for (int x = 0; x < HW; x++) {
    float4 t{}, a{}, b{}; float m = 0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { int q = std::clamp(y + j, 0, HH - 1) * HW + std::clamp(x + i, 0, HW - 1); float v = (2 - abs(i)) * (2 - abs(j)); t += v * P.t.p[q]; float n = v * P.t.p[q].x; m += n; a += n * P.a.p[q]; b += n * P.b.p[q]; }
    int i = y * HW + x; Q.t.p[i] = t / 16.f; if (m > 0) { Q.a.p[i] = a / m; Q.b.p[i] = b / m; }
  }
  return Q;
}
static std::vector<uint> SCENE, RASTER, TILES; static const int STRIDE = (W + 15) / 16 * 16;
static F3 star_light(const std::vector<Star>& st, const Cam& c, int x, int y, bool exact) {
  F3 s{0, 0, 0}; for (auto& q : st) {
    float px = (q.X - c.x) / q.z * FOC - c.turn + .5f * W, py = (q.Y - c.y) / q.z * FOC + .5f * H, v = spline(x + .5f - px) * spline(y + .5f - py); if (v <= 0) continue;
    float t = dust(0, c.x + (px - .5f * W + c.turn) / FOC, c.y + (py - .5f * H) / FOC); if (q.z > 3) t += dust(1, c.x + (px - .5f * W + c.turn) / FOC * 3, c.y + (py - .5f * H) / FOC * 3);
    s = s + trans(t) * q.f * v; } return s;
}
/** The raster and the scene pass: fills the shader's planes. */
static void compose(const Planes& P, const std::vector<Star>& st, const Cam& c) {
  w::t_dv_a = P.a; w::t_dv_b = P.b; w::t_dv_t = P.t; SCENE.assign(STRIDE * H, 0); RASTER.assign(2 * W * H, 0); TILES.assign(((W + 15) / 16) * ((H + 15) / 16), 0);
  w::scene = SCENE.data(); w::raster = RASTER.data(); w::tile_counts = TILES.data();
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
    float3 e = w::march_light(uint2{(uint)x, (uint)y}); float tau = 0, ux = x * .5f - .25f, uy = y * .5f - .25f; int i0 = floorf(ux), j0 = floorf(uy); float f = ux - i0, g = uy - j0;
    for (int k = 0; k < 4; k++) tau += (k & 1 ? f : 1 - f) * (k >> 1 ? g : 1 - g) * P.t.p[std::clamp(j0 + (k >> 1), 0, HH - 1) * HW + std::clamp(i0 + (k & 1), 0, HW - 1)].x;
    F3 s = star_light(st, c, x, y, false), B = trans(tau) * background(x + .5f + c.turn, y + .5f); float3 S{s.x, s.y, s.z};
    if (s.x > 0) TILES[y / 16 * ((W + 15) / 16) + x / 16]++;
    RASTER[2 * (y * W + x)] = w::pack_light(e + S); SCENE[y * STRIDE + x] = w::pack_light(e + S + float3{B.x, B.y, B.z});
  }
}
static Pic shown() { Pic p(W * H); for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { float3 c = w::unpack_light(SCENE[y * STRIDE + x]); p[y * W + x] = {c.x, c.y, c.z}; } return p; }
static Pic exact(const std::vector<Star>& st, const Cam& c) {
  Pic p(W * H); for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { F3 s{0, 0, 0}; for (int j = 0; j < 5; j++) for (int i = 0; i < 5; i++) { Seen q = look(c, x + (i + .5f) / 5, y + (j + .5f) / 5); s = s + (q.e + q.sky) * (1 / 25.f); } p[y * W + x] = s + star_light(st, c, x, y, true); } return p;
}
struct Set { const char* name; bool wander; int frames; float box; bool bare; };
struct Score { double rms, change, mean, star, drift; };
struct Path { const char* name; float near_px, turn_px; int stop; };
static Cam at(const Path& p, int n) { if (p.stop && n > p.stop) n = p.stop; return {n * p.near_px / FOC, n * p.near_px * .23f / FOC, n * p.turn_px}; }
static std::vector<Pic> truth; static std::vector<std::vector<bool>> near_star;
static Score run(const Path& path, const Set& s, int N, const char* save) {
  auto st = stars_of(at(path, N / 2)); UTex hist[2]; for (auto& h : hist) { h.w = W; h.h = H; h.p.assign(W * H, 0); }
  int now = 0, seen = 0, k = 0; float held = 1; Pic before; double e2 = 0, d2 = 0, m = 0, sd = 0; long n = 0, sn = 0, dn = 0; Planes mean;
  for (int f = 0; f < N; f++) {
    Cam c = at(path, f), p = at(path, std::max(f - 1, 0)); bool still = path.stop && f > path.stop; Planes P;
    if (!still) { one_march(c, s.wander ? f : 0, mean); k = 1; P = s.bare ? mean : tent(mean); }
    else if (k < 16) { Planes q; one_march(c, (s.wander ? path.stop : 0) + k, q); k++; for (int i = 0; i < HW * HH; i++) { float4 o = mean.t.p[i], v = q.t.p[i]; float g = v.x / k / fmaxf(o.x * (k - 1) / k + v.x / k, 1e-30f); mean.a.p[i] += (q.a.p[i] - mean.a.p[i]) * g; mean.b.p[i] += (q.b.p[i] - mean.b.p[i]) * g; mean.t.p[i] = o + (v - o) / (float)k; } P = k < 16 && !s.bare ? tent(mean) : mean; }
    else P = mean;
    // the parts of the observation uniform the shader reads
    memset(&w::obs, 0, sizeof w::obs); w::obs.screen_cfg = float4{(float)W, (float)H, 0, 0}; w::obs.tile_cfg.x = (W + 15) / 16; w::obs.k_ext_flags = float4{K.x, K.y, K.z, 0}; w::obs.low_down.w = 2;
    compose(P, st, c);
    if (s.frames) {
      float least; seen++; if (seen == 1) least = 1; else if (!still) { least = fmaxf(1.f / seen, 1.f / s.frames); held = 1; }
      else { int past = std::min(seen, 2 * s.frames - 1); float r = (1 - (k - 1) / 15.f) * past / (past + k - 1); least = k >= 16 ? 1 : 1 - r / held; held = r; }
      memset(&w::taa, 0, sizeof w::taa); auto& M = w::taa.motion; float tn = (p.turn - c.turn) / FOC; // pure turns are drawn as a shift here
      M.now = float4{.5f * W, .5f * H, FOC, 0}; M.past = float4{.5f * W - p.turn + c.turn, .5f * H, FOC, 0}; M.d0 = float4{0, 0, 0, c.x - p.x}; M.d1 = float4{0, 0, 0, c.y - p.y};
      w::taa.cfg = float4{least, s.box, 1, (float)f}; w::taa.size = uint4{0, (uint)STRIDE, 0, 0};
      w::old = hist[now]; w::next.w = W; w::next.h = H; w::next.p.resize(W * H);
      for (int y = 0; y < (H + 7) / 8; y++) for (int x = 0; x < (W + 7) / 8; x++) {
        uint3 g{(uint)x, (uint)y, 0}; for (uint i = 0; i < 196; i++) { int2 q{x * 8 + (int)(i % 14) - 3, y * 8 + (int)(i / 14) - 3}; w::part[i] = w::smooth_part(uint2{(uint)std::clamp(q.x, 0, W - 1), (uint)std::clamp(q.y, 0, H - 1)}); }
        for (uint i = 0; i < 64; i++) w::average(g, uint3{i % 8, i / 8, 0}, i); }
      now = 1 - now; hist[now] = w::next; w::old = hist[now];
      if (least < 1) for (uint y = 0; y < H; y++) for (uint x = 0; x < W; x++) w::put_back(uint3{x, y, 0});
    }
    Pic q = shown(); if (save && f == N - 1) { FILE* o = fopen(save, "wb"); fwrite(q.data(), 12, q.size(), o); fclose(o); }
    if (f >= N / 3) for (int y = 14; y < H - 14; y++) for (int x = 14; x < W - 14; x++) {
      int i = y * W + x; F3 a = q[i], t = truth[f][i]; float e = level(a.y) - level(t.y); e2 += e * e; m += e; n++;
      if (near_star[f][i]) { sd += e * e; sn++; }
      if (!before.empty() && f > N / 3) { float g = e - (level(before[i].y) - level(truth[f - 1][i].y)); d2 += g * g; dn++; } }
    before = q;
  }
  return {sqrt(e2 / n), sqrt(d2 / dn), m / n, sqrt(sd / std::max(sn, 1l)), 0};
}
int main(int ac, char** av) {
  std::string out = ac > 1 ? av[1] : "out"; mkdir(out.c_str(), 0755);
  Path paths[] = {{"slow .7 px", .7f, 0, 0}, {"flight 4 px", 4, 0, 0}, {"fast 15 px", 15, 0, 0}, {"turn 2.3 px", 0, 2.3f, 0}, {"stop", 1.3f, 0, 20}};
  Set sets[] = {{"today", 0, 0, 0, 0}, {"moving jitter", 1, 0, 0, 0}, {"no tent", 1, 0, 0, 1}, {"8 frames, box 1.25", 1, 8, 1.25f, 0}, {"no tent, 4 frames", 1, 4, 1.25f, 1}, {"no tent, 8 frames", 1, 8, 1.25f, 1}, {"no tent, 8, box 2", 1, 8, 2, 1}, {"no tent, 16, box 2", 1, 16, 2, 1}};
  if (getenv("GRAIN")) GRAIN = atof(getenv("GRAIN"));
  for (auto& p : paths) {
    int N = p.stop ? 40 : 30; truth.clear(); near_star.clear(); auto st = stars_of(at(p, N / 2));
    for (int f = 0; f < N; f++) { Cam c = at(p, f); truth.push_back(exact(st, c)); std::vector<bool> m(W * H); for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) for (auto& q : st) { float dx = (q.X - c.x) / q.z * FOC - c.turn + .5f * W - x, dy = (q.Y - c.y) / q.z * FOC + .5f * H - y; if (dx * dx + dy * dy < 100) m[y * W + x] = true; } near_star.push_back(m); }
    printf("%s\n", p.name); { std::string f = out + "/" + p.name + "-true.f32"; FILE* o = fopen(f.c_str(), "wb"); fwrite(truth[N - 1].data(), 12, W * H, o); fclose(o); }
    for (auto& s : sets) { std::string f = out + "/" + p.name + "-" + s.name + ".f32"; Score r = run(p, s, N, f.c_str()); printf("  %-22s error %6.2f  change %6.2f  mean %+5.2f  by stars %6.2f\n", s.name, r.rms, r.change, r.mean, r.star); }
    fflush(stdout);
  }
}
