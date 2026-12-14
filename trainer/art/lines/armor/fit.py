from itertools import combinations
import bpy, json, sys
from pathlib import Path
from mathutils import Matrix, Quaternion, Vector as V
from mathutils.bvhtree import BVHTree
import numpy as np
from pose import neutral, guard, exercise, cases
from math import pi

here=Path(__file__).resolve().parent
out=here.parents[1]/"out"
def sequence(rig,full):
    neutral(rig)
    yield "rest"
    guard(rig,3)
    yield "guard"
    for case,*_ in cases:
        for mirror in ([False,True] if full else [False]):
            for v in ([.25,.5,.75,1.] if full else [1.]):
                exercise(rig,case,v,mirror)
                yield case+("_R" if mirror else "_L")+str(v)
    neutral(rig)
    path=out/"warrior_clips.glb"
    if not path.exists():path=here.parent/"clips/bake.glb"
    if not path.exists(): return
    sys.path.append(str(here.parent/"clips"))
    from asset import Glb
    source=Glb(path)
    for clip,times,tracks in source.clips():
        if not full and clip["name"] not in ("attack_mh","attack_oh","idle_combat","whirlwind","execute"):continue
        c=round(clip["extras"]["markers"]["contact"]*30)
        for idx in (sorted(set([0,c,max(0,c-3),min(c+4,len(times)-1)])) if full else [c]):
            for b in rig.pose.bones:
                if b.name not in tracks: continue
                row=tracks[b.name]
                x,y,z,w=row["rotation"][idx]
                t=row["translation"][idx] if "translation" in row else None
                base=b.bone.matrix_local.copy()
                if b.parent:base=b.parent.bone.matrix_local.inverted() @ base
                else:base=Matrix.Rotation(-pi/2,4,'X')@base
                b.matrix_basis=base.inverted() @ Matrix.LocRotScale(V(t) if t is not None else base.translation,Quaternion((w,x,y,z)),None)
            bpy.context.view_layer.update()
            yield f"{clip['name']}@{idx}"
    neutral(rig)

def check(folder,body,parts,props,rig,mount):
    report={}
    full="full" in sys.argv
    source={**body,**parts,**props}
    def process(name):
        mount()
        graph=bpy.context.evaluated_depsgraph_get()
        active={k:o for k,o in source.items() if not o.hide_render}
        trees={}
        hits={}
        for k,o in active.items():
            if k in props:
                mesh=o.data
                trees[k]=BVHTree.FromPolygons([o.matrix_world@v.co for v in mesh.vertices],[f.vertices[:] for f in mesh.polygons])
            else:trees[k]=BVHTree.FromObject(o,graph)
        for a,b in combinations(trees,2):
            if a in body and b in body:continue
            pairs=trees[a].overlap(trees[b])
            if not pairs:continue
            hits[a+"/"+b]=len(pairs)
        if name in ("rest","guard","whirlwind@2","bloodthirst@5","idle_combat@0","attack_oh@9","head_R1.0","recklessness@5","hamstring@9"):
            diagnostic={}
            for a,b in combinations(trees,2):
                if a+"/"+b not in hits:continue
                mesh=active[b].data
                pairs=trees[a].overlap(trees[b])
                cc=np.array([mesh.polygons[f].center for f in set(j for i,j in pairs)])[:,(0,2,1)]*[1,1,-1]
                cc[:,0]=np.abs(cc[:,0])
                diagnostic[a+"/"+b]=np.round(np.quantile(cc,[.05,.5,.95],axis=0),3).tolist()
            (folder/(name+"-sources.json")).write_text(json.dumps(diagnostic,indent=2)+"\n")
        if name=="rest" or name=="guard" or name.startswith("idle_combat@"):
            probe={}
            for a,b in combinations(trees,2):
                if a+"/"+b not in hits:continue
                pairs=trees[a].overlap(trees[b])
                o=active[b]
                mesh=o.evaluated_get(graph).data
                cc=np.array([o.matrix_world@mesh.polygons[f].center for f in set(j for i,j in pairs)])
                probe[a+"/"+b]=np.round(np.array([cc.min(axis=0),cc.max(axis=0)])[:,(0,2,1)]*[1,1,-1],3).tolist()
            (folder/(name+"-locations.json")).write_text(json.dumps(probe,indent=2)+"\n")
        print(name,hits,flush=True)
        report[name]=hits
    for name in sequence(rig,full):process(name)
    (folder/"contacts.json").write_text(json.dumps(report,indent=2)+"\n")
    neutral(rig)
    mount()

