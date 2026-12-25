import vtracer, re, io, numpy as np
from PIL import Image
S=4
def trace(rgba, speckle=6, corner=60, length=4.0, splice=45, prec=1, simplify=1.0):
    """rgba: HxWx4 uint8 at 4x. Returns list of (fill, d) in 1x coordinates, bottom first."""
    buf=io.BytesIO(); Image.fromarray(rgba,'RGBA').save(buf,'PNG')
    cfg=vtracer.Config(clustering='color-cluster', hierarchical='stacked', mode='spline',
        filter_speckle=speckle, color_precision=8, layer_difference=0, corner_threshold=corner,
        length_threshold=length, max_iterations=10, splice_threshold=splice, path_precision=2, optimize=0, simplify=simplify)
    svg=cfg.convert_pixels(rgba.tobytes(), rgba.shape[1], rgba.shape[0])
    global LAST; LAST=svg
    out=[]
    for m in re.finditer(r'<path d="([^"]*)" fill="([^"]*)"',svg):
        d,fill,tx,ty=m.group(1),m.group(2).lower(),0.0,0.0
        toks=re.findall(r'[MLCZ]|-?\d+\.?\d*',d)
        res=[];i=0;isx=True
        for t in toks:
            if t in 'MLCZ': res.append(t); isx=True
            else:
                v=(float(t)+(tx if isx else ty))/S
                s=('%.*f'%(prec,v)).rstrip('0').rstrip('.') if prec else str(round(v))
                if s=='-0': s='0'
                res.append(s); isx=not isx
        # compact
        s='';prev=''
        for t in res:
            if t in 'MLCZ': s+=t
            else: s+=('' if prev in 'MLCZ' or t.startswith('-') else ' ')+t
            prev=t
        out.append((fill,s))
    return out
def svg(paths,vb='0 0 740 740',extra=''):
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s">%s%s</svg>'%(vb,extra,''.join('<path fill="%s" d="%s"/>'%p for p in paths))
if __name__=='__main__':
    lab=np.load('lab2.npy'); pal=np.load('pal2.npy')
    rgba=np.dstack([pal[lab],np.full(lab.shape,255)]).astype(np.uint8)
    # background: white connected to the border
    from scipy import ndimage as ndi
    white=lab==[tuple(p) for p in pal.tolist()].index((255,255,255))
    cc,n=ndi.label(white); bg=cc==cc[0,0]
    print('white comps',n)
    rgba[bg,3]=0
    import sys; p=trace(rgba,simplify=float(sys.argv[1]),prec=int(sys.argv[2]))
    s=svg(p); open('full.svg','w').write(s)
    print(len(p),len(s), sorted(set(f for f,_ in p)))
