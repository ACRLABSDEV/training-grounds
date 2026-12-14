import sys,math,json,time
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
from mount import frames
import numpy as np
def build(sweep,fps,current):
    origin=np.array([-.98,-.52,-.34],np.float32)
    dims=(87,131,74)
    cells=np.full(dims,256,dtype=np.int32)
    upper=origin+np.array(dims,dtype=np.float32)*.01
    started=time.monotonic()
    for i,(tag,back,obs) in enumerate(frames(sweep,fps,current)):
        for name,ob in obs.items():
            if np.any(ob.high<origin) or np.any(ob.low>upper):continue
            pts=np.rint((ob.xyz-origin)*100.).astype(int)
            v=np.all((pts>=0)&(pts<dims),axis=1)
            cells[tuple(pts[v].T)]=0
        if i%200==0:print(i,round(time.monotonic()-started,1),flush=True)
    for k in range(3):
        shifted=np.swapaxes(cells,0,k)
        old=shifted.copy()
        for offset in range(1,16):
            sq=offset**2
            np.minimum(shifted[offset:],old[:-offset]+sq,out=shifted[offset:])
            np.minimum(shifted[:-offset],old[offset:]+sq,out=shifted[:-offset])
    np.savez_compressed(root/f'space-{sweep}-{fps}-{"new" if current else "base"}.npz',origin=origin,distance=np.sqrt(cells,dtype=np.float32))
    print('elapsed',time.monotonic()-started)
if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    build(args[0] if args else 'all',int(args[1]) if len(args)>1 else 30,'current' in args)
