from PIL import Image; import numpy as np
from scipy import ndimage as ndi
lab=np.load('lab.npy'); pal=np.load('pal2.npy')
hexes=['%02x%02x%02x'%tuple(p) for p in pal]
ix=lambda h: hexes.index(h)
# mottle: small islands of one tan inside the other tan (a faint gradient in the source)
def absorb(a,b,maxsz):
    m=lab==ix(a)
    cc,n=ndi.label(m)
    sl=ndi.find_objects(cc)
    cnt=0
    for i,s in enumerate(sl):
        s2=tuple(slice(max(0,q.start-2),q.stop+2) for q in s)
        comp=cc[s2]==i+1
        if comp.sum()>maxsz: continue
        ring=ndi.binary_dilation(comp,iterations=2)&~comp
        nb=lab[s2][ring]; nb=nb[nb!=ix('000000')]
        if len(nb) and (nb==ix(b)).mean()>0.6:
            lab[s2][comp]=ix(b); cnt+=1
    print(a,'->',b,cnt)
absorb('eab780','f7cc91',2500)
absorb('f7cc91','eab780',400)
absorb('c48d6e','f7cc91',600)
absorb('f7cc91','c48d6e',600)
absorb('eab780','c48d6e',600)
absorb('8bb48c','f7cc91',200)
absorb('42425e','000000',400) if False else None
np.save('lab2.npy',lab)
q=pal[lab].astype(np.uint8)
im=Image.fromarray(q); im.save('quant4.png')
im.resize((1480,1480),Image.LANCZOS).save('q_all.png')
