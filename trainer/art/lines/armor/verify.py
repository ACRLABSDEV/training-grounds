import json, hashlib, struct, math, sys
from pathlib import Path
from array import array

here=Path(__file__).resolve().parent
out=here.parents[1]/"next"
equipment=Path(sys.argv[3]) if len(sys.argv)>3 else out
root=here.parents[2]
def load(path):
    return json.loads(path.read_bytes())
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
runtime=load(Path(sys.argv[2])) if len(sys.argv)>2 else None
class Asset:
    def __init__(self,path):
        raw=path.read_bytes()
        assert struct.unpack_from("<4sII",raw)==(b"glTF",2,len(raw))
        n=struct.unpack_from("<I",raw,12)[0]
        self.doc=json.loads(raw[20:20+n])
        self.bin=memoryview(raw)[28+n:]
        assert len(self.bin)==self.doc["buffers"][0]["byteLength"]
        self.nodes=self.doc["nodes"]
        self.objects={n["name"]:n for n in self.nodes if "mesh" in n}
        assert len(self.objects)==len(self.doc["meshes"])
    def view(self,id):
        b=self.doc["bufferViews"][id]
        i=b.get("byteOffset",0)
        assert i%4==0 and i+b["byteLength"]<=len(self.bin)
        return self.bin[i:i+b["byteLength"]]
    def read(self,id):
        a=self.doc["accessors"][id]
        p=self.view(a["bufferView"])
        typ={5126:"f",5125:"I",5123:"H",5121:"B"}[a["componentType"]]
        size=dict(SCALAR=1,VEC3=3,VEC4=4,VEC2=2,MAT4=16)[a["type"]]
        start=a.get("byteOffset",0)
        v=p[start:start+a["count"]*size*array(typ).itemsize].cast(typ)
        assert len(v)==a["count"]*size
        return v
    def verify(self,manifest,skinned):
        doc=self.doc
        assert "animations" not in doc
        assert set(self.objects)==set(manifest["objects"])
        images=[]
        for image in doc["images"]:
            pic=self.view(image["bufferView"]).tobytes()
            folder=here/"r4/pelt" if image["name"].startswith("cloth_") else here/"r4/satin" if image["name"]=="brass_orm" else here/"maps"
            master=(folder/(image["name"]+".jpg")).read_bytes()
            assert struct.unpack_from(">HH",master,master.index(b"\xff\xc0")+5)==(4096,4096)
            edge=4096
            if runtime:
                record=runtime["images"][image["name"]]
                assert record["source"]==hashlib.sha256(master).hexdigest()
                assert pic==(here/"runtime-maps"/record["path"]).read_bytes()
                assert record["sha256"]==hashlib.sha256(pic).hexdigest()
                edge=record["edge"]
                assert edge==2048
            else:assert pic==master
            assert pic.startswith(b"\xff\xd8")
            i=pic.index(b"\xff\xc0")
            assert struct.unpack_from(">HH",pic,i+5)==(edge,edge)
            assert manifest["textures"][image["name"]]==[edge,edge]
            images.append(image["name"])
        for mat in doc["materials"]:
            pbr=mat["pbrMetallicRoughness"]
            assert mat["occlusionTexture"]==pbr["metallicRoughnessTexture"]
            for t,label in [(mat["normalTexture"],"normal"),(mat["occlusionTexture"],"orm"),(pbr["baseColorTexture"],"base")]:
                assert images[doc["textures"][t["index"]]["source"]]==mat["name"].split("_")[-1]+"_"+label
        bad=0
        used=set()
        for name,n in self.objects.items():
            mesh=doc["meshes"][n["mesh"]]
            assert mesh["name"]==name
            total=0
            for p in mesh["primitives"]:
                f=p["attributes"]
                a={k:self.read(t) for k,t in f.items()}
                count=len(a["POSITION"])//3
                assert len(a["TEXCOORD_0"])==count*2 and len(a["COLOR_0"])==count*4
                for k in ("POSITION","TEXCOORD_0","NORMAL"):
                    assert all(map(math.isfinite,a[k]))
                normal=a["NORMAL"]
                bad+=sum(abs(x*x+y*y+z*z-1)>.0005 for x,y,z in zip(*[iter(normal)]*3))
                idx=self.read(p["indices"])
                assert len(idx)%3==0 and max(idx)<count
                total+=len(idx)//3
                if skinned:
                    assert n["skin"]==0
                    j,w=a["JOINTS_0"],a["WEIGHTS_0"]
                    assert min(w)>=0 and max(j)<74 and len(j)==len(w)==4*count
                    assert all(abs(sum(group)-1)<.00001 for group in zip(*[iter(w)]*4))
                    used.update(self.nodes[skin["joints"][i]]["name"] for i,x in zip(j,w) if x>0)
            assert total==manifest["objects"][name]
            if not skinned:
                assert not any(k in n for k in ("matrix","rotation","scale","translation","skin"))
                endpoints={self.nodes[i]["name"]:self.nodes[i]["translation"] for i in n["children"]}
                assert set(endpoints)=={"trail_base","trail_tip"} and endpoints==manifest["trails"][name]
                assert math.dist(*endpoints.values())>.25
        print(manifest["path"],len(self.objects),"objects",len(images),"maps",manifest["triangles"],"triangles",bad,"non-unit normals")
        assert bad==0
        if skinned:
            assert {"tabard_01","tabard_02","tabard_03","pauldron_r","pauldron_l"}<=used
            print("Weighted bones",len(used))

