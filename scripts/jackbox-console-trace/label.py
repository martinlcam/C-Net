from PIL import Image; import numpy as np
from scipy import ndimage as ndi
S=4
import sys; BW=float(sys.argv[1])
pal=np.load('pal.npy').astype(int)
hexes=['%02x%02x%02x'%tuple(p) for p in pal]
drop={'f1c484':'f7cc91','e7745b':'e76755','e8aa73':'eab780','3d3a51':'42425e'}
keep=[i for i,h in enumerate(hexes) if h not in drop]
pal=pal[keep]; hexes=[hexes[i] for i in keep]
K=len(pal); BLACK=hexes.index('000000'); WHITE=hexes.index('ffffff')
src=Image.open('console-source.png').convert('RGB')
a=np.array(src).astype(int)
H,W=a.shape[:2]
sm=ndi.median_filter(a,size=(3,3,1))
d=((sm[:,:,None,:]-pal[None,None])**2).sum(3)
lab1=d.argmin(2); dmin=d.min(2)
g=a.sum(2)
var=ndi.maximum_filter(g,3)-ndi.minimum_filter(g,3)
conf=(dmin<=3*16*16)&(var<70)
for k in range(K):
    m=conf&(lab1==k)
    cc,n=ndi.label(m)
    if n==0: continue
    sz=ndi.sum(m,cc,range(1,n+1))
    conf&=~np.isin(cc,np.where(sz<8)[0]+1)
print('confident',conf.mean())
big=np.array(src.resize((W*S,H*S),Image.BICUBIC)).astype(int)
best=np.full((H*S,W*S),10**9); lab=np.zeros((H*S,W*S),np.uint8)
R=3
for k in range(K):
    m=conf&(lab1==k)
    if k==BLACK: mb=np.ones((H*S,W*S),bool)
    else:
        if not m.any(): continue
        mb=np.kron(ndi.binary_dilation(m,iterations=R),np.ones((S,S),bool))
    dk=((big-pal[k])**2).sum(2)
    if k==BLACK: dk=(dk*BW).astype(int)
    dk=np.where(mb,dk,10**9)
    upd=dk<best
    best[upd]=dk[upd]; lab[upd]=k
def mode(l,size):
    out=l.copy(); bestc=np.zeros(l.shape,np.float32)
    for k in range(K):
        c=ndi.uniform_filter((l==k).astype(np.float32),size)
        u=c>bestc; bestc=np.where(u,c,bestc); out[u]=k
    return out
lab=mode(lab,3)
# drop specks: components under 40 px (4x) take the label of their surroundings
for it in range(2):
    for k in range(K):
        m=lab==k
        cc,n=ndi.label(m)
        if n==0: continue
        sz=ndi.sum(m,cc,range(1,n+1))
        small=np.isin(cc,np.where(sz<60)[0]+1)
        if small.any():
            idx=ndi.distance_transform_edt(small,return_distances=False,return_indices=True)
            lab[small]=lab[idx[0][small],idx[1][small]]
np.save('lab.npy',lab); np.save('pal2.npy',pal)
q=pal[lab].astype(np.uint8)
Image.fromarray(q).save('quant4.png')
small=np.array(Image.fromarray(q).resize((W,H),Image.BOX)).astype(int)
print('MAE',np.abs(small-a).mean(),'pct>32',(np.abs(small-a).max(2)>32).mean()*100)
im=Image.fromarray(q)
im.crop((880,360,2640,1680)).resize((1320,990),Image.LANCZOS).save('q1.png')
im.crop((320,1120,2080,2560)).resize((1320,1080),Image.LANCZOS).save('q2.png')
