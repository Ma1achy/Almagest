#!/bin/zsh
# cpu3.sh SNAP NAME SIZE SPP [VAR=..]: regions 08, 02 and 07 from a snapshot
export TMPDIR="$LAB/tmp/tmpdir"; B="$LAB/tmp/bakeoff/nebulae/scratch/cpu"; S=$1; N=$2; Z=$3; P=$4; shift 4
cd "$LAB/tmp/bakeoff/nebulae/shoot/$S/photoreal/tools/nebular/craft"; mkdir -p "$B/$N"; rm -f "$B/$N"/*.f32(N)
env IDS=339.0.12,97.0.45,326.0.28 KIND=a CORES=2 SPP=$P MAP_CACHE="$B/maps-$S" "$@" node run.mjs sheet.ts "$B/$N" 3 $Z 2>&1 | tail
python3 tone.py "$B/$N" "$B/$N.png" 3 $Z
python3 - "$B/$N" <<'P'
import sys,glob,json,numpy as np
for p in sorted(glob.glob(sys.argv[1]+'/*.f32')):
    m=json.load(open(p[:-4]+'.json'));n=m['size'];a=np.fromfile(p,np.float32).reshape(n,n,3)@[.2126,.7152,.0722]
    y,x=np.mgrid[:n,:n];r=np.hypot(x-n/2,y-n/2)*2*m['half']/n;q=a[r<m['meanR']];print(p[-7:-4],m['id'],'R %.0f'%m['meanR'],'99/50 inside R %.1f'%(np.quantile(q,.99)/np.quantile(q,.5)),'99/10 %.0f'%(np.quantile(q,.99)/max(np.quantile(q,.1),1e-30)))
P
