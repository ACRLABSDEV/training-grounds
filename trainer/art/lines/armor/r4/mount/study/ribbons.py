import sys,math,json,time
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
from wrap import transforms
from mount import GLB,Surface,out
import numpy as np
from math import cos,sin,pi
anchors=np.array([[-.638,.115,.010],[-.645,.249,.008]])
ends=anchors-[0,0,.029]
def dome(u,v,d):
    a=u*2*pi
    h=.12+v*(1.345+.49*sin(a))
    p=np.array([.481+.223*sin(a)*sin(h),1.985+.174*cos(h)+.022*sin(a)**2-.025*v**6*abs(cos(3*a)),.012+.212*cos(a)*sin(h)])
    n=np.array([sin(a)*sin(h),cos(h),cos(a)*sin(h)])
    t=(.13+.515*sin(a)**2)*v**2
    w=np.array([.25*(1.-t),.75*(1.-t),t])
    return p+n*d,w
def test(sweep,fps):
    start=time.monotonic()
    gear=GLB(out/'warrior_armor.glb')
    skin=GLB(out/'warrior_body.glb')
    names=[e['name'] for e in json.load(open(out/'skeleton.json'))['bones']]
    for m in gear,skin:m.bind(names)
    subjects={key:Surface(gear if key.startswith('armor_') else skin,key) for key in ('armor_shoulder','Reef_Crest','Reef_Strands','Reef_upperArms','armor_back')}
    targets=[]
    for k in range(2):
        for u in [.378,.39,.4,.41]:
            for v in ([.84,.89,.93] if k==0 else [.58,.66,.74]):
                d=.052 if k==0 else .037
                targets.append((k,u,v,d))
    if sweep=="all":
        targets=[(0,.4,.89,.052),(0,.4,.84,.057),(0,.41,.84,.057),(0,.41,.74,.054),(0,.405,.76,.053),(1,.4,.66,.037),(1,.4,.66,.044),(1,.41,.63,.045),(1,.41,.6,.048)]
    t=np.array([0,.5,1.])[:,None]
    hold=[dome(u,v,d) for k,u,v,d in targets]
    side=1.-t
    point=np.array([p for p,w in hold])[:,None,:]*side+np.array([[-ends[k,0],1.815+ends[k,1],-.235-ends[k,2]] for k,u,v,d in targets])[:,None,:]*t
    weights=np.array([w for p,w in hold])[:,None,:]*side+[0.,1.,0.]*t
    source=np.concatenate([point,np.ones_like(point[:,:,:1])],axis=-1)
    results={k:[(1.,'') for c in targets] for k in subjects}
    near={k:dict() for k in ['tube','cap']}
    p0=np.array([[-.60535,.12824,.07916],[-.63897,.24341,.07709]])
    tubes=np.linspace(p0,anchors,23)
    capdist={k:[(1.,'') for c in targets] for k in ['lower','upper']}
    widths=[[] for _ in targets]
    for i,(tag,back,mat) in enumerate(transforms(sweep,fps)):
        transforms3=np.array([mat[r] for r in ('pauldron_l','spine_04','upper_arm_l')])
        sites=np.einsum('sca,adf,scf->scd',weights,transforms3,source)
        samples=np.concatenate([np.linspace(sites[:,0,:],sites[:,1,:],15),np.linspace(sites[:,1,:],sites[:,2,:],15)[1:]],axis=0)
        step=np.linalg.norm(samples[1:]-samples[:-1],axis=2).max(axis=0)/2.
        for j,pts in enumerate(sites):
            widths[j].append(np.linalg.norm(np.diff(pts,axis=0),axis=1).sum())
        for k,row in enumerate(capdist):
            dists=np.linalg.norm(samples-anchors[k],axis=2).min(axis=0)
            for j,d in enumerate(dists):
                if d<capdist[row][j][0]:capdist[row][j]=(d,tag)
        low=samples.min(axis=(0,1))-.09
        high=samples.max(axis=(0,1))+.09
        mats={m:{k:np.asarray([mat[names[j]] for j in values[0]],dtype=np.float32) for k,values in m.bones.items()} for m in (gear,skin)}
        for n,m in subjects.items():
            m.update(None,mats)
            if np.any(m.low>high) or np.any(m.high<low):continue
            find=m.tree().find_nearest
            for k in [0,1]:
                best=near['tube'].get((n,k),(.099,''))[0]
                for pos in tubes[:,k,:].tolist():
                    _,_,_,d=find(pos,best)
                    if d is not None and d<best:
                        best=d
                        near['tube'][(n,k)]=(best,tag)
                best=near['cap'].get((n,k),(.099,''))[0]
                _,_,_,d=find(anchors[k].tolist(),best)
                if d is not None and d<best:near['cap'][(n,k)]=(d,tag)
            for j,c in enumerate(targets):
                best=results[n][j][0]
                if best>0.099:best=.099
                for pos in samples[:,j,:].tolist():
                    _,_,_,d=find(pos,best+step[j])
                    if d is not None and d-step[j]<best:
                        best=d-step[j]
                        results[n][j]=(best,tag)
        if (i+1)%200==0:print('progress',i+1,round(time.monotonic()-start,1),flush=True)
    print('samples',i+1,'gear',gear.sha,'elapsed',round(time.monotonic()-start,1),flush=True)
    print('Caps',near,'links',capdist,flush=True)
    for j,c in enumerate(targets):
        print(c,'span',round(min(widths[j])*1000),round(max(widths[j])*1000),{n:(round(vals[j][0]*1000,1),vals[j][1]) for n,vals in results.items() if vals[j][1]})
    (root/f'ribbons-{sweep}-{fps}.json').write_text(json.dumps(dict(anchors=anchors.tolist(),targets=targets,gear=gear.sha,results=results,fixture={k:{str(key):row for key,row in val.items()} for k,val in near.items()},links=capdist)))
if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    test(args[0] if args else 'attack_mh,attack_oh_3,rend,whirlwind',int(args[1]) if len(args)>1 else 60)

