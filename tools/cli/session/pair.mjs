import { createServer } from 'node:http';
import { livePage, loopback, pageUrl, pageWords } from '../../../src/ui/agent/verbs.dev.mjs';

export function pairing(page) {
  if (page==='local') throw Error('Give --page the exact loopback URL of the visitor’s local build');
  const origin=new URL(page ? pageUrl(page) : livePage).origin;
  let visitor;
  function drop() {
    const v=visitor;
    visitor=undefined;
    v?.poll?.({end:true});
    v?.reject?.(Error('The visitor ended the connection'));
  }
  function accept(from,action,body,respond) {
    if (from!==origin || !body || typeof body.token!=='string' || !/^[a-f0-9]{32}$/.test(body.token)) return false;
    const {token}=body;
    if (action==='/invite') {
      if (visitor || !/^[A-F0-9]{8}$/.test(body.code) || typeof body.code!=='string') return false;
      visitor={token,code:body.code,poll:respond};
      return true;
    }
    if (!visitor || token!==visitor.token) return false;
    if (action==='/leave') { drop(); respond({end:true}); return true; }
    if (action!=='/poll' || visitor.poll || !visitor.connected) return false;
    if (visitor.waiting) {
      const {resolve,reject}=visitor.waiting;
      visitor.waiting=visitor.reject=undefined;
      if (body.error) reject(Error(String(body.error)));
      else resolve(body.reply);
    }
    visitor.poll=respond;
    if (visitor.send) visitor.send();
    return true;
  }
  function open(code) {
    const v=visitor;
    if (!v || v.connected || code!==v.code) throw Error('Ask the visitor to choose Let an agent in and give the current code');
    v.connected=true;
    const welcome=v.poll;
    v.poll=undefined;
    welcome({connected:true});
    const call=ask=>new Promise((resolve,reject)=>{
      if (visitor!==v || v.waiting || v.send) throw Error('The shared tab is busy or closed');
      if (ask.flags.size) throw Error('A shared tab uses the visitor’s window size');
      const words=pageWords(ask);
      v.reject=reject;
      v.send=()=>{
        const poll=v.poll;
        v.poll=v.send=undefined;
        v.waiting={resolve,reject};
        poll({words});
      };
      if (v.poll) v.send();

    });
    return {call,close:()=>{ if (visitor===v) drop(); }};
  }
  return {origin,open,drop,accept,lost(token){ if (visitor?.token===token) drop(); }};
}

export async function listenForTab(page) {
  const pair=pairing(page), url=new URL(loopback);
  const server=createServer(async (req,res)=>{
    const {origin,host}=req.headers;
    const deny=()=>{ res.writeHead(403); res.end(); };
    if (host!==url.host || origin!==pair.origin) return deny();
    res.setHeader('Access-Control-Allow-Origin',origin);
    res.setHeader('Cache-Control','no-store');
    if (req.method==='OPTIONS') {
      res.writeHead(204,{'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'content-type',
        'Access-Control-Allow-Private-Network':'true'});
      res.end();
      return;
    }
    if (req.method!=='POST' || req.headers['content-type']!=='application/json') return deny();
    try {
      let raw='';
      req.setEncoding('utf8');
      for await (const part of req) { raw+=part; if (raw.length>32*1024*1024) return deny(); }
      const body=JSON.parse(raw);
      if (!pair.accept(origin,req.url,body,reply=>{
        res.writeHead(200,{'Content-Type':'application/json'});
        res.end(JSON.stringify(reply));
      })) return deny();
      res.on('close',()=>{ if (!res.writableEnded) pair.lost(body.token); });
    } catch { deny(); }
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(+url.port,url.hostname,resolve));
  return {open:pair.open,close(){ pair.drop(); server.close(); server.closeAllConnections(); }};
}
