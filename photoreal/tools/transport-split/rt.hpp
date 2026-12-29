// WGSL runtime for the CPU: clang ext vectors, sampling, storage.
#pragma once
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
#include <algorithm>
#include <type_traits>
#pragma clang diagnostic ignored "-Wunused-function"
#pragma clang diagnostic ignored "-Wunused-variable"
typedef unsigned int uint;
#define VT(T,N) typedef T T##N __attribute__((ext_vector_type(N)))
VT(float,2);VT(float,3);VT(float,4);VT(int,2);VT(int,3);VT(int,4);VT(uint,2);VT(uint,3);VT(uint,4);
struct packed3{float x,y,z;operator float3()const{return float3{x,y,z};}float2 xy()const{return float2{x,y};}};
static inline float3 operator-(float3 a,const packed3&b){return a-(float3)b;}
template<class T,int N>struct Arr{T v[N];Arr():v{}{}
 template<class...A,class=std::enable_if_t<sizeof...(A)==N&&(N>1)>>Arr(A...a):v{(T)a...}{}
 T&operator[](size_t i){return v[i];}const T&operator[](size_t i)const{return v[i];}};
static inline float to_f32(float x){return x;}static inline float to_f32(uint x){return (float)x;}static inline float to_f32(int x){return (float)x;}static inline float to_f32(bool x){return x;}
static inline uint to_u32(float x){return x<=0?0u:x>=4294967040.f?4294967295u:(uint)x;}static inline uint to_u32(int x){return (uint)x;}static inline uint to_u32(uint x){return x;}
static inline int to_i32(float x){return (int)x;}static inline int to_i32(uint x){return (int)x;}static inline int to_i32(int x){return x;}
#define MK(F,T,S) \
static inline T##2 mk2##F(S x){return T##2{(T)x,(T)x};}static inline T##3 mk3##F(S x){return T##3{(T)x,(T)x,(T)x};}static inline T##4 mk4##F(S x){return T##4{(T)x,(T)x,(T)x,(T)x};}
MK(f,float,float)MK(f,float,int)MK(f,float,uint)MK(f,float,double)MK(u,uint,uint)MK(u,uint,int)MK(i,int,int)MK(i,int,uint)
#define MC(F,T) template<class A,class B>static inline T##2 mk2##F(A a,B b){return T##2{(T)a,(T)b};}
template<class A,class B,class C,class=std::enable_if_t<std::is_arithmetic_v<A>&&std::is_arithmetic_v<B>&&std::is_arithmetic_v<C>>>static inline float3 mk3f(A a,B b,C c){return float3{(float)a,(float)b,(float)c};}
template<class A,class B,class C>static inline uint3 mk3u(A a,B b,C c){return uint3{(uint)a,(uint)b,(uint)c};}
MC(f,float)MC(u,uint)MC(i,int)
static inline float3 mk3f(float2 a,float b){return float3{a.x,a.y,b};}static inline float3 mk3f(float a,float2 b){return float3{a,b.x,b.y};}
static inline float3 mk3f(float3 a){return a;}static inline float3 mk3f(int3 a){return __builtin_convertvector(a,float3);}static inline float3 mk3f(uint3 a){return __builtin_convertvector(a,float3);}
static inline float2 mk2f(uint2 a){return __builtin_convertvector(a,float2);}static inline float2 mk2f(int2 a){return __builtin_convertvector(a,float2);}static inline float2 mk2f(float2 a){return a;}
static inline float4 mk4f(uint4 a){return __builtin_convertvector(a,float4);}static inline float4 mk4f(float4 a){return a;}
static inline float4 mk4f(float a,float b,float c,float d){return float4{a,b,c,d};}static inline float4 mk4f(float3 a,float b){return float4{a.x,a.y,a.z,b};}static inline float4 mk4f(float a,float3 b){return float4{a,b.x,b.y,b.z};}static inline float4 mk4f(float2 a,float2 b){return float4{a.x,a.y,b.x,b.y};}
static inline uint4 mk4u(uint a,uint b,uint c,uint d){return uint4{a,b,c,d};}
static inline uint3 mk3u(int3 a){return __builtin_convertvector(a,uint3);}static inline uint3 mk3u(uint3 a){return a;}
static inline uint3 octant(int3 m){return uint3{m.x?1u:0u,m.y?1u:0u,m.z?1u:0u};}
static inline int3 mk3i(float3 a){return __builtin_convertvector(a,int3);}static inline int3 mk3i(uint3 a){return __builtin_convertvector(a,int3);}static inline int3 mk3i(int3 a){return a;}
static inline int2 mk2i(uint2 a){return __builtin_convertvector(a,int2);}
static inline int3 mkb3(bool a,bool b,bool c){return int3{a?-1:0,b?-1:0,c?-1:0};}static inline int2 mkb2(bool a){return int2{a?-1:0,a?-1:0};}
struct Mat43{float3 c[4];float3&operator[](size_t i){return c[i];}const float3&operator[](size_t i)const{return c[i];}};
struct Mat33{float3 c[3];const float3&operator[](size_t i)const{return c[i];}float3&operator[](size_t i){return c[i];}};
struct Mat22{float2 c[2];};
static inline float3 operator*(const Mat43&m,float4 v){return m.c[0]*v.x+m.c[1]*v.y+m.c[2]*v.z+m.c[3]*v.w;}
static inline float3 operator*(const Mat33&m,float3 v){return m.c[0]*v.x+m.c[1]*v.y+m.c[2]*v.z;}
static inline float2 operator*(const Mat22&m,float2 v){return m.c[0]*v.x+m.c[1]*v.y;}
static inline Mat43 mkm43(float3 a,float3 b,float3 c,float3 d){return{{a,b,c,d}};}
static inline Mat33 mkm33(float a,float b,float c,float d,float e,float f,float g,float h,float i){return{{float3{a,b,c},float3{d,e,f},float3{g,h,i}}};}
static inline Mat22 mkm22(float a,float b,float c,float d){return{{float2{a,b},float2{c,d}}};}
template<class T>static constexpr bool isv=!std::is_arithmetic_v<T>;
#define U1(N,E) static inline float N(float x){return E;}static inline float2 N(float2 v){return float2{N(v.x),N(v.y)};}static inline float3 N(float3 v){return float3{N(v.x),N(v.y),N(v.z)};}static inline float4 N(float4 v){return float4{N(v.x),N(v.y),N(v.z),N(v.w)};}
namespace w{
U1(floor,::floorf(x))U1(exp,::expf(x))U1(exp2,::exp2f(x))U1(log,::logf(x))U1(log2,::log2f(x))U1(sqrt,::sqrtf(x))U1(abs,::fabsf(x))U1(cos,::cosf(x))U1(sin,::sinf(x))U1(tanh,::tanhf(x))U1(asinh,::asinhf(x))U1(ceil,::ceilf(x))U1(fract,x-::floorf(x))U1(sign,x>0?1.f:x<0?-1.f:0.f)U1(round,::rintf(x))U1(saturate,x<0?0.f:x>1?1.f:x)
static inline int abs(int x){return x<0?-x:x;}
static inline float pow(float a,float b){return ::powf(a,b);}static inline float atan2(float a,float b){return ::atan2f(a,b);}
template<class T>static inline T min_(T a,T b){return b<a?b:a;}template<class T>static inline T max_(T a,T b){return a<b?b:a;}
#define MM(T) static inline T min(T a,T b){return min_(a,b);}static inline T max(T a,T b){return max_(a,b);}
MM(float)MM(uint)MM(int)
#define MV(T,N) static inline T##N min(T##N a,T##N b){return b<a?b:a;}static inline T##N max(T##N a,T##N b){return a<b?b:a;}
MV(float,2)MV(float,3)MV(float,4)MV(uint,2)MV(int,2)
template<class T>static inline T clamp(T x,T a,T b){return min(max(x,a),b);}
static inline float mix(float a,float b,float t){return a*(1-t)+b*t;}
#define MX(N) static inline float##N mix(float##N a,float##N b,float t){return a*(1-t)+b*t;}static inline float##N mix(float##N a,float##N b,float##N t){return a*(1-t)+b*t;}
MX(2)MX(3)MX(4)
static inline float smoothstep(float a,float b,float x){float t=clamp((x-a)/(b-a),0.f,1.f);return t*t*(3-2*t);}
static inline float dot(float2 a,float2 b){return a.x*b.x+a.y*b.y;}static inline float dot(float3 a,float3 b){return a.x*b.x+a.y*b.y+a.z*b.z;}static inline float dot(float4 a,float4 b){return a.x*b.x+a.y*b.y+a.z*b.z+a.w*b.w;}
template<class T>static inline float length(T a){return ::sqrtf(dot(a,a));}
template<class T>static inline T select(T a,T b,bool c){return c?b:a;}
static inline float select(float a,int b,bool c){return c?b:a;}static inline float select(int a,float b,bool c){return c?b:a;}static inline int select(int a,int b,bool c){return c?b:a;}static inline uint select(uint a,uint b,bool c){return c?b:a;}static inline uint select(int a,uint b,bool c){return c?b:(uint)a;}
#define SV(T,N) static inline T##N select(T##N a,T##N b,int##N c){return c?b:a;}
SV(float,2)SV(float,3)SV(float,4)SV(uint,2)SV(uint,3)SV(uint,4)
static inline bool all(int2 a){return a.x&&a.y;}static inline bool all(int3 a){return a.x&&a.y&&a.z;}static inline bool any(int2 a){return a.x||a.y;}static inline bool any(int3 a){return a.x||a.y||a.z;}
static inline float h2f(uint16_t h){uint32_t s=(uint32_t)(h&0x8000)<<16,e=(h>>10)&31,m=h&1023,b;if(e==31)b=s|0x7f800000|m<<13;else if(e)b=s|(e+112)<<23|m<<13;else{float f=m*5.9604644775390625e-8f;return s?-f:f;}float f;memcpy(&f,&b,4);return f;}
static inline uint f2h(float f){uint x;memcpy(&x,&f,4);uint s=(x>>16)&0x8000;float a=std::fabs(f);if(a>=65520.f)return s|0x7c00;if(a<6.103515625e-5f)return s|(uint)std::lrint(a*16777216.f);int e;float m=std::frexp(a,&e);uint q=(uint)std::lrint(m*2048.f);if(q==2048){q=1024;e++;}return s|((uint)(e+14)<<10)+(q-1024);}
static inline uint pack2x16float(float2 v){return f2h(v.x)|(f2h(v.y)<<16);}
static inline float2 unpack2x16float(uint x){return float2{h2f(x&0xffff),h2f(x>>16)};}
}

