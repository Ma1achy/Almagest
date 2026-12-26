// Standard problems with known answers. Prints one line each and returns the number that fail.
#include "gas.hpp"
static int bad = 0; static void say(const char* n, double got, double want, double tol) { bool ok = std::fabs(got / want - 1) <= tol; bad += !ok; printf("%-58s %9.4f  known %9.4f  %s\n", n, got, want, ok ? "ok" : "FAIL"); }
int main() {
  { Gas g(400, 1, 1, 1 / 400.f); g.gamma = 1.4f; for (int i = 0; i < 400; i++) g.set(i, i < 200 ? 1 : .125f, 0, 0, 0, i < 200 ? 1 : .1f, 0); while (g.t < .2) g.advance(std::min(g.dtMax(.4f), float(.2 - g.t) + 1e-7f));
    say("Shock tube: density behind the contact", g.q[RHO][int(.60 * 400)], .4263, .01); say("Shock tube: density behind the shock", g.q[RHO][int(.78 * 400)], .2656, .01); say("Shock tube: speed of the plateau", g.q[MX][280] / g.q[RHO][280], .9275, .01); }
  { Gas g(400, 1, 1, 1 / 400.f); g.alpha = 2; g.lo[0] = MIRROR; double E = 1, r0 = 6 / 400.; g.floorP = 1e-7f; for (int i = 0; i < 400; i++) g.set(i, 1, 0, 0, 0, i < 6 ? (2 / 3.) * E / (4.18879 * r0 * r0 * r0) : 1e-6, 0); double T = .25; while (g.t < T) g.advance(std::min(g.dtMax(.4f), float(T - g.t) + 1e-7f));
    int im = 0; for (int i = 0; i < 400; i++) if (g.q[RHO][i] > g.q[RHO][im]) im = i; double e = 0; for (int i = 0; i < 400; i++) { double a = i / 400., b = a + 1 / 400.; e += g.q[EN][i] * 4.18879 * (b * b * b - a * a * a); }
    say("Point blast (sphere): radius at t = 0.25", g.pos(im), 1.1517 * std::pow(T * T, .2), .015); say("Point blast: peak density", g.q[RHO][im], 4, .12); say("Point blast: energy kept", e, 1, .01); }
  { int N = 128; Gas g(N, N, N, 1.f / N); for (int d = 0; d < 3; d++) g.lo[d] = MIRROR; g.floorP = 1e-7f; double n = 0; for (int k = 0; k < N; k++) for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) if (i * i + j * j + k * k + i + j + k < 24.25) n++; double p = 2 / 3. / (8 * n / std::pow(N, 3));
    for (int k = 0; k < N; k++) for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) g.set(g.at(i, j, k), 1, 0, 0, 0, i * i + j * j + k * k + i + j + k < 24.25 ? p : 1e-6, 0); double T = .25; while (g.t < T) g.advance(std::min(g.dtMax(.35f), float(T - g.t) + 1e-7f));
    auto front = [&](float a, float b, float c) { float best = 0, r = 0; for (float s = 0; s < .99f; s += .3f / N) { float d = g.q[RHO][g.at(int(a * s * N), int(b * s * N), int(c * s * N))]; if (d > best) { best = d; r = s; } } return r; }; float ax = front(1, 0, 0), di = front(.57735f, .57735f, .57735f), wa = 1.1517 * std::pow(T * T, .2);
    say("Point blast (3 dimensions): radius along an axis", ax, wa, .03); say("Point blast (3 dimensions): along the diagonal / axis", di / ax, 1, .025); }
  for (float kk : {1.f, 2.f}) { // Two layers in a downward pull; the edge is smoothed over delta, which slows growth: s^2 = A g k / (1 + A k delta).
    int W = 64, H = 256; Gas g(W, H, 1, 1.f / W); g.lo[0] = g.hi[0] = LOOP; g.lo[1] = g.hi[1] = MIRROR; float r1 = 1, r2 = 3, G0 = .1f, P0 = 10, del = .03f, k = 2 * M_PI * kk; auto rho = [&](float y) { return r1 + (r2 - r1) * .5f * (1 + std::tanh(y / del)); }; double P = P0; std::vector<float> pr(H); for (int j = 0; j < H; j++) { float y = (j + .5f) / W - 2; P -= G0 * rho(y) / W * (j ? 1 : .5); pr[j] = P; }
    for (int j = 0; j < H; j++) for (int i = 0; i < W; i++) { float x = (i + .5f) / W, y = (j + .5f) / W - 2; g.set(g.at(i, j, 0), rho(y), 0, 1e-3f * std::cos(k * x) * std::exp(-k * std::fabs(y)), 0, pr[j], 0); }
    auto amp = [&] { double a = 0; int j = H / 2; for (int i = 0; i < W; i++) a += g.q[MY][g.at(i, j, 0)] / g.q[RHO][g.at(i, j, 0)] * std::cos(k * (i + .5f) / W); return 2 * a / W; };
    double t1 = 0, a1 = 0, t2 = 0, a2 = 0; while (g.t < 5) { float dt = g.dtMax(.4f); g.pull(1, -G0, dt); g.advance(dt); if (!t1 && g.t > 2.5) { t1 = g.t; a1 = amp(); } } t2 = g.t; a2 = amp(); double A = .5; say("Heavy over light: growth rate", std::log(a2 / a1) / (t2 - t1), std::sqrt(A * G0 * k / (1 + A * k * del)), .12); }
  printf("%d failed\n", bad); return bad;
}
