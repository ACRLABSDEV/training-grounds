from form import *


def skeleton(name,bones):
    data=bpy.data.armatures.new(name)
    rig=bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active=rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for key,p,parent in bones:
        bone=data.edit_bones.new(key)
        bone.head=p
        bone.tail=V(p)+Y*.095
        if key.startswith('hand_'):
            k=-1 if key=='hand_r' else 1
            bone.matrix=Matrix.Translation(p) @ grip(k)
        if parent:
            bone.parent=data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    for b in rig.pose.bones:
        b.rotation_mode='XYZ'
    return rig


def clips(rig,actions):
    anim=rig.animation_data_create()
    for name,timeline in actions.items():
        action=bpy.data.actions.new(name)
        action.use_fake_user=True
        anim.action=action
        for frame,pose in timeline:
            for bone in rig.pose.bones:
                bone.rotation_euler=tuple(map(radians,pose.get(bone.name,(0,0,0))))
                bone.keyframe_insert('rotation_euler',frame=frame)
        anim.action=None
    for bone in rig.pose.bones:
        bone.rotation_euler=(0,0,0)
    bpy.context.view_layer.update()


def grip(k):
    return rot(117,19*k,-12*k)
