import numpy as np,json,sys
nm=['high-ion','H+cont','low-ion','star scat','line scat']
for i in('00a','01a','02a'):
    m=json.load(open(i+'.json'));n=m['size'];p=np.fromfile(i+'.parts',np.float32).reshape(n,n,18);im=np.fromfile(i+'.f32',np.float32).reshape(n,n,3)
    s=p[...,:15].reshape(n,n,5,3);y=im@[.2126,.7152,.0722]
    mx=im.max(-1);sat=(mx-im.min(-1))/np.maximum(mx,1e-30);lit=y>np.quantile(y,.3)
    print(m['id'],'R %.0f'%m['meanR'])
    for name,k in(('grey',lit&(sat<np.quantile(sat[lit],.25))),('red',lit&(sat>np.quantile(sat[lit],.75)))):
        a=s[k].sum(0);t=a.sum(0);q=p[...,15:][k].mean(0)
        print('  ',name,'rgb',np.round(im[k].mean(0)/im[k].mean(),2),'L/M/S shares',' ; '.join(f'{nm[j]} '+'/'.join(f'{x:.2f}' for x in a[j]/t) for j in range(5)),'| A_V in ionised gas, wall, clouds',np.round(q,2))
