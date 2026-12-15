import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0,str(Path(__file__).resolve().parent))

from actor import Actor
from library import Rig, Writer, proof
from steps import dash_timing, full_stride, library


def build(preview, review=None, compact=False, stage=None):
    rig = Rig(preview, stage)
    if review:
        assert Path(review).name==review
        rig.output = proof/review/("preview" if preview else "next")
    writer = Writer(rig)
    print(rig.output,rig.reference,"leg",rig.leg,flush=True)
    print("role                  max sink   low tip   ankles   knees",flush=True)
    metric = not preview and not compact
    for source in library(rig):
        take = full_stride(source) if metric else source
        actor = Actor(rig)
        dash = metric and take.role in ("charge","intercept")
        density = 4 if dash else 1
        frames = take.frames*density
        poses = [actor.frame(take,i/frames) for i in range(frames+1)]
        meta = take.metadata()
        meta["fps"] *= density
        writer.add(meta,poses,dash_timing(meta,frames) if dash else None)
        print(f"{take.role:20} {actor.max_sink:9.4f} {actor.lowest:9.4f} {actor.narrowest:8.4f} {actor.closest:7.4f}",flush=True)
    writer.finish()


if __name__=="__main__":
    options = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    review = options[options.index("review")+1] if "review" in options else None
    stage = None
    if "stage" in options:
        stage = proof.parent / "stage-motion" / str(int(options[options.index("stage")+1])) / "assets"
        assert (stage / "warrior_rig.glb").is_file()
    if "preview" in options or "both" in options:
        build(True,review)
    if "preview" not in options:
        build(False,review,"compact" in options,stage)
