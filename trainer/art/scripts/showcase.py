import bpy
from form import *
from surfaces import ROOT,cycles
from build_all import fresh


def load(name,p=(0,0,0),angle=0,clip=None,frame=0):
    prior=set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(disable_bone_shape=True,bone_heuristic='BLENDER',filepath=str(ROOT/'out'/(name+'.glb')))
    new=set(bpy.context.scene.objects)-prior
    for o in new:
        if o.parent is None:
            o.matrix_world=Matrix.Translation(p) @ rot(z=angle) @ o.matrix_world
        if o.type=='ARMATURE':
            o.animation_data_clear()
            for b in o.pose.bones:
                b.matrix_basis=Matrix.Identity(4)
    bpy.context.view_layer.update()
    if name=='warrior':
        arm=next(o for o in new if o.type=='ARMATURE')
        if clip:
            action=bpy.data.actions[clip]
            anim=arm.animation_data_create()
            anim.action=action
            anim.action_slot=action.slots[0]
            bpy.context.scene.frame_set(frame)
            pose={b.name:b.matrix_basis.copy() for b in arm.pose.bones}
            arm.animation_data_clear()
            for b in arm.pose.bones:
                b.matrix_basis=pose[b.name]
            bpy.context.view_layer.update()
        for o in load("weapons"):
            item=o.name.split('.')[0]
            if item in ('axe','mace'):
                bone=arm.pose.bones['hand_l' if item=='axe' else 'hand_r']
                o.matrix_world=arm.matrix_world @ bone.matrix @ rot(-90)
            else:
                o.hide_render=True
    return new


def look(o,p,target):
    o.location=p
    o.rotation_euler=(V(target)-V(p)).to_track_quat('-Z','Y').to_euler()


def light(kind,p,power,color,size,target):
    data=bpy.data.lights.new(kind,kind)
    data.energy=power
    data.color=color
    if kind=='AREA':
        data.shape='DISK'
        data.size=size
    if kind=='SUN':
        data.angle=size
    o=bpy.data.objects.new(kind,data)
    bpy.context.collection.objects.link(o)
    look(o,p,target)
    return o


def studio(scene,center):
    backdrop=bpy.data.meshes.new("Cove")
    strip=[(-20,0),(1.8,0)]+[(1.8+2*sin(i*pi/32),2-2*cos(i*pi/32)) for i in range(1,17)]+[(3.8,20)]
    backdrop.from_pydata([(x,y,z) for y,z in strip for x in (-30,30)],[],[(i,i+1,i+3,i+2) for i in range(0,len(strip)*2-2,2)])
    for face in backdrop.polygons:
        face.use_smooth=True
    floor=bpy.data.objects.new('Cove',backdrop)
    bpy.context.collection.objects.link(floor)
    mat=bpy.data.materials.new('Basalt')
    mat.node_tree.nodes.get('Principled BSDF').inputs[0].default_value=(.047,.055,.069,1)
    floor.data.materials.append(mat)
    for offset,power,col,size in [((-3,-4,4.5),780,(1,.77,.51),3),((2,2.3,3),1100,(.62,.79,1),2.3),((3,-3,1.3),330,(.69,.83,1),3.5)]:
        light('AREA',V(center)+V(offset),power,col,size,center)


def daylight(scene):
    light('SUN',(-8,-3,4.5),6.9,(1,.628,.297),.064,(0,0,0))
    light('AREA',(3,-4,6),240,(1,.81,.61),6,(0,0,1))
    tree=scene.world.node_tree
    bg=tree.nodes.get('Background')
    ray=tree.nodes.new('ShaderNodeTexCoord')
    sep=tree.nodes.new('ShaderNodeSeparateXYZ')
    ramp=tree.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color=(1.7,1.16,.72,1)
    ramp.color_ramp.elements[1].color=(.17,.41,.78,1)
    ramp.color_ramp.elements[1].position=.205
    tree.links.new(ray.outputs['Normal'],sep.inputs[0])
    mul=tree.nodes.new('ShaderNodeMath')
    mul.operation='MULTIPLY'
    mul.inputs[1].default_value=-1
    tree.links.new(sep.outputs[2],mul.inputs[0])
    tree.links.new(mul.outputs[0],ramp.inputs[0])
    mix=tree.nodes.new('ShaderNodeMixRGB')
    mix.inputs[1].default_value=(.265,.373,.611,1)
    tree.links.new(tree.nodes.new('ShaderNodeLightPath').outputs[0],mix.inputs[0])
    tree.links.new(ramp.outputs[0],mix.inputs[2])
    tree.links.new(mix.outputs[0],bg.inputs[0])


