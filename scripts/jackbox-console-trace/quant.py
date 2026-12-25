from PIL import Image; import numpy as np
from scipy import ndimage as ndi
S=4
src=Image.open('console-source.png').convert('RGB')
a=np.array(src).astype(int)
g=a.sum(2)
var=ndi.maximum_filter(g,3)-ndi.minimum_filter(g,3)
flat=a[var<10]
pts=flat.copy(); pal=[]
while len(pts)>20:
    q=(pts//4); key=q[:,0]*4096+q[:,1]*64+q[:,2]
    vals,cnt=np.unique(key,return_counts=True)
    if cnt.max()<20: break
    k=vals[cnt.argmax()]
    c=pts[key==k].mean(0)
    sel=np.abs(pts-c).max(1)<=12
    c=np.median(pts[sel],0).round().astype(int)
    pal.append((tuple(int(x) for x in c),int(sel.sum())))
    pts=pts[~sel]
for p in pal: print('#%02x%02x%02x'%p[0],p[1])
print('left',len(pts))
np.save('pal.npy',np.array([p[0] for p in pal]))
