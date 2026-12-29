import json,numpy as np
src=open('web.py').read().split("y,x=np.mgrid")[0]; exec(src)
def sfd(l,b):
    px=(l-hd['CRVAL1'])/hd['CDELT1']+hd['CRPIX1']-1; n=360/abs(hd['CDELT1'])
    px=np.where(px>hd['NAXIS1'],px-n,px); px=np.where(px<0,px+n,px); py=(b-hd['CRVAL2'])/hd['CDELT2']+hd['CRPIX2']-1
    return M(G(d,2/abs(hd['CDELT1'])/2.355),[py,px],order=1,cval=np.nan)*3.1*.86/1.086
a=np.array(json.load(open('hl.json'))); s=sfd(a[:,0],a[:,1]); t=a[:,2:].sum(1); near=a[:,2:5].sum(1); far=t-near
print('b: SFD mean median | ours mean median | near(<.42) far mean | ratio of means')
for b in range(-30,31,2):
    m=a[:,1]==b
    if abs(b)>=6: print('%+3d  %.2f %.2f | %.2f %.2f | %.2f %.2f | %.2f'%(b,np.nanmean(s[m]),np.nanmedian(s[m]),t[m].mean(),np.median(t[m]),near[m].mean(),far[m].mean(),t[m].mean()/np.nanmean(s[m])))
for b in(-14,14,18): m=a[:,1]==b; print(b,'l -24..24 SFD',np.round(s[m],2),'ours',np.round(t[m],2))
