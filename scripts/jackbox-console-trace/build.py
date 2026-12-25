import numpy as np, json
from PIL import Image
from scipy import ndimage as ndi
import vt
S=4
lab=np.load('lab2.npy'); pal=np.load('pal2.npy')
hexes=['%02x%02x%02x'%tuple(p) for p in pal]
ix=lambda h: hexes.index(h)
BLACK=ix('000000'); WHITE=ix('ffffff')
H,W=lab.shape
YY,XX=np.mgrid[0:H,0:W]; X=XX/S; Y=YY/S        # 1x coordinates of each 4x pixel
TR=255                                           # "transparent" label
def comp(h,x,y,src=None):
    L=lab if src is None else src
    cc,n=ndi.label(L==ix(h))
    l=cc[int(y*S),int(x*S)]
    if l==0:
        idx=ndi.distance_transform_edt(cc==0,return_distances=False,return_indices=True)
        l=cc[idx[0][int(y*S),int(x*S)],idx[1][int(y*S),int(x*S)]]
    return cc==l
def disk(r):
    r=int(round(r*S)); y,x=np.ogrid[-r:r+1,-r:r+1]; return x*x+y*y<=r*r
def dil(m,r): return ndi.binary_dilation(m,disk(r))
def ero(m,r): return ndi.binary_erosion(m,disk(r))

# ---------- the picture, background keyed out
cc,_=ndi.label(lab==WHITE); bg=cc==cc[0,0]
pic=lab.copy(); pic[bg]=TR

# ---------- the cartridge as the picture has it
parts=dict(
 face=comp('eab780',371,194)|comp('eab780',496,301),
 top=comp('7e9fb8',419,164)|comp('7e9fb8',345,133),
 side=comp('42425e',525,274)|comp('42425e',551,276),
 ring=comp('83a27e',403,246)|comp('83a27e',330,224)|comp('83a27e',490,295)|comp('83a27e',477,330),
 panel=comp('eacb9c',409,262), yellow=comp('f0bb52',381,235), pill=comp('8bb48c',380,273),
 band=comp('e76755',403,324), dot=comp('e76755',448,311))
u=np.zeros(lab.shape,bool)
for m in parts.values(): u|=m
hull=ndi.binary_fill_holes(ndi.binary_closing(u,disk(2.5)))
# The lines it is cut along: the top of the slot's front wall under the face, and the top of
# the block under its side. Fitted to the lowest cartridge pixel of each column.
low=np.array([np.where(hull[:,x])[0].max() if hull[:,x].any() else -1 for x in range(W)])/S
xs=np.arange(W)/S
fsel=(xs>320)&(xs<498)&(low>0); ssel=(xs>516)&(xs<546)&(low>0)
fb,fa=np.polyfit(xs[fsel],low[fsel],1); sb,sa=np.polyfit(xs[ssel],low[ssel],1)
xv=(sa-fa)/(fb-sb)
print('face cut y=%.2f+%.4fx  side cut y=%.2f%+.4fx  meet x=%.1f'%(fa,fb,sa,sb,xv))
cut=np.minimum(fa+fb*X, sa+sb*X)+0.25            # below this line the picture is the console's
cols=np.where(hull.any(0))[0]; XL=cols.min()/S-2.6; XR=cols.max()/S+2.6
print('cart columns',XL,XR)
incol=(X>=XL)&(X<=XR)
outline=dil(hull,4.5)&(lab==BLACK)
wide=(hull|outline)&(Y<cut)&(X>=XL-2)&(X<=XR+2)
cartvis=(ndi.binary_opening(wide,disk(1.6))|hull)&(Y<cut)&(dil(hull,2.0))
# the black between the hull and the cut line, in the cartridge's columns, goes with the hull
cart=np.full(lab.shape,TR,np.uint8); cart[cartvis]=lab[cartvis]

