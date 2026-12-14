import sys,math,json,time
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
import numpy as np
from itertools import product
def candidates():
    field=np.load(root/'space-all-30-base.npz')
    origin=np.rint(field['origin']*100).astype(int)
    distance=field['distance']
    distances=np.swapaxes(distance,0,1)
    y1,y2=-29,58
    y=np.arange(y1,y2+1,2)
    s=((y-y1)/(y2-y1))[:,None]
    starts=np.array([(x,z) for x,z in product(range(-59,-30,2),range(-12,16,2))])
    ends=np.array([(x,z) for x,z in product(range(-79,-34,2),range(-15,18,2))])
    xs,zs=np.meshgrid(np.arange(len(starts)),np.arange(len(ends)))
    init=starts[xs.ravel()]
    last=ends[zs.ravel()]
    use=(last[:,0] < init[:,0]+10)&(last[:,0] > init[:,0]-34)
    init,last=init[use],last[use]
    x=np.rint(init[:,0]+s*(last-init)[:,0]).astype(int)
    z=np.rint(init[:,1]+s*(last-init)[:,1]).astype(int)
    dist=distances[(y-origin[1])[:,None],x-origin[0],z-origin[2]].min(axis=0)
    ix=(y<31)&(y>11)
    attach=distances[(y[ix]-origin[1])[:,None],x[ix]-origin[0],z[ix]-origin[2]].min(axis=0)
    mid_x=x[ix].mean(axis=0)
    mid_z=z[ix].mean(axis=0)
    x_gap=np.maximum(0.,(-mid_x+1.15*mid_z)-57)
    ee=np.array([-38.,3.])
    startgap=np.linalg.norm(init-ee,axis=1)
    endscore=np.maximum(np.abs((-last[:,0]+1.15*last[:,1])-71.)-10.,0.)
    spread=np.maximum(0.,np.abs(last[:,0]-init[:,0])-26)
    score=(x_gap**2+1.2*startgap**2+.25*endscore**2+.5*spread**2+.125*np.sum((init-last)**2,axis=1))
    routes={}
    for threshold in [6.9,6.,5.4,4.7,4.,3.5]:
        ok=np.where(dist>=threshold)[0]
        found=[]
        if not ok.size:continue
        for i in ok[score[ok].argsort()]:
            line=np.array([*init[i],*last[i]])
            if found and min(np.linalg.norm(line-p) for p in found)<6:continue
            found.append(line)
            if len(found)>3:break
            print(threshold,init[i],last[i],'mid',round(mid_x[i],1),round(mid_z[i],1),'d',round(float(dist[i]),1),'gap',round(x_gap[i],1),'attach',round(float(attach[i]),1),'score',round(score[i]))
            key=f'r{int(threshold*10)}_{len(found)}'
            routes[key]=((float(init[i][0]*.01),y1*.01,float(init[i][1]*.01)),(float(last[i][0]*.01),y2*.01,float(last[i][1]*.01)),min(.046,threshold*.01-.012))
    return routes
if __name__=='__main__':
    routes=candidates()
    import verify
    verify.routes.clear()
    verify.routes.update(routes)
    verify.root=root/'corridor'
    verify.root.mkdir(exist_ok=True)
    verify.verify('attack_mh,attack_oh_3,rend,whirlwind',60)

