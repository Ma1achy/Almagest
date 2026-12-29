// Many lights in dust: a fixed cut through a tree of lights against lights picked at random, each alone and through the layered
// average (dust-layers.wgsl, by its own text), at equal cost, moving and still. The exact answer sums every light.
// lights <out dir> [cost of a shadow test in light tests = 6] [budget a sample = 40] [lights = 300]
#include "made-up.hpp"
#include <cassert>
#include <functional>
#include <thread>
struct FTex { int w = 0, h = 0, d = 1; std::vector<float4> p; float4& at(int x, int y, int z = 0) { return p[((size_t)z * h + y) * w + x]; } const float4& at(int x, int y, int z = 0) const { return p[((size_t)z * h + y) * w + x]; } void size(int W_, int H_, int D = 1) { w = W_; h = H_; d = D; p.assign((size_t)w * h * d, float4{0, 0, 0, 0}); } };
struct UTex { int w = 0, h = 0, d = 1; std::vector<uint4> p; uint4& at(int x, int y, int z = 0) { return p[((size_t)z * h + y) * w + x]; } const uint4& at(int x, int y, int z = 0) const { return p[((size_t)z * h + y) * w + x]; } void size(int W_, int H_, int D = 1) { w = W_; h = H_; d = D; p.assign((size_t)w * h * d, uint4{0, 0, 0, 0}); } };
namespace w {
using ::mk4f; using ::mk3u; using ::mk2u; using ::mk2i; using ::mk4u; using ::mk3f; using ::mk2f; using ::mk3i;
template<class T> static inline uint2 dimsOf(const T& t) { return uint2{(uint)t.w, (uint)t.h}; }
static inline uint2 textureDimensions(const FTex& t) { return dimsOf(t); } static inline uint2 textureDimensions(const UTex& t) { return dimsOf(t); }
template<class T> static Arr<T, 2> array(T a, T b) { return Arr<T, 2>(a, b); }
template<class C> static inline float4 textureLoad(const FTex& t, C a, int) { return t.at(a.x, a.y); }
template<class C> static inline uint4 textureLoad(const UTex& t, C a, int) { return t.at(a.x, a.y); }
template<class C> static inline float4 textureLoad(const FTex& t, C a, int l, int) { return t.at(a.x, a.y, l); }
template<class C> static inline uint4 textureLoad(const UTex& t, C a, int l, int) { return t.at(a.x, a.y, l); }
template<class C> static inline void textureStore(FTex& t, C a, float4 v) { t.at(a.x, a.y) = v; }
template<class C> static inline void textureStore(FTex& t, C a, int l, float4 v) { t.at(a.x, a.y, l) = v; }
template<class C> static inline void textureStore(UTex& t, C a, int l, uint4 v) { t.at(a.x, a.y, l) = v; }
static inline float4 textureSampleLevel(const FTex& t, Smp, float2 uv, int l, float) { float x = uv.x * t.w - .5f, y = uv.y * t.h - .5f; int i = floorf(x), j = floorf(y); float f = x - i, g = y - j; auto c = [&](int a, int b) { return t.at(std::clamp(a, 0, t.w - 1), std::clamp(b, 0, t.h - 1), l); };
  return (c(i, j) * (1 - f) + c(i + 1, j) * f) * (1 - g) + (c(i, j + 1) * (1 - f) + c(i + 1, j + 1) * f) * g; }
static inline int2 mk2i(float2 a) { return __builtin_convertvector(a, int2); } static inline uint2 mk2u(float2 a) { return __builtin_convertvector(a, uint2); } static inline uint2 mk2u(int2 a) { return __builtin_convertvector(a, uint2); }
static inline uint3 mk3u(float3 a) { return __builtin_convertvector(a, uint3); } static inline float4 mk4f(float2 a, float b, float c) { return float4{a.x, a.y, b, c}; }
static inline float4 step(float4 e, float4 x) { return float4{x.x >= e.x ? 1.f : 0.f, x.y >= e.y ? 1.f : 0.f, x.z >= e.z ? 1.f : 0.f, x.w >= e.w ? 1.f : 0.f}; } static inline float3 step(float3 e, float3 x) { return float3{x.x < e.x ? 0.f : 1.f, x.y < e.y ? 0.f : 1.f, x.z < e.z ? 0.f : 1.f}; }
static inline float4 min(float4 a, float b) { return min(a, float4{b, b, b, b}); }
static inline int dot(int3 a, int3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline uint3 min(uint3 a, uint3 b) { return b < a ? b : a; } static inline int3 clamp(int3 x, int3 a, int3 b) { return x < a ? a : x > b ? b : x; }
static inline int3 select(int3 a, int3 b, int3 c) { return c ? b : a; }
static inline float smoothstep(double a, double b, float x) { float t = clamp((float)((x - a) / (b - a)), 0.f, 1.f); return t * t * (3 - 2 * t); }
static inline uint pack2x16float(float2 v) { auto f = [](float x) { uint32_t b; memcpy(&b, &x, 4); int e = (int)(b >> 23 & 255) - 112; uint32_t m = b & 0x7fffff, s = b >> 16 & 0x8000; if (e >= 31) return s | 0x7c00u; if (e <= 0) { if (e < -10) return s; m |= 0x800000; int k = 14 - e; return s | (m + (1u << (k - 1))) >> k; } uint32_t q = s | e << 10 | m >> 13; return q + ((m & 0x1fff) > 0x1000 || ((m & 0x1fff) == 0x1000 && (q & 1))); }; return f(v.x) | f(v.y) << 16; }
}
#include "build/layers.gen.hpp"
#include <sys/stat.h>
static const int TW = 96, TH = 72, STEPS = 20; static const float T0 = .55f, T1 = 4.f;       // march texels; the stretch marched
static const float EDGE[3] = {1.1f, 1.8f, 2.7f};
static float FOCAL = 2 * 420;                                                                 // full-resolution pixels
struct V { float x, y, z; }; static inline V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; } static inline V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; } static inline V operator*(V a, float k) { return {a.x * k, a.y * k, a.z * k}; }
static inline float dd(V a) { return a.x * a.x + a.y * a.y + a.z * a.z; }
// Dust by place: clouds and threads in space.
static float value3(V p, int s) { int k = floorf(p.z); float f = p.z - k; f = f * f * (3 - 2 * f); return value(p.x, p.y, s * 64 + k) * (1 - f) + value(p.x, p.y, s * 64 + k + 1) * f; }
static float LANES = 0; // LANES=1: thin dark threads and holes, a texel or two wide at the middle distance
static float density(V p) {
  float c = value3(p * 2.2f, 3) * .55f + value3(p * 5.1f, 4) * .3f + value3(p * 11.f, 5) * .15f, r = fabsf(value3(p * 7.f, 6) - .5f);
  float d = 5.5f * powf(fmaxf(0, c - .42f), 1.3f) + 3.f * fmaxf(0, c - .4f) * expf(-r * r * 2200);
  if (LANES > 0) { V q{p.x + .15f * value3(p * 3.f, 7), p.y + .15f * value3(p * 3.f, 8), p.z}; float a = fabsf(value3(q * 5.f, 9) - .5f), b = fabsf(value3(q * 9.f, 10) - .5f); d = .5f * d + LANES * fmaxf(0, c - .3f) * (45 * expf(-a * a * 1800) + 30 * expf(-b * b * 1200)); }
  return d;
}
struct Light { V at; F3 I; }; static std::vector<Light> L; static const float SOFT2 = .03f * .03f;
// How much of each light reaches a place, on a grid: every method reads the same, so the sum over all lights is exact.
static const int GX = 48, GY = 36, GZ = 44; static const V G0{-1.9f, -1.35f, .4f}, G1{2.3f, 1.35f, 4.1f}; static std::vector<float> SHADE;
static float shade(int i, V p) {
  float g[3] = {(p.x - G0.x) / (G1.x - G0.x) * (GX - 1), (p.y - G0.y) / (G1.y - G0.y) * (GY - 1), (p.z - G0.z) / (G1.z - G0.z) * (GZ - 1)}; int n[3] = {GX, GY, GZ}, a[3]; float f[3];
  for (int d = 0; d < 3; d++) { g[d] = std::clamp(g[d], 0.f, n[d] - 1.001f); a[d] = g[d]; f[d] = g[d] - a[d]; }
  float s = 0; for (int c = 0; c < 8; c++) s += (c & 1 ? f[0] : 1 - f[0]) * (c & 2 ? f[1] : 1 - f[1]) * (c & 4 ? f[2] : 1 - f[2]) * SHADE[(((size_t)i * GZ + a[2] + (c >> 2)) * GY + a[1] + (c >> 1 & 1)) * GX + a[0] + (c & 1)]; return s; }