# ---------- what is under the slot's wall: the cartridge carried straight down
SUNK=31.0; EDGE=2.0
M=2.5                                            # sampled this far above the cut, clear of its edge
ys=np.clip(((cut-M)*S).astype(int),0,H-1)
sample=lab[ys,XX]                                # the picture's label just above the cut, per column
sample_ok=(hull|outline)[ys,XX]
XE=509.0; SIDE=-0.56                            # the face's corner, and how its side runs back
bottom=np.minimum(fa+fb*X,(fa+fb*XE)+SIDE*(X-XE))+SUNK
below=(Y>=cut-M)&(Y<bottom)&incol&sample_ok
cart[below]=sample[below]
# its foot: an outline along the bottom, as thick as the picture's
foot=(Y>=bottom-EDGE)&(Y<bottom)&incol&sample_ok
cart[foot]=BLACK

# the label's hidden end, from its top end turned half round: a rounded parallelogram is the
# same shape either way up
P_vis=ndi.binary_fill_holes(ndi.binary_closing(parts['panel']|parts['band']|parts['yellow']|parts['pill']|parts['dot'],disk(1.5)))&(Y<cut)
R_vis=ndi.binary_fill_holes(ndi.binary_closing(P_vis|parts['ring'],disk(2.0)))&(Y<cut)
rc=np.where(R_vis.any(0))[0]; rxl,rxr=rc.min(),rc.max()
pc=np.where(P_vis.any(0))[0]; pxl,pxr=pc.min(),pc.max()
# top edge of the ring, mid columns
rtop=np.array([np.where(R_vis[:,x])[0].min() for x in range(rxl+60,rxr-60)])/S
rb,ra=np.polyfit(np.arange(rxl+60,rxr-60)/S,rtop,1)
ptop=np.array([np.where(P_vis[:,x])[0].min() for x in range(pxl+60,pxr-60)])/S
pb,pa=np.polyfit(np.arange(pxl+60,pxr-60)/S,ptop,1)
print('ring top y=%.2f+%.4fx  panel top y=%.2f+%.4fx'%(ra,rb,pa,pb))
RING_BELOW=17.0                                  # the ring's lower edge, this far under the cut
def turned(mask,xl,xr,a,b,under):
    """mask turned half round so that its top edge lands `under` below the face cut."""
    cx=(xl+xr)/2; xm=cx/S
    cy=(fa+fb*xm+under + a+b*xm)/2
    out=np.zeros_like(mask)
    ys_,xs_=np.where(mask)
    y2=np.round(2*cy*S-ys_).astype(int); x2=np.round(2*cx-xs_).astype(int)
    ok=(y2>=0)&(y2<H)&(x2>=0)&(x2<W)
    out[y2[ok],x2[ok]]=True
    return ndi.binary_closing(out,disk(0.5))
ringw=(pa+pb*400)-(ra+rb*400)                    # the ring's width, down the picture
print('ring width',ringw)
R_t=turned(R_vis,rxl,rxr,ra,rb,RING_BELOW)
P_t=turned(P_vis,pxl,pxr,pa,pb,RING_BELOW-ringw)
zone=below&(Y>=cut-M)
def under(m,r):                                   # the pixels just under a mask
    k=int(round(r*S)); out=np.zeros_like(m); out[k:]=m[:-k]; return out&~m
rcols=(XX>=rxl)&(XX<=rxr); pcols_=(XX>=pxl)&(XX<=pxr)
cart[zone&rcols&~R_t]=ix('eab780')               # under the ring: plain face
cart[zone&pcols_&R_t&~P_t]=ix('83a27e')          # the ring's lower bar
cart[zone&P_t]=ix('e76755')                      # the panel's foot band runs on down
cart[zone&rcols&under(R_t,1.4)]=BLACK
cart[zone&pcols_&under(P_t,1.3)&R_t]=BLACK
cart[foot]=BLACK
np.save('cart.npy',cart)

