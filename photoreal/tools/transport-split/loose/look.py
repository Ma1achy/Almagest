import sys; from PIL import Image,ImageFilter; import numpy as np
# look.py <dir> <prefix> <out> names...: whole frames above, 30x contrast (sigma 12 px) below; each at half size; and the crops at full size
d,p,out,*n=sys.argv[1:]; I=[Image.open(f"{d}/{p}-{x}.png").convert('RGB') for x in n]
hp=lambda i,g=30,s=12:Image.fromarray(np.clip(128+g*(np.asarray(i,float)-np.asarray(i.filter(ImageFilter.GaussianBlur(s)),float)),0,255).astype('uint8'))
def sheet(R,f):
    w,h=R[0][0].size; s=Image.new('RGB',(len(R[0])*(w+8)-8,len(R)*(h+8)-8),'white')
    [s.paste(i,(k*(w+8),j*(h+8))) for j,r in enumerate(R) for k,i in enumerate(r)]; s.save(f)
half=lambda i:i.resize((i.width//2,i.height//2),Image.BOX)
sheet([[half(i) for i in I],[half(hp(i)) for i in I]],f'{d}/{out}-whole.png')
C=[Image.open(f"{d}/{p}-{x}-crop.png").convert('RGB') for x in n]; sheet([C,[hp(c,30,8) for c in C]],f'{d}/{out}-crop.png')
