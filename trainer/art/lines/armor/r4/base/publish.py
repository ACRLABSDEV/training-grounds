import numpy as np
import json,struct,hashlib
from pathlib import Path
import harness
from finish import maps

def read(path):
    raw=path.read_bytes()
    n=struct.unpack_from("<I",raw,12)[0]
    return json.loads(raw[20:20+n]),raw[28+n:]

def field(data,prop,n,dtype=np.float32):
    v=np.empty(len(data)*n,dtype)
    data.foreach_get(prop,v)
    return v.reshape(-1,n)

def coords(a):
    return a[:,(0,2,1)]*np.array([1,1,-1],dtype="f")

def write(path,out,objects,skinned,models):
    binary=bytearray()
    doc=dict(asset=dict(version="2.0",generator="Trainer · Foundry"),scene=0,scenes=[dict(nodes=[])],nodes=[],meshes=[],bufferViews=[],accessors=[],images=[],textures=[],materials=[])
    roots=doc["scenes"][0]["nodes"]
    def view(chunk,target=0):
        data=dict(buffer=0,byteOffset=len(binary),byteLength=len(chunk))
        if target:data["target"]=target
        doc["bufferViews"].append(data)
        binary.extend(chunk)
        binary.extend(bytes(-len(binary)%4))
        return len(doc["bufferViews"])-1
    def array(a,mode,bounds=False,normalize=False,target=34962):
        meta=dict(bufferView=view(a.tobytes(),target),type=mode,count=len(a),componentType={"f":5126,"I":5125,"H":5123,"B":5121}[a.dtype.char])
        if bounds:meta.update(min=a.min(axis=0).tolist(),max=a.max(axis=0).tolist())
        if normalize:meta["normalized"]=True
        doc["accessors"].append(meta)
        return len(doc["accessors"])-1
    if skinned:
        skeleton,raw=read(out/"warrior_rig.glb")
        skin=skeleton["skins"][0]
        joints=skin["joints"]
        assert set(joints)==set(range(74))
        doc["nodes"]=skeleton["nodes"][:74]
        keys={doc["nodes"][i]["name"]:j for j,i in enumerate(joints)}
        src=skeleton["accessors"][skin["inverseBindMatrices"]]
        idx=skeleton["bufferViews"][src["bufferView"]].get("byteOffset",0)+src.get("byteOffset",0)
        skin["inverseBindMatrices"]=array(np.frombuffer(raw,"f",74*16,idx).reshape(74,16),"MAT4",target=0)
        skin["skeleton"]=joints[0]
        roots.append(joints[0])
        doc["skins"]=[skin]
    materials={}
    def material(label):
        if label in materials:return materials[label]
        def texture(kind):
            name=label.split("_")[-1]+"_"+kind
            buf=view((maps/(name+".jpg")).read_bytes())
            doc["textures"].append(dict(source=len(doc["images"]),name=name))
            doc["images"].append(dict(name=name,bufferView=buf,mimeType="image/jpeg"))
            return dict(index=len(doc["textures"])-1)
        base,normal,orm=texture("base"),texture("normal"),texture("orm")
        material=dict(name=label,doubleSided=label.endswith("_leather"),pbrMetallicRoughness=dict(baseColorTexture=base,metallicRoughnessTexture=orm),normalTexture=normal,occlusionTexture=orm)
        materials[label]=len(doc["materials"])
        doc["materials"].append(material)
        return materials[label]
    counts={}
    for name,obj in objects.items():
        mesh=obj.data
        mesh.calc_loop_triangles()
        tris=mesh.loop_triangles
        tri=field(tris,"loops",3,np.int32)
        mi=field(tris,"material_index",1,np.int32).ravel()
        vertex=field(mesh.loops,"vertex_index",1,np.int32).ravel()
        coords3=coords(field(mesh.vertices,"co",3))
        normals=coords(field(mesh.corner_normals,"vector",3))
        uv=field(mesh.uv_layers.active.data,"uv",2)
        uv[:,1]=1-uv[:,1]
        colors=field(mesh.color_attributes["Dye"].data,"color",4)
        points=coords3[vertex[tri]]
        cross=np.cross(points[:,1]-points[:,0],points[:,2]-points[:,0])
        area=np.linalg.norm(cross,axis=1)
        valid=area>1e-12
        tri,mi=tri[valid],mi[valid]
        normals[tri]=np.where((np.linalg.norm(normals[tri],axis=2)<.01)[:,:,None],(cross[valid]/area[valid,None])[:,None,:],normals[tri])
        normals/=np.maximum(1e-8,np.linalg.norm(normals,axis=1,keepdims=True))
        if skinned:
            weights=np.zeros((len(coords3),4),"f")
            bones=np.zeros((len(coords3),4),np.uint8)
            names=[keys[group.name] for group in obj.vertex_groups]
            for v in mesh.vertices:
                for j,g in enumerate(v.groups):
                    weights[v.index,j]=g.weight
                    bones[v.index,j]=names[g.group]
            assert abs(weights.sum(axis=1)-1).max()<1e-5
        primitives=[]
        for i,slot in enumerate(mesh.materials):
            sub=tri[mi==i].ravel()
            if not len(sub):continue
            vector=np.column_stack((vertex[sub],normals[sub],uv[sub],colors[sub])).astype("f")
            assert np.isfinite(vector).all()
            _,idx,ordinals=np.unique(vector.view("V40").ravel(),return_index=True,return_inverse=True)
            corners=sub[idx]
            v=vertex[corners]
            attrs=dict(POSITION=array(coords3[v],"VEC3",True),NORMAL=array(normals[corners],"VEC3"),TEXCOORD_0=array(uv[corners],"VEC2"),COLOR_0=array(np.rint(colors[corners]*65535).astype("H"),"VEC4",normalize=True))
            if skinned:attrs.update(JOINTS_0=array(bones[v],"VEC4"),WEIGHTS_0=array(weights[v],"VEC4"))
            indices=array(ordinals.astype("I" if len(v)>65535 else "H").ravel(),"SCALAR",target=34963)
            primitives.append(dict(attributes=attrs,indices=indices,material=material(slot.name)))
        node=dict(name=obj.name,mesh=len(doc["meshes"]))
        doc["meshes"].append(dict(name=obj.name,primitives=primitives))
        counts[obj.name]=len(tri)
        if skinned:node["skin"]=0
        else:
            node["children"]=[]
            for k,p in zip(["trail_base","trail_tip"],models[name].line):
                node["children"].append(len(doc["nodes"]))
                doc["nodes"].append(dict(name=k,translation=list(p),extras=dict(role=k,model=name)))
        roots.append(len(doc["nodes"]))
        doc["nodes"].append(node)
    doc["buffers"]=[dict(byteLength=len(binary))]
    header=json.dumps(doc,separators=(",",":")).encode()
    header+=b" "*(-len(header)%4)
    with path.open("wb") as f:
        f.write(struct.pack("<4sIII4s",b"glTF",2,28+len(binary)+len(header),len(header),b"JSON"))
        f.write(header)
        f.write(struct.pack("<I4s",len(binary),b"BIN\0"))
        f.write(binary)
    return dict(path=path.name,bytes=path.stat().st_size,objects=counts,triangles=sum(counts.values()),textures={x["name"]:[4096,4096] for x in doc["images"]},packing=dict(orm=["ambientOcclusion","roughness","metalness"],base="sRGB multiplied by linear COLOR_0",normal="tangent +Y"))

