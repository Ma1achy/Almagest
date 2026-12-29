p="src/photometric/volume/shells.ts"; s=open(p).read()
a="        const use = s.use = cold"; assert s.count(a)==1
s=s.replace(a,"        if ((globalThis as any).DBG && t > 5000 && t < 5900) console.log('DBG', t, 'shell', j, 'want', want[j], 'span', span, 'left', left, 'wait', wait, 'cold', cold, 'base', base, 'floor', floor);\n"+a); open(p,"w").write(s)
p="tests/unit/_life.test.ts"; s=open(p).read(); s=s.replace("it('lives', () => {","it('lives', () => { (globalThis as any).DBG = 1;"); open(p,"w").write(s)
