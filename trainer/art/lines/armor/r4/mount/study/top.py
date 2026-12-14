import sys,json,time
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path[:0]=[str(root),str(root.parent)]
from mount import frames,out,GLB,Surface
from coverage import render,raster,view,pixel_gap,np
from clasp import fixture
def measure():
    prop=Surface(GLB(out/'weapons.glb'),'ranged',0)
    pivot,_=fixture()
    spec=json.loads((out/'skeleton.json').read_text())
    bones={n['name']:n for n in spec['bones']}
    scale=bones['upper_arm_l']['head'][0]/.324
    vertical=(bones['spine_04']['tail'][1]-bones['hips']['head'][1])/.751
    depth=abs(spec['sockets']['back']['position'][2])/.235
    up=np.array([-.216*scale,.74*vertical,-.0133*depth])
    up/=np.linalg.norm(up)
    side=np.cross(up,[0,0,1])
    side/=np.linalg.norm(side)
    orient=np.array([side,up,np.cross(side,up)]).T
    x,y,z=((prop.source-pivot)@orient).T
    for i,(tag,back,obs) in enumerate(frames('',60,True)):
        if i==0:continue
        if i>=2:break
        other=render([m for k,m in obs.items() if k!='axe'],back,'play')
        axe=render([obs['axe']],back,'play')
        print('top',(y>.17).sum(),np.round([x[y>.17].min(),x[y>.17].max(),y[y>.17].min(),y[y>.17].max()],5))
        for shape in ['edge','corner','width']:
            for dy in (0.,.012,.018,.022,.026,.03,.034,.038,.04):
                k=(y>.17).astype(float)
                if shape=='edge':k*=(x<-.025)
                if shape=='corner':k*=((x<-.030)&(np.abs(y-.182)<.0008))
                if shape=='width':k*=((x<-.024)&(y>.176))
                prop.xyz[:]=prop.source-k[:,None]*orient[:,1]*dy
                ranged=render([prop],back,'play')
                rr=(ranged>other)&(ranged>axe)
                aa=(axe>other)&(axe>ranged)
                shared=np.sum((axe>other)&(ranged>0))
                print(shape,dy,shared,pixel_gap(rr,aa),np.sum(rr),flush=True)
if __name__=='__main__':measure()
