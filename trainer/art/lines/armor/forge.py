import bpy, bmesh
import random
from math import pi, tau, sin, cos, sqrt, exp, radians, atan2
from mathutils import Vector as V, Matrix, Quaternion
from functools import lru_cache
from finish import families
from surface import blender, blend

X,Y,Z=V((1,0,0)),V((0,1,0)),V((0,0,1))
iron=("steel","567397")
rimsteel=("steel","839cb7")
rivet=("steel","dfb278")
edgehide=("leather","985331")
pearl=("steel","b6c9db")
silver=("steel","f8f6e8")
navy=("steel","233555")
black=("steel","17243b")
brass=("brass","d28b3d")
gold=("brass","ffcf70")
bronze=("brass","8f4b30")
copper=("brass","f78036")
dark=("leather","38232d")
bark=("leather","632e21")
hide=("leather","98512f")
raw=("leather","e9ad66")
coal=("leather","29344b")
wine=("cloth","74152e")
red=("cloth","ba283a")
ink=("cloth","451c29")
silk=("cloth","ffcb70")
silverfur=("cloth","eddbba")
umber=("cloth","6b4940")
timber=("wood","995129")
heartwood=("wood","562b21")
rare=("steel","31dbe7")
epic=("steel","b86cf7")
ruby=("steel","ff2b46")

def clamp(x):return min(1,max(0,x))

def ramp(x,values):
    if x<=values[0][0]: return values[0][1]
    for (a,u),(b,v) in zip(values,values[1:]):
        if x<=b:return blend(u,v,(x-a)/(b-a))
    return values[-1][1]

def lerp(a,b,t):return a+(b-a)*t

def series(n,lo=0,hi=1):return [lerp(lo,hi,i/n) for i in range(n+1)]

def basis(normal,up=Y):
    n=V(normal).normalized()
    h=V(up).cross(n)
    if h.length<.001:h=X.cross(n)
    h.normalize()
    return h,n.cross(h),n

@lru_cache(None)
def rgb(hexcol):
    return tuple((int(hexcol[i:i+2],16)/255)**2.2 for i in (0,2,4))

class Point:
    def __init__(self,p,n,w):
        self.p=V(p)
        self.n=V(n).normalized()
        self.w=w
    def __add__(self,d):
        return Point(self.p+self.n*d,self.n,self.w)
    def slide(self,delta):
        return Point(self.p+delta,self.n,self.w)
    def mix(self,b,t):
        return Point(self.p.lerp(b.p,t),self.n.lerp(b.n,t),blend(self.w,b.w,t))

def P(p,n=Z,w="root"):return Point(p,n,w)