static float lum3(F3 c) { return (c.x + c.y + c.z) / 3; }
static F3 every(V p) { F3 s{0, 0, 0}; for (size_t i = 0; i < L.size(); i++) s = s + L[i].I * (shade(i, p) / (dd(L[i].at - p) + SOFT2)); return s; }
struct Node { V mid; float r; F3 I; int a, b, who; }; static std::vector<Node> TREE;
static int grow(std::vector<int> v) {
  Node n{}; float w = 0, best = -1; V lo{1e9, 1e9, 1e9}, hi{-1e9, -1e9, -1e9}; for (int i : v) { float l = lum3(L[i].I); n.I = n.I + L[i].I; n.mid = n.mid + L[i].at * l; w += l; if (l > best) best = l, n.who = i; lo = {fminf(lo.x, L[i].at.x), fminf(lo.y, L[i].at.y), fminf(lo.z, L[i].at.z)}; hi = {fmaxf(hi.x, L[i].at.x), fmaxf(hi.y, L[i].at.y), fmaxf(hi.z, L[i].at.z)}; }
  n.mid = n.mid * (1 / w); for (int i : v) n.r = fmaxf(n.r, sqrtf(dd(L[i].at - n.mid))); n.a = n.b = -1; int at = TREE.size(); TREE.push_back(n);
  if (v.size() > 1) { V e = hi - lo; std::sort(v.begin(), v.end(), [&](int i, int j) { return e.x > e.y && e.x > e.z ? L[i].at.x < L[j].at.x : e.y > e.z ? L[i].at.y < L[j].at.y : L[i].at.z < L[j].at.z; }); size_t h = v.size() / 2; int a = grow({v.begin(), v.begin() + h}), b = grow({v.begin() + h, v.end()}); TREE[at].a = a; TREE[at].b = b; } return at;
}
struct Rng { uint32_t s; float operator()() { s = s * 747796405u + 2891336453u; uint32_t w = ((s >> ((s >> 28) + 4)) ^ s) * 277803737u; return ((w >> 22 ^ w) >> 8) / 16777216.f; } };
static bool REAL = true;  // a branch shines from its strongest light, not from the middle of its light: whichever errs less
static float WIDE = 0;    // how a branch's size softens its light: set to what errs least against the exact answer, the cut's best case
static float SHADOW = 6; static int BUDGET = 40;
static float worth(const Node& n, V p) { float d = fmaxf(sqrtf(dd(n.mid - p)) - n.r, 0.f); return lum3(n.I) / (d * d + fmaxf(SOFT2, .25f * n.r * n.r)); }
// The tree is opened where most light is in doubt until the budget is spent; a branch is lit from its middle and shaded as its strongest light.
static F3 cut(V p, Rng&) {
  int in[64], n = 1, spent = 1; in[0] = 0; F3 s{0, 0, 0};
  while (spent + 2 + SHADOW * (n + 1) <= BUDGET && n < 63) { int k = -1; float most = 0; for (int i = 0; i < n; i++) if (TREE[in[i]].a >= 0) { float w = worth(TREE[in[i]], p) * (TREE[in[i]].r + 1e-6f); if (w > most) most = w, k = i; } if (k < 0) break; int q = in[k]; in[k] = TREE[q].a; in[n++] = TREE[q].b; spent += 2; }
  for (int i = 0; i < n; i++) { const Node& q = TREE[in[i]]; s = s + q.I * (shade(q.who, p) / (dd((REAL ? L[q.who].at : q.mid) - p) + SOFT2 + WIDE * q.r * q.r)); } return s;
}
static std::vector<float> SUMS;
// M lights by brightness alone, one kept by how much it gives here (a reservoir), then shaded; as often as the budget allows, with half of it on shadows.
static F3 reservoir(V p, Rng& u) {
  int k = std::max(1, (int)(BUDGET / 2 / SHADOW)), M = std::max(1, (int)((BUDGET - k * SHADOW) / k)); F3 s{0, 0, 0};
  for (int j = 0; j < k; j++) { float all = 0, kept = 0; int y = -1; for (int m = 0; m < M; m++) { int i = std::lower_bound(SUMS.begin(), SUMS.end(), (m + u()) / M * SUMS.back()) - SUMS.begin(); i = std::min<int>(i, L.size() - 1); float l = lum3(L[i].I), t = l / (dd(L[i].at - p) + SOFT2), w = t / (l / SUMS.back()); all += w; if (u() * all < w) y = i, kept = t; }
    if (y >= 0) s = s + L[y].I * (shade(y, p) / (dd(L[y].at - p) + SOFT2) * all / M / kept / k); } return s;
}
// A light found by going down the tree, at each branch by chance in proportion to what it may give here: its chance is known.
static F3 descend(V p, Rng& u) {
  int deep = 2 * ceilf(log2f(L.size())), k = std::max(1, (int)(BUDGET / (deep + SHADOW))); F3 s{0, 0, 0};
  for (int j = 0; j < k; j++) { int n = 0; float pr = 1, x = (j + u()) / k; while (TREE[n].a >= 0) { float a = worth(TREE[TREE[n].a], p), b = worth(TREE[TREE[n].b], p), q = a / (a + b); if (x < q) { x /= q; pr *= q; n = TREE[n].a; } else { x = (x - q) / (1 - q); pr *= 1 - q; n = TREE[n].b; } x = std::clamp(x, 0.f, .999999f); }
    int i = TREE[n].who; s = s + L[i].I * (shade(i, p) / (dd(L[i].at - p) + SOFT2) / pr / k); } return s;
}
typedef F3 (*Way)(V, Rng&); static F3 whole(V p, Rng&) { return every(p); }
static const F3 KX = {.75f, 1.f, 1.32f}; static float GAIN = 1;
struct Marched { FTex a, b, t; UTex l; std::vector<F3> e; std::vector<float> tau; };
static F3 ex(float t) { return {expf(-KX.x * t), expf(-KX.y * t), expf(-KX.z * t)}; }
static float LSC = 1.f / 64;
// One ray: light and column by layer, knots, whole light. `n` steps with the point `jit` in each.
struct Ray { float tau[4]; F3 src[4]; F3 e; float all; float k[8]; };
static Ray ray(V eye, float px, float py, float jit, int n, Way way, Rng& u) {
  Ray r{}; V d{(px - TW) / FOCAL, (py - TH) / FOCAL, 1}; float dl = sqrtf(dd(d)), h = (T1 - T0) / n; std::vector<float> at(n), dt(n); F3 T{1, 1, 1}, seg{1, 1, 1}; int l = 0; F3 own[4] = {};
  for (int i = 0; i < n; i++) { float t = T0 + (i + jit) * h; V p = eye + d * t; float x = density(p) * h * dl; while (l < 3 && t * dl >= EDGE[l]) { l++; seg = {1, 1, 1}; } at[i] = t; dt[i] = x; if (x <= 0) continue;
    F3 J = way(p, u) * GAIN, q = ex(x), f{(1 - q.x) / (KX.x * x), (1 - q.y) / (KX.y * x), (1 - q.z) / (KX.z * x)}, em = J * f * x; r.e = r.e + T * em; own[l] = own[l] + seg * em; T = T * q; seg = seg * q; r.tau[l] += x; r.all += x; }
  for (int j = 0; j < 4; j++) if (r.tau[j] > 0) { F3 q = ex(r.tau[j]); r.src[j] = {own[j].x * KX.x * r.tau[j] / fmaxf(1 - q.x, 1e-9f), own[j].y * KX.y * r.tau[j] / fmaxf(1 - q.y, 1e-9f), own[j].z * KX.z * r.tau[j] / fmaxf(1 - q.z, 1e-9f)}; }
  float ratio = w::dv_knot_ratio(r.all), acc = 0; int q = 0; for (int i = 0; i < n && q < 8; i++) { while (q < 8 && w::dv_knot(ratio, q) <= acc + dt[i] && dt[i] > 0) { r.k[q] = at[i] + h * ((w::dv_knot(ratio, q) - acc) / dt[i] - .5f); q++; } acc += dt[i]; } while (q < 8) r.k[q++] = q ? at[n - 1] : 0;
  return r;
}
static uint pack9(F3 c) { float m = fmaxf(c.x, fmaxf(c.y, c.z)); if (!(m >= 5.9604645e-8f)) return 0; int e = std::clamp((int)floorf(log2f(m * 1.002f)), -15, 15); float s = exp2f(8 - e); auto q = [&](float v) { return std::min<uint>(v * s + .5f, 511); }; return q(c.x) | q(c.y) << 9 | q(c.z) << 18 | std::min<uint>(e + 15, 30) << 27; }
static void rows(int n, std::function<void(int)> f) { int T = 4; std::vector<std::thread> t; for (int k = 0; k < T; k++) t.emplace_back([=] { for (int y = k; y < n; y += T) f(y); }); for (auto& x : t) x.join(); }
static float hal(int i, int b) { float f = 1, r = 0; for (; i; i /= b) { f /= b; r += f * (i % b); } return r; }
static Marched frame(V eye, int f, Way way) {
  Marched m; m.a.size(TW, TH); m.b.size(TW, TH); m.t.size(TW, TH); m.l.size(TW, TH); m.e.resize(TW * TH); m.tau.resize(TW * TH);
  rows(TH, [&](int y) { for (int x = 0; x < TW; x++) { float j[3]; int b[3] = {5, 2, 3}; for (int d = 0; d < 3; d++) { j[d] = hal(f % 4096 + 1, b[d]) + h2(x, y, 31 + d); j[d] -= floorf(j[d]); }
    Rng u{mixh(x * 73856093u ^ y * 19349663u ^ (f + 1) * 83492791u)}; Ray r = ray(eye, 2 * (x + j[1]), 2 * (y + j[2]), j[0], STEPS, way, u);
    m.a.at(x, y) = float4{r.k[0], r.k[1], r.k[2], r.k[3]}; m.b.at(x, y) = float4{r.k[4], r.k[5], r.k[6], r.k[7]}; m.t.at(x, y) = float4{r.tau[0], r.tau[1], r.tau[2], r.tau[3]};
    m.l.at(x, y) = uint4{pack9(r.src[0] * LSC), pack9(r.src[1] * LSC), pack9(r.src[2] * LSC), pack9(r.src[3] * LSC)}; m.e[y * TW + x] = r.e; m.tau[y * TW + x] = r.all; } });
  return m;
}
/** The average by layers, as the engine would run it: the shader's six passes. */
struct Layers { UTex hist[2]; int now = 0, n = 0; V past{};
  std::vector<F3> run(const Marched& m, V eye, float frames, float blur, float slip) {
    if (!n) for (auto& h : hist) h.size(TW, TH, 4); namespace W = w; auto& v = W::view; memset(&v, 0, sizeof v);
    if (!n) past = eye; v.motion.now = v.motion.past = float4{(float)TW, (float)TH, FOCAL, 0}; v.motion.d0.w = eye.x - past.x; v.motion.d1.w = eye.y - past.y; v.motion.d2.w = -(eye.z - past.z);
    v.edge = float4{EDGE[0], EDGE[1], EDGE[2], 1 / LSC}; v.k = float4{KX.x, KX.y, KX.z, (float)(n + 1)}; v.opt = float4{frames, slip, blur, n ? 1.f : 0.f};
    W::in_a = m.a; W::in_b = m.b; W::in_t = m.t; W::in_l = m.l; W::old = hist[now]; W::next.size(TW, TH, 4); W::out_z.size((TW + 7) / 8, (TH + 7) / 8, 2); W::out_g.size((TW + 31) / 32, (TH + 31) / 32, 3);
    auto go = [](int W_, int H_, auto f) { rows(H_, [&](int y) { for (int x = 0; x < W_; x++) f(uint3{(uint)x, (uint)y, 0}); }); };
    go(W::out_z.w, W::out_z.h, W::depths); W::in_z = W::out_z; go(W::out_g.w, W::out_g.h, W::gains); W::in_g = W::out_g; go(TW, TH, W::accumulate); now = 1 - now; hist[now] = W::next; W::old = hist[now];
    W::out_m.size((TW + 1) / 2, (TH + 1) / 2, 6); go(W::out_m.w, W::out_m.h, W::shrink); W::in_m = W::out_m; go(W::out_m.w, W::out_m.h, W::soften); W::in_w = W::out_m; W::out_a.size(TW, TH); W::out_b.size(TW, TH); W::out_c.size(TW, TH); go(TW, TH, W::resolve);
    n++; past = eye; std::vector<F3> o(TW * TH); for (int i = 0; i < TW * TH; i++) { float4 c = W::out_c.p[i]; float u = (2 * (i % TW) + 1 - TW) / FOCAL, z = (2 * (i / TW) + 1 - TH) / FOCAL, k = powf(1 + u * u + z * z, 1.5f); o[i] = {c.y * k, c.z * k, c.w * k}; } return o; } };
