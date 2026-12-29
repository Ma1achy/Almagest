# film-sheet.py <images dir> <tag> <arms,comma> <frames,comma> <out.png>: for each frame the arms side by side, cut out where the picture has the most fine contrast near the bright plane; plain above, with the shutter smear below. Enlarged twice.
import sys,numpy as np
from pathlib import Path
from PIL import Image,ImageDraw
D,tag,arms,frames,out=sys.argv[1:6]; arms=arms.split(","); frames=[int(x) for x in frames.split(",")]; S=480
NAME={"full":"OLD: full detail","quarter":"NEW: detail 1/4 of the way moved","along":"NEW: 1/4, only along the motion","eighth":"NEW: 1/8 of the way moved","along8":"NEW: 1/8, only along the motion","ref":"TRUE: marched anew","kept1":"copies as now","kept3":"copies kept 3 times as far","kept6":"copies kept 6 times as far"}
F=lambda m,i,e="":Path(D)/f"age-sun-{tag}-film-{m}-{i:03d}{e}.png"
a=np.asarray(Image.open(F(arms[0],frames[0])).convert("RGB"),np.float32).mean(2); H,W=a.shape; g=np.abs(a-(np.roll(a,3,0)+np.roll(a,-3,0)+np.roll(a,3,1)+np.roll(a,-3,1))/4); g[a>200]=0; g=np.minimum(g,12)
s=min(S,H,W); c=np.add.reduceat(np.add.reduceat(g*(a/255)**.5,np.arange(0,H-s+1,s//4),0),np.arange(0,W-s+1,s//4),1); best=max(((c[y:y+4,x:x+4].sum(),y,x) for y in range(max(1,c.shape[0]-3)) for x in range(max(1,c.shape[1]-3)))); y0,x0=min(best[1]*(s//4),H-s),min(best[2]*(s//4),W-s)
rows=[(i,e) for i in frames for e in ("","-smear") if F(arms[0],i,e).exists()]; Z=2*s
im=Image.new("RGB",(len(arms)*(Z+10),len(rows)*(Z+34)),(20,20,20)); d=ImageDraw.Draw(im)
for r,(i,e) in enumerate(rows):
    for k,m in enumerate(arms):
        if not F(m,i,e).exists(): continue
        im.paste(Image.open(F(m,i,e)).convert("RGB").crop((x0,y0,x0+s,y0+s)).resize((Z,Z),Image.NEAREST),(k*(Z+10),r*(Z+34)+30)); d.text((k*(Z+10)+6,r*(Z+34)+4),f"{NAME.get(m,m)}, frame {i}, "+("shutter open half the frame" if e else "no shutter smear"),fill=(255,255,255),font_size=20)
im.save(out); print(out,"cut at",x0,y0)
