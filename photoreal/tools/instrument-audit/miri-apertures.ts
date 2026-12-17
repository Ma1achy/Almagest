// JDox MIRI Zero-Magnitude Flux Densities, Aperture Corrections and
// Color Corrections, Table 2. Centred pixel radii at 70, 80 and 85% EE.
// Share the audit integration with even-sized GPU readbacks.
export const radii = {
  f560w:[3.87,10.78,18.39], f770w:[4.22,8.92,14.64], f1000w:[4.60,6.70,11.58],
  f1130w:[4.92,7.06,11.22], f1280w:[5.18,7.61,10.99], f1500w:[5.69,8.63,11.45],
  f1800w:[6.29,10.09,12.52], f2100w:[7.91,11.90,16.07], f2550w:[9.18,14.03,17.71],
};

export function enclosed({radius:r,flux}: {radius:number;flux:ArrayLike<number>}, aperture:number) {
  const stride=Math.sqrt(flux.length);
  let sum=0;
  const limit=Math.ceil(aperture), samples=32;
  for(let y=-limit;y<=limit;y++) for(let x=-limit;x<=limit;x++) {
    let inside=0;
    for(let j=0;j<samples;j++) for(let i=0;i<samples;i++) {
      const dx=x+(i+.5)/samples-.5, dy=y+(j+.5)/samples-.5;
      if(dx*dx+dy*dy<=aperture*aperture) inside++;
    }
    sum+=flux[(y+r)*stride+x+r]!*inside/(samples*samples);
  }
  return sum;
}
