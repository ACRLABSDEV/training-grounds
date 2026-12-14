import bpy
import bmesh

def refine(ob,goal):
    mesh=ob.data
    if len(mesh.loop_triangles)<=goal:return
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active=ob
    ob.select_set(True)
    deform=bool(ob.vertex_groups)
    if deform:ob.modifiers.clear()
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    boundaries={v.index for e in bm.edges if e.is_boundary for v in e.verts}
    bm.free()
    mod=ob.modifiers.new("Shape","DECIMATE")
    mod.ratio=min(1,goal/len(mesh.loop_triangles))
    mod.use_collapse_triangulate=True
    if boundaries:
        keep=ob.vertex_groups.new(name="Boundary")
        keep.add(list(boundaries),1,"REPLACE")
        mod.vertex_group=keep.name
        mod.invert_vertex_group=True
        mod.vertex_group_factor=1000
    bpy.ops.object.modifier_apply(modifier=mod.name)
    if boundaries:ob.vertex_groups.remove(ob.vertex_groups["Boundary"])
    if deform:
        bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL",limit=4)
        bpy.ops.object.vertex_group_normalize_all(lock_active=False)
        ob.modifiers.new("Bind","ARMATURE").object=ob.parent
    print("Optimized",ob.name,len(ob.data.loop_triangles),flush=True)

def apply(parts,props):
    targets=dict(head=8520,neck=810,shoulder=13640,back=13670,chest=7820,wrist=5420,hands=8020,waist=4810,legs=9520,feet=13400)
    for name,ob in parts.items():
        if name in targets:refine(ob,targets[name])
    for name,ob in props.items():refine(ob,int(len(ob.data.loop_triangles)*.61))
    print("Final armor",sum(len(o.data.loop_triangles) for o in parts.values()),flush=True)
