// As much of Metal's library as naga writes for the shaders of the tests, on the processor.
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <type_traits>
#include <vector>
#ifdef REFERENCE
#define float double
#endif
#define kernel
#define device
#define constant const
#define thread
#define threadgroup
typedef uint32_t uint; typedef unsigned char uchar; typedef unsigned short ushort;
#define VEC(T) typedef T T##2 __attribute__((ext_vector_type(2))); typedef T T##3 __attribute__((ext_vector_type(3))); typedef T T##4 __attribute__((ext_vector_type(4)));
VEC(float) VEC(int) VEC(uint)
// source: OURS, measured on Apple clang 21: with -O2 a row of three packed bools reads its neighbours' truths, so each truth has a byte of its own
#define TRUTH signed char
typedef TRUTH bool2 __attribute__((ext_vector_type(2))); typedef TRUTH bool3 __attribute__((ext_vector_type(3))); typedef TRUTH bool4 __attribute__((ext_vector_type(4)));
template <class V> struct Of; template <class V> constexpr int N = 0;
#define OF(T) template <> struct Of<T##2> { typedef T E; typedef int2 I; typedef bool2 B; }; template <> struct Of<T##3> { typedef T E; typedef int3 I; typedef bool3 B; }; template <> struct Of<T##4> { typedef T E; typedef int4 I; typedef bool4 B; }; template <> constexpr int N<T##2> = 2; template <> constexpr int N<T##3> = 3; template <> constexpr int N<T##4> = 4;
OF(float) OF(int) OF(uint) OF(bool)
#ifdef REFERENCE
template <> constexpr int N<decltype(float2{} == float2{})> = 2;
template <> constexpr int N<decltype(float3{} == float3{})> = 3;
template <> constexpr int N<decltype(float4{} == float4{})> = 4;
#endif
#include "packed.h"
namespace metal {
inline uint reverse_bits(uint x) { return __builtin_bitreverse32(x); }
inline uint ctz(uint x) { return x ? __builtin_ctz(x) : 32; }
typedef uint atomic_uint;
enum memory_order { memory_order_relaxed };
inline uint atomic_fetch_add_explicit(volatile atomic_uint* at, uint more, memory_order) { return __atomic_fetch_add(at, more, __ATOMIC_RELAXED); }
inline uint atomic_load_explicit(const volatile atomic_uint* at, memory_order) { return __atomic_load_n(at, __ATOMIC_RELAXED); }
inline void atomic_store_explicit(volatile atomic_uint* at, uint now, memory_order) { __atomic_store_n(at, now, __ATOMIC_RELAXED); }
inline uint atomic_fetch_max_explicit(volatile atomic_uint* at, uint other, memory_order) { uint was = __atomic_load_n(at, __ATOMIC_RELAXED); while (was < other && !__atomic_compare_exchange_n(at, &was, other, false, __ATOMIC_RELAXED, __ATOMIC_RELAXED)) {} return was; }
inline float atan2(float y, float x) { return std::atan2(y, x); }
using ::float2; using ::float3; using ::float4; using ::int2; using ::int3; using ::int4; using ::uint2; using ::uint3; using ::uint4; using ::bool2; using ::bool3; using ::bool4;
#define EACH template <class V, int n = N<V>, class = std::enable_if_t<(n > 0)>>
#define ONE(f, e) static inline float f(float x) { return e; } EACH static inline V f(V v) { V o; for (int i = 0; i < n; i++) { float x = v[i]; o[i] = e; } return o; }
ONE(ceil, std::ceil(x))
ONE(floor, std::floor(x)) ONE(rint, std::nearbyint(x)) ONE(exp, std::exp(x)) ONE(log, std::log(x)) ONE(log2, std::log2(x)) ONE(sqrt, std::sqrt(x)) ONE(rsqrt, float(1.0) / std::sqrt(x)) ONE(tan, std::tan(x)) ONE(exp2, std::exp2(x)) ONE(cos, std::cos(x)) ONE(sin, std::sin(x)) ONE(acos, std::acos(x)) ONE(fract, x - std::floor(x)) ONE(tanh, std::tanh(x))
ONE(sinh, std::sinh(x)) ONE(cosh, std::cosh(x)) ONE(asin, std::asin(x)) ONE(asinh, std::asinh(x)) ONE(sign, float((x > 0) - (x < 0)))
template <class T> static inline T abs(T x) { if constexpr (std::is_arithmetic_v<T>) return x < 0 ? -x : x; else { T o; for (int i = 0; i < N<T>; i++) o[i] = x[i] < 0 ? -x[i] : x[i]; return o; } }
#define TWO(f, e) static inline float f(float a, float b) { return e; } static inline uint f(uint a, uint b) { return e; } static inline int f(int a, int b) { return e; } EACH static inline V f(V u, V v) { V o; for (int i = 0; i < n; i++) { auto a = u[i], b = v[i]; o[i] = e; } return o; }
TWO(max, a > b ? a : b) TWO(min, a < b ? a : b)
static inline float frexp(float x, int& e) { return std::frexp(x, &e); } EACH static inline V frexp(V x, typename Of<V>::I& e) { V o; for (int i = 0; i < n; i++) { int k; o[i] = std::frexp(x[i], &k); e[i] = k; } return o; }
static inline float ldexp(float x, int e) { return std::ldexp(x, e); } EACH static inline V ldexp(V x, typename Of<V>::I e) { V o; for (int i = 0; i < n; i++) o[i] = std::ldexp(x[i], e[i]); return o; }
static inline float pow(float a, float b) { return std::pow(a, b); } EACH static inline V pow(V a, V b) { V o; for (int i = 0; i < n; i++) o[i] = std::pow(a[i], b[i]); return o; }
template <class T, class A, class B> static inline T clamp(T x, A a, B b) { return min(max(x, (T)a), (T)b); }
template <class T> static inline T saturate(T x) { return clamp(x, 0.0f, 1.0f); }
template <class T, class S> static inline T mix(T a, T b, S t) { return a + (b - a) * t; }
EACH static inline float dot(V a, V b) { float s = 0; for (int i = 0; i < n; i++) s += a[i] * b[i]; return s; }
EACH static inline float length(V a) { return std::sqrt(dot(a, a)); } EACH static inline V normalize(V a) { return a / length(a); }
EACH static inline V refract(V i, decltype(V()) n0, float eta) { float d = dot(n0, i), k = 1.0f - eta * eta * (1.0f - d * d); return k < 0.0f ? V(0.0f) : eta * i - (eta * d + std::sqrt(k)) * n0; }
static inline float3 cross(float3 a, float3 b) { return float3{a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
template <class T> static inline T smoothstep(T a, T b, T x) { T t = clamp((x - a) / (b - a), (T)0.0f, (T)1.0f); return t * t * (3.0f - 2.0f * t); }
template <class T, class C> static inline T select(T a, T b, C c) { if constexpr (std::is_arithmetic_v<C>) return c ? b : a; else { T o; for (int i = 0; i < N<T>; i++) o[i] = c[i] ? b[i] : a[i]; return o; } }
  template <class T> static inline T step(T edge, T x) { if constexpr (std::is_arithmetic_v<T>) return x < edge ? 0.0f : 1.0f; else { T o; for (int i = 0; i < N<T>; i++) o[i] = x[i] < edge[i] ? 0.0f : 1.0f; return o; } }
template <class C> static inline bool all(C c) { if constexpr (std::is_same_v<C, bool>) return c; else { bool r = true; for (int i = 0; i < N<C>; i++) r = r && c[i]; return r; } }
template <class C> static inline bool any(C c) { if constexpr (std::is_same_v<C, bool>) return c; else { bool r = false; for (int i = 0; i < N<C>; i++) r = r || c[i]; return r; } }
static inline float2 unpack_snorm2x16_to_float(uint w) { auto f = [](int16_t x) { float q = x / 32767.0f; return q < -1 ? -1.0f : q; }; return float2{f((int16_t)(w & 0xffff)), f((int16_t)(w >> 16))}; }
// source: WGSL 17.9, pack2x16unorm, each part held between nought and one and rounded to 65535 steps
static inline uint pack_float_to_unorm2x16(float2 v) { uint w = 0; for (int i = 0; i < 2; i++) { float x = v[i] < 0 ? 0 : v[i] > 1 ? 1 : v[i]; w |= uint(0.5f + 65535.0f * x) << (16 * i); } return w; }
// source: WGSL 17.9, pack2x16snorm, each part held between minus one and one and rounded to 32767 steps
static inline uint pack_float_to_snorm2x16(float2 v) { uint w = 0; for (int i = 0; i < 2; i++) { float x = v[i] < -1 ? -1 : v[i] > 1 ? 1 : v[i]; w |= (uint(int(std::floor(0.5f + 32767.0f * x))) & 0xffffu) << (16 * i); } return w; }
static inline float2 unpack_unorm2x16_to_float(uint w) { return float2{(w & 0xffff) / 65535.0f, (w >> 16) / 65535.0f}; }
// source: WGSL 17.9, pack4x8unorm, each part held between nought and one and rounded to 255 steps
static inline uint pack_float_to_unorm4x8(float4 v) { uint w = 0; for (int i = 0; i < 4; i++) { float x = v[i] < 0 ? 0 : v[i] > 1 ? 1 : v[i]; w |= uint(0.5f + 255.0f * x) << (8 * i); } return w; }
static inline float4 unpack_unorm4x8_to_float(uint w) { return float4{(w & 255) / 255.0f, (w >> 8 & 255) / 255.0f, (w >> 16 & 255) / 255.0f, (w >> 24) / 255.0f}; }
static inline float4 unpack_snorm4x8_to_float(uint w) { auto f = [w](int by) { float q = (int8_t)(w >> by & 255) / 127.0f; return q < -1 ? -1.0f : q; }; return float4{f(0), f(8), f(16), f(24)}; }
static inline float half_of(uint h) { int e = h >> 10 & 31; float m = h & 1023, v = e ? std::ldexp(1 + m / 1024, e - 15) : std::ldexp(m, -24); return h & 0x8000 ? -v : v; }
template <class V, class A> static inline void lay(V& o, int& i, A a) { if constexpr (N<A> > 0) { for (int k = 0; k < N<A>; k++) o[i++] = a[k]; } else o[i++] = a; }
template <class V, class... A> static inline V make(A... a) { V o; int i = 0; (lay(o, i, a), ...); if (i == 1) for (; i < N<V>; i++) o[i] = o[0]; return o; }
}
namespace metal {
struct float3x3 { float3 c[3]; float3x3() : c{} {} float3x3(float3 x, float3 y, float3 z) : c{x, y, z} {} float3& operator[](int i) { return c[i]; } const float3& operator[](int i) const { return c[i]; } };
struct float2x3 { float3 c[2]; float2x3() : c{} {} float2x3(float3 x, float3 y) : c{x, y} {} float3& operator[](int i) { return c[i]; } const float3& operator[](int i) const { return c[i]; } };
struct float2x4 { float4 c[2]; float2x4() : c{} {} float2x4(float4 x, float4 y) : c{x, y} {} float4& operator[](int i) { return c[i]; } const float4& operator[](int i) const { return c[i]; } };
struct float2x2 { float2 c[2]; float2x2() : c{} {} float2x2(float2 x, float2 y) : c{x, y} {} float2x2(float a, float b, float d, float e) : c{{a, b}, {d, e}} {} float2& operator[](int i) { return c[i]; } const float2& operator[](int i) const { return c[i]; } };
static inline float2 operator*(const float2x2& m, float2 v) { return m.c[0] * v.x + m.c[1] * v.y; }
static inline float2 operator*(float2 v, const float2x2& m) { return float2{dot(v, m.c[0]), dot(v, m.c[1])}; }
static inline float3 operator*(const float3x3& m, float3 v) { return m.c[0] * v.x + m.c[1] * v.y + m.c[2] * v.z; }
static inline float3x3 operator*(const float3x3& m, float s) { return {m.c[0] * s, m.c[1] * s, m.c[2] * s}; }
static inline float2x4 operator*(const float2x4& m, float s) { return {m.c[0] * s, m.c[1] * s}; }
}
#ifdef REFERENCE
// a number in the shader's memory has 32 bits, whatever it is reckoned in
template <class T, class U> static inline T as_type(U u) {
  T t;
  if constexpr (sizeof(T) == sizeof(U)) memcpy(&t, &u, sizeof t);
  else {
    using Single = decltype(0.0f);
    constexpr int n = N<T> > 0 ? N<T> : 1;
    for (int i = 0; i < n; i++) {
      Single x;
      if constexpr (sizeof(T) > sizeof(U)) { uint w; if constexpr (N<U> > 0) w = u[i]; else w = u; memcpy(&x, &w, 4); if constexpr (N<T> > 0) t[i] = x; else t = x; }
      else { if constexpr (N<U> > 0) x = u[i]; else x = u; uint w; memcpy(&w, &x, 4); if constexpr (N<T> > 0) t[i] = w; else t = w; }
    }
  }
  return t;
}
#else
template <class T, class U> static inline T as_type(U u) { static_assert(sizeof(T) == sizeof(U)); T t; memcpy(&t, &u, sizeof t); return t; }
#endif
struct half2 { float x, y; half2(float a, float b) : x(a), y(b) {} explicit half2(float2 v) : x(v.x), y(v.y) {} operator float2() const { return float2{x, y}; } };
static inline uint half_bits(float x) { const _Float16 h = (_Float16)x; unsigned short w; __builtin_memcpy(&w, &h, 2); return w; }
template <> inline uint as_type<uint, half2>(half2 h) { return half_bits(h.x) | half_bits(h.y) << 16; }
template <> inline half2 as_type<half2, uint>(uint w) { return {metal::half_of(w & 0xffff), metal::half_of(w >> 16)}; }
static std::vector<uint32_t> words(const char* p) { FILE* f = fopen(p, "rb"); fseek(f, 0, SEEK_END); std::vector<uint32_t> b(ftell(f) / 4); rewind(f); fread(b.data(), 4, b.size(), f); fclose(f); return b; }

namespace metal {
#define WITH_PACKED(f) template<class T, class V> inline auto f(Packed3<T,V> a, V b) { return f(V(a), b); } template<class T, class V> inline auto f(V a, Packed3<T,V> b) { return f(a, V(b)); }
WITH_PACKED(max) WITH_PACKED(min) WITH_PACKED(dot)
#undef WITH_PACKED
template <class S> inline float3 mix(packed_float3 a, float3 b, S t) { return mix(float3(a), b, t); }
template <class S> inline float3 mix(float3 a, packed_float3 b, S t) { return mix(a, float3(b), t); }
}
