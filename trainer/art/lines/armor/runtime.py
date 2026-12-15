from pathlib import Path
import hashlib
import json
import argparse
import struct
import subprocess
import os

here=Path(__file__).resolve().parent
root=here.parents[2]
proof=root/"gauntlet/rounds/r5/armor"
os.environ["MAGICK_THREAD_LIMIT"]="2"


def convert(raw,name,size,maps):
    original=hashlib.sha256(raw).hexdigest()
    label=f"{name}-{size}-{original[:12]}.jpg"
    path=maps/label
    if not path.exists():
        color=name.endswith("_base")
        flags=["-colorspace","RGB"] if color else []
        args=["magick","jpeg:-",*flags,"-filter","Lanczos","-resize",str(size)+"x"+str(size)+"!"]
        if color:args+=["-colorspace","sRGB"]
        args+=["-sampling-factor","4:4:4","-quality","95","-strip",str(path)]
        subprocess.run(args,input=raw,check=True)
    out=path.read_bytes()
    assert struct.unpack_from(">HH",out,out.index(b"\xff\xc0")+5)==(size,size)
    return out,dict(source=original,path=label,sha256=hashlib.sha256(out).hexdigest(),edge=size)


def repack(path,dest,size,record,maps,blobs):
    glb=path.read_bytes()
    headlen=struct.unpack_from("<I",glb,12)[0]
    data=json.loads(glb[20:20+headlen])
    blob=memoryview(glb)[28+headlen:]
    names={x["bufferView"]:x["name"] for x in data["images"]}
    out=bytearray()
    frozen=[]
    for i,view in enumerate(data["bufferViews"]):
        off=view.get("byteOffset",0)
        raw=blob[off:off+view["byteLength"]]
        if i in names:
            key=names[i]
            assert record["textures"][key]==[4096,4096]
            raw,image=convert(raw,key,size,maps)
            if key in blobs:assert image==blobs[key]
            blobs[key]=image
            record["textures"][key]=[size,size]
        else:frozen.append((i,len(out),raw))
        view["byteOffset"]=len(out)
        view["byteLength"]=len(raw)
        out.extend(raw)
        out.extend(bytes(-len(out)%4))
    data["buffers"][0]["byteLength"]=len(out)
    header=json.dumps(data,separators=(",",":")).encode()
    header+=b" "*(-len(header)%4)
    record["bytes"]=28+len(header)+len(out)
    with dest.open("wb") as f:
        f.write(struct.pack("<4sIII4s",b"glTF",2,record["bytes"],len(header),b"JSON"))
        f.write(header)
        f.write(struct.pack("<I4s",len(out),b"BIN\0"))
        f.write(out)
    check=dest.read_bytes()
    assert len(check)==record["bytes"]
    decoded=memoryview(check)[28+len(header):]
    for idx,off,raw in frozen:
        assert data["bufferViews"][idx]["byteOffset"]==off
        assert decoded[off:off+len(raw)]==raw
    return dict(source=hashlib.sha256(glb).hexdigest(),sha256=hashlib.sha256(check).hexdigest(),
                geometry_views_unchanged=len(frozen),source_bytes=len(glb),bytes=len(check))


def main():
    cli=argparse.ArgumentParser()
    cli.add_argument("name")
    cli.add_argument("--source",type=Path,default=root/"art/next")
    cli.add_argument("--size",type=int,default=2048,choices=[2048,1024])
    cli.add_argument("--stage",action="store_true")
    opts=cli.parse_args()
    assert opts.name.replace("-","").isalnum()
    dest=proof/opts.name
    maps=here/"runtime-maps"
    maps.mkdir(exist_ok=True)
    (dest/"manifest.d").mkdir(exist_ok=True,parents=True)
    frag=Path("manifest.d/armor.json")
    src=opts.source/frag
    if not src.exists():src=opts.source/"manifest.json"
    data=json.loads(src.read_text())["assets"]
    assets={k:data[k] for k in ["warriorArmor","weapons"]}
    files={}
    images={}
    for entry in assets.values():
        key=entry["path"]
        files[key]=repack(opts.source/key,dest/key,opts.size,entry,maps,images)
    before=len(images)*4*4096**2*4/3/1024**2
    after=sum(x["edge"]**2 for x in images.values())*4*4/3/1024**2
    (dest/frag).write_text(json.dumps(dict(assets=assets),indent=2)+"\n")
    record=dict(files=files,images=images,before_MiB=before,after_MiB=after)
    (dest/"proof.json").write_text(json.dumps(record,indent=2)+"\n")
    print(files,"Estimated RGBA8 with mipmaps",before,after,flush=True)
    if opts.stage:
        out=root/"art/next"
        assert assets["warriorArmor"]["bodySha256"]==hashlib.sha256((out/"warrior_body.glb").read_bytes()).hexdigest()
        assert opts.size==2048
        for key in [*files,frag]:(dest/key).replace(out/key)


if __name__=="__main__":main()
