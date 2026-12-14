import sys
import time
from pathlib import Path

start=time.monotonic()
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'scripts'))
import bpy
import surfaces
import importlib
import traceback
import os


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps=30
    bpy.context.scene.frame_start=0


def export(name):
    fresh()
    importlib.import_module('props' if name=='weapons' else name).build()
    bpy.context.view_layer.update()
    path=str(root/'out'/(name+'.glb'))
    result=bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',export_yup=True,
        export_vertex_color='ACTIVE',export_animation_mode='ACTIONS',export_frame_range=False,
        export_optimize_animation_size=False,export_image_format='AUTO',export_tangents=True)
    assert 'FINISHED' in result


if __name__=='__main__':
    try:
        for folder in ('out','preview'):
            (root/folder).mkdir(exist_ok=True)
        surfaces.make_maps()
        for name in ('weapons','dummy_boss','warrior','yard','horizon'):
            export(name)
        import inspect_assets
        inspect_assets.verify(write=True)
        import showcase
        showcase.render_all()
        inspect_assets.previews()
        print(f'Build completed in {time.monotonic()-start:.2f} s',flush=True)
    except Exception:
        traceback.print_exc()
        sys.stdout.flush()
        sys.stderr.flush()
        os._exit(1)
