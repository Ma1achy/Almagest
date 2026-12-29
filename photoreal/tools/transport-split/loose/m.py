import re
p="src/photometric/volume/closure.ts"; s=open(p).read()
for m in re.findall(r"<<<<<<<.*?>>>>>>>[^\n]*\n",s,re.S): print(m)
s=re.sub(r"<<<<<<<[^\n]*\n(.*?)=======\n.*?>>>>>>>[^\n]*\n",r"\1",s,flags=re.S).replace("shellLife: 256, middle: 0,","shellLife: 256,"); open(p,"w").write(s)
