from pathlib import Path
import ctypes as ct
import hashlib
import io
import json
import os
from math import sin, cos, tan, radians
import struct
import sys

import numpy as np
from PIL import Image


trainer = Path(__file__).resolve().parents[3]
proof = trainer/"gauntlet/rounds/r5/locomotion"
lib = ct.CDLL(str(proof/"coverage.dylib"))
lib.skin.argtypes = [ct.c_int]+[ct.c_void_p]*6
lib.raster.argtypes = [ct.c_int]*7+[ct.c_void_p]*7
lib.skin.restype = lib.raster.restype = None
staged = trainer/"art/next"
types = {5120:"i1",5121:"u1",5122:"<i2",5123:"<u2",5125:"<u4",5126:"<f4"}
width = {"SCALAR":1,"VEC2":2,"VEC3":3,"VEC4":4,"MAT4":16}
f32 = np.float32
fmat = lambda a: np.ascontiguousarray(a,dtype=f32)
gear = {"mace":"hand_r","axe":"hand_l","ranged":"back"}
frame = json.loads((staged/"skeleton.json").read_text())
sockets = frame["sockets"]
regions = json.loads((staged/"manifest.d/body.json").read_text())["assets"]["warriorBody"]["regions"]
slots = json.loads((staged/"manifest.d/armor.json").read_text())["assets"]["warriorArmor"]["slots"]
hidden = {name for slot in slots.values() for label in slot["hides"] for name in regions[label]}
opaque = np.full((1,1,4),255,dtype=np.uint8)
ids = {name:i+1 for i,name in enumerate(["mace","axe","ranged","armor_feet","armor_head","armor_back","armor_legs","armor_shoulder"])}


def local(t,q):
    x,y,z,w = q
    m = np.eye(4,dtype=f32)
    m[:3,:3] = [
        [1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],
        [2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],
        [2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]]
    m[:3,3] = t
    return m


class File:
    def __init__(self,name):
        folder = staged
        if name=="warrior_locomotion.glb" and os.environ.get("LOCOMOTION_REVIEW"):
            folder = proof/os.environ["LOCOMOTION_REVIEW"]/"next"
        data = (folder/name).read_bytes()
        self.path = name
        self.sha256 = hashlib.sha256(data).hexdigest()
        assert struct.unpack_from("<4sII",data,0)==(b"glTF",2,len(data))
        size = struct.unpack_from("<I",data,12)[0]
        self.doc = json.loads(data[20:20+size])
        self.data = memoryview(data)[28+size:]
        self.nodes = self.doc["nodes"]
        self.textures = {}

    def read(self,i):
        a = self.doc["accessors"][i]
        view = self.doc["bufferViews"][a["bufferView"]]
        dtype = np.dtype(types[a["componentType"]])
        size = width[a["type"]]
        array = np.ndarray((a["count"],size),dtype,self.data,
                           view.get("byteOffset",0)+a.get("byteOffset",0),
                           strides=(view.get("byteStride",size*dtype.itemsize),dtype.itemsize))
        return fmat(array)/np.iinfo(dtype).max if a.get("normalized") else array

    def texture(self,i):
        if i not in self.textures:
            image = self.doc["images"][self.doc["textures"][i]["source"]]
            view = self.doc["bufferViews"][image["bufferView"]]
            start = view.get("byteOffset",0)
            png = Image.open(io.BytesIO(self.data[start:start+view["byteLength"]]))
            png.thumbnail((1024,1024),Image.Resampling.BILINEAR)
            self.textures[i]=np.ascontiguousarray(png.convert("RGBA"))
        return self.textures[i]

    def world(self,pose):
        result = {}
        def visit(idx,parent):
            node = self.nodes[idx]
            name = node["name"]
            q = pose.get((name,"rotation"),node.get("rotation",(0,0,0,1)))
            p = pose.get((name,"translation"),node.get("translation",(0,0,0)))
            result[name]=m=parent @ local(p,q)
            for child in node.get("children",[]):
                visit(child,m)
        visit(self.doc["scenes"][0]["nodes"][0],np.eye(4,dtype=f32))
        return result

    def poses(self):
        for a in self.doc["animations"]:
            keys = {}
            for c in a["channels"]:
                sample = a["samplers"][c["sampler"]]
                values = self.read(sample["output"])
                if sample["interpolation"]=="CUBICSPLINE":
                    values = values[1::3]
                target = c["target"]
                keys[self.nodes[target["node"]]["name"],target["path"]] = values
            yield a["name"],a["extras"],keys,len(values)-1

    def load(self):
        if self.doc.get("skins"):
            skin = self.doc["skins"][0]
            self.bones = [self.nodes[i]["name"] for i in skin["joints"]]
            self.inv = self.read(skin["inverseBindMatrices"]).reshape(-1,4,4).transpose(0,2,1)
        else:
            self.bones = []
        self.pieces = []
        for n in self.nodes:
            name=n.get("name")
            if "mesh" not in n or name in hidden or (not self.bones and name not in gear):
                continue
            for part in self.doc["meshes"][n["mesh"]]["primitives"]:
                a=part["attributes"]
                points = fmat(self.read(a["POSITION"]))
                normals = fmat(self.read(a["NORMAL"]))
                tint = self.read(a["COLOR_0"])[:,:3] if "COLOR_0" in a else np.ones_like(points)
                mat = self.doc["materials"][part["material"]]["pbrMetallicRoughness"]
                colors = fmat((tint*np.asarray(mat.get("baseColorFactor",[1]*4)[:3]))**.45)
                uv = fmat(self.read(a["TEXCOORD_0"])) if "TEXCOORD_0" in a else fmat(points[:,:2])
                tex = self.texture(mat["baseColorTexture"]["index"]) if "baseColorTexture" in mat else opaque
                indices = np.ascontiguousarray(self.read(part["indices"]),dtype=np.int32)
                assert points.shape==normals.shape==colors.shape==(len(points),3)
                assert uv.shape==(len(points),2)
                assert indices.size%3==0 and indices.min()>=0 and indices.max()<len(points)
                joints = np.zeros((len(points),4),dtype=np.int32)
                weights = np.zeros((len(points),4),dtype=f32)
                if self.bones:
                    joints[:]=self.read(a["JOINTS_0"])
                    weights[:]=self.read(a["WEIGHTS_0"])
                    assert joints.min()>=0 and joints.max()<len(self.inv)
                else:
                    weights[:,0]=1.
                self.pieces.append((name,points,normals,joints,weights,uv,colors,indices,tex))
        return self

    def pose(self,world,rest):
        if self.bones:
            skin=fmat(np.asarray([world[k] for k in self.bones]) @ self.inv)
        for name,p,n,j,w,uv,colors,indices,tex in self.pieces:
            if not self.bones:
                socket = sockets[gear[name]]
                up,forward = np.asarray(socket["up"]),np.asarray(socket["forward"])
                mount = np.eye(4)
                mount[:3,:3] = np.stack((np.cross(up,forward),up,forward),axis=1)
                mount[:3,3] = socket["position"]
                bone = socket["bone"]
                skin=fmat(world[bone] @ rest[bone] @ mount)
            dst=np.zeros((len(p),6),dtype=f32)
            lib.skin(len(p),*(v.ctypes.data for v in [p,n,j,w,skin,dst]))
            yield name,dst,uv,colors,indices,tex


