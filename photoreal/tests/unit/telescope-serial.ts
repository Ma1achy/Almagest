// WgslExec has no workgroup barriers. Specialise the pipeline constants and
// run each stage serially. Stockham reads across lanes, so snapshot both
// lines before the first lane overwrites the previous stage's inputs.
export function serialFFT(shader: string, n: 8 | 16) {
  return shader
    .replace('override N: u32 = 1024u;', `const N: u32 = ${n}u;`)
    .replace('override LANES: u32 = 256u;', 'const LANES: u32 = 1u;')
    .replaceAll(/workgroup_size\((128|LANES)\)/g, 'workgroup_size(1)')
    .replaceAll('128u', '1u')
    .replaceAll('workgroupBarrier();', '')
    .replace('reverseBits(i) >> (32u-firstTrailingBit(N))', n === 8
      ? '(i%2u)*4u+((i/2u)%2u)*2u+i/4u'
      : '(i%2u)*8u+((i/2u)%2u)*4u+((i/4u)%2u)*2u+i/8u')
    .replace('fn fft2(i:', 'fn fft2(lane:')
    .replace('let j = i & (h-1u);\n    let a', `
      var prev: array<vec4f,${n}>;
      for (var l=0u; l<N; l++) { prev[l] = pairAt(l); }
      for (var idx=0u; idx<q; idx++) { let i=idx;
      let j = i & (h-1u);
      let a`)
    .replace(/pairAt\((src[^;]*?)\)(?=,2u\*k|;)/g, 'prev[$1]')
    .replace('storePair(a+3u*h,(u-v)-odd);', 'storePair(a+3u*h,(u-v)-odd); }')
    .replace('var j=i; j<h;', 'var j=lane; j<h;');
}
