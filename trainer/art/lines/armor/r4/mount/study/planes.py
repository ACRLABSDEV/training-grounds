import sys,json,time
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
from mount import frames,out,GLB,Surface
from coverage import render,raster,view,pixel_gap,np
def measure():
    prop=Surface(GLB(out/'weapons.glb'),'ranged',0)
    prop.xyz[:]=prop.source
    for i,(tag,back,obs) in enumerate(frames('',60,True)):
        if i>1:break
        ranged=render([prop],back,'play')
        other=render([m for k,m in obs.items() if k!='axe'],back,'play')
        axe=render([obs['axe']],back,'play')
        ranged_mask=(ranged>other)&(ranged>axe)
        axe_mask=(axe>other)&(axe>ranged)
        ai=np.argwhere(ranged_mask)
        bi=np.argwhere(axe_mask)
        sq=np.sum((ai[:,None,:]-bi[None,:,:])**2,axis=2)
        a,b=np.unravel_index(sq.argmin(),sq.shape)
        print(tag,'nearest',ai[a,::-1],bi[b,::-1],'overlap',np.sum((axe>0)&(ranged>0)),'visible overlap',np.sum((axe>other)&(ranged>other)))
        for nm,m,idx in [('ranged',prop,ai[a,::-1]),('axe',obs['axe'],bi[b,::-1])]:
            p=view(m.xyz,back,'play')[:,:2]
            order=np.argsort(np.linalg.norm(p-idx,axis=1))
            print(nm,'local nearest',np.round(m.source[order[:3]],3))
        print('proximity by y')
        for yr in range(1020,1125,5):
            sel=np.where((ai[:,0]>=yr)&(ai[:,0]<yr+5))[0]
            if len(sel):print(yr,min(ai[sel,1]),max(ai[sel,1]),round(np.sqrt(sq[sel].min()),2))
if __name__=='__main__':measure()
