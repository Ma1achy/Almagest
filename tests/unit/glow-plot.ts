import { existsSync, writeFileSync } from 'node:fs';

export function save(name: string, data: string) {
  if (existsSync('out')) writeFileSync('out/'+name,data+'\n');
}

type Panel = {
  title: string;
  note: string;
  range: [number,number];
  ticks: number[];
  labels: [number,string][];
  lines: [string,number[]][];
};
const ink = ['#b94722','#046c71','#5446a1','#715834'];

export function plot(name: string, title: string, caption: string, panels: Panel[]) {
  const width = 1080, height = 108+panels.length*308;
  const text = (x:number,y:number,s:string,size=15,color='#324e60',anchor='start') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Helvetica,Arial,sans-serif" font-size="${size}" fill="${color}">${s}</text>`;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#f3f6f7"/>`;
  svg += text(42,47,title,28,'#102f42') + text(42,76,caption,16);
  panels.forEach(({title,note,range,ticks,labels,lines},p) => {
    const top = 98+p*308;
    const x = (i:number) => 100+900*i/(lines[0]![1].length-1);
    const y = (v:number) => top+239-151*(v-range[0])/(range[1]-range[0]);
    svg += `<rect x="32" y="${top}" rx="10" width="1016" height="290" fill="white"/>`;
    svg += text(58,top+35,title,21,'#102f42')+text(58,top+61,note);
    for (const t of ticks) {
      svg += `<path d="M100,${y(t)}h900" stroke="#dbe4e7"/>` + text(88,y(t)+5,String(t),13,'#43596c','end');
    }
    for (const [i,label] of labels) svg += text(x(i),top+265,label,14,'#43596c','middle');
    lines.forEach(([label,vs],k) => {
      const x0 = 1000-(lines.length-1-k)*160;
      svg += text(x0,top+35,label,15,ink[k],'end');
      const path = vs.map((v,i)=> (i?'L':'M')+x(i).toFixed(2)+','+y(v).toFixed(3)).join('');
      svg += `<path d="${path}" fill="none" stroke="${ink[k]}" stroke-width="2.6" stroke-linejoin="round"/>`;
      if (vs.length < 50) vs.forEach((v,i) => svg += `<circle cx="${x(i)}" cy="${y(v)}" r="3.4" fill="${ink[k]}"/>`);
    });
  });
  save(name+'.svg',svg+'</svg>');
}
