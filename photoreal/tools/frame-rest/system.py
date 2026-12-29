"""system.py <seconds> <out.jsonl>: what else the machine does, four times a second: GPU time by process, swap and compressor traffic, load, busiest processes."""
import json, os, re, subprocess, sys, time
run = lambda *a: subprocess.run(a, capture_output=True, text=True).stdout
def gpu():
    d = {}
    for b in run('ioreg', '-r', '-c', 'AGXDeviceUserClient', '-l', '-w0').split('+-o'):
        m = re.search(r'pid (\d+), ([^"]+)"', b)
        if m: k = m[1] + ' ' + m[2]; d[k] = d.get(k, 0) + sum(int(x) for x in re.findall(r'accumulatedGPUTime"=(\d+)', b))
    return d
def vm(): return {k: int(v) for k, v in re.findall(r'"?(Swapins|Swapouts|Pageins|Pageouts|Compressions|Decompressions)"?:\s+(\d+)', run('vm_stat'))}
end = time.time() + float(sys.argv[1]); f = open(sys.argv[2], 'w'); g, v, t, k, top = gpu(), vm(), time.time(), 0, []
while time.time() < end:
    time.sleep(.2); G, V, T = gpu(), vm(), time.time()
    if k % 8 == 0: top = [l.split(None, 2) for l in run('ps', '-Aro', 'pid,pcpu,comm').splitlines()[1:6]]
    f.write(json.dumps({'a': t * 1000, 'b': T * 1000, 'gpu': {n: round((x - g.get(n, x)) / 1e9 / (T - t), 3) for n, x in G.items() if x > g.get(n, x)}, 'vm': {n: x - v.get(n, x) for n, x in V.items()}, 'load': os.getloadavg()[0], 'top': [[a, float(c), os.path.basename(n)[:40]] for a, c, n in top]}) + '\n'); f.flush(); g, v, t, k = G, V, T, k + 1
