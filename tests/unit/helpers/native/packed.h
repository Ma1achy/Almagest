template <class T, class V> struct Packed3 {
  using P = T __attribute__((ext_vector_type(2)));
  T x, y, z;
  __declspec(property(get = pair)) P xy;
  P pair() const { return P{x, y}; }
  Packed3() = default;
  Packed3(V v) : x(v.x), y(v.y), z(v.z) {}
#define PACKED_OP(op) \
  friend V operator op(Packed3 a, V b) { return V(a) op b; } \
  friend V operator op(V a, Packed3 b) { return a op V(b); } \
  friend V operator op(Packed3 a, Packed3 b) { return V(a) op V(b); }
  PACKED_OP(+) PACKED_OP(-) PACKED_OP(*) PACKED_OP(/)
#undef PACKED_OP
  friend V operator*(Packed3 a, T b) { return V(a) * b; }
  friend V operator*(T a, Packed3 b) { return a * V(b); }
  friend V operator/(Packed3 a, T b) { return V(a) / b; }
  operator V() const { return V{x, y, z}; }
  T& operator[](int i) { return i == 0 ? x : i == 1 ? y : z; }
  T operator[](int i) const { return i == 0 ? x : i == 1 ? y : z; }
};
template <class T, class V> constexpr int N<Packed3<T, V>> = 3;
namespace metal {
using packed_float3 = Packed3<float, float3>;
using packed_int3 = Packed3<int, int3>;
using packed_uint3 = Packed3<uint, uint3>;
}
