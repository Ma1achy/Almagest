import { fft1 } from '../../../names/picture/fft';

export function rowSpectrum(values:number[],width:number,closed:boolean) {
  const n=closed ? width-1 : width;
  if (n<2) return;
  const size=2**Math.ceil(Math.log2(n));
  const re=new Float64Array(size), im=new Float64Array(size);
  const power=new Float64Array(size/2+1);
  let rows=0;
  for (let start=0;start<values.length;start+=width) {
    let sum=0;
    for (let i=0;i<n;i++) sum+=values[start+i]!;
    if (!Number.isFinite(sum)) continue;
    rows++;
    for (let i=0;i<n;i++) re[i]=values[start+i]!-sum/n;
    re.fill(0,n);
    im.fill(0);
    fft1(re,im,-1);
    // source: Parseval's identity for the unscaled DFT. Only Nyquist has no negative partner above DC.
    for (let k=1;k<=size/2;k++) power[k]!+=(k===size/2?1:2)*(re[k]!**2+im[k]!**2)/(n*size);
  }
  const bands=[];
  if (rows) for (let low=1;low<=size/2;low*=2) {
    const high=Math.min(size/2,2*low-1);
    let total=0;
    for (let k=low;k<=high;k++) total+=power[k]!;
    bands.push({longestSamples:size/low,shortestSamples:size/high,power:total/rows});
  }
  return {rows,omitted:values.length/width-rows,samplesPerRow:n,transformSize:size,bands};
}
