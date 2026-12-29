// The split blur on top of the layered average: each ray laid down on the full-size picture where it was fired, with the stars' own small
// spot, as what it adds to the layers' picture; against the layers' picture stretched to full size, and against today's.
// split <out dir>
#define WORLD_ONLY
#include "lights.cpp"
static const int FW = 2 * TW, FH = 2 * TH; typedef std::vector<F3> Pic;
template<class T> static T bil(const std::vector<T>& a, int w, int h, float x, float y) { int i = floorf(x), j = floorf(y); float f = x - i, g = y - j; auto c = [&](int p, int q) { return a[std::clamp(q, 0, h - 1) * w + std::clamp(p, 0, w - 1)]; }; return c(i, j) * ((1 - f) * (1 - g)) + c(i + 1, j) * (f * (1 - g)) + c(i, j + 1) * ((1 - f) * g) + c(i + 1, j + 1) * (f * g); }
static Pic wide(const Pic& a) { Pic o(FW * FH); for (int y = 0; y < FH; y++) for (int x = 0; x < FW; x++) o[y * FW + x] = bil(a, TW, TH, x * .5f - .25f, y * .5f - .25f); return o; }
/** A telescope's spread as a Gaussian of this variance (pixels squared, each way). */
static Pic blur(const Pic& a, float var) { if (var <= 0) return a; Pic b = a, c = a; float k[13], s = 0; for (int i = -6; i <= 6; i++) s += k[i + 6] = expf(-i * i / (2 * var)); for (float& v : k) v /= s;
  for (int y = 0; y < FH; y++) for (int x = 0; x < FW; x++) { F3 t{0, 0, 0}; for (int i = -6; i <= 6; i++) t = t + a[y * FW + std::clamp(x + i, 0, FW - 1)] * k[i + 6]; b[y * FW + x] = t; }
  for (int y = 0; y < FH; y++) for (int x = 0; x < FW; x++) { F3 t{0, 0, 0}; for (int i = -6; i <= 6; i++) t = t + b[std::clamp(y + i, 0, FH - 1) * FW + x] * k[i + 6]; c[y * FW + x] = t; } return c; }
struct Kept { F3 r; float w, r2, n; }; static Kept operator*(Kept a, float k) { return {a.r * k, a.w * k, a.r2 * k, a.n * k}; } static Kept operator+(Kept a, Kept b) { return {a.r + b.r, a.w + b.w, a.r2 + b.r2, a.n + b.n}; }
/** What rays add to a picture D of texels, by the pixel; kept over frames and carried along with the depth most light comes from. */
struct Laid { std::vector<Kept> old; V past{};
  void add(const Marched& m, const Pic& D, V eye, int f, float most, bool still) {
    std::vector<Kept> now(FW * FH, Kept{{0, 0, 0}, 0, 0, 0});
    if (!old.empty()) rows(FH, [&](int y) { for (int x = 0; x < FW; x++) { int i = std::clamp(x / 2, 0, TW - 1), j = std::clamp(y / 2, 0, TH - 1); float z = m.a.at(i, j).w, px = x, py = y; // where this pixel's light was last frame
      if (!still) { float X = eye.x + (x + .5f - TW) / FOCAL * z, Y = eye.y + (y + .5f - TH) / FOCAL * z, Z = eye.z + z; px = (X - past.x) / (Z - past.z) * FOCAL + TW - .5f; py = (Y - past.y) / (Z - past.z) * FOCAL + TH - .5f; }
      if (px < 0 || py < 0 || px > FW - 1 || py > FH - 1) continue; Kept k = still ? old[y * FW + x] : bil(old, FW, FH, px, py); now[y * FW + x] = k * std::min(1.f, most / fmaxf(k.w, 1e-6f)); } });
    for (int y = 0; y < TH; y++) for (int x = 0; x < TW; x++) { float j[2]; int b[2] = {2, 3}; for (int d = 0; d < 2; d++) { j[d] = hal(f % 4096 + 1, b[d]) + h2(x, y, 32 + d); j[d] -= floorf(j[d]); }
      float px = 2 * (x + j[0]), py = 2 * (y + j[1]); F3 r = m.e[y * TW + x] + bil(D, TW, TH, px / 2 - .5f, py / 2 - .5f) * -1.f; float l = lum3(r);
      for (int v = (int)floorf(py - 2); v <= (int)floorf(py + 2); v++) for (int u = (int)floorf(px - 2); u <= (int)floorf(px + 2); u++) { if (u < 0 || v < 0 || u >= FW || v >= FH) continue; float w = spline(u + .5f - px) * spline(v + .5f - py); if (w <= 0) continue; Kept& k = now[v * FW + u]; k.r = k.r + r * w; k.w += w; k.r2 += w * l * l; k.n += w * w; } }
    old = now; past = eye; }
  /** The picture: all of what the rays add, or only the part their own spread does not explain. */
  Pic show(const Pic& D, bool sure) const { Pic o = wide(D); if (old.empty()) return o; std::vector<float> S(FW * FH), N(FW * FH);
    for (int i = 0; i < FW * FH; i++) { const Kept& k = old[i]; if (k.w < 1e-4f) continue; float m = lum3(k.r) / k.w; S[i] = m * m; N[i] = fmaxf(k.r2 / k.w - m * m, 0) * std::min(1.f, k.n / (k.w * k.w)); }
    for (int y = 0; y < FH; y++) for (int x = 0; x < FW; x++) { const Kept& k = old[y * FW + x]; if (k.w < 1e-4f) continue; float g = 1; if (sure) { float s = 0, n = 0; for (int v = -2; v <= 2; v++) for (int u = -2; u <= 2; u++) { int q = std::clamp(y + v, 0, FH - 1) * FW + std::clamp(x + u, 0, FW - 1); s += S[q]; n += N[q]; } g = s > 0 ? fmaxf(0, 1 - n / s) : 0; }
      F3& p = o[y * FW + x]; p = p + k.r * (g / k.w); p = {fmaxf(p.x, 0), fmaxf(p.y, 0), fmaxf(p.z, 0)}; } return o; } };