class Mesh:
    def __init__(self,name):
        self.name=name
        self.xyz=[]
        self.weights=[]
        self.faces=[]
        self.looks=[]
        self.panels=[]
        self.uv=[]
        self.plated=set()
        self.sewn=set()
        self.rng=random.Random(name)
        self.pivot=V()
        self.lining=0
        self.matrix=Matrix.Identity(3)
        self.line=None
    def add(self,pt,uv=None,tint=1,plated=False):
        v=self.matrix@pt.p + self.pivot
        if plated:self.plated.add(len(self.xyz))
        self.xyz.append(blender(v))
        self.weights.append(pt.w)
        self.uv.append((uv,tint))
        return len(self.xyz)-1
    def face(self,f,m,smooth=True):
        if m[0]=="brass" and self.name in {"armor_back","mace","axe"}:m=("steel",m[1])
        self.faces.append(f)
        self.looks.append((m,smooth))
    def grid(self,rows,m,loop=False,smooth=True):
        for j,(a,b) in enumerate(zip(rows,rows[1:])):
            for i in range(len(a)-(not loop)):
                k=(i+1)%len(a)
                self.face([a[i],a[k],b[k],b[i]],m(i,j) if callable(m) else m,smooth)
    def patch(self,func,m,nu=16,nv=6,depth=.006,loop=False,smooth=True,uvscale=(1,1),shade=True,lining=None):
        U=series(nu)[:-1] if loop else series(nu)
        front,back=[],[]
        first=len(self.faces)
        for j,v in enumerate(series(nv)):
            a,b=[],[]
            for i,u in enumerate(U):
                pt=func(u,v)
                if i==nu//2 and j==nv//2:
                    center=first+j*nu+i
                    outward=blender(pt.n)
                t=1
                if shade:
                    t=(.77+.23*sin(pi*v)**.52)*(.90+.10*sin(pi*u)**.5 if not loop else 1)
                    t*=.95+.05*cos(5*u+8*v)+self.rng.uniform(-.035,.035)
                uv=(u*uvscale[0],v*uvscale[1])
                a.append(self.add(pt,uv,t))
                if depth:b.append(self.add(pt+(-depth),uv,.44))
            front.append(a)
            back.append(b)
        self.grid(front,m,loop,smooth)
        if depth:
            edge=m(0,0) if callable(m) else m
            self.grid(back,lining or edge,loop,smooth)
            for i in (0,-1):
                self.grid([front[i],back[i]],edge,loop,False)
                if not loop:self.grid([[a[i],b[i]] for a,b in zip(front,back)],edge,False,False)
        self.panels.append((first,len(self.faces),center,outward))
    def pipe(self,path,r,m,n=7,closed=False,smooth=True,taper=1):
        rows=[]
        if closed and (path[0].p-path[-1].p).length<1e-5:path=path[:-1]
        for j,q in enumerate(path):
            t=j/(len(path)-1)
            d=(path[(j+1)%len(path) if closed else min(len(path)-1,j+1)].p-path[j-1 if closed or j else 0].p).normalized()
            h=d.cross(q.n)
            if h.length<.0001:h=d.cross(Y if abs(d.y)<.95 else X)
            h.normalize()
            k=h.cross(d)
            if rows and h.dot(prev)<0:
                h=-h
                k=-k
            prev=h
            rr=(r[j] if isinstance(r,list) else r)*lerp(1,taper,t)
            rows.append([self.add(q.slide((h*sin(a)+k*cos(a))*rr),(i/n*.17,t),1+.21*cos(a)) for i,a in enumerate(series(n,0,tau)[:-1])])
        self.grid(rows+[rows[0]] if closed else rows,m,True,smooth)
        if not closed:
            for a in (rows[0],rows[-1]):self.face(a,m,False)
    def disk(self,pt,profile,m,n=10,up=Y,smooth=True,aspect=1,phase=0):
        h,k,f=basis(pt.n,up)
        rows=[]
        for j,(d,r) in enumerate(profile):
            rows.append([self.add(pt.slide(f*d+(h*sin(a)+k*cos(a)*aspect)*r),(i/n*.23,j/max(1,len(profile)-1)*.24),.76+.3*j/(len(profile)-1)) for i,a in enumerate(series(n,phase,tau+phase)[:-1])])
        self.grid(rows,m,True,smooth)
        for j in (0,-1):self.face(rows[j],m(0,0 if j==0 else len(rows)-2) if callable(m) else m,False)
    def stud(self,p,r=.009,m=rivet,n=7):
        self.disk(p,[(-.24*r,r),(.26*r,.95*r),(.62*r,.59*r)],m,n)
    def jewel(self,p,r,stone=epic,aspect=1.3,up=Y,cut=6):
        self.disk(p,[(-.22*r,1.33*r),(.12*r,1.36*r),(.34*r,1.12*r),(.35*r,r)],lambda i,j:[bronze,brass,gold][j],cut,up,False,aspect)
        shade=("steel","563292" if stone==epic else "15649d" if stone==rare else "880e28")
        self.disk(p,[(.32*r,r),(.61*r,.71*r),(.78*r,.34*r)],lambda i,j:stone if j or i%3 else shade,cut,up,False,aspect)
    def plaque(self,pt,outline,depth,m,up=Y,bevel=.12,edge=None):
        h,k,n=basis(pt.n,up)
        rows=[]
        for z,scale in ((-.14,1),(.58,1),(1,1-bevel)):
            rows.append([self.add(pt.slide((h*x+k*y)*scale+n*(depth*z)),(x+.5,y+.5),.69+.36*z) for x,y in outline])
        self.grid(rows,lambda i,j:edge if j and edge else m,True,False)
        self.face(rows[-1],m,False)
        self.face(rows[0],m,False)
    def seam(self,path,m=raw,r=.0018):
        for a,b in zip(path,path[1:]):
            self.pipe([a.mix(b,.1),a.mix(b,.78)],r,m,4)
    def object(self,materials,rig=None):
        mesh=bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.xyz,[],self.faces)
        mesh.update()
        obj=bpy.data.objects.new(self.name,mesh)
        bpy.context.collection.objects.link(obj)
        used=[m for m in families if any(style[0]==m for style,smooth in self.looks)]
        for f in used:mesh.materials.append(materials[f])
        uv=mesh.uv_layers.new(name="Forge")
        col=mesh.color_attributes.new(name="Dye",type="FLOAT_COLOR",domain="CORNER")
        mesh.color_attributes.active_color=col
        for face,((fam,c),smooth) in zip(mesh.polygons,self.looks):
            face.material_index=used.index(fam)
            face.use_smooth=smooth
            h,k,_=basis(face.normal)
            a=rgb(c)
            coords=[self.uv[i][0] for i in face.vertices]
            wrap=all(t is not None for t in coords) and max(t[0] for t in coords)-min(t[0] for t in coords)>.74 and len(coords)==4
            for j,i in zip(face.loop_indices,face.vertices):
                u,tint=self.uv[i]
                v=self.xyz[i]
                if not u or not smooth and len(coords)>4:
                    u=(v.dot(h)*1.75,v.dot(k)*1.75)
                if wrap and u[0]==0:u=(1,u[1])
                if self.name.startswith("armor_") and fam in ("steel","brass") and i not in self.plated:
                    u=(.524+.45*u[0],.502+.471*u[1])
                if self.name.startswith("armor_") and fam=="leather":
                    u=(u[0],.8125+.15625*u[1] if i in self.sewn else .015+.73*clamp(u[1]))
                if fam=="cloth":
                    a0,b0=u
                    if self.name=="armor_back":
                        u=((32+3008*clamp(a0))/4096,(32+4032*clamp(b0))/4096)
                    else:
                        u=((3104+960*clamp(a0))/4096,b0)
                uv.data[j].uv=u
                dye=tint if isinstance(tint,tuple) else (tint,tint,tint)
                col.data[j].color=(*(min(1,g*t) for g,t in zip(a,dye)),1)
        bm=bmesh.new()
        bm.from_mesh(mesh)
        faces=list(bm.faces)
        bmesh.ops.recalc_face_normals(bm,faces=faces[self.lining:])
        bm.normal_update()
        for start,stop,center,outward in self.panels:
            if faces[center].normal.dot(outward)<0:
                bmesh.ops.reverse_faces(bm,faces=faces[start:stop])
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        if rig:
            obj.parent=rig
            groups={b.name:obj.vertex_groups.new(name=b.name) for b in rig.data.bones}
            for i,w in enumerate(self.weights):
                if isinstance(w,str):groups[w].add([i],1,"REPLACE")
                else:
                    items=sorted(w.items(),key=lambda a:-a[1])[:4]
                    total=sum(k for _,k in items)
                    for key,k in items:groups[key].add([i],k/total,"REPLACE")
            obj.modifiers.new("Bind","ARMATURE").object=rig
        print(self.name,len(mesh.loop_triangles),used,flush=True)
        return obj

