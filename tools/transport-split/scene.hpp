#pragma once
// Captured march inputs (dump.js, pack.py): fills the shader's own bindings.
#include "rt.hpp"
#include GEN
#include <map>
#include <fstream>
#include <sstream>
using namespace w;
static std::string DIR;
static std::vector<char> rd(const std::string&n,bool opt=false){FILE*f=fopen((DIR+n).c_str(),"rb");if(!f){if(opt)return{};fprintf(stderr,"missing %s%s\n",DIR.c_str(),n.c_str());exit(1);}fseek(f,0,2);size_t s=ftell(f);rewind(f);std::vector<char>b(s);if(fread(b.data(),1,s,f)!=s)exit(1);fclose(f);return b;}
template<class T>static T*keep(const std::string&n){auto b=rd(n);T*p=(T*)aligned_alloc(64,(b.size()+127)/64*64);memcpy((void*)p,b.data(),b.size());return p;}
struct TM{std::string fmt;std::vector<Mip>d;};
static std::map<std::string,TM> TMS;
static void ldtex(Tex&t,const std::string&file,const TM&m){auto b=rd(file);t.ch=m.fmt.rfind("rgba",0)==0?4:1;bool f32=m.fmt.find("32")!=std::string::npos;size_t n=b.size()/(f32?4:2);t.data.resize(n);if(f32)memcpy(t.data.data(),b.data(),n*4);else for(size_t i=0;i<n;i++)t.data[i]=h2f(((uint16_t*)b.data())[i]);t.m=m.d;size_t o=0;for(auto&x:t.m){x.p=t.data.data()+o;o+=(size_t)x.w*x.h*x.d*t.ch;}if(o!=n){fprintf(stderr,"tex size %s %zu %zu\n",file.c_str(),o,n);exit(1);}}
static std::string TAG;static int W2,H2;
template<class T>static void per(T*&dst,const std::string&p,const char*n){std::string f=p+n;auto b=rd(f,true);dst=keep<T>(b.size()?f:TAG+"."+n);}
static void loadFrame(int i){std::string p=TAG+"."+std::to_string(i)+".";auto c=[&](void*d,size_t n,const char*nm){auto b=rd(p+nm);memcpy(d,b.data(),std::min(n,b.size()));};
 c(&obs,sizeof obs,"obs");c(&vt_frame,sizeof vt_frame,"frame");c(&u_acc,sizeof u_acc,"acc");clips=keep<DustClip>(p+"clips");vt_systems=keep<VtSystem>(p+"systems");
 per(vt_nodes,p,"nodes");per(vt_prims_buf,p,"prims");per(vt_tables,p,"tables");ldtex(t_froxel,p+"froxel",TMS["froxel"]);vt_frame.epoch.w&=0x7fffffff;
 // Stress cases: KEXT scales every band's opacity (0.15: near-infrared), DUST the dust, MOVE x,y,z the camera.
 if(char*e=getenv("KEXT")){float k=atof(e);obs.k_ext_flags.x*=k;obs.k_ext_flags.y*=k;obs.k_ext_flags.z*=k;}if(char*e=getenv("DUST"))obs.flux_cfg.w*=atof(e);if(char*e=getenv("MOVE")){float x,y,z;sscanf(e,"%f,%f,%f",&x,&y,&z);obs.inv_cam_r0.w+=x;obs.inv_cam_r1.w+=y;obs.inv_cam_r2.w+=z;}
 W2=(int)obs.screen_cfg.x/2;H2=(int)obs.screen_cfg.y/2;}
static void loadScene(const std::string&dir,const std::string&tag){DIR=dir+"/";TAG=tag;std::ifstream f(DIR+tag+".txt");if(!f){fprintf(stderr,"no %s.txt\n",tag.c_str());exit(1);}std::string l;while(std::getline(f,l)){std::istringstream s(l);std::string n,fm;int k;s>>n>>fm>>k;TM m{fm,{}};for(int i=0;i<k;i++){int a,b,c;s>>a>>b>>c;m.d.push_back({a,b,c,nullptr});}TMS[n]=m;}
 cluster_sed=keep<float4>(tag+".sed");peak=keep<uint>(tag+".peak");u_blue=keep<uint4>(tag+".blue");
 ldtex(t_star,tag+".star",TMS["star"]);ldtex(t_c1,tag+".c1",TMS["c1"]);ldtex(t_gamer_lut,tag+".lut",TMS["lut"]);ldtex(t_gas,tag+".gas",TMS["gas"]);s_gas={0,1,0};s_vt={1,1,1};}