meta=load(equipment/"manifest.d/armor.json")["assets"]
a,b=meta["warriorArmor"],meta["weapons"]
rig=Asset(out/"warrior_rig.glb")
armor=Asset(equipment/a["path"])
weapons=Asset(equipment/b["path"])
skin=armor.doc["skins"][0]
ref=rig.doc["skins"][0]
assert len(skin["joints"])==74 and skin["joints"]==ref["joints"]
assert armor.nodes[:74]==rig.nodes[:74]
assert armor.read(skin["inverseBindMatrices"])==rig.read(ref["inverseBindMatrices"])
print("Exact joint transforms, hierarchy and inverse binds",len(skin["joints"]))
body=load(out/"manifest.d/body.json")["assets"]["warriorBody"]
assert a["bodySha256"]==sha(out/body["path"])
owner=load(root/(sys.argv[1] if len(sys.argv)>1 else "profile/profile.json"))["gear"]["trainer"]
hidden=set()
for entry in owner:
    slot=entry["slot"]
    if slot in a["slots"]:
        part=a["slots"][slot]
        assert part["mesh"] in armor.objects
        hidden.update(part["hides"])
    else:
        part=b["slots"][slot]
        assert part["model"]==b["models"][str(entry["id"])]
    assert part["id"]==entry["id"] and part["name"]==entry["name"]
assert set(a["slots"])|set(b["slots"])=={e["slot"] for e in owner}
assert all(b["models"][str(r["id"])] in weapons.objects for r in load(root.parent/"data/items.json") if r["slot"] in ("weapon","ranged"))
assert {k:v["model"] for k,v in b["slots"].items()}==dict(mainHand="mace",offHand="axe",ranged="ranged")
assert {"sword","shield","dagger","mace_2h"}<=set(weapons.objects)
print("Gear slots",len(owner),"catalog ids",len(b["models"]))
for obj,entry in [(armor,a),(weapons,b)]:
    if runtime:assert sha(equipment/entry["path"])==runtime["files"][entry["path"]]["sha256"]
    assert (equipment/entry["path"]).stat().st_size==entry["bytes"]
    print(entry["path"],sha(equipment/entry["path"]))
    obj.verify(entry,obj is armor)
remaining=body["triangles"]-sum(body["objects"][k] for t in hidden for k in body["regions"][t])
active=sum(b["objects"][v["model"]] for v in b["slots"].values())
print("Visible triangles",remaining,"body",a["triangles"],"armor",active,"weapons",remaining+a["triangles"]+active,"equipped")
assert remaining+a["triangles"]+active<=150000


source=Asset(out/body["path"])
def points(asset,name):
    mesh=asset.doc["meshes"][asset.objects[name]["mesh"]]
    return set(t for p in mesh["primitives"] for t in zip(*[iter(asset.read(p["attributes"]["POSITION"]))]*3))
regions={r:points(source,names[0]) for r,names in body["regions"].items()}
for slot,piece in a["slots"].items():
    if not piece["hides"]:continue
    base=points(armor,piece["mesh"])
    original=set().union(*(regions[r] for r in piece["hides"]))
    other=set().union(*(p for r,p in regions.items() if r not in piece["hides"]))
    seam=original&other
    error=max(min(math.dist(v,p) for p in base) for v in seam)
    print(slot,"boundary vertices",len(seam),"maximum rest error in metres",error)
    assert error<.000002
assert next(m for m in armor.doc["materials"] if m["name"]=="Foundry_leather")["doubleSided"]

def influences(asset,names):
    joints=[asset.nodes[i]["name"] for i in asset.doc["skins"][0]["joints"]]
    vertices={}
    for name in names:
        mesh=asset.doc["meshes"][asset.objects[name]["mesh"]]
        for prim in mesh["primitives"]:
            attr=prim["attributes"]
            def groups(key,n):
                return zip(*[iter(asset.read(attr[key]))]*n)
            for pos,indices,amounts in zip(groups("POSITION",3),groups("JOINTS_0",4),groups("WEIGHTS_0",4)):
                vertices[pos]={joints[i]:w for i,w in zip(indices,amounts) if w>0}
    return vertices
for slot,piece in a["slots"].items():
    if not piece["hides"]:continue
    worn=influences(armor,[piece["mesh"]])
    base=influences(source,[body["regions"][r][0] for r in piece["hides"]])
    boundary=set(base)&set().union(*(p for r,p in regions.items() if r not in piece["hides"]))
    def delta(v):
        before=base[v]
        after=worn[min(worn,key=lambda p:math.dist(v,p))]
        return sum(abs(before.get(k,0)-after.get(k,0)) for k in before.keys()|after.keys())
    errors=[delta(v) for v in boundary]
    print(slot,"boundary weight L1 max",max(errors),"over 0.0001",sum(x>.0001 for x in errors))
    assert max(errors)<.0001