def assets(here,out,spec,rig,parts,props,models,bodypath,regions):
    root=here.parents[2]
    entries=json.loads((root/"profile/profile.json").read_bytes())["gear"]["trainer"]
    catalog={r["id"]:r for r in json.loads((root.parent/"data/items.json").read_bytes())}
    profile={e["slot"]:e for e in entries}
    armor=write(here/"warrior_armor.glb",out,parts,True,models)
    weapons=write(here/"weapons.glb",out,props,False,models)
    def record(slot):
        r=catalog[profile[slot]["id"]]
        return dict(id=r["id"],name=r["name"],quality={3:"rare",4:"epic"}[r["quality"]],itemType=r.get("armorType",r.get("rangedType",r.get("weapon",{}).get("type",r["slot"]))),**({"speed":r["weapon"]["speed"],"hand":r["weapon"]["hand"]} if "weapon" in r else {}))
    armor.update(slots={slot:dict(mesh=obj.name,hides=harness.hides.get(slot,[]) if regions else [],**record(slot)) for slot,obj in parts.items()},fit=bodypath.name,bodySha256=hashlib.sha256(bodypath.read_bytes()).hexdigest(),bones=[b["name"] for b in spec["bones"]])
    table=dict(axe="axe",mace="mace",sword="sword",dagger="dagger",shield="shield",crossbow="ranged",axe_2h="axe_2h",sword_2h="sword_2h",mace_2h="mace_2h",fist="dagger",staff="mace_2h",polearm="axe_2h",bow="ranged",gun="ranged",thrown="ranged")
    ids={}
    for item in catalog.values():
        if item["slot"]=="weapon":
            w=item["weapon"]
            t=w["type"]
            if w["hand"]=="two" and t+"_2h" in table:t+="_2h"
        elif item["slot"]=="ranged":t=item["rangedType"]
        else:continue
        ids[str(item["id"])]=table[t]
    assert all(t in models for t in ids.values())
    mounts={slot:dict(socket=socket,model=ids[str(profile[slot]["id"])],hides=[],**record(slot)) for slot,socket in (("mainHand","hand_r"),("offHand","hand_l"),("ranged","back"))}
    assert set(profile)==set(parts)|set(mounts)
    weapons.update(models=ids,types=table,twoHandSuffix="_2h",slots=mounts,forward="+Z",up="+Y",trails={k:dict(trail_base=v.line[0],trail_tip=v.line[1]) for k,v in models.items()})
    fragment=out/"manifest.d/armor.json"
    temp=here/"armor.json.tmp"
    temp.write_text(json.dumps(dict(assets=dict(warriorArmor=armor,weapons=weapons)),indent=2)+"\n")
    for item in (weapons,armor):
        path=here/item["path"]
        path.replace(out/path.name)
    temp.replace(fragment)
    print("Published",armor["bytes"],weapons["bytes"],flush=True)