static std::vector<F3> tent(const std::vector<F3>& a) { std::vector<F3> b(a.size()); for (int y = 0; y < TH; y++) for (int x = 0; x < TW; x++) { F3 s{0, 0, 0}; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) s = s + a[std::clamp(y + j, 0, TH - 1) * TW + std::clamp(x + i, 0, TW - 1)] * ((2 - abs(i)) * (2 - abs(j)) / 16.f); b[y * TW + x] = s; } return b; }
static void save(const std::string& f, const std::vector<F3>& p) { FILE* o = fopen(f.c_str(), "wb"); fwrite(p.data(), 12, p.size(), o); fclose(o); }
static const V at0{-.12f, 0, 0};
/** Lights, their tree, how far they shine, and a brightness that suits the picture. */
static void world(int NL) {
  for (int i = 0; i < NL; i++) { float hot = h2(i, 5, 90); F3 c = hot > .6f ? F3{.65f, .85f, 1.4f} : F3{1.35f, 1.f, .55f}; L.push_back({{G0.x + .2f + h2(i, 1, 90) * 3.8f, G0.y + .1f + h2(i, 2, 90) * 2.5f, .6f + h2(i, 3, 90) * 3.4f}, c * (.0025f * powf(h2(i, 4, 90) + .004f, -1.1f))}); }
  float run = 0; for (auto& l : L) SUMS.push_back(run += lum3(l.I)); std::vector<int> all(NL); for (int i = 0; i < NL; i++) all[i] = i; grow(all);
  SHADE.resize((size_t)NL * GX * GY * GZ); rows(NL, [&](int i) { for (int z = 0; z < GZ; z++) for (int y = 0; y < GY; y++) for (int x = 0; x < GX; x++) { V p{G0.x + (G1.x - G0.x) * x / (GX - 1), G0.y + (G1.y - G0.y) * y / (GY - 1), G0.z + (G1.z - G0.z) * z / (GZ - 1)}, d = L[i].at - p; float s = 0; for (int k = 0; k < 10; k++) s += density(p + d * ((k + .5f) / 10)); SHADE[(((size_t)i * GZ + z) * GY + y) * GX + x] = expf(-1.1f * s / 10 * sqrtf(dd(d))); } });
  { Rng u{1}; double s = 0; for (int y = 2; y < TH; y += 6) for (int x = 2; x < TW; x += 6) s += lum3(ray(at0, 2 * x, 2 * y, .5f, 60, whole, u).e); GAIN = .22 / (s / (12 * 16)); }
}
#ifndef WORLD_ONLY
int main(int ac, char** av) {
  std::string out = ac > 1 ? av[1] : "out"; mkdir(out.c_str(), 0755); if (ac > 2) SHADOW = atof(av[2]); if (ac > 3) BUDGET = atoi(av[3]); int NL = ac > 4 ? atoi(av[4]) : 300;
  if (getenv("LANES")) LANES = atof(getenv("LANES"));
  world(NL);
  struct P { const char* name; float px, ahead; int stop; } paths[] = {{"still", 0, 0, 0}, {"sideways 1.5 texels", 1.5f, 0, 0}, {"sideways 6 texels", 6, 0, 0}, {"ahead", .2f, .012f, 0}, {"stop", 1.5f, 0, 12}};
  struct M { const char* name; Way way; } ways[] = {{"every light", whole}, {"cut", cut}, {"reservoir", reservoir}, {"down the tree", descend}};
  int F = 26; auto eyeAt = [&](const P& p, int f) { if (p.stop) f = std::min(f, p.stop); return at0 + V{f * p.px * 2 * 1.2f / FOCAL, 0, f * p.ahead}; };
  // The cut at its best: the way of lighting a branch that puts whole rays nearest the exact answer, seen from two places on the paths.
  { struct T { V eye; float x, y; F3 e; }; std::vector<T> to; Rng u{7}; for (V from : {at0, at0 + V{.05f, 0, .15f}}) for (int y = 3; y < TH; y += 7) for (int x = 3; x < TW; x += 7) to.push_back({from, 2.f * x, 2.f * y, ray(from, 2 * x, 2 * y, .5f, 60, whole, u).e});
    float best = 1e30, keep = 0; bool real = true; for (int way = 0; way < 2; way++) for (float c : {0.f, .005f, .01f, .02f, .05f, .1f, .2f, .35f, .6f, 1.f}) { WIDE = c; REAL = way; double e = 0; for (auto& t : to) { float d = level(lum3(ray(t.eye, t.x, t.y, .5f, 60, cut, u).e)) - level(lum3(t.e)); e += d * d; } if (e < best) best = e, keep = c, real = way; } WIDE = keep; REAL = real; printf("the cut's best case: branches shine from their %s, softening %g, %.1f levels off over whole rays\n", real ? "strongest light" : "middle", keep, sqrt(best / to.size())); }
  printf("%d lights; a shadow costs %g light tests, budget %d a sample: cut of about %d branches; %d reservoirs of %d; %d ways down\n", NL, SHADOW, BUDGET, (int)((BUDGET + 1) / (2 + SHADOW)), std::max(1, (int)(BUDGET / 2 / SHADOW)), (int)((BUDGET - std::max(1, (int)(BUDGET / 2 / SHADOW)) * SHADOW) / std::max(1, (int)(BUDGET / 2 / SHADOW))), std::max(1, (int)(BUDGET / (2 * ceilf(log2f(NL)) + SHADOW))));
  for (auto& p : paths) { int from = p.stop ? p.stop + 1 : F / 2; std::vector<std::vector<F3>> truth(F);
    for (int f = from - 1; f < F; f++) { V e = eyeAt(p, f); if (f > from - 1 && dd(e - eyeAt(p, f - 1)) == 0) { truth[f] = truth[f - 1]; continue; } truth[f].resize(TW * TH); rows(TH, [&](int y) { for (int x = 0; x < TW; x++) { Rng u{1}; F3 s{0, 0, 0}; for (int j = 0; j < 9; j++) s = s + ray(e, 2 * (x + (j % 3 + .5f) / 3), 2 * (y + (j / 3 + .5f) / 3), (j + .5f) / 9, 80, whole, u).e * (1 / 9.f); truth[f][y * TW + x] = s; } }); }
    printf("%s\n", p.name); save(out + "/" + p.name + "-true.f32", truth[F - 1]);
    for (auto& m : ways) { Layers La; double e2[3] = {}, d2[3] = {}, mean[3] = {}; long n = 0, dn = 0; std::vector<F3> before[3];
      for (int f = 0; f < F; f++) { V e = eyeAt(p, f); Marched q = frame(e, f, m.way); std::vector<F3> img[3] = {q.e, tent(q.e), La.run(q, e, 32, 2, .6f)}; if (f < from - 1) continue;
        for (int k = 0; k < 3; k++) { for (int y = 6; y < TH - 6; y++) for (int x = 6; x < TW - 6; x++) { int i = y * TW + x; auto lv = [&](const F3& c) { return level(lum3(c)); }; float er = lv(img[k][i]) - lv(truth[f][i]); if (f >= from) { e2[k] += er * er; mean[k] += lum3(img[k][i]) / fmaxf(lum3(truth[f][i]), 1e-6f) * lum3(truth[f][i]); if (!k) n++; float g = er - (lv(before[k][i]) - lv(truth[f - 1][i])); d2[k] += g * g; if (!k) dn++; } } before[k] = img[k]; }
        if (f == F - 1) for (int k = 0; k < 3; k++) save(out + "/" + p.name + "-" + m.name + "-" + std::to_string(k) + ".f32", img[k]); }
      double tm = 0; for (int f = from; f < F; f++) for (int y = 6; y < TH - 6; y++) for (int x = 6; x < TW - 6; x++) tm += lum3(truth[f][y * TW + x]);
      printf("  %-14s", m.name); const char* nm[3] = {"raw", "tent", "layers"}; for (int k = 0; k < 3; k++) printf("  %s %6.2f / %5.2f (%+5.1f%%)", nm[k], sqrt(e2[k] / n), sqrt(d2[k] / dn), 100 * (mean[k] / tm - 1)); printf("\n"); fflush(stdout); }
  }
}
#endif