def camera(view):
    if view=="play":
        w,h,yaw,pitch,dist,focus,r = 188,160,.415,.3855,12.65*frame["height"],.664*frame["height"],3
    else:
        w,h,yaw,pitch,dist,focus,r = 308,244,1.570796,.072,17,1.531,2
    pos=np.array([-sin(yaw)*cos(pitch),sin(pitch),-cos(yaw)*cos(pitch)])
    right=np.array([-cos(yaw),0,sin(yaw)])
    up=np.cross(pos,right)
    lens=.5*1117*r/tan(radians(27))
    return w,h,r,fmat(np.r_[dist*pos+[0,focus,0],-pos,right,up,lens])


def render(parts,view,path):
    w,h,r,cam = camera(view)
    pixels=np.zeros((r*h,r*w,5),dtype=f32)
    pixels[:,:,:3] = (np.linspace(.86,1.2,r*h)[:,None,None]*np.array([153.,122.,95.]))
    pixels[:,:,3]=100.
    for name,dst,uv,colors,indices,tex in parts:
        lib.raster(r*w,r*h,len(dst),len(indices),tex.shape[1],tex.shape[0],ids.get(name,10),
                   *(v.ctypes.data for v in [cam,dst,uv,colors,indices,tex,pixels]))
    picture=Image.fromarray(pixels[:,:,:3].clip(0,255).astype(np.uint8))
    picture.resize((w,h),Image.Resampling.LANCZOS).save(path)
    counts={key:int(np.sum(pixels[:,:,4]==index))/(r*r) for key,index in ids.items()}
    y,x=np.nonzero(pixels[:,:,4]>3)
    counts["height"]=float(np.ptp(y)/r)
    counts["width"]=float(np.ptp(x)/r)
    counts["ratio"]=float(np.ptp(y)/np.ptp(x))
    return counts


def main():
    dest = proof/sys.argv[1]
    dest.mkdir(parents=True,exist_ok=True)
    actors = [File(name+".glb").load() for name in ["warrior_body","warrior_armor","weapons"]]
    motion = File("warrior_locomotion.glb")
    rest = {k:np.linalg.inv(v) for k,v in motion.world({}).items()}
    rows={}
    n=9
    for name,meta,keys,end in motion.poses():
        if len(sys.argv)>2 and name not in sys.argv[2:]:
            continue
        rows[name]=[]
        for i in range(n):
            index=round(end*i/(n if meta["loop"] else n-1))
            matrix = motion.world({key:seq[index] for key,seq in keys.items()})
            parts=[part for actor in actors for part in actor.pose(matrix,rest)]
            feet=min(float(vertices[:,1].min()) for key,vertices,*_ in parts if key=="armor_feet")
            values=dict(index=index,sole=feet)
            for view in ["play","side"]:
                values[view]=render(parts,view,dest/f"{view}-{name}-{i}.png")
            rows[name].append(values)
        print(name,"min sole",round(1000*min(r["sole"] for r in rows[name]),1),
              "H/W",round(min(r["play"]["ratio"] for r in rows[name]),3),"min visible",*[min(round(r["play"][k]) for r in rows[name]) for k in ["mace","axe","armor_feet"]],flush=True)
    (dest/"coverage.json").write_text(json.dumps(rows,indent=1))
    hashes={a.path:a.sha256 for a in [*actors,motion]}
    (dest/"index.json").write_text(json.dumps({"count":n,"clips":list(rows),"sha256":hashes},indent=1))


if __name__=="__main__":
    main()
