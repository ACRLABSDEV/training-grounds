from pathlib import Path
import sys
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from find import *
def normalize(v):
    return v/np.linalg.norm(v,axis=-1,keepdims=True)
def camera(view):
    yaw,pitch=view["yaw"],view["pitch"]
    forward=np.array([-np.sin(yaw)*np.cos(pitch),-np.sin(pitch),-np.cos(yaw)*np.cos(pitch)])
    origin=view["lookAt"]-view["distance"]*forward
    right=normalize(np.cross(forward,[0,1,0]))
    return origin,forward,right,np.cross(right,forward),np.tan(np.deg2rad(view["fov"]*.5))
def orientation(d):
    return dict(yaw=float(np.arctan2(d[0],d[2])),pitch=float(np.arcsin(d[1])))
def visible(tree,ids,tag,origin,point):
    p,n,idx,d=tree.ray_cast(origin,point-origin)
    return idx is not None and ids[idx]==tag and abs(np.linalg.norm(point-origin)-d)<.002
def both():
    rows=[]
    for (clip,t),world in worlds.items():
        if clip in ("potion","dynamite"):continue
        tree,ids,xyz,tris=pose(world)
        pieces=[]
        for name in jewels:
            m,gem,c,p,n=ring_data(name)
            pieces.append((p,n,list(meshes).index(name)+1,m.xyz[m.faces[gem]].mean(axis=1)))
        mid=(pieces[0][0]+pieces[1][0])/2
        for i in range(300):
            y=1-2*(i+.5)/300
            a=(3-math.sqrt(5))*math.pi*i
            d=np.array([np.sin(a)*np.sqrt(1-y*y),y,np.cos(a)*np.sqrt(1-y*y)])
            for radius in (1.22,1.7,2.4):
                origin=mid+radius*d
                if origin[1]<.2 or origin[2]<1.04:continue
                one,two=[normalize(p-origin) for p,n,tag,g in pieces]
                forward=normalize(one+two)
                right=normalize(np.cross(forward,[0,1,0]))
                up=np.cross(right,forward)
                sizes=[]
                hs=[]
                for p,n,tag,verts in pieces:
                    v=p-origin
                    dot=-normalize(v)@n
                    if dot<.43:break
                    depth=v@forward
                    if depth<.45:break
                    hs.append(max((abs(v@right)+.18)/(1728/1117),abs(v@up)+.16)/depth)
                    hit=sum(visible(tree,ids,tag,origin,x) for x in verts[::5])
                    if hit<6:break
                    sizes.append(hit*dot/depth**2)
                if len(sizes)!=2:continue
                fov=math.degrees(2*math.atan(max(hs)))
                if fov>60:continue
                view=dict(distance=radius,height=0,lookAt=(origin+forward*radius).tolist(),fov=fov,**orientation(-forward))
                rows.append((min(sizes)/max(hs)**2,dict(key="rings",clip=clip,t=t,view=view)))
    return max(rows,key=lambda x:x[0])[1] if rows else None
def project(entry):
    name=entry["key"]
    world=worlds[(entry["clip"],entry["t"])]
    tree,ids,xyz,tris=pose(world)
    origin,f,r,u,tan=camera(entry["view"])
    width,height=576,372
    y,x=np.mgrid[:height,:width]
    dirs=normalize(f+2*tan/height*((x-width*.5+.5)[:,:,None]*r+(height*.5-y-.5)[:,:,None]*u))
    shades=np.full(len(tris),1,np.uint8)
    start=0
    for key,mesh in meshes.items():
        stop=start+len(mesh.faces)
        if key=="armor_hands":shades[start:stop]=2
        if key in ["axe","mace"]:shades[start:stop]=3
        if key in jewels:
            _,gem,*_=ring_data(key)
            shades[start:stop]=4 if key==jewels[0] else 6
            shades[start:stop][gem]+=1
        start=stop
    def cast(d):
        xyz,n,idx,z=tree.ray_cast(origin,d)
        if idx is None or (z*(d@f))<.08:return 0
        return shades[idx]
    labels=np.fromiter((cast(d) for d in dirs.reshape(-1,3)),dtype='u1').reshape(height,width)
    palette=np.asarray([[20,24,25],[49,53,54],[149,149,145],[122,95,68],[252,244,233],[26,213,241],[249,190,96],[199,84,255]],dtype='u1')
    rgb=palette[labels]
    subprocess.run(["magick","-size",f"{width}x{height}","-depth","8","rgb:-",str(here/(name+".png"))],input=rgb.tobytes(),check=True)
    counts={}
    for j,key in enumerate(jewels):
        tag=4+2*j
        ys,xs=np.where((labels==tag)|(labels==tag+1))
        if len(ys)==0:continue
        counts[key]={"visible":len(ys),"stone":int(np.sum(labels==tag+1)),"bbox":[int(x) for x in [min(xs),min(ys),max(xs),max(ys)]]}
    print(name,counts,flush=True)
    return counts
def idle():
    data=read(here/"rankings.json")
    views=[]
    for i,name in enumerate(jewels):
        target=next(k["view"] for k in data["candidates"][name] if k["clip"]=="idle_combat" and (i==0 or k["view"]["yaw"]<-.50))
        pose(worlds[("idle_combat",.5)])
        _,gem,c,p,n=ring_data(name)
        target["lookAt"]=(c+.3*(p-c)).tolist()
        views.append(dict(key="ring_"+str(i+1),clip="idle_combat",t=.50,view=target))
    return views
chosen=idle()
if "--pair" in sys.argv:
    pair=both()
    if pair:save("pair",pair)
if (here/"pair.json").exists():chosen.append(read(here/"pair.json"))
counts={entry["key"]:project(entry) for entry in chosen}
save("readings",dict(checksums=checksums,size=[576,372],views=counts))
for i,key in enumerate(jewels):
    pixels=counts[chosen[i]["key"]][key]
    assert pixels["visible"]>=1000 and pixels["stone"]>=250
save("views",chosen[:2])
