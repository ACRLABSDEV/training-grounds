from pathlib import Path
import subprocess
import numpy as np
import bpy
import math
import os

os.environ["MAGICK_THREAD_LIMIT"]="2"
here = Path(__file__).resolve().parent
maps = here / "maps"
families = ("steel", "brass", "leather", "cloth", "wood")
size = 4096

def map_file(name):
    folder=here/"r4/pelt" if name.startswith("cloth_") else here/"r4/satin" if name=="brass_orm" else maps
    return folder/(name+".jpg")

def save(name, channels):
    rgb = np.empty((size, size, 3), np.uint8)
    for j, c in enumerate(channels):
        rgb[:,:,j] = np.clip(c, 0, 255)
    subprocess.run(["magick", "-size", f"{size}x{size}", "-depth", "8", "rgb:-", "-sampling-factor","4:4:4", "-quality","91", "-strip", str(maps / (name+".jpg"))],input=rgb.tobytes(),check=True)

def bake(family):
    if all((maps / (family+t+".jpg")).exists() for t in ["_base","_normal","_orm"]):
        return
    maps.mkdir(exist_ok=True)
    print("Baking",family,flush=True)
    rng = np.random.default_rng(12893+families.index(family))
    x = np.arange(size, dtype="f")[None,:]/size
    y = x.T
    def noise(w,h=None):
        h = h or w
        a = rng.normal(size=(h,w)).astype("f")
        for count in (w,h):
            t = (np.arange(size,dtype='f')*count/size)
            idx = t.astype(int)
            u = t-idx.astype('f')
            u = u*u*(3-2*u)
            a = (a[:,idx]*(1-u) + a[:,(idx+1)%count]*u).T
        return a
    cloud = noise(5)*0.63 + noise(14)*.43 + noise(38)*.29 + noise(102)*.22
    grain = noise(285)*.57 + noise(682)*.41 + noise(1554)*.34
    fine = rng.standard_normal((size,size),dtype=np.float32)
    tau = math.tau
    if family in ("steel","brass"):
        brass = family == "brass"
        pits = np.maximum(0, -grain - cloud*.45 - 1.15)
        hairline = noise(34,1536)
        scars = np.zeros_like(cloud)
        for i in range(2300 if not brass else 1100):
            a, b = rng.integers(size,size=2)
            length = rng.integers(14,246)
            angle = rng.uniform(-1.3,1.1)
            r = np.arange(length*2)*.5
            for k in range(-2,3):
                scars[(a+(r*math.sin(angle)+k*math.cos(angle)).astype(int))%size,(b+(r*math.cos(angle)-k*math.sin(angle)).astype(int))%size] = np.sin(r*math.pi/length)*(1-.39*abs(k))
        patina = np.maximum(0,-cloud-.72+grain*.22)
        relief = cloud*1.45 + noise(118)*.31 + grain*.094 + hairline*.05 + fine*.009 - scars*.33 - pits*.4
        gray = 228 + cloud*11 + grain*6 + hairline*4 + scars*33 - pits*48 - patina*23 + fine*1.9
        base = (gray-patina*32,gray-patina*8,gray) if brass else (gray,gray+2,gray+4)
        rough = (74 if brass else 84) + grain*11 + cloud*10 + patina*45 - scars*31 + hairline*5
        metal = (245 if brass else 231) - pits*55 - patina*39
    elif family=="leather":
        wrinkles = np.exp(-5*np.abs(noise(86,155)+grain*.23+cloud*.32))
        pores = np.maximum(-grain-.83,0)
        relief = cloud*2 + grain*.32 - wrinkles*.62 - pores*.25 + fine*.018
        gray = 224 + 18*cloud + grain*12 - wrinkles*35 - pores*28 + fine*3
        base = (gray+6,gray,gray-5)
        rough = 148 + cloud*12 + grain*13 + wrinkles*21
        metal = 0
    elif family=="cloth":
        u = tau*(x*348 + cloud*.18 + .045*grain)
        v = tau*(y*342 + noise(26)*.19 + .032*grain)
        thread = np.cos(u)*.47 + np.sin(v)*.46 + .65*np.sin((u+v)*.5)*np.sin((u-v)*.5+1.45)
        relief = cloud + grain*.12 + thread*.32 + fine*.025
        gray = 220 + cloud*12 + thread*21 + fine*9 + grain*7
        base = (gray,gray,gray)
        rough = 197 - thread*13 + grain*8
        metal = 0
    else:
        stria = noise(427,14)*.6 + noise(881,45)*.46
        ring = np.sin(tau*(x*34 + noise(29,6)*.42 + noise(96,12)*.16 + cloud*.14))
        pores = np.maximum(0,-stria-.79)
        relief = ring*.36 + cloud + .2*stria + grain*.1 - pores*.48 + fine*.01
        gray = 207 + 16*ring + 16*cloud + 12*stria - 32*pores + grain*6
        base = (gray+9,gray,gray-8)
        rough = 118 + stria*18 + pores*41
        metal = 0
    save(family+"_base",base)
    dx = (np.roll(relief,1,axis=1)-np.roll(relief,-1,axis=1))*.5
    dy = (np.roll(relief,-1,axis=0)-np.roll(relief,1,axis=0))*.5
    scale = 127/np.sqrt(1+dx*dx+dy*dy)
    save(family+"_normal",(128+dx*scale,128+dy*scale,128+scale))
    occ = np.zeros_like(relief)
    for d in (2,7,21,56):
        for axis in (0,1):
            occ += np.maximum(0,(np.roll(relief,d,axis)+np.roll(relief,-d,axis)-2*relief))/(d**.6)
    save(family+"_orm",(255-33*occ,rough,metal))

