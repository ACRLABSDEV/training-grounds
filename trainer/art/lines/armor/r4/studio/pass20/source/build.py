import sys, json, hashlib, subprocess
from pathlib import Path
import bpy
from mathutils import Matrix, Vector as V
from math import pi
sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
sys.path[:0]=[str(here),str(here.parent/"skeleton")]
from surface import blender
from study import setup, render
from pose import neutral, guard
import finish, harness
out=here.parents[1]/"out"
root=here.parents[2]
spec=json.loads((out/"skeleton.json").read_bytes())
assert hashlib.sha256((out/"skeleton.json").read_bytes()).hexdigest()=="291225d449afbd191a54e810f18604e232fa43af25fd8b432f5d0d686ea97a65"
args=sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
rev=next((int(t) for t in args if t.isdigit()),1)
folder=here/"r4"/"studio"/f"pass{rev}"
folder.mkdir(parents=True,exist_ok=True)
quick="quick" in args
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system="METRIC"
manifest=out/"manifest.d/body.json"
bodypath=out/"warrior_body.glb"
if manifest.exists() and bodypath.exists() and "proxy" not in args:
    regions=json.loads(manifest.read_bytes())["assets"]["warriorBody"]["regions"]
else:
    regions={}
    bodypath=out/"warrior_rig.glb"
bpy.ops.import_scene.gltf(filepath=str(bodypath),import_pack_images=True)
body={ob.name:ob for ob in list(scene.objects) if ob.type=="MESH" and ob.vertex_groups}
print("Fit",bodypath,list(body),flush=True)
for obj in body.values():
    obj.parent=None
    obj.matrix_world=Matrix.Identity(4)
    obj.modifiers.clear()
for obj in list(scene.objects):
    if obj.type!="MESH":bpy.data.objects.remove(obj,do_unlink=True)
data=bpy.data.armatures.new("ArmorRig")
rig=bpy.data.objects.new("ArmorRig",data)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig
rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
for entry in spec["bones"]:
    b=data.edit_bones.new(entry["name"])
    b.head=blender(entry["head"])
    b.tail=blender(entry["tail"])
    b.roll=entry["roll"]
    if entry["parent"]:b.parent=data.edit_bones[entry["parent"]]
bpy.ops.object.mode_set(mode="OBJECT")
for obj in body.values():
    obj.parent=rig
    obj.modifiers.new("Bind","ARMATURE").object=rig
lining={}
for region in sum(harness.hides.values(),[]):
    if regions:
        names=regions[region]
        lining[region]=[body[name] for name in ([names] if isinstance(names,str) else names)]
        for ob in lining[region]:ob.hide_render=True
mats=finish.materials(quick)
assemblies=harness.make(spec,lining,body)
parts={k:g.object(mats,rig) for k,g in assemblies.items()}
print("Armor total",sum(len(o.data.loop_triangles) for o in parts.values()),flush=True)
props={}
models={}
if "armoronly" not in args:
    import arsenal
    models=arsenal.make(spec)
    props={k:g.object(mats) for k,g in models.items()}
if "high" not in args:
    import reduce_mesh
    reduce_mesh.apply(parts,props)
if not quick and "preview" not in args:
    import publish
    if "local" in args:
        for label,group,bound in [("warrior_armor",parts,True),("weapons",props,False)]:
            publish.write(folder/(label+".glb"),out,group,bound,models)
        (folder/"armor.json").write_bytes((out/"manifest.d/armor.json").read_bytes())
    else:
        publish.assets(here,out,spec,rig,parts,props,models,bodypath,regions)
mounts=dict(mace="hand_r",axe="hand_l",ranged="back")
def mount():
    for name,o in props.items():
        o.hide_render=name not in mounts
        if o.hide_render:continue
        socket=spec["sockets"][mounts[name]]
        pb=rig.pose.bones[socket["bone"]]
        f,u=blender(socket["forward"]),blender(socket["up"])
        frame=Matrix((u.cross(f),-f,u)).transposed().to_4x4()
        frame.translation=blender(socket["position"])
        o.matrix_world=pb.matrix @ pb.bone.matrix_local.inverted() @ frame
    bpy.context.view_layer.update()

setup(scene)
scene.render.use_persistent_data=True
scene.render.threads_mode="FIXED"
scene.render.threads=6
if "fast" not in args:
    mount()
    for a,name in [(-15,"front"),(156,"rear"),(77,"side")]:
        render(folder/(name+".png"),840,972,(0,1.24,.19),a,6,2.8,samples=3 if quick else 8)
    guard(rig,3)
    mount()
    render(folder/"play.png",1728,1117,(0,1.21,.07),180,29.22,13.35,True,8)
    render(folder/"guard.png",944,888,(0,1.23,.25),155,21,2.94,samples=3 if quick else 8)
    render(folder/"portrait.png",1040,800,(0,1.98,.113),22,6,1.33,samples=4 if quick else 10)
    live=root/"gauntlet/bar/screens/live_out_of_combat.jpg"
    subprocess.run(["magick","(",str(live),"-resize","1728x1117","-crop","166x146+781+503","+repage",")","(",str(folder/"play.png"),"-crop","166x146+781+485","+repage","-background","#683823","-alpha","remove",")","+append","-sample","400%",str(folder/"comparison.png")],check=True)
    neutral(rig)
    mount()
if "turn" in args:
    from r4.pose_study import look
    look(rig,folder,out,mount)
if "fit" in args:
    import fit
    fit.check(folder,body,parts,props,rig,mount)
if "issues" in args:
    import fit
    views={"whirlwind@2":-32,"bloodthirst@5":-38,"overpower@2":164,"hamstring@9":35,"whirlwind@9":145,"potion@6":-46}
    for sample in fit.sequence(rig,True):
        if sample not in views:continue
        mount()
        render(folder/(sample+".png"),780,832,(0,1.4,.07),views[sample],7,2.46,samples=5)
if "sheet" in args or (not quick and "fast" not in args and "preview" not in args):
    import boards_armor
    boards_armor.create(here,folder,parts,props,body,render)

