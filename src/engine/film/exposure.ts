export function exposureText(f: number, t: number, status: number, longest: number): string {
  const say = (s: number) => s>=5400 ? Number((s/3600).toPrecision(2))+' h' : s>=100 ? Math.round(s/60)+' min' : s>=1 ? Number(s.toPrecision(2))+' s' : '1/'+Math.round(1/s)+' s';
  const before = status===-1 ? 'Low light · ' : status===1 ? 'Too bright · ' : status>1 ? status+' × ' : '';
  return before+'f/'+Number(f.toPrecision(2))+' · '+(t>longest*1.01 ? 'B ' : '')+say(t)+(status<-2 ? ' · ND '+Math.round(-2-status) : '');
}

/** Seconds the shutter was open, in whole stops: the last value stays until the meter is well past the next, so that a scene drawn for it is not drawn anew at every breath of the light. */
export const steadySeconds = (metered: number, last = 0): number => metered>0 && Number.isFinite(metered) && !(last>0 && Math.abs(Math.log2(metered/last))<.75) ? 2**Math.round(Math.log2(metered)) : last;