# where the cover goes: everything inside the ring's inner line
panelset=[ix(h) for h in ('eacb9c','f0bb52','8bb48c','e76755')]
pm=np.isin(cart,panelset)
pf=ndi.binary_fill_holes(ndi.binary_closing(pm,disk(2.0)))
cc,n=ndi.label(pf); P_full=cc==(1+np.argmax(ndi.sum(pf,cc,range(1,n+1))))
pcols=np.where(P_full.any(0))[0]; fxl,fxr=pcols.min()/S,(pcols.max()+1)/S
mid=range(pcols.min()+60,pcols.max()-60)
t=np.polyfit(np.array(mid)/S,[np.where(P_full[:,x])[0].min()/S for x in mid],1)
bt=np.polyfit(np.array(mid)/S,[(np.where(P_full[:,x])[0].max()+1)/S for x in mid],1)
slope=(t[0]+bt[0])/2
ytl=np.polyval(t,fxl); hgt=np.polyval(bt,(fxl+fxr)/2)-np.polyval(t,(fxl+fxr)/2)
label=dict(x=round(fxl,2),y=round(float(ytl),2),width=round(fxr-fxl,2),height=round(float(hgt),2),slope=round(float(slope),4))
print('label',label)

# ---------- behind the cartridge: the slot it left, and the rim round the back of it
V=cartvis.copy()
Lleft=208.8-0.567*(X-300); Lback=305.8+0.56*(X-557)
sepx=279.5-0.567*(X-510)                          # the deck's rim gives way to the block's here
brown=Y>sepx
tan_off=[0,2,13.2,14.4,27.2,28.4,45.2]; br_off=[0,2.2,13,15,36.2,38.4,60.4]
tan_col=[BLACK,ix('eab780'),BLACK,ix('7e9fb8'),BLACK,ix('eab780'),BLACK]
br_col=[BLACK,ix('927167'),BLACK,ix('535d76'),BLACK,ix('927167'),BLACK]
fill=np.full(lab.shape,TR,np.uint8)
for i in range(7):
    inT=(Y>=Lleft+tan_off[i])&(Y>=Lback+tan_off[i])
    inB=(Y>=Lleft+tan_off[i])&(Y>=Lback+br_off[i])
    fill[inT&~brown]=tan_col[i]; fill[inB&brown]=br_col[i]
inside=(Y>=Lleft)&(Y>=Lback)
sepline=inside&(np.abs(Y-sepx)<0.9)&(Y<Lback+br_off[6])
fill[sepline]=BLACK
V=V|(wide&(fill==TR))
base=pic.copy(); base[V]=fill[V]
base[incol&hull&(Y>=cut)]=BLACK
# the picture's own outline where the rim meets what was left of it
np.save('base_nokeys.npy',base)


# ---------- the two keys, lifted off the deck
DECK=ix('8bb48c')
def key(box,top_seed,side_seed):
    x0,y0,x1,y1=box
    inbox=(X>=x0)&(X<x1)&(Y>=y0)&(Y<y1)
    ringb=(lab==BLACK)&inbox
    whole=ndi.binary_fill_holes(ndi.binary_closing(ringb,disk(5)))&inbox
    whole=ndi.binary_opening(whole,disk(2))
    inner=whole&(lab!=BLACK)
    cc,_=ndi.label(inner)
    top=ndi.binary_fill_holes(cc==cc[int(top_seed[1]*S),int(top_seed[0]*S)])
    side=cc==cc[int(side_seed[1]*S),int(side_seed[0]*S)]
    assert top.any() and side.any() and not (top&side).any()
    # the top with its own line round it, and under it the line it shares with the side
    topm=whole&(top|(dil(top,2.4)&(lab==BLACK)&~dil(side,0.01)))
    topm=ndi.binary_fill_holes(topm)
    return whole,topm
