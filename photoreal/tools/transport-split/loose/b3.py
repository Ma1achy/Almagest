p="src/photometric/volume/shells.ts"; s=open(p).read()
a="rest && s.at < s.high / 2 && this.calm(s, ahead(EASED)) && this.pace(s.back.camera, rest) > 2 * o.fastTravel * s.radius"; assert s.count(a)==1
s=s.replace(a,"rest && s.front.camera && this.age(s.front, ahead(Math.max(LEAST, s.due - t) + LEAST), s.radius, 0.3) <= this.late(s.front) && this.pace(s.back.camera, rest) > 2 * o.fastTravel * s.radius")
a="So is one less than half done that lies far from where a slowing eye will come to rest, if the one shown can wait."; assert s.count(a)==1; s=s.replace(a,"So is one that lies far from where a slowing eye will come to rest, if the one shown can be read until another is made.")
open(p,"w").write(s)
