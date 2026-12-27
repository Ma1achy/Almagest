import type { PageEngine as Engine } from './page-engine';
import { pixel } from './inspect';

export function pictureRegions(e:Engine) {
  const {width,height}=e.view(), columns=Math.min(16,width), rows=Math.min(12,height);
  const samples=Array.from({length:columns*rows},(_,i)=>{
    const x=Math.floor((i%columns+.5)*width/columns), y=Math.floor((Math.floor(i/columns)+.5)*height/rows);
    const {thing,level}=pixel(e,x,y,false);
    return {thing,level};
  });
  return {columns,rows,samples};
}