namespace w{
template<class T,class S>static inline T bitcast(S s){T t;static_assert(sizeof(T)==sizeof(S));memcpy(&t,&s,sizeof(T));return t;}
template<class T>static inline uint atomicAdd(T*p,uint x){uint o=*p;*p+=x;return o;}static inline void workgroupBarrier(){}
// textures: float32 storage, mips, layers
struct Smp{int u=0,v=0,w=0;}; // 1 repeat, 0 clamp
struct Mip{int w,h,d;const float*p;};
struct Tex{int ch=0;bool layered=false;std::vector<Mip>m;std::vector<float>data;};
static inline int wrapi(int i,int n,int rep){if(rep){i%=n;return i<0?i+n:i;}return i<0?0:i>=n?n-1:i;}
static inline float4 fetchT(const Tex&t,const Mip&m,int x,int y,int z){const float*p=m.p+(size_t)t.ch*((size_t)(z*m.h+y)*m.w+x);if(t.ch==4)return float4{p[0],p[1],p[2],p[3]};return float4{p[0],0,0,1};}
static inline float4 bil(const Tex&t,const Mip&m,Smp s,float u,float v,int z){float x=u*m.w-.5f,y=v*m.h-.5f,fx=::floorf(x),fy=::floorf(y);int i=(int)fx,j=(int)fy;fx=x-fx;fy=y-fy;int i0=wrapi(i,m.w,s.u),i1=wrapi(i+1,m.w,s.u),j0=wrapi(j,m.h,s.v),j1=wrapi(j+1,m.h,s.v);
 return (fetchT(t,m,i0,j0,z)*(1-fx)+fetchT(t,m,i1,j0,z)*fx)*(1-fy)+(fetchT(t,m,i0,j1,z)*(1-fx)+fetchT(t,m,i1,j1,z)*fx)*fy;}
static inline float4 textureSampleLevel(const Tex&t,Smp s,float2 uv,int layer,float lod){int n=(int)t.m.size();lod=lod<0?0:lod>n-1?n-1:lod;int l=(int)lod;float f=lod-l;float4 a=bil(t,t.m[l],s,uv.x,uv.y,layer);if(f>0&&l+1<n)a=a*(1-f)+bil(t,t.m[l+1],s,uv.x,uv.y,layer)*f;return a;}
static inline float4 textureSampleLevel(const Tex&t,Smp s,float3 uv,float){const Mip&m=t.m[0];float z=uv.z*m.d-.5f,fz=::floorf(z);int k=(int)fz;fz=z-fz;int k0=wrapi(k,m.d,s.w),k1=wrapi(k+1,m.d,s.w);return bil(t,m,s,uv.x,uv.y,k0)*(1-fz)+bil(t,m,s,uv.x,uv.y,k1)*fz;}
static inline uint textureNumLevels(const Tex&t){return (uint)t.m.size();}
struct Dim{uint x,y,z;operator uint3()const{return uint3{x,y,z};}uint2 xy()const{return uint2{x,y};}};
struct Img{int w=0,h=0;float4*p=nullptr;};static inline uint2 textureDimensions(const Img&t){return uint2{(uint)t.w,(uint)t.h};}
static inline void textureStore(Img&t,int2 a,float4 v){t.p[(size_t)a.y*t.w+a.x]=v;}static inline float4 textureLoad(const Img&t,int2 a,int){return t.p[(size_t)a.y*t.w+a.x];}
static inline uint3 textureDimensions(const Tex&t){return uint3{(uint)t.m[0].w,(uint)t.m[0].h,(uint)t.m[0].d};}
}
