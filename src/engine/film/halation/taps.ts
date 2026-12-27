

// Live transport keeps the strongest taps of each level up to this share of
// the level's weight, the same taps at every speed. The rest move to the
// kept tap of nearest radius, so each level keeps its sum and the exposure
// its energy. stencils() itself stays exact.
export const HALO_ENERGY=.995;

export function truncateTaps(rows:Float32Array<ArrayBuffer>[],record:number):Float32Array<ArrayBuffer>[] {
  const taps=rows[0]!.length/record;
  const weight=(k:number)=>k%36>=4;
  const energy=new Float64Array(taps);
  for (const row of rows) for (let t=0;t<taps;t++) for (let k=0;k<record;k++)
    if (weight(k)) energy[t]!+=Math.abs(row[t*record+k]!);
  const total=energy.reduce((a,v)=>a+v,0);
  const order=[...energy.keys()].sort((a,b)=>energy[b]!-energy[a]!);
  const keep:number[]=[];
  let sum=0;
  for (const t of order) {
    if (sum>=HALO_ENERGY*total) break;
    keep.push(t);
    sum+=energy[t]!;
  }
  if (keep.length===taps || !keep.length) return rows;
  keep.sort((a,b)=>a-b);
  const radius=(t:number)=>Math.hypot(rows[0]![t*record]!,rows[0]![t*record+1]!);
  return rows.map(row=>{
    const out=new Float32Array(keep.length*record);
    keep.forEach((t,i)=>out.set(row.subarray(t*record,(t+1)*record),i*record));
    for (let t=0;t<taps;t++) {
      if (keep.includes(t)) continue;
      let near=0;
      for (let i=1;i<keep.length;i++)
        if (Math.abs(radius(keep[i]!)-radius(t))<Math.abs(radius(keep[near]!)-radius(t))) near=i;
      for (let k=0;k<record;k++) if (weight(k)) out[near*record+k]!+=row[t*record+k]!;
    }
    return out;
  });
}
