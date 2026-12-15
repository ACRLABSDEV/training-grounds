import sys, json, hashlib
from pathlib import Path
import bpy
from mathutils import Matrix, Quaternion, Vector
from math import pi
sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
sys.path[:0]=[str(here),str(here.parent/"skeleton")]
from surface import blender
from study import setup, render
import finish, harness
out=here.parents[1]/"next"
root=here.parents[2]
spec=json.loads((out/"skeleton.json").read_bytes())
assert hashlib.sha256((out/"skeleton.json").read_bytes()).hexdigest()=="5976e9242f243e3f227b3751927a8cde1d4f63d94d301e8c53f763c51112d1af"
args=sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
def source(label,fallback):
    return next((root/t.split("=",1)[-1] for t in args if t.startswith(label+"=")),fallback)
profilepath=source("profile",root/"profile/profile.json")
profile={r["slot"]:r for r in json.loads(profilepath.read_bytes())["gear"]["trainer"]}
print("Equipped",profilepath.relative_to(root),[(s,e["id"]) for s,e in profile.items()],flush=True)
rev=next((int(t) for t in args if t.isdigit()),1)
round5=root/"gauntlet/rounds/r5"
temper="temper" in args
sculpt=temper or "sculpt" in args
polish=sculpt or "polish" in args
sway=polish or "sway" in args
figure=sway or "figure" in args
if figure:
    from shutil import copytree
    assert not {"quick","preview","stage","proxy","armoronly","high"}.intersection(args)
    folder=round5/"stage-figure"/str(rev)/"assets"
    base="stage-lead/5/assets" if sculpt else "stage-lead/3/assets" if polish else "stage-lead/1/assets" if sway else "skeleton/metric4/assets"
    if temper:base="stage-lead/8/assets"
    copytree(round5/base,folder)
else:
    folder=round5/"armor"/f"pass{rev}"
    folder.mkdir(parents=True,exist_ok=True)
quick="quick" in args
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system="METRIC"
bodybase=folder if figure else source("body",out)
assert "stage" not in args or bodybase==out
manifest=bodybase/"manifest.d/body.json"
if not manifest.exists():manifest=bodybase/"body.json"
if not manifest.exists():manifest=bodybase/"manifest.json"
bodypath=bodybase/"warrior_body.glb"
if figure:
    head_center=spec["sockets"]["head_top"]["position"]
    head_scale=(1.211,1.128,1.085)
    head_offset=(0,.051,.031)
    neck_share=.45
    if polish:
        sys.path.append(str(here.parent))
        sys.path.append(str(here.parent/"body"))
        from body.polish import refine
        cage=round5/"stage-lead/5/assets/warrior_body.glb" if temper else None
        refine(bodypath,manifest,spec,sculpt,cage)
    elif not sway:
        sys.path.append(str(here.parent))
        from body.publish import fit_head
        fit_head(bodypath,manifest,head_center,head_scale,head_offset,neck_share)
if manifest.exists() and bodypath.exists() and "proxy" not in args:
    regions=json.loads(manifest.read_bytes())["assets"]["warriorBody"]["regions"]
else:
    assert "proxy" in args and "stage" not in args, "Staged body and manifest required"
    regions={}
    bodypath=out/"warrior_rig.glb"
body_sha=hashlib.sha256(bodypath.read_bytes()).hexdigest()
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
assemblies=harness.make(spec,lining,body,profile)
if figure:
    center=blender(Vector(head_center))
    width,rise,depth=head_scale
    helmet=assemblies["head"]
    crown=center+blender(Vector(head_offset))
    helmet.xyz=[crown+(p-center)*Vector((width,depth,rise)) for p in helmet.xyz]
    helmet.weights=[{"head":1-neck_share,"neck":neck_share}]*len(helmet.xyz)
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
if not quick:
    finish.contact_shade(parts.values())
    for key in ["axe","mace","ranged"]:
        if key in props:finish.contact_shade([props[key]])
if not quick and "preview" not in args and regions:
    import publish
    assert props and "high" not in args
    publish.assets(here,out,spec,parts,props,models,bodypath,regions,body_sha,folder,"stage" in args,profile,2048 if figure else 4096)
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
scene.render.threads=4
if "fast" not in args:
    guard=here.parent/"clips/guard.json"
    keys=json.loads(guard.read_bytes())["gltfLocal"]
    convert=Matrix.Rotation(pi/2,4,'X')
    for b in rig.pose.bones:
        k=keys[b.name]
        x,y,z,w=k["rotation"]
        p=b.bone.matrix_local.copy()
        if b.parent:p=b.parent.bone.matrix_local.inverted()@p
        else:p=convert.inverted()@p
        t=Quaternion((w,x,y,z)).to_matrix().to_4x4()
        t.translation=k.get("translation",p.translation)
        b.matrix_basis=p.inverted()@t
    bpy.context.view_layer.update()
    mount()
    views=[(203.8,22.1,"guard"),(-15,6,"front"),(180,6,"rear"),(77,6,"side")]
    if "helm" in args:
        from math import cos,sin,tan,radians
        views=views[:1]
        scene.cycles.samples=8
        scene.render.resolution_x=416
        scene.render.resolution_y=352
        cam=scene.camera
        cam.data.type="PERSP"
        cam.data.sensor_fit="VERTICAL"
        cam.data.lens=cam.data.sensor_height*2234/(2*352*tan(radians(73)/2))
        direction=blender((0,sin(.81),-cos(.81)))
        cam.location=blender((0,spec["height"]*.815,0))+direction*(spec["height"]*8.12)
        cam.rotation_euler=(-direction).to_track_quat("-Z","Y").to_euler()
        scene.render.filepath=str(folder/"rear2x.png")
        bpy.ops.render.render(write_still=True)
    for a,e,name in views:
        render(folder/(name+".png"),668,656,(0,1.24,.26),a,e,2.92,samples=3 if quick else 6)
    render(folder/"portrait.png",772,610,(0,2.11,.47),22,6,1.04,samples=4 if quick else 8)

