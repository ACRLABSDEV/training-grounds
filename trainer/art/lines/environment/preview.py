from pathlib import Path
import bpy
from mathutils import Vector,Matrix
from math import radians,sin,cos,pi,tan

DIR = Path(__file__).resolve().parent
OUT = DIR.parents[1]/'out'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def load(name,z=0,yaw=0):
    bpy.ops.import_scene.gltf(filepath=str(OUT/(name+'.glb')))
    for obj in bpy.context.selected_objects:
        if obj.parent is None:
            obj.matrix_world = Matrix.Translation((0,-z,0))@Matrix.Rotation(yaw,4,'Z')@obj.matrix_world
        if name=='horizon':
            obj.visible_shadow = obj.visible_diffuse = obj.visible_glossy = False


load('yard')
load('horizon')
if (OUT/'target.glb').exists():
    load('target')
else:
    load('dummy_boss')
for asset in ('warrior_body','warrior_armor'):
    load(asset,2.32,pi)
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 5
scene.cycles.max_bounces = 3
scene.cycles.use_denoising = True
scene.render.resolution_x,scene.render.resolution_y = 1344,869
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.world = bpy.data.worlds.new('Valley fill')
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.39,.51,.73,1)
scene.view_settings.look = 'AgX - Medium High Contrast'
bpy.ops.object.light_add(type='SUN',location=(-7,6,9))
light = bpy.context.object
light.rotation_euler = (-light.location).to_track_quat('-Z','Y').to_euler()
light.data.color = (1,.83,.61)
light.data.energy = 3.8
light.data.angle = .04
bpy.ops.object.camera_add()
camera = bpy.context.object
scene.camera = camera
camera.data.sensor_fit = 'VERTICAL'
camera.data.clip_end = 130


def shot(name,focus,d,yaw,pitch,fov):
    direction = Vector((sin(yaw)*cos(pitch),-cos(yaw)*cos(pitch),sin(pitch)))
    camera.location = Vector(focus)+direction*d
    camera.rotation_euler = (-direction).to_track_quat('-Z','Y').to_euler()
    camera.data.lens = .5*camera.data.sensor_height/tan(radians(fov)*.5)
    scene.render.filepath = str(DIR/'r4'/('cycles-'+name+'.png'))
    bpy.ops.render.render(write_still=True)


shot('play',(0,-2.32,1.55),28.94,.415,.3855,54)
shot('steps',(-18.56,-3.61,2.3),6.34,1.14,.06,56)
shot('feet',(1.1,-1.55,0),2.2,.55,.46,48)

