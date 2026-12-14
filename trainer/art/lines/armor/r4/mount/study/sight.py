import sys,math,json
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
import numpy as np
from mount import frames
from verify import routes,project
def lens(back):
    y,p=.415,.3855
    k=2.42/2.12
    e=np.array([-math.sin(y)*math.cos(p),math.sin(p),-math.cos(y)*math.cos(p)])*25.35*k+[0,1.36*k,0]
    return (e-back[:3,3])@back[:3,:3]
def sight(current=False):
    output={}
    for i,(tag,back,obs) in enumerate(frames('',60,current)):
        eye=lens(back)
        data={}
        for key,(p,q,r) in routes.items():
            path=np.array([p,q])
            begin,end=project(back,path)
            count=round(np.linalg.norm(end-begin))
            trace=[]
            for pos in np.linspace(p,q,count):
                ray=pos-eye
                ray/=np.linalg.norm(ray)
                nearest=(1e3,'_')
                for n,ob in obs.items():
                    _,_,_,dist=ob.tree().ray_cast((pos-ray*3).tolist(),ray.tolist(),6.)
                    if dist is not None:
                        nearest=min(nearest,(dist-3,n))
                trace.append(nearest)
            pattern=[('front' if d<0 else 'back',n) if name!='_' else ('free',n) for d,n in trace for name in [n]]
            runs=[]
            for relation,part in pattern:
                if runs and runs[-1][:2]==[relation,part]:runs[-1][2]+=1
                else:runs.append([relation,part,1])
            data[key]=dict(endpoints=np.round([begin,end],1).tolist(),pixels=count,visible=sum(1 for d,n in trace if d>=0),free=sum(1 for d,n in trace if n=='_'),top=runs[-1][-1] if runs[-1][0]=='free' else 0,runs=runs)
            if i<2:print(tag,key,data[key])
        output[tag]=data
    (root/f'sight-{"new" if current else "base"}.json').write_text(json.dumps(output,indent=1))
if __name__=='__main__':
    sight('current' in sys.argv)
