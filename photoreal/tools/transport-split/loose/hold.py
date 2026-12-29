F='src/shaders/photometric/dust-volume-march.wgsl'; s=open(F).read()
a='''  var cls = 0u;
  if (tile.x < gx && tile.y < gy) {
    let at ='''
assert s.count(a)==1
s=s.replace(a,'''  let inside = tile.x < gx && tile.y < gy;
  // Where only the texels others leave open are wanted, a tile without any is left alone.
  var open = 1u;
  if (inside && u_acc.cfg.w < 0.0) {
    open = 0u;
    for (var i = 0u; i < 8u; i++) {
      let at = tile * vec2<u32>(16u, 2u) + vec2<u32>(8u * (lid.y & 1u) + i, lid.y >> 1u);
      if (at.x < band.w && at.y < band.y && textureLoad(prev_t, vec2<i32>(i32(at.x), i32(at.y + band.x)), 0).x < 0.0) { open = 1u; }
    }
  }
  ks_wg_cls[li] = open;
  workgroupBarrier();
  open = ks_wg_cls[lid.x] | ks_wg_cls[lid.x + 8u] | ks_wg_cls[lid.x + 16u] | ks_wg_cls[lid.x + 24u];
  workgroupBarrier();
  var cls = 0u;
  if (inside && open != 0u) {
    let at =''')
open(F,'w').write(s)
F='src/photometric/dust-volume.ts'; s=open(F).read()
s=s.replace("""      const ksPipe = (entryPoint: string) => dev.createComputePipeline({
        layout: ksLayout,
        compute: { module, entryPoint },
      });""","""      const ksPipe = (entryPoint: string, walk = false) => dev.createComputePipeline({
        layout: ksLayout,
        compute: { module, entryPoint, constants: { KS_WALK: walk ? 1 : 0 } },
      });""")
s=s.replace("""        ...Object.fromEntries(Object.entries(KERNELS).map(([k, entry]) => [k, ksPipe(entry)])) as MarchKernels,
      };
""","""        ...Object.fromEntries(Object.entries(KERNELS).map(([k, entry]) => [k, ksPipe(entry)])) as MarchKernels,
      };
      // The dense kernels with the fine dust walk, made when something first asks for them.
      let walked: Pick<MarchKernels, 'dense1' | 'denseN' | 'prim'> | null = null;
      this.walkPipes = () => walked ??= { dense1: ksPipe(KERNELS.dense1, true), denseN: ksPipe(KERNELS.denseN, true), prim: ksPipe(KERNELS.prim, true) };
""")
s=s.replace("march: (pass, bg, y0, rows, width) => this.ksMarch(pass, bg, y0, rows, width),","march: (pass, bg, y0, rows, width, walk) => this.ksMarch(pass, bg, y0, rows, width, walk ? this.walkPipes!() : undefined),")
s=s.replace("rows: number, width: number, pipes?: MarchKernels): void","rows: number, width: number, pipes: Partial<MarchKernels> | undefined = this.walkWhole ? this.walkPipes!() : undefined): void")
s=s.replace("  private layerPipes = new Map","  /** The march's kernels with the fine dust walk. */\n  private walkPipes: (() => Partial<MarchKernels>) | null = null;\n  /** Use them for the whole march drawn without shells (comparisons: it is dearer and flickers more in motion inside a galaxy). */\n  walkWhole = false;\n  private layerPipes = new Map",1)
open(F,'w').write(s)
F='src/photometric/volume/closure.ts'; s=open(F).read()
s=s.replace("  walk: number[];\n","  walk: number[];\n  /** Where that walk is used instead of the plain march: the shells' copies, and the part marched every frame. */\n  walkFill: boolean;\n  walkNear: boolean;\n",1)
s=s.replace("walk: [64, 0.012, 1, 2], shellFrames","walk: [64, 0.012, 1, 2], walkFill: false, walkNear: false, shellFrames",1)
open(F,'w').write(s)
F='src/photometric/volume/shells.ts'; s=open(F).read()
s=s.replace("width: number) => void;\n  /** Moving","width: number, walk: boolean) => void;\n  /** Moving")
s=s.replace("a, b - a, wide);","a, b - a, wide, this.options.walkFill);")
s=s.replace("this.nearBg, 0, this.h, this.w);","this.nearBg, 0, this.h, this.w, this.options.walkNear);").replace("this.fillBg, 0, this.h, this.w);","this.fillBg, 0, this.h, this.w, this.options.walkNear);")
open(F,'w').write(s)
