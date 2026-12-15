from forge import *
import sys
from pathlib import Path


def setup(scene):
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.max_bounces = 4
    scene.cycles.samples = 6
    scene.cycles.use_denoising = True
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.world = bpy.data.worlds.new('Cloud')
    scene.world.color = (.29,.31,.34)
    cam = bpy.data.objects.new('Lens',bpy.data.cameras.new('Lens'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    sys.path.append(str(Path(__file__).resolve().parents[2]/'scripts'))
    import showcase
    showcase.studio(scene,V((0,0,1.56)))


def shot(scene,path,w,h,eye,target,lens):
    from showcase import look
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    look(scene.camera,eye,target)
    scene.camera.data.lens = lens
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def still(scene,proof,name):
    setup(scene)
    shot(scene,proof/(name+'.png'),900,960,(1.64,-6.2,3.28),(0,0,1.668),63)
    import showcase
    showcase.load('warrior',(0,-2.32,0),180,'idle_combat')
    scene.cycles.samples = 4
    shot(scene,proof/(name+'-play.png'),450,422,(3.08,-11.54,6.88),(0,-.99,1.42),82)


def verify(scene,delivery,proof,render):
    import json
    from rigging import ANCHORS,FRAMES
    info = json.loads((delivery/'manifest.d'/'target.json').read_text())['assets']['target']
    bpy.ops.import_scene.gltf(filepath=str(delivery/'target.glb'),bone_heuristic='BLENDER',disable_bone_shape=True)
    rig = next(o for o in scene.objects if o.type=='ARMATURE')
    rig.animation_data_clear()
    anim = rig.animation_data_create()
    assert set(rig.pose.bones.keys())==set(info['bones'])
    assert set(bpy.data.actions.keys())==set(FRAMES)
    meshes = [o for o in scene.objects if o.type=='MESH']
    assert sum(len(o.data.loop_triangles) for o in meshes)==info['triangles']
    def at(clip,f):
        action = bpy.data.actions[clip]
        anim.action = action
        anim.action_slot = action.slots[0]
        scene.frame_set(f)
        bpy.context.view_layer.update()
    at('idle',0)
    anchors = {n:scene.objects[n] for n in ANCHORS}
    for name,(_,p) in ANCHORS.items():
        assert (V(p)-anchors[name].matrix_world.translation).length<.0001,(name,anchors[name].matrix_world.translation)
    data = {}
    for clip,last in FRAMES.items():
        frames = []
        for f in range(last+1):
            at(clip,f)
            def transform(bone,p):
                b = rig.pose.bones[bone]
                return b.matrix @ b.bone.matrix_local.inverted() @ V(p)
            assert (transform('plinth',(1,1,1))-V((1,1,1))).length<1e-5
            tip = transform('mask',(0,-.22,3.219))
            pad = anchors['impact_c'].matrix_world.translation
            weights = [transform(key,(k*1.293,0,.731)) for k,key in [(-1,'bob_l'),(1,'bob_r')]]
            assert min(p.z for p in weights)>.005,(clip,f,weights)
            frames.append([[round(x,5) for x in p] for p in (tip,pad,*weights)])
        data[clip] = frames
        print('Travel',clip,np.round(np.linalg.norm(np.array(frames)-data['idle'][0],axis=2).max(axis=0),3),flush=True)
    (proof/'tracks.json').write_text(json.dumps(data))
    if not render:
        return
    at('idle',0)
    setup(scene)
    if render=='proof':
        import showcase
        scene.cycles.samples = 4
        at('defeated',16)
        shot(scene,proof/'land.png',884,590,(2.78,-5.65,4.19),(.3,1.08,.77),50)
        showcase.load('warrior',(0,-2.32,0),180,'idle_combat')
        for name,f in [('idle',0),('defeated',16)]:
            at(name,f)
            scene.render.use_border = True
            scene.render.use_crop_to_border = True
            scene.render.border_min_x,scene.render.border_max_x = .4,.65
            scene.render.border_min_y,scene.render.border_max_y = .34,.66
            shot(scene,proof/(name+'-play.png'),1728,1117,(10.82,-26.87,12.44),(0,-2.32,1.55),22.83)
        return
    scene.cycles.samples = 12
    shot(scene,proof/'bellwether.png',1240,1370,(1.752,-6.5,3.14),(0,0,1.63),60)
    scene.objects['Cove'].rotation_euler.z = 1.08
    shot(scene,proof/'profile.png',820,908,(6.42,-2.67,3.31),(0,0,1.64),61)
    scene.objects['Cove'].rotation_euler.z = 2.81
    shot(scene,proof/'back.png',820,908,(2.82,6.44,3.31),(0,0,1.64),61)
    scene.objects['Cove'].rotation_euler.z = 0
    import showcase
    scene.cycles.samples = 6
    cast = set(scene.objects)
    showcase.load('warrior',(0,-2.32,0),180,'idle_combat')
    shot(scene,proof/'warrior.png',1728,1117,(10.82,-26.87,12.44),(0,-2.32,1.55),22.83)
    for o in set(scene.objects)-cast:
        o.hide_render = True
    scene.cycles.samples = 3
    scene.render.use_persistent_data = True
    folder = proof/'.bakes'
    folder.mkdir(exist_ok=True)
    import subprocess
    for clip,end in FRAMES.items():
        frames = {'idle':[0,14,38,57,76,109,147,180],'defeated':[0,3,7,11,14,16,21,48],
                  'beaten':[0,2,4,6,8,10,12,15],'glance':list(range(8)),'hit_light_l':[0,1,2,3,4,6,8,10],
                  'reset':[0,3,5,8,11,14,19,24]}.get(clip,[0,1,2,4,6,8,11,end])
        paths = []
        for f in frames:
            at(clip,f)
            path = folder/f'{clip}-{f}.png'
            shot(scene,path,316,310,(3.13,-6.45,4.36),(0,.6,1.34),42) if clip=='defeated' else shot(scene,path,316,310,(2.53,-6.16,4.492),(0,0,1.625),57)
            paths.append(str(path))
        label = '    '.join('f'+str(i) for i in frames)
        subprocess.run(['magick','montage',*paths,'-tile','4x2','-geometry','+2+2','-background','#141617',str(folder/'cells.jpg')],check=True)
        subprocess.run(['magick',str(folder/'cells.jpg'),'-gravity','North','-background','#141617','-splice','0x42',
                        '-font','/System/Library/Fonts/Supplemental/Arial Bold.ttf','-pointsize','20','-fill','#f8d188','-annotate','+0+9',clip+'        '+label,
                        '-quality','93',str(proof/(clip+'.jpg'))],check=True)
