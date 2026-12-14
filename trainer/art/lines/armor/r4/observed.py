from pathlib import Path
import hashlib,json,struct,sys

here=Path(__file__).resolve().parent
root=here.parents[3]

def record(name):
    folder=here/"runs"/name
    live=root/".eyes/results"/name
    expected=json.loads((folder/"expected.json").read_bytes())
    assert json.loads((live/"done.json").read_bytes())["ok"]
    steps=json.loads((folder/"request.json").read_bytes())["steps"]
    lines=[json.loads(s) for s in (live/"drive.out").read_text().splitlines() if s.startswith("{")]
    served=next(row["value"] for row in lines if isinstance(row.get("value"),dict) and "warrior_armor.glb" in row["value"])
    stats=next(row["value"] for row in lines if isinstance(row.get("value"),dict) and "frameMs" in row["value"])
    size=None
    images={}
    for step in steps:
        if step["do"]=="viewport":
            size=(step["w"],step["h"])
        if step["do"]=="shot":
            path=step["path"]
            data=(live/path).read_bytes()
            assert data[:8]==b"\x89PNG\r\n\x1a\n"
            assert struct.unpack(">II",data[16:24])==size,path
            images[path]={"dimensions":size,"sha256":hashlib.sha256(data).hexdigest()}
    changed=[n for n in expected if served[n]!=expected[n]]
    report=dict(id=name,served=served,changedWhileQueued=changed,stats=stats,shots=images)
    (folder/"observed.json").write_text(json.dumps(report,indent=2)+"\n")
    print(name,len(images),"photos",stats["drawCalls"],"draws",", ".join(f"{k} {h[:8]}" for k,h in served.items())+".",changed)
    assert not set(changed)&{"warrior_armor.glb","weapons.glb","skeleton.json","warrior_body.glb"}

if __name__=="__main__":
    for name in sys.argv[1:]:record(name)
