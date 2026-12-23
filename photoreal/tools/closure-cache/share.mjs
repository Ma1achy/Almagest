// node share.mjs <raw dir> <view> ... : from stop.js cal runs, the share of n still samples that errs least; the least over the views.
import { readFileSync } from 'node:fs'
const [dir, ...views] = process.argv.slice(2), runs = views.map(v => JSON.parse(readFileSync(`${dir}/stop-${v}-cal.json`)))
const err = m => runs.reduce((a, r) => a + r[m].reduce((x, y) => x + y[4] / y[2], 0) / r[m].length, 0)
const tent = err('tent') < err('raw'), m = tent ? 'tent' : 'raw', share = []
for (let n = 1; n < 16; n++) share.push(+Math.max(share.at(-1) ?? 0, Math.min(...runs.map(r => (r[m].find(x => x[0] === n) ?? r[m].reduce((a, b) => Math.abs(b[0] - n) < Math.abs(a[0] - n) ? b : a))[1]))).toFixed(2))
console.log(JSON.stringify({ tent, share }))
