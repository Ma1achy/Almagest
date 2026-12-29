p="tests/unit/closure-shells.test.ts"; s=open(p).read(); a="  it('marches every shell up to the sphere the next one starts at"; assert s.count(a)==1
s=s.replace(a,'''  // A copy aimed for full speed was still swapped in once the eye had slowed, and lay 39 % of its radius off at rest.
  it.each([18.9, 90])('comes to rest with every shell near its place, from %f pc a frame', pc => {
    const m = cameraRotationMatrix(base);
    for (const [c, rest] of [[[1, 0, 0], 0.05], [[0, 1, 0], 0.05], [[0, 0, -1], 0.1], [[0.6, 0, -0.8], 0.07]] as [number[], number][]) {
      const { s, enc } = world({ fullShells: 6, maxTravel: 0.07, shellLife: 1024 }), obs = new Float32Array(80), way = [0, 1, 2].map(k => c[0]! * m[k]! + c[1]! * m[3 + k]! + c[2]! * m[6 + k]!);
      let y = 0, v = pc / 4727.27;
      for (let i = 0; i < 110; i++) {
        const camera = { ...structuredClone(base), flyPos: base.flyPos!.map((x, k) => x + y * way[k]!) } as unknown as CameraState, eye = cameraFrame(camera).eye;
        s.frame(enc, camera, obs, 'k', {} as GPUBindGroup);
        if (i > 45) s.shells.slice(s.stats.first).forEach(x => expect(Math.hypot(...cameraFrame(x.front.camera!).eye.map((q, k) => q - eye[k]!)) / x.radius).toBeLessThan(i > 105 ? rest : 0.25));
        if (i >= 34) v = i < 104 ? v * 0.93 : 0;
        y += v;
      }
    }
  });

'''+a)
open(p,"w").write(s)
