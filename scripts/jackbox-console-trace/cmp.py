
import sys
from PIL import Image; import numpy as np
a=np.array(Image.open('console-source.png').convert('RGB')).astype(int)
t=Image.open(sys.argv[1]).convert('RGBA'); bg=Image.new('RGBA',t.size,(255,255,255,255)); bg.alpha_composite(t); b=np.array(bg.convert('RGB')).astype(int)
d=np.abs(a-b); print('MAE',round(d.mean(),3),'pct>32',round((d.max(2)>32).mean()*100,3),'pct>64',round((d.max(2)>64).mean()*100,3),'pct>128',round((d.max(2)>128).mean()*100,3))
Image.fromarray(np.clip(d.max(2)*3,0,255).astype(np.uint8)).save('diff.png')
