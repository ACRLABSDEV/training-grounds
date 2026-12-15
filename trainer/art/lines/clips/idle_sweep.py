from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
sys.dont_write_bytecode=True
from asset import Glb, V, out, proof, visual
from contact import Target, Targets, get_mesh
from mathutils.bvhtree import BVHTree
from probe import views, socket
from subframe import samples
from math import sin,cos
import json
import hashlib
import numpy as np

def head_bvh(points,faces):
    return BVHTree.FromPolygons(points.tolist(),faces.tolist(),all_triangles=True)

def idle_poses(dummy,geometry,stride):
    info=dummy.doc['skins'][0]
    names=[dummy.nodes[j]['name'] for j in info['joints']]
    ibm=dummy.read(info['inverseBindMatrices']).reshape((-1,4,4)).transpose((0,2,1))
    idle=next(a for a in dummy.doc['animations'] if a['name']=='idle')
    curves={}
    for ch in idle['channels']:
        k=dummy.nodes[ch['target']['node']]['name']
        attr=ch['target']['path']
        sampler=idle['samplers'][ch['sampler']]
        output=dummy.read(sampler['output'])
        clock=dummy.read(sampler['input']).ravel()
        assert np.allclose(clock*30,np.arange(len(clock)))
        if attr=='scale':
            assert np.allclose(output,1,atol=2e-6)
        curves.setdefault(k,{})[attr]=output
    for i in range(0,len(clock)-1,stride):
        w=dummy.world({k:{p:v[i] for p,v in a.items()} for k,a in curves.items()})
        mats=np.stack([np.asarray(w[k]) for k in names])@ibm
        pts=geometry.deform(mats.transpose((0,2,1)).reshape((-1,16)))
        if not i:
            err=np.abs(pts-geometry.positions).max()
            print('bind error',err,flush=True)
            assert err<1e-5
        yield i,pts*[-1,1,-1]+[0,0,2.32]

def evaluate(args):
    path=proof/'probe.glb' if 'probe' in args else (proof/'candidate' if 'candidate' in args else out)/'warrior_clips.glb'
    dummy=Glb(visual('target.glb'))
    motions=Glb(path)
    gear=Glb(out/'weapons.glb')
    geometry=Target()
    mounted=Targets()
    cameras={}
    for view in ('critic','stage','play'):
        dist,yaw,pitch,h,_,z,_,_=views[view]
        cameras[view]=V((-dist*sin(yaw)*cos(pitch),h+dist*sin(pitch),2.32-z-dist*cos(yaw)*cos(pitch)))
    data={}
    rest={k:v.inverted() for k,v in motions.world().items()}
    hz=4 if 'sub' in args else 1
    stride=6 if 'quick' in args else 1
    for clip,ts,tr in motions.clips():
        k=clip['name']
        if not clip['extras']['trailHands']:continue
        for s in clip['extras']['trailHands']:
            bone='weapon_'+s
            wind,c,finish=[round(clip['extras']['markers'][name]*30) for name in ('trail_start','contact','trail_end')]
            item="shield" if k=="shield_bash" else s
            v,f=get_mesh(gear,"shield" if item=="shield" else 'mace' if s=='r' else 'axe')
            mask=v[:,0]>.1 if item=='shield' else v[:,2]>(.496 if s=='r' else .298)
            cap=f[mask[f].all(axis=1)]
            pose=samples(motions,clip,tr)
            tips={}
            hits={}
            for j in range((wind-c)*hz,(finish-c)*hz+1):
                dt=j/hz
                delta=pose(c+dt)[bone]@rest[bone]
                tips[dt]=delta@mounted.tips[item]
                if dt in (-1,0,1):
                    m=np.asarray(delta@socket(s))
                    pts=v@m[:3,:3].T+m[:3,3]
                    hits[dt]=(head_bvh(pts,f),head_bvh(pts,cap))
            data[k+'_'+s if k=='whirlwind' else k]=(tips,hits)
    output={k:[] for k in data}
    for i,vertices in idle_poses(dummy,geometry,stride):
        tree=head_bvh(vertices,geometry.faces)
        for k,(tips,hits) in data.items():
            contacts=[[len(bvh.overlap(tree)) for bvh in hits[j]] for j in (-1,0,1)]
            record=dict(frame=i,whole=[p[0] for p in contacts],cap=[p[1] for p in contacts])
            for view,eye in cameras.items():
                obscured={}
                for offset,tip in tips.items():
                    length=tree.ray_cast(eye,tip-eye)[3]
                    if length and length<(tip-eye).length:
                        obscured[str(offset)]=round(((tip-eye).length-length)*1000,1)
                record[view]=obscured
            output[k].append(record)
        if i%30==0:print('target f',i,flush=True)
    for k,rows in output.items():
        print(k,len(rows),'intersect',*[np.count_nonzero([r[tag][j] for r in rows]) for tag,j in [('whole',0),('whole',1),('cap',1)]],flush=True)
        for view in cameras:
            counts={t:sum(str(t) in r[view] for r in rows) for t in data[k][0]}
            print(view,{f:n for f,n in counts.items() if n},flush=True)
    checks={p.stem:hashlib.sha256(p.read_bytes()).hexdigest() for p in [path,out/'weapons.glb',visual('target.glb')]}
    (proof/('probe-idle.json' if 'probe' in args else 'phases.json')).write_text(json.dumps(dict(hashes=checks,step=stride,clipHz=hz*30,records=output),indent=2))

if __name__=='__main__':
    evaluate(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])