def render(name,samples=6):
    fresh()
    scene=cycles()
    scene.cycles.samples=samples
    scene.cycles.max_bounces=4
    scene.cycles.use_denoising=True
    scene.render.resolution_x,scene.render.resolution_y=1280,720
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.render.image_settings.color_mode='RGB'
    scene.render.filepath=str(ROOT/'preview'/(name+'.png'))
    scene.world=bpy.data.worlds.new("Sky")
    scene.world.node_tree.nodes.get('Background').inputs[0].default_value=(.28,.36,.49,1)
    scene.view_settings.look='AgX - Medium High Contrast'
    bpy.ops.object.camera_add()
    cam=bpy.context.object
    scene.camera=cam
    if name=='weapons':
        objects=load(name)
        for o in objects:
            x,z,a={'axe':(-1.14,.49,-13),'sword':(-.68,.46,7),'mace':(-.28,.51,-8),'dagger':(-.012,.68,4),'shield':(.57,.85,0),'mace_2h':(1.21,.57,6)}[o.name]
            o.matrix_world=Matrix.Translation((x,0,z)) @ rot(0,a,-12)
        center=(0,0,.95)
        pos=(.12,-6,.98)
        cam.data.lens=54
    elif name=='dummy_boss':
        load(name)
        center=(0,0,1.58)
        pos=(2.5,-9,3.65)
        cam.data.lens=49
    elif name=='warrior':
        load(name)
        center=(0,-.08,1.05)
        pos=(.69,-6.58,2.07)
        cam.data.lens=54
    elif name=='poses':
        for x,angle,clip,f in [(-2.75,-41,'attack_mh',8),(-.93,5,'strike_heavy',8),(.94,0,'strike_heavy',13),(2.75,36,'attack_oh',8)]:
            load('warrior',(x,0,0),angle,clip,f)
        center=(0,0,1.22)
        pos=(0,-15,3.72)
        cam.data.type='ORTHO'
        cam.data.ortho_scale=8.94
    elif name=='yard':
        load(name)
        center=(0,-2.22,.24)
        pos=(6,-29,24)
        cam.data.lens=27
    elif name=='horizon':
        load('yard')
        load('dummy_boss',(0,1.16,0))
        load('warrior',(0,-1.16,0),180,'attack_oh',11)
        center=(0,0,.83)
        pos=V(center)+7.6*V((sin(.32)*cos(.32),-cos(.32)**2,sin(.32)))
        cam.data.angle_y=radians(40)
        cam.data.sensor_fit='VERTICAL'
    else:
        load('yard',angle=-13)
        load('dummy_boss',(0,1.16,0))
        load('warrior',(0,-1.16,0),180,'idle_combat',19)
        center=(0,.23,1.43)
        pos=(-6.15,-5.24,2.40)
        cam.data.lens=39
    if name in ('scene','horizon'):
        cam.data.clip_end=130
        for o in load('horizon'):
            o.visible_diffuse=o.visible_glossy=o.visible_shadow=False
    if name in ('yard','scene','horizon'):
        daylight(scene)
    else:
        studio(scene,center)
    look(cam,pos,center)
    bpy.ops.render.render(write_still=True)


def render_all():
    for name in ('weapons','warrior','dummy_boss','yard','scene','poses','horizon'):
        render(name,24)