def satin():
    target=map_file("brass_orm")
    if target.exists():return
    target.parent.mkdir(parents=True,exist_ok=True)
    pixels=subprocess.check_output(["magick",str(maps/"brass_orm.jpg"),"-depth","8","rgb:-"])
    rgb=np.frombuffer(pixels,np.uint8).reshape(size,size,3).copy()
    rgb[:,:,1]=np.clip(89+rgb[:,:,1].astype(np.float32)*.74,109,241)
    rgb[:,:,2]=np.clip(rgb[:,:,2].astype(np.float32)*.89,0,255)
    subprocess.run(["magick","-size","4096x4096","-depth","8","rgb:-","-sampling-factor","4:4:4","-quality","91","-strip",str(target)],input=rgb.tobytes(),check=True)

def materials(quick):
    result = {}
    for family in families:
        mat = bpy.data.materials.new("Foundry_"+family)
        if not mat.node_tree: mat.use_nodes=True
        result[family] = mat
        tree = mat.node_tree
        bsdf = tree.nodes.get("Principled BSDF")
        color = tree.nodes.new("ShaderNodeVertexColor")
        color.layer_name="Dye"
        link = tree.links.new
        if quick:
            bsdf.inputs["Metallic"].default_value = .91 if family in ("steel","brass") else 0
            bsdf.inputs["Roughness"].default_value = .32 if family in ("steel","brass") else .63
            link(color.outputs[0],bsdf.inputs["Base Color"])
            continue
        bake(family)
        if family=="brass":satin()
        if family=="cloth":
            from r4.pelt.bake import bake as fur_bake
            fur_bake()
        def tex(kind):
            image = tree.nodes.new("ShaderNodeTexImage")
            image.image = bpy.data.images.load(str(map_file(family+"_"+kind)))
            if kind != "base": image.image.colorspace_settings.name="Non-Color"
            return image.outputs[0]
        mult = tree.nodes.new("ShaderNodeMixRGB")
        mult.blend_type = "MULTIPLY"
        mult.inputs[0].default_value=1
        link(color.outputs[0],mult.inputs[1])
        link(tex("base"),mult.inputs[2])
        link(mult.outputs[0],bsdf.inputs["Base Color"])
        norm = tree.nodes.new("ShaderNodeNormalMap")
        link(tex("normal"),norm.inputs[1])
        link(norm.outputs[0],bsdf.inputs["Normal"])
        split=tree.nodes.new("ShaderNodeSeparateColor")
        link(tex("orm"),split.inputs[0])
        link(split.outputs[1],bsdf.inputs["Roughness"])
        link(split.outputs[2],bsdf.inputs["Metallic"])
    return result

def contact_shade(objects):
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    vertices=[]
    faces=[]
    for obj in objects:
        mesh=obj.data
        mesh.calc_loop_triangles()
        offset=len(vertices)
        vertices.extend(v.co.copy() for v in mesh.vertices)
        faces.extend(tuple(offset+j for j in f.vertices) for f in mesh.loop_triangles)
    tree=BVHTree.FromPolygons(vertices,faces,all_triangles=True)
    directions=[]
    for i in range(42):
        y=(i+.5)/21-1
        radius=math.sqrt(1-y*y)
        a=i*2.39996322973
        directions.append(Vector((radius*math.cos(a),radius*math.sin(a),y)))
    for obj in objects:
        mesh=obj.data
        shade=np.empty((len(mesh.vertices),3),np.float32)
        for v in mesh.vertices:
            n=v.normal
            p=v.co+n*.002
            weight=0
            occlusion=0
            for ray in directions:
                facing=n.dot(ray)
                if facing<.035:continue
                weight+=facing
                hit=tree.ray_cast(p,ray,.208)[3]
                if hit is not None:occlusion+=facing*(1-hit/.208)**1.34
            dark=min(1,occlusion/max(.001,weight))
            light=max(.22,1-1.17*dark)**1.18
            shade[v.index]=(light**1.07,light,light**.9)
        loops=np.empty(len(mesh.loops),np.int32)
        mesh.loops.foreach_get("vertex_index",loops)
        dye=mesh.color_attributes["Dye"].data
        tint=np.empty((len(dye),4),np.float32)
        dye.foreach_get("color",tint.ravel())
        tint[:,:3]*=shade[loops]
        dye.foreach_set("color",tint.ravel())

if __name__=="__main__":
    for family in families: bake(family)
