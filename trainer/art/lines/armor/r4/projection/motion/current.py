import json
import sys
from pathlib import Path
import numpy as np
sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here))
from freeze import out,sample
from explore import Contacts,form,data
name=sys.argv[sys.argv.index("--")+1] if "--" in sys.argv else "current"
assert name.replace("-","").isalnum()
src=here.parents[1]/"runs"/name/"warrior_clips.glb" if name!="current" else None
hashes={}
sample(out,"build",data,hashes,src)
contact=Contacts("build")
contact.faces["build"]=data["build_t"].tolist()
tests=json.loads((here/"dynamic.json").read_text())["params"]
result={"hashes":hashes,"samples":{}}
same=np.array_equal(data["build_v"],data["fur_v"]) and np.array_equal(data["build_t"],data["fur_t"])
result["same_as_fur"]=same
print("Published and fur mesh coordinates and triangles match",same)
reference=contact.run(form({}),"fur")
for key in ["fur","published","r3","case0","case1","live0","tilt8","tilt12","tilt50","length0.025","length0.05"]:
    if key=="published":
        points=data["build_v"]
        mesh="build"
    else:
        points=form(tests[key])
        mesh=tests[key].get("base","fur")
    stats=contact.run(points,mesh)
    misses=[k for k,v in stats.items() if v[2]==0]
    early=[k for k,v in stats.items() if sum(v[:2])]
    mismatch=[k for k,v in stats.items() if list(map(bool,v))!=list(map(bool,reference[k]))]
    result["samples"][key]=dict(hits=stats,missed=misses,early=early,changed=mismatch)
    print(key,"missed",misses,"early",early,"changed",mismatch)
(here/("check-"+name+".json")).write_text(json.dumps(result,indent=1)+"\n")
