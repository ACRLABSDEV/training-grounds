import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
sys.dont_write_bytecode=True
from probe import *
from asset import visual
from contact import get_mesh
from subframe import samples
from mathutils.bvhtree import BVHTree

def visible(args):
    dummy=Glb(visual('target.glb'))
    gear=Glb(out/'weapons.glb')
    asset=Glb(proof/'probe.glb' if 'probe' in args else here/'r4/sight.glb' if 'sight' in args else (proof/'candidate' if 'candidate' in args else out)/'warrior_clips.glb')
    v,f=get_mesh(dummy,'Bellwether')
    target=BVHTree.FromPolygons((v*[-1,1,-1]+[0,0,2.32]).tolist(),f.tolist(),all_triangles=True)
    pieces={s:get_mesh(gear,k) for s,k in [('r','mace'),('l','axe'),('shield','shield')]}
    trails=Targets()
    rest={k:v.inverted() for k,v in asset.world().items()}
    view='play' if 'play' in args else 'stage' if 'stage' in args else 'critic'
    distance,yaw,pitch,ht,fov,z0,w,h=views[view]
    eye=V((-distance*sin(yaw)*cos(pitch),ht+distance*sin(pitch),2.32-z0-distance*cos(yaw)*cos(pitch)))
    right=V((-cos(yaw),0,sin(yaw)))
    top=V((sin(yaw)*sin(pitch),cos(pitch),cos(yaw)*sin(pitch)))
    look=(V((0,ht,2.32-z0))-eye).normalized()
    scale=2*tan(radians(fov/2))/h
    data={}
    for clip,ts,tr in asset.clips():
        name=clip['name']
        meta=clip['extras']
        for s in meta['trailHands']:
            item='shield' if name=='shield_bash' else s
            name=clip['name']+'_'+s if len(meta['trailHands'])>1 else clip['name']
            tag='weapon_'+s
            start,c,end=[round(meta['markers'][k]*30) for k in ('trail_start','contact','trail_end')]
            pts,faces=pieces[item]
            mask=pts[:,0]>.1 if item=='shield' else pts[:,2]>(.496 if s=='r' else .298)
            triangles=faces[mask[faces].all(axis=1)]
            data[name]={}
            evaluate=samples(asset,clip,tr)
            fps=32 if 'sweep' in args else 4 if 'sub' in args else 1
            for i in range(start*fps,end*fps+1):
                f=i/fps
                wld=evaluate(f)
                delta=wld[tag]@rest[tag]
                m=delta@socket(s)
                bone=np.asarray(m)
                vertices=pts@bone[:3,:3].T+bone[:3,3]
                uv=project(vertices[mask],view)
                cap=BVHTree.FromPolygons(vertices.tolist(),triangles.tolist(),all_triangles=True) if 'sweep' not in args else None
                seen,total=0,0
                if 'sweep' in args:
                    seen=total=1
                for y in ([] if 'sweep' in args else np.arange(np.floor(uv[:,1].min()),np.ceil(uv[:,1].max()))+.5):
                    axis=look+top*((h*.5-y)*scale)
                    for x in np.arange(np.floor(uv[:,0].min()),np.ceil(uv[:,0].max()))+.5:
                        ray=axis+right*((x-w*.5)*scale)
                        dist=cap.ray_cast(eye,ray)[3]
                        if dist is None:continue
                        total+=1
                        hit=target.ray_cast(eye,ray,dist)[3]
                        if hit is None:seen+=1
                tip=delta@trails.tips[item]
                front=target.ray_cast(eye,tip-eye)[3]
                tipgap=(front-(tip-eye).length) if front else 1
                data[name][f]=dict(seen=seen,total=total,percent=round(100*seen/max(total,1),2),tipDepthMM=round(tipgap*1000))
            print(name,'c',c,'seen',round(min(r['percent'] for r in data[name].values()),2),'px',min(r['seen'] for r in data[name].values()),'tip',min(r['tipDepthMM'] for r in data[name].values()),'issues',{k: (r['percent'],r['tipDepthMM']) for k,r in data[name].items() if r['percent']<98 or r['tipDepthMM']<0})
    (proof/('cover-'+view+('-960' if 'sweep' in args else '-120' if 'sub' in args else '')+'.json')).write_text(json.dumps(data,indent=2))

if __name__=='__main__':visible(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
