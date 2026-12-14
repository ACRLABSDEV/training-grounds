from pathlib import Path
from hashlib import sha256
import json,sys,shutil,re

here=Path(__file__).resolve().parent
out=here.parents[2]/"out"
root=here.parents[3]
cache=here/"framesets"
cache.mkdir(exist_ok=True)
def digest(p):return sha256(p.read_bytes()).hexdigest()
def remember():
    src=out/"warrior_clips.glb"
    key=digest(src)
    directory=cache/key[:12]
    if not directory.is_dir():
        directory.mkdir()
        shutil.copyfile(src,directory/src.name)
        shutil.copyfile(out/"manifest.d/clips.json",directory/"clips.json")
        assert key==digest(directory/src.name)
    print("Saved",key[:12])
    return directory
def recover(name):
    assert re.fullmatch("armor-r4-[a-z0-9-]+",name)
    run=here/"runs"/name
    shot=json.loads((run/"observed.json").read_bytes())["served"]
    clip=shot["warrior_clips.glb"]
    sources=[run,*sorted(cache.glob("*")),*sorted((here/"runs").glob("*"))]
    path=next((s for s in sources if (s/"warrior_clips.glb").is_file() and digest(s/"warrior_clips.glb")==clip and (s/"clips.json").is_file()),None)
    if path is None:raise RuntimeError("No saved copy of served clip "+clip)
    if path!=run:
        if (run/"warrior_clips.glb").exists():
            first=run/"queued"
            first.mkdir(exist_ok=True)
            for file in ("warrior_clips.glb","clips.json"):
                if not (first/file).exists():shutil.copyfile(run/file,first/file)
        for file in ("warrior_clips.glb","clips.json"):shutil.copyfile(path/file,run/file)
    for kind in ("body","skeleton"):
        file="warrior_body.glb" if kind=="body" else "skeleton.json"
        assert shot[file]==digest(out/file)
    print("Clip",clip[:12],"matches served GLB",name)
    if "frame" not in sys.argv:return
    frame=run/"frame"
    (frame/"manifest.d").mkdir(exist_ok=True,parents=True)
    for path in [out/"warrior_body.glb",out/"skeleton.json",run/"warrior_clips.glb"]:
        if not (frame/path.name).exists():shutil.copyfile(path,frame/path.name)
        assert digest(frame/path.name)==shot[path.name]
    for path in [out/"manifest.d/body.json",run/"clips.json"]:shutil.copyfile(path,frame/"manifest.d"/path.name)
    print("Frame",frame.relative_to(root))
remember()
if len(sys.argv)>1:recover(sys.argv[1])