/** The layers' picture with another column: the same light a unit of what the dust takes away, so its mean over noisy rays is the mean column's. */
static Pic recolour(const Pic& D, const Pic& tau, const Pic& laid) { Pic o = wide(D), t = wide(tau); for (int i = 0; i < FW * FH; i++) { float a = fmaxf(t[i].x, 1e-4f), b = fmaxf(laid[i].x, 0); F3 p = ex(a), q = ex(b); o[i] = {o[i].x * (1 - q.x) / (1 - p.x), o[i].y * (1 - q.y) / (1 - p.y), o[i].z * (1 - q.z) / (1 - p.z)}; } return o; }
int main(int ac, char** av) {
  std::string out = ac > 1 ? av[1] : "out"; mkdir(out.c_str(), 0755); if (getenv("LANES")) LANES = atof(getenv("LANES")); world(40);
  struct P { const char* name; float px, ahead; int stop; } paths[] = {{"held", 0, 0, 0}, {"sideways 1.5 px", .75f, 0, 0}, {"sideways 6 px", 3, 0, 0}, {"ahead", .1f, .006f, 0}, {"stop", 1.5f, 0, 20}};
  const char* names[] = {"today", "layers", "layers + rays laid", "layers + rays, if sure", "layers + columns laid", "layers + columns, if sure"}; const float spreads[] = {0, 2.f / 2.3548f}; const int F = 34, WAYS = 6;
  for (auto& p : paths) { auto eyeAt = [&](int f) { if (p.stop) f = std::min(f, p.stop); return at0 + V{f * p.px * 2 * 1.2f / FOCAL, 0, f * p.ahead}; }; int from = p.stop ? p.stop + 1 : F - 8; std::vector<Pic> truth(F);
    for (int f = from - 1; f < F; f++) { V e = eyeAt(f); if (f > from - 1 && dd(e - eyeAt(f - 1)) == 0) { truth[f] = truth[f - 1]; continue; } truth[f].resize(FW * FH); rows(FH, [&](int y) { for (int x = 0; x < FW; x++) { Rng u{1}; F3 s{0, 0, 0}; for (int j = 0; j < 9; j++) s = s + ray(e, x + (j % 3 + .5f) / 3, y + (j / 3 + .5f) / 3, (j + .5f) / 9, 80, whole, u).e * (1 / 9.f); truth[f][y * FW + x] = s; } }); }
    Layers La; Laid laid, cols; Pic mean(TW * TH), before[WAYS][2]; int k = 0; double e2[WAYS][2] = {}, d2[WAYS][2] = {}; long n = 0, dn = 0;
    for (int f = 0; f < F; f++) { V e = eyeAt(f); bool still = f && dd(e - eyeAt(f - 1)) == 0; Marched q = frame(e, f, whole), fixed = still ? q : frame(e, 0, whole);
      if (!still) k = 0; if (k < 16) { k++; const Pic& s = still ? q.e : fixed.e; for (int i = 0; i < TW * TH; i++) mean[i] = mean[i] * ((k - 1.f) / k) + s[i] * (1.f / k); }
      Pic D = La.run(q, e, 32, 2, .6f); laid.add(q, D, e, f, 32, still);
      Pic Dt(TW * TH); Marched c = q; for (int i = 0; i < TW * TH; i++) { float v = w::out_c.p[i].x; Dt[i] = {v, v, v}; c.e[i] = {q.tau[i], q.tau[i], q.tau[i]}; } cols.add(c, Dt, e, f, 32, still); if (f < from - 1) continue;
      Pic img[WAYS] = {wide(k < 16 ? tent(mean) : mean), wide(D), laid.show(D, false), laid.show(D, true), recolour(D, Dt, cols.show(Dt, false)), recolour(D, Dt, cols.show(Dt, true))};
      for (int s = 0; s < 2; s++) { float var = spreads[s] * spreads[s]; Pic T = blur(truth[f], var), T0 = blur(truth[f - 1 < from - 1 ? f : f - 1], var);
        for (int w = 0; w < WAYS; w++) { Pic a = blur(img[w], w > 1 ? fmaxf(0, var - 1 / 3.f) : var); for (int y = 12; y < FH - 12; y++) for (int x = 12; x < FW - 12; x++) { int i = y * FW + x; float er = level(lum3(a[i])) - level(lum3(T[i])); if (f >= from) { e2[w][s] += er * er; float g = er - (level(lum3(before[w][s][i])) - level(lum3(T0[i]))); d2[w][s] += g * g; if (!w && !s) n++; } } before[w][s] = a; if (f == F - 1 && !s) save(out + "/" + p.name + "-" + names[w] + ".f32", a); } }
      if (f == F - 1) save(out + "/" + p.name + "-true.f32", truth[f]); }
    printf("%s\n", p.name); for (int w = 0; w < WAYS; w++) printf("  %-26s no spread: error %5.2f change %5.2f   spread 2 px: error %5.2f change %5.2f\n", names[w], sqrt(e2[w][0] / n), sqrt(d2[w][0] / n), sqrt(e2[w][1] / n), sqrt(d2[w][1] / n)); fflush(stdout); }
}
