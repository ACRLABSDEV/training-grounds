from pathlib import Path
import sys,hashlib,json,subprocess
import numpy as np
sys.dont_write_bytecode=True
workspace=Path(__file__).resolve().parent
armor=workspace.parents[1]
src=armor/"build.py"
args=sys.argv[sys.argv.index("--")+1:]
design=args[0]
assert design.replace("_","").isalnum()
directory=workspace/design if "comparison" not in args else workspace/"comparison"/design
directory.mkdir(parents=True,exist_ok=True)
sys.path[:0]=[str(workspace),str(armor),str(armor.parent/"skeleton")]
anchor=next((int(a[1:]) for a in args if a.startswith("p") and a[1:].isdigit()),0)
if anchor:
    sys.path.insert(0,str(workspace.parent/"studio"/f"pass{anchor}"/"source"))
from importlib import import_module
study=import_module(design)
import harness
harness.spaulders=lambda g,sample,*extra:study.spaulders(g,sample,harness.specbones)
source=src.read_text()
if anchor:source=(workspace.parent/"studio"/f"pass{anchor}"/"source"/"build.py").read_text()
setup=source[:source.index('if not quick and "preview"')]+source[source.index('mounts=dict'):source.index('if "fast" not in args:')]
setup=setup.replace("here=Path(__file__).resolve().parent","here=armor")
setup=setup.replace('folder=here/"r4"/"studio"/f"pass{rev}"','folder=directory')
assert 'publish' not in setup and 'folder=directory' in setup
import finish
finish.here=armor
finish.maps=armor/"maps"
def available(family):
    assert all(finish.map_file(family+"_"+k).exists() for k in ("base","normal","orm"))
for family in finish.families:available(family)
finish.bake=available
finish.satin=lambda:None
import r4.pelt.bake as pelt
pelt.bake=lambda:None
exec(compile(setup,str(src),"exec"))
from publish import field, coords, write
from mathutils import Matrix
if "export" in args:
    print("Exported",write(directory/"shoulder.glb",out,{"shoulder":parts["shoulder"]},True,models),flush=True)
scene.render.threads=4
mount()
bones=[b["name"] for b in spec["bones"]]
def save(name,ob,static=False):
    mesh=ob.data
    mesh.calc_loop_triangles()
    tris=mesh.loop_triangles
    tri=field(tris,"vertices",3,np.int32)
    mi=field(tris,"material_index",1,np.int32).ravel()
    positions=coords(field(mesh.vertices,"co",3))
    if static:
        socket=spec["sockets"][mounts[name]]
        frame=ob.matrix_world
        points=np.column_stack([field(mesh.vertices,"co",3),np.ones(len(positions))])
        positions=coords((points@np.array(frame).T)[:,:3].astype("f"))
        weights=np.zeros((len(positions),len(bones)),"f")
        weights[:,bones.index(socket["bone"])]=1
    else:
        weights=np.zeros((len(positions),len(bones)),"f")
        groups=[bones.index(g.name) for g in ob.vertex_groups]
        for v in mesh.vertices:
            for g in v.groups:weights[v.index,groups[g.group]]=g.weight
        assert np.allclose(weights.sum(axis=1),1.,atol=.001),(name,weights.sum(axis=1).min())
    np.savez_compressed(directory/(name+".npz"),positions=positions,tri=tri,mi=mi,materials=[m.name for m in mesh.materials],weights=weights)
if "comparison" not in args:
    for k in ("shoulder","back","head","hands","chest","wrist"):save(k,parts[k])
    for k in ("Reef_head","Reef_Ivory","Reef_Crest","Reef_Strands","Reef_upperArms","Reef_forearms"):save(k,body[k])
    for k in ("ranged","axe","mace"):save(k,props[k],True)