def outline(a,b):
    return [(0,b),(a,.13*b),(.83*a,-.3*b),(0,-b),(-.83*a,-.3*b),(-a,.13*b)]

def window(f,u0,u1,v0,v1,offset=0):
    return lambda u,v:f(lerp(u0,u1,u),lerp(v0,v1,v))+offset

def hem(g,f,v,r,m,loop=False,N=24):
    g.pipe([f(u,v) for u in series(N)],r,m,closed=loop)

def edges(g,f,r=.006,m=brass,N=18):
    for v in [0,1]:hem(g,f,v,r,m,False,N)
    for u in [0,1]:g.pipe([f(u,v) for v in series(8)],r,m)

def strap(g,f,v,h,leather=dark,offset=.012,buckle=.29,m=rimsteel):
    def st(u,t):
        p=f(u,v)
        tangent=(f(u,v+.001).p-f(u,v-.001).p).normalized()
        return p.slide(tangent*(h*(t-.5)))+offset
    start=len(g.xyz)
    g.patch(st,leather,28,2,.016,True)
    g.sewn.update(range(start,len(g.xyz)))
    for j in [0,1]:hem(g,st,j,.0025,edgehide,True,28)
    if buckle is not None:
        p=st(buckle,.5)
        hdir=(st(buckle+.01,.5).p-p.p).normalized()
        kdir=(st(buckle,1).p-st(buckle,0).p).normalized()
        c=p+.006
        shape=[(-.71,-.42),(-.6,-.64),(.6,-.64),(.71,-.42),(.71,.42),(.6,.64),(-.6,.64),(-.71,.42)]
        g.pipe([c.slide(h*(x*hdir+y*kdir)) for x,y in shape],.005,m,6,True)
        g.pipe([c.slide(h*hdir*x) for x in [-.68,.77]],.0034,rivet,5)
        for j in [-1,1]:g.stud(st(buckle+j*.087,.5),.006)

