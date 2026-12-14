import sys,json,math,time
from pathlib import Path
from types import FunctionType
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root))
from mount import frames,base,out,GLB,Surface
import screen
import numpy as np
size=json.load(open(out/'skeleton.json'))['height']/2.12
def view(points,back,mode):
    if mode=='play':
        yaw,pitch,distance,anchor,fov=.415,.3855,25.35*size,1.36*size,54.
    else:
        yaw,pitch,distance,anchor,fov=(1 if mode=='side' else -1)*math.pi/2,.06,3.6*size,1.08*size,40.
    cy,sy,cp,sp=math.cos(yaw),math.sin(yaw),math.cos(pitch),math.sin(pitch)
    delta=(points@back[:3,:3].T+back[:3,3])*[-1.,1.,-1.] - [0,anchor,0.]
    v=delta@np.array([[cy,0,-sy],[-sy*sp,cp,-cy*sp],[sy*cp,sp,cy*cp]]).T
    iz=1./(distance-v[:,2])
    magn=1117/math.tan(math.radians(.5*fov))*iz
    pos=np.array([1728.,1117.])+v[:,:2]*magn[:,None]*[1,-1]
    return np.column_stack([pos,iz])
raster=FunctionType(screen.raster.__code__,{'np':np,'project':view,'width':3456,'height':2234})
def render(items,back,mode):
    depth=np.zeros(3456*2234,np.float32)
    for m in items:raster(m,m.faces,back,mode,depth)
    return depth.reshape(2234,3456)
def pixel_gap(a,b):
    ai=np.argwhere(a)
    bi=np.argwhere(b)
    if not len(ai) or not len(bi):return None
    best=1e10
    for i in range(0,len(ai),128):
        delta=ai[i:i+128,None,:]-bi[None,:,:]
        best=min(best,np.sum(delta**2,axis=2).min())
    return round(math.sqrt(best),2)

def compare(current=False,limit=16):
    directory=out if current else base
    held=GLB(directory/'weapons.glb')
    prop=Surface(held,'ranged',0)
    prop.xyz[:]=prop.source
    info=dict(weapons=held.sha,socket_min_max=np.round([prop.source.min(axis=0),prop.source.max(axis=0)],4).tolist(),frames={})
    for i,(tag,back,obs) in enumerate(frames('',60,current,True)):
        if i>=limit:break
        if not i:
            info['armor']=obs['armor_back'].model.sha
            print('hashes',info['armor'][:8],info['weapons'][:8])
        row={}
        for mode in ['play','side','opposite_side']:
            if mode!='play' and i>1:continue
            ranged=render([prop],back,mode)
            cloak=render([obs['armor_back']],back,mode)
            rest=render([m for key,m in obs.items() if key!='armor_back'],back,mode)
            visible=(ranged>np.maximum(cloak,rest))&(ranged>0.)
            rr,cc=np.where(visible)
            aa,bb=np.where(np.maximum(cloak,rest)>0)
            yx=np.where((ranged>0)&(cloak>0))
            row[mode]=dict(total=int((ranged>0).sum()),visible=int(visible.sum()),over_cloak=int((visible&(cloak>rest)).sum()),intersects_cloak_silhouette=len(yx[0]),outside=int((visible&(rest==0)&(cloak==0)).sum()),visible_box=[int(cc.min()),int(rr.min()),int(cc.max()),int(rr.max())] if len(rr) else None)
            if mode=='play' and i<2:
                axe=render([obs['axe']],back,mode)
                row[mode]['shared_axe_pixels']=int(((ranged>0)&(axe>=rest)&(axe>cloak)).sum())
                row[mode]['gap_to_visible_axe_px']=pixel_gap(visible,(axe>=rest)&(axe>cloak)&(axe>ranged)&(axe>0))
            if mode=='side':row[mode]['extra_rear_px']=max(0,int(bb.min()-cc.min())) if len(cc) else 0
            if mode=='opposite_side':row[mode]['extra_rear_px']=max(0,int(cc.max()-bb.max())) if len(cc) else 0
        info['frames'][tag]=row
        if i<2:print(tag,row,flush=True)
    return info
if __name__=='__main__':
    summaries={'r3':compare(False),'current':compare(True)}
    (root/f"coverage-{summaries['current']['weapons'][:8]}.json").write_text(json.dumps(summaries,indent=1))

