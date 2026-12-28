import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { usage } from '../../src/ui/verbs.mjs';

export const maxPartBytes=65536;

export function readPart({file,offset=0,count=16384},files) {
  offset=Number(offset);
  count=Number(count);
  if (!Number.isSafeInteger(offset) || offset<0 || !Number.isSafeInteger(count) || count<1 || count>maxPartBytes)
    usage('Give a non-negative offset and a count from 1 to '+maxPartBytes+' bytes');
  let part,bytes;
  if (files) {
    const raw=files.get(file);
    if (!raw) usage('Use a file returned by this server');
    if (raw.onDisk) return readPart({ file, offset, count });
    bytes=raw.length;
    part=raw.subarray(offset,offset+count);
  } else {
    const fd=openSync(file,'r');
    try {
      const stat=fstatSync(fd);
      if (!stat.isFile()) usage('Choose a regular dump file');
      bytes=stat.size;
      const buffer=Buffer.alloc(count);
      part=buffer.subarray(0,readSync(fd,buffer,0,count,offset));
    } finally {closeSync(fd);}
  }
  if (offset>bytes) usage('Choose an offset up to '+bytes+' bytes');
  const end=offset+part.length;
  return {file,offset,bytes,base64:part.toString('base64'),next:end<bytes?end:null};
}
