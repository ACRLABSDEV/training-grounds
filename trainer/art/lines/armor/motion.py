import argparse
from collections import defaultdict
from pathlib import Path
import hashlib
import json
import math
import subprocess
import sys
import time

import numpy as np

sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here))
from r4.contacts.check import GLB, Surface, poses, quality_checks, hit, pairs_for

root=here.parents[2]
proof=root/"gauntlet/rounds/r5/armor"
next_set=root/"art/next"


def fragment(base,line):
    path=base/"manifest.d"/(line+".json")
    if not path.exists():path=base/(line+".json")
    if not path.exists():path=base/"manifest.json"
    return json.loads(path.read_bytes())["assets"]


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def sample(clip,spec,requests):
    cmd=["node",str(here/"r4/contacts/sample.mjs"),str(clip),str(spec)]
    proc=subprocess.run(cmd,input=json.dumps(requests).encode(),stdout=subprocess.PIPE,check=True)
    lines=iter(proc.stdout.splitlines())
    header=json.loads(next(lines))
    def matrices(flat):
        return np.asarray(flat).reshape(-1,4,4).transpose(0,2,1)
    return header,matrices(header["bind"]),(matrices(json.loads(line)) for line in lines)


def check(opts):
    start=time.monotonic()
    output=(opts.output or proof)/opts.name
    output.mkdir(exist_ok=True)
    base=opts.assets or opts.frame
    line="locomotion" if opts.walk else "clips"
    key="warriorLocomotion" if opts.walk else "warriorClips"
    motion=fragment(opts.frame,line)[key]
    equipment=fragment(base,"armor")
    bodysrc=opts.body or opts.frame
    body=fragment(bodysrc,"body")["warriorBody"]
    clip=opts.take or opts.frame/motion["path"]
    spec=opts.frame/"skeleton.json"
    hashes={p.name:sha(p) for p in (clip,spec)}
    info=motion["clips"]
    holds=[] if opts.walk or opts.clips else list(poses)
    requests=list(holds)
    for name in opts.clips or list(info):
        row=info[name]
        duration=row["length"]
        strike=row.get("markers",{}).get("contact")
        if strike is not None and not opts.walk:
            requests.extend((name,min(duration,round(strike+i/30,9))) for i in range(5))
        if opts.fps:
            requests.extend((name,round(min(duration,i/opts.fps),9)) for i in range(math.ceil(duration*opts.fps-.000001)+1))
    requests=list(dict.fromkeys(requests))
    assert requests
    header,bind,worlds=sample(clip,spec,requests)
    assert all(sha(p)==hashes[p.name] for p in (clip,spec))
    gear=GLB(base/equipment["warriorArmor"]["path"])
    avatar=GLB(bodysrc/body["path"])
    props=GLB(base/equipment["weapons"]["path"])
    assert equipment["warriorArmor"]["bodySha256"]==avatar.sha
    for asset in (gear,avatar,props):
        hashes[asset.path.name]=asset.sha
        asset.bind(header["names"])
    slots=equipment["warriorArmor"]["slots"]
    hidden={m for p in slots.values() for r in p["hides"] for m in body["regions"][r]}
    worn={p["model"]:len(header["names"])+header["mounts"].index(p["socket"]) for p in equipment["weapons"]["slots"].values()}
    surfaces={n:Surface(avatar,n) for n in avatar.meshes if n not in hidden}
    surfaces.update({p["mesh"]:Surface(gear,p["mesh"]) for p in slots.values()})
    surfaces.update({k:Surface(props,k,v) for k,v in worn.items()})
    pairs=pairs_for(surfaces)
    for a in ["mace","axe","armor_shoulder"]:
        for b in ["Reef_head","Reef_Ivory","Reef_Crest","Reef_Strands","armor_head"]:
            if (a,b) not in pairs:pairs.append((a,b))
    for a in ["mace","axe"]:
        for b in ["armor_legs","armor_feet","armor_back"]:
            if (a,b) not in pairs:pairs.append((a,b))
    pairs.extend([("armor_back","armor_head"),("mace","axe")])
    if opts.coat:pairs.extend([("armor_back","armor_chest"),("armor_back","armor_shoulder")])
    if opts.focus:pairs=[(a,b) for a,b in pairs if a in opts.focus or b in opts.focus]
    assert pairs
    surfaces={n:o for n,o in surfaces.items() if any(n in p for p in pairs)}
    quality_checks((gear,avatar,props),bind,surfaces)
    report={}
    totals=defaultdict(list)
    zones={}
    indices=defaultdict(lambda:(set(),set()))
    for i,(name,t) in enumerate(requests):
        world=next(worlds)
        skin={asset:asset.matrices(world) for asset in (gear,avatar)}
        window=info[name].get("prop",{}).get("hideWeapon")
        active=dict(surfaces)
        if window and window[0]<=t<window[1]:active.pop("mace",None)
        for surf in active.values():surf.update(world,skin)
        label=name+"@"+format(t,".6f").rstrip("0").rstrip(".")
        report[label]={}
        for a,b in pairs:
            if a not in active or b not in active:continue
            pair=a+"/"+b
            overlap=hit(active[a],active[b],False,False,indices[(name,pair)])
            if overlap:
                totals[pair].append(label)
                report[label][pair]=overlap["faces"]
        if (i+1)%240==0 or (i<len(poses) and not opts.walk):
            print(i+1,label,report[label],round(time.monotonic()-start,2),flush=True)
    assert next(worlds,None) is None
    for (name,pair),(aa,bb) in indices.items():
        if not aa:continue
        a,b=pair.split("/")
        zones.setdefault(name,{})[pair]={
            "a":surfaces[a].describe(list(aa)),
            "b":surfaces[b].describe(list(bb)),
            "samples":[k for k in totals[pair] if k.startswith(name+"@")]}
    summary={p:dict(samples=len(v),worst=max(v,key=lambda k:report[k][p])) for p,v in totals.items()}
    out=dict(hashes=hashes,three=header["three"],duration=round(time.monotonic()-start,2),fps=opts.fps,
             samples=len(requests),active_pairs=["/".join(p) for p in pairs],summary=summary,
             holds={k:v for k,v in list(report.items())[:len(holds)] if v},
             frames=report,zones=zones)
    (output/(line+".json")).write_text(json.dumps(out,indent=1)+"\n")
    print(hashes,summary,out["holds"],out["samples"],out["duration"],flush=True)
    if opts.strict:assert not summary,summary


if __name__=="__main__":
    cli=argparse.ArgumentParser()
    cli.add_argument("name")
    cli.add_argument("--output",type=Path)
    cli.add_argument("--body",type=Path)
    cli.add_argument("--take",type=Path)
    cli.add_argument("--assets",type=Path)
    cli.add_argument("--frame",type=Path,default=next_set)
    cli.add_argument("--fps",type=int,default=6)
    cli.add_argument("--walk",action="store_true")
    cli.add_argument("--coat",action="store_true")
    cli.add_argument("--clips",nargs="+")
    cli.add_argument("--focus",nargs="+")
    cli.add_argument("--strict",action="store_true")
    opts=cli.parse_args(sys.argv[sys.argv.index("--")+1:])
    assert opts.name.replace("-","").isalnum()
    check(opts)