red_whole,red_top=key((283,426,334,480),(306,447),(306,468))
grn_whole,grn_top=key((332,454,388,508),(358,476),(358,496))
def cutout(mask,src=None):
    out=np.full(lab.shape,TR,np.uint8); L=pic if src is None else src; out[mask]=L[mask]; return out
keys={}
for name,whole,top in (('eject',red_whole,red_top),('play',grn_whole,grn_top)):
    st=cutout(whole); st[top]=DECK
    keys[name]=(st,cutout(top))
    base[whole]=DECK

# ---------- the lights
lights=dict(slotA=comp('f0bb52',137,433),slotB=comp('f0bb52',173,454),window=comp('a8aaa7',264,353))

def rgba(L):
    out=np.zeros(L.shape+(4,),np.uint8); m=L!=TR
    out[m,:3]=pal[L[m]]; out[m,3]=255; return out
def bbox(L,pad=1.0):
    ys_,xs_=np.where(L!=TR)
    return [round(xs_.min()/S-pad,1),round(ys_.min()/S-pad,1),round((xs_.max()+1)/S+pad,1),round((ys_.max()+1)/S+pad,1)]
SIMP=0.75
out={}
out['base']=vt.trace(rgba(base),simplify=SIMP)
out['cart']=vt.trace(rgba(cart),simplify=SIMP)
for k,(st,tp) in keys.items():
    out[k+'Seat']=vt.trace(rgba(st),simplify=SIMP); out[k+'Top']=vt.trace(rgba(tp),simplify=SIMP)
for k,m in lights.items():
    L=np.full(lab.shape,TR,np.uint8); L[m]=BLACK
    out[k]=vt.trace(rgba(L),simplify=SIMP)
L=np.full(lab.shape,TR,np.uint8); L[P_full]=BLACK
out['labelClip']=vt.trace(rgba(L),simplify=SIMP)
def centre(m):
    c=ndi.center_of_mass(m); return [round(c[1]/S,1),round(c[0]/S,1)]
meta=dict(label=label,cartBox=bbox(cart),sunk=SUNK,cut=dict(face=[round(fa,2),round(fb,4)],side=[round(sa,2),round(sb,4)]),
  ejectAt=centre(red_top),playAt=centre(grn_top),ejectBox=bbox(cutout(red_whole),0),playBox=bbox(cutout(grn_whole),0),
  windowAt=centre(lights['window']),picture=bbox(pic,0),cartTop=bbox(cutout(cartvis),0)[1])
print(meta)
json.dump(dict(paths=out,meta=meta),open('layers.json','w'))
for k,v in out.items(): print(k,len(v),sum(len(d) for _,d in v))

clipx0,clipx1=XL-6,XR+6
clip=[(-10,fa+fb*-10),(xv,fa+fb*xv),(750,sa+sb*750),(750,750),(-10,750)]
meta['frontClip']=[[round(float(x),1),round(float(y),1)] for x,y in clip]
json.dump(dict(paths=out,meta=meta),open('layers.json','w'),default=float)
pts=' '.join('%s,%s'%tuple(p) for p in meta['frontClip'])
def g(k): return ''.join('<path fill="%s" d="%s"/>'%p for p in out[k])
def page(ks,dy=0):
    body='<defs><clipPath id="f"><polygon points="%s"/></clipPath><g id="b">%s</g></defs>'%(pts,g('base'))
    for k in ks:
        if k=='base': body+='<use href="#b"/>'
        elif k=='cart': body+='<g transform="translate(0 %s)">%s</g><use href="#b" clip-path="url(#f)"/>'%(dy,g(k))
        else: body+=g(k)
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 740 740">%s</svg>'%body
K=['ejectSeat','ejectTop','playSeat','playTop']
open('seated.svg','w').write(page(['base','cart']+K))
open('hung.svg','w').write(page(['base','cart']+K,dy=-74))
open('empty.svg','w').write(page(['base']+K))
open('cartonly.svg','w').write(page(['cart']))
