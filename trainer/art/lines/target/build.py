from pathlib import Path
import sys
import time
import os

HERE = Path(__file__).resolve().parent


def destination(argv):
    args = argv[argv.index('--')+1:] if '--' in argv else []
    root = HERE.parents[2]/'gauntlet'/'rounds'/'r5'/'target'
    base = root if 'r5' in args else root/'draft'
    if 'TRAINER_TARGET_WORK' in os.environ:
        base = Path(os.environ['TRAINER_TARGET_WORK'])
    return args,base,base/'assets'


def empty(bpy):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.frame_start = 0
    scene.frame_end = 180
    return scene


def run():
    sys.path.insert(0,str(HERE))
    sys.dont_write_bytecode = True
    import bpy
    from rigging import animate, model, skeleton
    import finish
    import review
    from publish import publish

    start = time.monotonic()
    args,proof,delivery = destination(sys.argv)
    proof.mkdir(parents=True,exist_ok=True)
    scene = empty(bpy)
    if set(args).intersection(("verify","proof","sheets")):
        review.verify(scene,delivery,proof,"sheets" if "sheets" in args else "proof" if "proof" in args else None)
        return
    rig = skeleton()
    shell,obj = model(rig)
    print('Built',len(shell.verts),len(shell.patches),flush=True)
    if 'study' in args:
        finish.study(shell,obj)
        review.still(scene,proof,'study')
        return
    finish.atlas(shell,obj,HERE,proof)
    if "finish" in args:
        review.still(scene,proof,"paint")
        return
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.triangulate(bm,faces=[face for face in bm.faces if len(face.verts)>4])
    bm.to_mesh(obj.data)
    bm.free()
    animate(rig)
    publish(rig,proof,delivery)
    if 'compact' in args:
        from compact import pack
        pack(delivery,delivery,2048)
    print('Total',time.monotonic()-start,flush=True)


if __name__ == '__main__':
    try:
        run()
    except Exception:
        import traceback
        traceback.print_exc()
        sys.stdout.flush()
        sys.stderr.flush()
        os._exit(1)
