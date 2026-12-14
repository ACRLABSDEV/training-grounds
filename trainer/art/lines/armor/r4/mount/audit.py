import hashlib,json,math,re,sys,time
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root))
import numpy as np
import coverage
from mount import check,frames,out,GLB,Surface

def digest():
    path=json.loads((out/'manifest.d/clips.json').read_text())['assets']['warriorClips']['path']
    files=['warrior_armor.glb','weapons.glb','warrior_body.glb','skeleton.json',path,'manifest.d/armor.json','manifest.d/body.json','manifest.d/clips.json']
    return {name:hashlib.sha256((out/name).read_bytes()).hexdigest() for name in files}

def contacts(fps):
    asset=GLB(out/'weapons.glb')
    ob=Surface(asset,'ranged',0)
    ob.xyz[:]=ob.source
    ob.bvh=None
    lo,hi=ob.xyz.min(axis=0),ob.xyz.max(axis=0)
    tree=ob.tree()
    start=time.monotonic()
    rows={}
    named=[]
    summary={}
    for i,(label,back,obs) in enumerate(frames('all',fps,True)):
        if i<len(check.poses):named.append(label)
        for name,m in obs.items():
            if np.any(lo>m.high) or np.any(hi<m.low):continue
            hits=tree.overlap(m.tree())
            if not hits:continue
            ia,ib=np.array(hits).T
            src=m.source[np.unique(m.faces[ib])]
            pts=ob.xyz[np.unique(ob.faces[ia])]
            item=dict(triangle_pairs=len(hits),bind_min_max_mm=np.round(1000*np.array([src.min(axis=0),src.max(axis=0)]),1).astype(float).round(1).tolist(),socket_min_max_mm=np.round(1000*np.array([pts.min(axis=0),pts.max(axis=0)]),1).astype(float).round(1).tolist())
            rows.setdefault(label,{})[name]=item
            summary.setdefault(name,{})[label]=len(hits)
        if (i+1)%400==0:print('Samples',i+1,'with contacts',len(rows),'elapsed',round(time.monotonic()-start,1),flush=True)
    counts={name:dict(affected=len(items),worst=max(items,key=items.get),max_triangle_pairs=max(items.values())) for name,items in summary.items()}
    return dict(fps=fps,frames=i+1,affected=len(rows),named_poses=len(named),named_affected=[tag for tag in named if tag in rows],by_mesh=counts,intersections=rows)

def main():
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    name=args[0] if args else 'final'
    assert re.fullmatch(r'[a-zA-Z0-9_-]+',name)
    fps=int(args[1]) if len(args)>1 else 60
    assert fps>0
    before=digest()
    stats=dict(hashes=before,resolution=[3456,2234],camera=['play','warrior_side','warrior_side mirrored to opposite yaw'],projection='Depth-tested skinned mesh silhouettes, no renderer or world geometry',reference=coverage.compare(False,2),published=coverage.compare(True,2))
    stats['contacts']=contacts(fps)
    after=digest()
    stats['changed_inputs']=[filename for filename,h in before.items() if h!=after[filename]]
    stats['stable']=not stats['changed_inputs']
    results=root/f'audit-{name}.json'
    tmp=results.with_suffix('.tmp')
    tmp.write_text(json.dumps(stats,indent=2)+'\n')
    tmp.replace(results)
    print('Saved',results,flush=True)
    print('Contacts',{k:v for k,v in stats['contacts'].items() if k!='intersections'},flush=True)
    print('Stable input hashes',stats['stable'],'changed files',stats['changed_inputs'],flush=True)
    if not stats['stable']:raise RuntimeError('Published files changed during the run. Run again for a stable result.')
if __name__=='__main__':main()

