import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
sys.dont_write_bytecode=True
from asset import *

def check(a):
    nodeloc={o['name']: np.array(o.get('translation',[0,0,0])) for o in a.nodes}
    def rotate(q,p):
        v=q[...,:3]
        return p+2*np.cross(v,np.cross(v,p)+q[...,3:]*p)
    for clip in a.doc['animations']:
        name=clip['name']
        if name in ('whirlwind','potion','dynamite') or not clip['extras']['trailHands']:continue
        curves={}
        for ch in clip['channels']:
            sampler=clip['samplers'][ch["sampler"]]
            if sampler["interpolation"]!="CUBICSPLINE": continue
            track=a.nodes[ch['target']['node']]['name']
            if ch['target']['path']=='translation':track='loc'
            data=a.read(sampler['output']).astype(float)
            curves[track]=np.stack([data[1:-2:3],data[2:-2:3]/30,data[4::3],data[3::3]/30],axis=1)
        t=np.linspace(0,1,21)
        terms=np.column_stack([1-3*t*t+2*t**3,t*(1-t)**2,3*t*t-2*t**3,t*t*(t-1)])
        pose={k:terms@q for k,q in curves.items()}
        pose={k:q if k=='loc' else q/np.linalg.norm(q,axis=2,keepdims=True) for k,q in pose.items()}
        for s in "lr":
            suf='_'+s
            toe=nodeloc['toes'+suf]
            for k in ('foot','shin','thigh'):
                toe=nodeloc[k+suf]+rotate(pose[k+suf],toe)
            toe=pose['loc']+rotate(pose['hips'],toe)
            delta=1000*np.linalg.norm(toe-toe[0,0],axis=-1)
            index=np.argmax(delta.max(1))
            print(f"{name} {s} {delta.max():.2f}mm f{index} → f{index+1}", [round(float(q),2) for q in delta.max(1) if q>.9])
            if delta.max()>5:
                for k in ['loc','hips','thigh'+suf,'shin'+suf,'foot'+suf]:
                    row=curves[k][index]
                    print(k,np.round((row[0]-row[2])*1000,1),np.round(row[1]*1000,1),np.round(row[3]*1000,1))
check(Glb(out/'warrior_clips.glb'))
