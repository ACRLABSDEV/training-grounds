import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
sys.dont_write_bytecode=True
import hashlib
import json
import numpy as np
from mathutils.geometry import convex_hull_2d
from mathutils.bvhtree import BVHTree
from asset import Glb,proof,out,spec,V,visual
from probe import socket, project,scale,center,caps
from contact import get_mesh

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def outline(p):
    ids=convex_hull_2d(p.tolist())
    return p[ids]

def area(hull):
    return abs(np.cross(np.c_[hull,np.zeros(len(hull))],np.c_[np.roll(hull,1,axis=0),np.zeros(len(hull))]).sum(axis=0)[2])*.5

def separation(a,b):
    p=np.arange(0,2*np.pi,np.pi/180)
    axis=np.array([np.cos(p),np.sin(p)])
    gap=(a@axis).min(axis=0)-(b@axis).max(axis=0)
    return float(gap.max())

def load_blob(name):
    return json.loads((out/f"manifest.d/{name}.json").read_text())["assets"]

class Skin:
    def __init__(self):
        removals=set(k for slot in load_blob('armor')['warriorArmor']['slots'].values() for k in slot.get('hides',[]))
        hidden=set(o for k,o_list in load_blob('body')['warriorBody']['regions'].items() if k in removals for o in ([o_list] if isinstance(o_list,str) else o_list))
        self.parts=[]
        for filename in ['warrior_body','warrior_armor']:
            g=Glb(out/f'{filename}.glb')
            skin=g.doc['skins'][0]
            joint_names=[g.nodes[j]['name'] for j in skin['joints']]
            ibm=g.read(skin['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
            parts=[]
            for n in g.nodes:
                if n.get('name') in hidden or 'mesh' not in n:
                    continue
                for prim in g.doc['meshes'][n['mesh']]['primitives']:
                    attrs=prim['attributes']
                    v=g.read(attrs['POSITION'])
                    j=g.read(attrs['JOINTS_0'])
                    w=g.read(attrs['WEIGHTS_0'])
                    f=g.read(prim['indices']).reshape(-1,3)
                    if n['name']=='armor_hands':
                        left=v[f,0].mean(axis=1)>0
                        for s,t in [('l',left),('r',~left)]:
                            rows,reindex=np.unique(f[t].ravel(),return_inverse=True)
                            if len(rows):parts.append((n['name']+'_'+s,np.c_[v[rows],np.ones(len(rows),np.float32)],j[rows],w[rows],reindex.reshape(-1,3)))
                    else:
                        parts.append((n['name'],np.c_[v,np.ones(len(v),np.float32)],j,w,f))
            self.parts.append((joint_names,ibm,parts))
        gear=Glb(out/'weapons.glb')
        self.gear={s:get_mesh(gear,k) for s,k in [('back','ranged'),('l','axe'),('r','mace')]}
        self.points={s:next(n['translation'] for n in gear.nodes if n.get('name')=='trail_tip' and n.get('extras',{}).get('model')==k) for s,k in [('l','axe'),('r','mace')]}
        self.slot={s:socket(s) for s in self.gear}
        shield_tip=next(n['translation'] for n in gear.nodes if n.get('name')=='trail_tip' and n.get('extras',{}).get('model')=='shield')
        self.offhand={"axe":(self.gear['l'],self.points['l'],caps['l']),"shield":(get_mesh(gear,"shield"),shield_tip,(.23,0,0))}
        self.caps=dict(caps)
        self.equip("axe")

    def equip(self,item):
        self.gear['l'],self.points['l'],self.caps['l']=self.offhand[item]
        self.shield=item=="shield"

    def pose(self,w,delta):
        meshes={}
        for names,ibm,parts in self.parts:
            bones=np.array([w[k] for k in names],np.float32)@ibm
            for name,v,j,weights,f in parts:
                transformed=np.zeros((len(v),3),np.float32)
                for idx in range(j.shape[1]):
                    rows=np.flatnonzero(weights[:,idx]>0)
                    if len(rows):
                        transformed[rows]+=np.einsum('ijk,ik->ij',bones[j[rows,idx],:3],v[rows]) * weights[rows,idx,None]
                meshes.setdefault(name,[]).append((transformed,f))
        anchors={}
        for s,(v,f) in self.gear.items():
            slot='back' if s=='back' else 'hand_'+s
            mat=delta[spec['sockets'][slot]['bone']] @ self.slot[s]
            pos=v@np.array(mat)[:3,:3].T+np.array(mat.translation)
            meshes[s]=[(pos,f)]
            if s!='back':
                anchors[s]=dict(head=mat@V(self.caps[s]),tip=mat@V(self.points[s]),grip=mat.translation)
        return meshes,anchors
    def screen(self,w,meshes,anchors,view,active):
        body=np.vstack([v for name,part in meshes.items() if name not in ('l','r') for v,f in part])
        silhouette=outline(project(body,view))
        feet=project(meshes['armor_feet'][0][0],view)
        head=project(np.concatenate([v for k in ('armor_head','Reef_head','Reef_Crest') for v,f in meshes.get(k,[])]),view)
        hip=project(w['hips'].translation,view)
        mid=np.array([hip[0],(head[:,1].min()+feet[:,1].max())/2])
        points=dict(hip=hip.tolist(),mid=mid.tolist(),bottom=float(feet[:,1].max()),top=float(head[:,1].min()),hull=silhouette.round(3).tolist())
        shapes={}
        for s in 'lr':
            m,f=meshes[s][0]
            cut=self.gear[s][0][:,0]>.1 if self.shield and s=='l' else self.gear[s][0][:,2]>(.496 if s=='r' else .298)
            hull=outline(project(m[cut],view))
            p={k:project(v,view) for k,v in anchors[s].items()}
            pose={k:v.tolist() for k,v in p.items()}
            pose['outline']=hull.tolist()
            units=scale if view=='critic' else np.ones(2)
            pose['area']=float(area(hull)*np.prod(units))
            pose['separation']=separation(hull*units,silhouette*units)
            pose['rad']=float(np.linalg.norm((p['head']-hip)*units))
            pose['midRad']=float(np.linalg.norm((p['head']-mid)*units))
            pose['guardRad']=float(np.linalg.norm((p['head']-center)*units))
            points[s]=pose
            shapes[s]=outline(project(m,view))
        alt='l' if active=='r' else 'r'
        points['otherGap']=separation(np.array(points[active]['outline'])*units,shapes[alt]*units)
        return points

    def intersect(self,meshes):
        collisions={}
        for s in 'lr':
            m,f=meshes[s][0]
            shaft=self.gear[s][0][:,2]
            lo,hi=m.min(0),m.max(0)
            bvh=None
            for key,parts in meshes.items():
                if key==s or key=='r' and s=='l':
                    continue
                for v,faces in parts:
                    if np.any(v.max(0)<lo) or np.any(v.min(0)>hi):continue
                    near=np.flatnonzero(((v>=lo-.15)&(v<=hi+.15)).all(axis=1))
                    if not len(near):continue
                    filter=np.zeros(len(v),dtype=bool)
                    filter[near]=True
                    sub=faces[filter[faces].any(axis=1)]
                    if not len(sub):continue
                    if bvh is None:bvh=BVHTree.FromPolygons(m.tolist(),f.tolist(),all_triangles=True)
                    rows,idx=np.unique(sub.ravel(),return_inverse=True)
                    collider=BVHTree.FromPolygons(v[rows].tolist(),idx.reshape(-1,3).tolist(),all_triangles=True)
                    hits=bvh.overlap(collider)
                    if not hits:continue
                    z=shaft[f[[a for a,b in hits]]]
                    if key=='armor_hands_'+s and z.min()>-.201 and z.max()<.30:continue
                    collisions[s+'-'+key]=[len(hits),round(float(z.min()),3),round(float(z.max()),3)]
        return collisions

def inspect(args):
    f=proof/'probe.glb' if 'probe' in args else (proof/'candidate' if 'candidate' in args else out)/'warrior_clips.glb'
    asset=Glb(f)
    dest=proof/('subframes.json' if 'sub' in args else 'probe-measure.json' if 'probe' in args else 'screens.json')
    rest={k:m.inverted() for k,m in asset.world().items()}
    skin=Skin()
    summary=dict(hashes={p.stem:digest(p) for p in [f]+[visual(k+'.glb') for k in ['warrior_armor','warrior_body','weapons','target']]},clips={})
    wanted=set(a['name'] for a in asset.doc['animations'])&set(args)
    for clip,ts,tracks in asset.clips():
        name=clip['name']
        if wanted and name not in wanted:continue
        if not wanted and not clip['extras']['trailHands']:continue
        skin.equip('shield' if name in ('shield_bash','shield_block','shield_wall') else 'axe')
        active=(clip['extras']['trailHands'] or ['r'])[0]
        start,c,end=[round(clip['extras']['markers'][k]*30) for k in ['trail_start','contact','trail_end']]
        frames={}
        from subframe import samples
        evaluate=samples(asset,clip,tracks)
        hz=4 if 'sub' in args else 1
        for idx in range((len(ts)-1)*hz+1):
            i=idx if hz==1 else idx/hz
            if 'all' not in args and i!=0 and (i<start or i>end):continue
            world=evaluate(i)
            delta={k:v@rest[k] for k,v in world.items()}
            parts,anchors=skin.pose(world,delta)
            datum=dict()
            if start<=i<=end or i==0:
                for view in ('critic','stage','play'):
                    datum[view]=skin.screen(world,parts,anchors,view,active)
            if 'collide' in args:
                datum['collisions']=skin.intersect(parts)
            frames[i]=datum
        summary['clips'][name]=dict(hand=active,wind=start,contact=c,finish=end,frames=frames)
        info=[]
        for view in ['critic','stage','play']:
            period=[frames[i/hz][view][active] for i in range(start*hz,end*hz+1)]
            hit=[frames[i][view][active] for i in range(c,c+5)] if c+4<=end else period
            g=frames[0][view]
            vals=[min(r[k] for r in hit) for k in ['rad','guardRad','midRad','separation']]+[min(r[k] for r in period) for k in ['separation','area']]
            info.append(' '.join(f'{n:5.1f}' for n in vals))
        print(name,' | '.join(info),flush=True)
        if 'collide' in args:
            print({f:row['collisions'] for f,row in frames.items() if row['collisions']},flush=True)
    dest.write_text(json.dumps(summary,indent=1))
if __name__=="__main__":
    inspect(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