if "renders" in args:
    grid=[("front",0,4,(0.,2.04,.09),1.12,848,450),("back",180,8,(0.,2.,.09),1.12,848,450),("side",105,6,(0.,1.91,.09),1.54,520,600)]
    if "comparison" in args:grid=[("front",0,7,(0.,2.095,.06),1.34,736,468),("back",180,7,(0.,2.095,.06),1.34,736,468)]
    for name,a,v,focus,span,width,h in grid:
        render(directory/(name+".png"),width,h,focus,a,v,span,samples=4 if quick else 9)
    hold=[("idle_combat",.5),("attack_mh",.25),("attack_oh",.25),("execute",.3),("recklessness",.3),("bloodthirst",.25)]
    if "comparison" in args:hold=hold[:2]
    result=subprocess.run(["node",str(workspace.parent/"contacts/sample.mjs"),str(out/"warrior_clips.glb"),str(out/"skeleton.json")],input=json.dumps(hold).encode(),stdout=subprocess.PIPE,check=True)
    lines=result.stdout.splitlines()
    meta=json.loads(lines[0])
    B=Matrix.Rotation(np.pi*.5,4,"X")
    Bi=B.inverted()
    bind=np.asarray(meta["bind"]).reshape(-1,4,4).transpose(0,2,1)
    inverse=np.linalg.inv(bind)
    for (pose,sec),line in zip(hold,lines[1:]):
        world=np.asarray(json.loads(line)).reshape(-1,4,4).transpose(0,2,1)
        deform=world@inverse
        if "p11" in args:
            data=np.load(workspace.parent/"poses"/"2821566f-12.npz")
            idx=next(i for i,(nm,t) in enumerate(zip(data["names"],data["times"])) if nm==pose and abs(sec-t)<1e-6)
            assert list(data["bones"])==meta["names"]
            deform=data["D"][idx]
        mats={name:B@Matrix(d)@Bi@rig.pose.bones[name].bone.matrix_local for name,d in zip(meta["names"],deform)}
        for b in rig.pose.bones:
            b.matrix_basis=b.bone.matrix_local.inverted()@((b.parent.bone.matrix_local@mats[b.parent.name].inverted()) if b.parent else Matrix.Identity(4))@mats[b.name]
        bpy.context.view_layer.update()
        assert max(np.abs(np.asarray(b.matrix)-np.asarray(mats[b.name])).max() for b in rig.pose.bones)<1e-4
        mount()
        if "comparison" in args:
            from math import sin,cos,tan,radians
            size=spec["height"]/2.12
            yaw=.415+np.pi
            t=max(0,min(1,(cos(.415)-.8)/.16))
            pitch=max(.3855,-1.25+(.5*size+1.25)*t*t*(3-2*t))
            cam=scene.camera
            cam.data.type="PERSP"
            cam.data.sensor_fit="VERTICAL"
            cam.data.lens=cam.data.sensor_height*2234/(2*tan(radians(27))*362)
            focus=blender((0,1.36*size,0))
            direction=blender((cos(pitch)*sin(yaw),sin(pitch),cos(pitch)*cos(yaw)))
            cam.location=focus+direction*(25.35*size)
            cam.rotation_euler=(-direction).to_track_quat("-Z","Y").to_euler()
            scene.render.resolution_x=380
            scene.render.resolution_y=362
            scene.cycles.samples=12
            scene.render.filepath=str(directory/(pose+".png"))
            bpy.ops.render.render(write_still=True)
            continue
        if pose in ("idle_combat","attack_mh","attack_oh"):
            render(directory/(pose+".png"),512,530,(0,1.3,.04),180,29.22,3.48,samples=4 if quick else 8)
        a=4 if pose=="idle_combat" else -20 if pose=="execute" else 35
        if pose in ("execute","bloodthirst"):
            hd=deform[meta["names"].index("head")][:3]@np.array([0,2.21,.18,1])
            render(directory/(pose+"_side.png"),672,536,tuple(hd),159 if pose=="bloodthirst" else -151,13,1.86,samples=4 if quick else 8)
        if pose in ("idle_combat","execute","recklessness"):
            render(directory/(pose+"_front.png"),672,536,(0.,2.07,.12),a,8,1.68,samples=4 if quick else 8)
hashes={str(p.name):hashlib.sha256(p.read_bytes()).hexdigest() for p in [out/"warrior_body.glb",out/"warrior_clips.glb",out/"skeleton.json",workspace/(design+".py")]}
if "p11" in args:
    hashes["warrior_clips.glb"]="2821566f18182e8312502931f4f5f3f4ae9c804ad2e786ae7376ae83d0b24700"
    hashes["reference"]="pass11/source"
if anchor:hashes["reference"]=f"pass{anchor}/source"
(directory/"hashes.json").write_text(json.dumps(hashes,indent=2)+"\n")
print("Completed",design,hashes,flush=True)
