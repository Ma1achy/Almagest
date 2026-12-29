import json,sys
# held detail of a fresh copy against samples: fixed counts and shares (tent kept, the lane's radii); j1..j3: 4 samples at three other sets of offsets
view=sys.argv[1]; path=sys.argv[2] if len(sys.argv)>2 else None
o=lambda *w,**k:{"walkFill":list(w),"openNear":False,**k}
A=[["w4",0,1,o(4,-.02,1,1)],["w8",0,1,o(8,-.02,1,1)],["w16",0,1,o(16,-.02,1,1)],["e050",0,1,o(64,.05,1,1)],["e025",0,1,o(64,.025,1,1)],["e012",0,1,o(64,.012,1,1)],["e006",0,1,o(64,.006,1,1)]]+[[f"j{i}",0,1,o(4,-.02,1,1,jitter=i)] for i in (1,2,3)]
B=[["w4",(4,-.02,1,1)],["e025",(64,.025,1,1)],["e012",(64,.012,1,1)]]
if path=="0": A=[["s0-w4",0,1,o(4,-.02,1,1,soft=0)]]+[[f"s0-j{i}",0,1,o(4,-.02,1,1,soft=0,jitter=i)] for i in (1,2,3)]+[["s0-e025",0,1,o(64,.025,1,1,soft=0)],["s0-e012",0,1,o(64,.012,1,1,soft=0)],["s4-e025",0,1,o(64,.025,1,1,soft=.04)],["s4-e012",0,1,o(64,.012,1,1,soft=.04)]]
elif path=="f": # fast flight: the first shells left out, the live part runs on to the second or third
  L=(64,.012,1,1); A=[[f"f{j}-{n}",0,1,o(*L,soft=0,**{"from":j},**k)] for j in (1,2) for n,k in (("now",{}),("nofade",dict(plainMarch=[["if (KS_WALK) { return vec2f(1e30, 2e30); }","if (true) { return vec2f(1e30, 2e30); }"]])),("w1",dict(nearStep=1,walkNear=list(L))),("w8",dict(nearStep=1,walkNear=[8,.03,1,1])))]
elif path in ("d","l","n"):
  W="let width = max(max(fp, u_acc.cfg.x * h * g.d_len), vt_frame.pix.y);"
  K=lambda k:[[W,W.replace("max(fp,",f"max({k} * fp,").replace("vt_frame.pix.y",f"{k} * vt_frame.pix.y")]]
  L=(64,.012,1,1)
  # d: noise finer than k pixels left out, and samples by share; l: the nearest two shells read at other shares of their radius, either end; n: the live part
  if path=="d": A=[[f"d-k{k}",0,1,o(*L,soft=0,march=K(k))] for k in (1.5,2.0,3.0)]+[["d-e018",0,1,o(64,.018,1,1,soft=0)],["d-e035",0,1,o(64,.035,1,1,soft=0)],["d-e018k1.5",0,1,o(64,.018,1,1,soft=0,march=K(1.5))]]
  if path=="l": A=[[f"l-{s}{int(1000*x):03}",[v*x,v*x]+[v*.07]*4,1,o(*L,soft=0)] for x in (.035,.07,.1,.14) for s,v in (("m",-1),("p",1))]
  if path=="n": A=[["n-025",0,1,o(*L,soft=0,nearStep=.25)],["n-0125",0,1,o(*L,soft=0,nearStep=.125)],["n-w1",0,1,o(*L,soft=0,nearStep=1,walkNear=list(L))],["n-w05",0,1,o(*L,soft=0,nearStep=.5,walkNear=list(L))],["n-w1e006",0,1,o(*L,soft=0,nearStep=1,walkNear=[64,.006,1,1])],["n-w8e03",0,1,o(*L,soft=0,nearStep=1,walkNear=[8,.03,1,1])],["n-w4",0,1,o(*L,soft=0,nearStep=1,walkNear=[4,-.02,1,1])]]
elif path=="g": # what takes 5 % of the contrast at 8-16 px: the live part's steps, the fill's steps, the reader's cubic and light depths, the shells themselves
  k=dict(soft=0); L=(64,.012,1,1)
  A=[["g-near",0,1,o(*L,nearStep=.0625,**k)],["g-step",0,1,o(64,.012,1,.25,**k)],["g-both",0,1,o(64,.012,1,.25,nearStep=.0625,**k)],["g-linear",0,1,o(*L,cubic=False,**k)],["g-depth",0,1,o(*L,lightDepths=0,**k)],["g-two",0,1,o(*L,radii=[.3,2.0],**k)]]
elif path=="t": # the tent and the .9 texels, each out alone and both, on the lane's walk with the pixel-wide filter
  W="    let w = f32(2 - abs(i)) * f32(2 - abs(j)) / 16.0;"
  no=[[W+"\n    let t = textureLoad(in_t, q, 0);","    let w = f32(i == 0 && j == 0);\n    let t = textureLoad(in_t, q, 0);"]]; half=[[W+"\n    let t = textureLoad(in_t, q, 0);","    let w = f32(select(1, 6, i == 0) * select(1, 6, j == 0)) / 64.0;\n    let t = textureLoad(in_t, q, 0);"]]
  k=dict(soft=0); A=[["t-s1",0,1,o(64,.012,1,1,shellScale=1,**k)],["t-nt",0,1,o(64,.012,1,1,patch=no,**k)],["t-s1nt",0,1,o(64,.012,1,1,shellScale=1,patch=no,**k)],["t-half",0,1,o(64,.012,1,1,patch=half,**k)],["t-s1half",0,1,o(64,.012,1,1,shellScale=1,patch=half,**k)]]
elif path: A=[[f"p{path}-{n}",0,1,o(*w,soft=0)] for n,w in B]
print(json.dumps({"view":view,"tag":"cv","query":f"?path=-{path}" if path and path not in "0tgdlnf" else "","floor":0 if path else 1,"radii":[.3,.641,1.367,2.918,6.227,13.29],"arms":A}))
