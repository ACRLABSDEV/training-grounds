from pathlib import Path
from math import radians, sin, cos, pi
import sys
import bpy
import numpy as np
from mathutils import Matrix, Vector

root = Path(__file__).resolve().parents[3]
assets = root / 'gauntlet/rounds/r5/stage-lead/1/assets'
out = root / '.eyes/results/hud-art/sources'
out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 10
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 2
scene.cycles.diffuse_bounces = 1
scene.cycles.glossy_bounces = 1
scene.render.resolution_x = scene.render.resolution_y = 304
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.world = bpy.data.worlds.new('Cool vault')
scene.world.color = (.18,.21,.33)
bpy.ops.object.camera_add()
camera = bpy.context.object
camera.data.type = 'ORTHO'
camera.data.clip_start = .001
scene.camera = camera
lamps = []
for name,location,energy,size,color in [
    ('Sun',(-2,-2.4,3),430,2.45,(1,.84,.64)),
    ('Sky',(2.5,-2.,.5),149,2.4,(.56,.72,1)),
    ('Ice',(1.4,1.3,1.7),505,1.65,(.48,.8,1)),
    ('Fire',(-1.6,.8,-.22),138,1.3,(1,.39,.15))]:
    data = bpy.data.lights.new(name,'AREA')
    lamp = bpy.data.objects.new(name,data)
    scene.collection.objects.link(lamp)
    data.color = color
    lamps.append((lamp,Vector(location),energy,size))

def render(name,objects,azimuth=0,elevation=9,span=None,focus=None):
    for obj in scene.objects:
        if obj.type in ('MESH','CURVE'):
            obj.hide_render = obj not in objects
    a,e = radians(azimuth),radians(elevation)
    view = Vector((sin(a)*cos(e),-cos(a)*cos(e),sin(e)))
    rotation = (-view).to_track_quat('-Z','Y')
    camera.rotation_euler = rotation.to_euler()
    frame = rotation.to_matrix()
    bpy.context.view_layer.update()
    if not span:
        pts = np.vstack([np.array([v[:] for v in obj.bound_box]) @ np.array(obj.matrix_world.to_3x3()).T + np.array(obj.matrix_world.translation) for obj in objects])
        pts = pts @ np.array(frame)
        span = max(np.ptp(pts,axis=0)[:2])*1.045
        focus = frame @ Vector((pts.max(0)+pts.min(0))*.5)
    focus = Vector(focus)
    camera.data.ortho_scale = span
    camera.location = focus + view*(3*span)
    for lamp,location,energy,size in lamps:
        delta = rotation @ Vector((location.x,location.z,-location.y))
        lamp.location = focus+delta*span
        lamp.rotation_euler = (-delta).to_track_quat('-Z','Y').to_euler()
        lamp.data.energy = energy*span**2
        lamp.data.size = size*span
    scene.render.filepath = str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)

def turn(axis,angle):
    return Matrix.Rotation(radians(angle),4,axis)
