import bpy
import bmesh
import random
from math import sin, cos, pi, tau, radians, atan2
from mathutils import Vector as V, Matrix, Euler
from mathutils.bvhtree import BVHTree
from contextlib import contextmanager
from surfaces import surface


def rgb(code):
    return tuple(((int(code[i:i+2],16)/255+.055)/1.055)**2.4 for i in (0,2,4))


def paint(tile, code):
    return (tile,rgb(code))


def shade(m, gain):
    return (m[0],tuple(c*gain for c in m[1]))


oak = paint(0,'985930')
ash = paint(0,'d89a54')
char = paint(0,'412825')
iron = paint(1,'596d7e')
steel = paint(1,'96a8b2')
edge = paint(1,'dce4e2')
gold = paint(2,'efae54')
bronze = paint(2,'b46736')
hide = paint(3,'813f28')
tan = paint(3,'b26134')
coal = paint(3,'281f25')
teal = paint(4,'168385')
red = paint(4,'bc3b2d')
linen = paint(4,'edc989')
stone = paint(6,'988c7e')
ivory = paint(7,'ffe2a9')
earth = paint(9,'b8865c')
fire = paint(10,'ffffff')
Z = V((0,0,1))
X = V((1,0,0))
Y = V((0,1,0))


def rot(x=0,y=0,z=0):
    return Euler(tuple(map(radians,(x,y,z)))).to_matrix().to_4x4()


def align(axis):
    return Z.rotation_difference(V(axis).normalized()).to_matrix().to_4x4()


class Model:
    def __init__(self):
        self.v, self.f, self.shapes, self.uv, self.colors, self.tiles = [], [], [], [], [], []
        self.transform = Matrix.Identity(4)
        self.bone = None
        self.groups = {}

    @contextmanager
    def at(self,p=(0,0,0),matrix=None):
        old = self.transform
        self.transform = old @ Matrix.Translation(p)
        if matrix is not None:
            self.transform @= matrix
        yield
        self.transform = old

    def points(self,points,mat):
        start = len(self.v)
        self.v.extend(self.transform @ V(v) for v in points)
        inds = list(range(start,len(self.v)))
        if self.bone:
            self.groups.setdefault(self.bone,[]).extend(inds)
        self.colors.extend([(*mat[1],1)]*len(inds))
        return inds

    def face(self,inds,mat,uv=None,smooth=False):
        self.f.append(inds)
        self.shapes.append(smooth)
        k = mat[0]
        self.tiles.append(max(0,k-8))
        if uv is None:
            uv = [(0.5+0.49*cos(tau*i/len(inds)),0.5+0.49*sin(tau*i/len(inds))) for i in range(len(inds))]
        if k >= 9:
            self.uv.extend(uv)
        else:
            self.uv.extend([((k%3+.035+.93*u)/3,(k//3+.035+.93*v)/3) for u,v in uv])

    def patch(self,pts,mat):
        self.face(self.points(pts,mat),mat)

    def loft(self,rings,m,smooth=True,caps=True,curve=None):
        prev = None
        n = len(rings[0])
        for j,ring in enumerate(rings):
            ids = self.points(ring,m)
            if j == 0 and caps:
                self.face(ids[::-1],m)
            if prev:
                a,b = (j-1)/(len(rings)-1),j/(len(rings)-1)
                if curve:
                    a,b=curve[j-1:j+1]
                for i in range(n):
                    k = (i+1)%n
                    u,v = i/n,(i+1)/n
                    uv = [(u,a),(v,a),(v,b),(u,b)] if smooth else [(0,a),(1,a),(1,b),(0,b)]
                    self.face([prev[i],prev[k],ids[k],ids[i]],m,uv,smooth)
            prev = ids
        if caps:
            self.face(ids,m)

    def profile(self,p,rows,m,n=16,shape=None,smooth=True,caps=True):
        rings=[]
        for j,row in enumerate(rows):
            z,rx = row[:2]
            ry = row[2] if len(row)>2 else rx
            dx,dy = row[3:] if len(row)>3 else (0,0)
            ring=[]
            for i in range(n):
                t = tau*i/n
                point = (dx+rx*cos(t),dy+ry*sin(t),z)
                ring.append(shape(point,t,j) if shape else point)
            rings.append(ring)
        curve=None
        if m[0] in (1,2) and smooth:
            distance=[0.]
            for lower,upper in zip(rings,rings[1:]):
                distance.append(distance[-1]+(V(upper[0])-V(lower[0])).length)
            width=tau*max(row[1] for row in rows)
            span=min(1.,max(.18,2*distance[-1]/width))
            curve=[.5+span*(d/distance[-1]-.5) for d in distance]
        with self.at(p):
            self.loft(rings,m,smooth,caps,curve)

    def ball(self,p,size,m,n=12,steps=7,matrix=None):
        with self.at(p,matrix):
            a,b,c = size
            rows=[]
            for j in range(steps+1):
                t = pi*(j/steps-.5)*.946
                rows.append((c*sin(t),a*cos(t),b*cos(t)))
            self.profile((0,0,0),rows,m,n)

    def bar(self,a,b,r,m,n=12,bevel=0,end=None):
        delta=V(b)-V(a)
        h=delta.length
        s=r if end is None else end
        d=min(bevel,h*.36,r*.55,s*.55)
        rows=[(0,r),(h,s)] if d<=0 else [(0,r-d),(d,r),(h-d,s),(h,s-d)]
        with self.at(a,align(delta)):
            self.profile((0,0,0),rows,m,n)

    def tube(self,points,radii,m,n=8):
        rings=[]
        axis = None
        for j,(p,r) in enumerate(zip(points,radii)):
            d=(V(points[min(j+1,len(points)-1)])-V(points[max(j-1,0)])).normalized()
            axis = (d.orthogonal() if axis is None else axis-d*axis.dot(d)).normalized()
            side = d.cross(axis)
            rings.append([V(p)+r*(cos(tau*i/n)*axis+sin(tau*i/n)*side) for i in range(n)])
        self.loft(rings,m)

    def box(self,p,size,m,d=.008,matrix=None):
        a,b,c=(v*.5 for v in size)
        d = min(d,.6*min(a,b,c))
        rings=[]
        for z,t in ([(-c,0),(c,0)] if not d else [(-c,d*.8),(-c+d,0),(c-d,0),(c,d*.8)]):
            u,v=a-t,b-t
            l = d-t
            rings.append([(-u+l,-v,z),(u-l,-v,z),(u,-v+l,z),(u,v-l,z),(u-l,v,z),(-u+l,v,z),(-u,v-l,z),(-u,-v+l,z)] if d else [(-u,-v,z),(u,-v,z),(u,v,z),(-u,v,z)])
        with self.at(p,matrix):
            self.loft(rings,m,False,curve=[0,d/(2*c),1-d/(2*c),1] if d else None)

    def beam(self,a,b,w,depth,m,d=.008):
        v=V(b)-V(a)
        self.box((V(a)+V(b))*.5,(w,depth,v.length),m,d,align(v))

    def plate(self,outline,y,depth,m,bevel=.008):
        pts = list(outline)
        if sum(x*v-z*u for (x,z),(u,v) in zip(pts,pts[1:]+pts[:1]))<0:
            pts.reverse()
        cx,cz = [sum(c)/len(c) for c in zip(*pts)]
        b=min(bevel,depth*.33)
        rings=[]
        for t,k in ([(-depth/2,b),(-depth/2+b,0),(depth/2-b,0),(depth/2,b)] if b else [(-depth/2,0),(depth/2,0)]):
            rings.append([(x+(cx-x)*k/max(.001,abs(x-cx),abs(z-cz)),z+(cz-z)*k/max(.001,abs(x-cx),abs(z-cz)),t) for x,z in pts])
        with self.at((0,y,0),rot(90)):
            self.loft(rings,m,False)

    def shade_creases(self,mesh):
        tree=BVHTree.FromPolygons(self.v,self.f)
        rays=[]
        for i in range(24):
            z=((i+.5)/24)**.5
            r=(1-z*z)**.5
            rays.append(V((r*cos(2.4*i),r*sin(2.4*i),z)))
        for v in mesh.vertices:
            rotation=Z.rotation_difference(v.normal)
            origin=v.co+.002*v.normal
            cover=0
            for ray in rays:
                distance=tree.ray_cast(origin,rotation @ ray,.083)[3]
                if distance is not None:
                    cover+=1-distance/.083
            gain=1-.67*cover/len(rays)
            r,g,b,a=self.colors[v.index]
            self.colors[v.index]=(gain*r,gain*g,gain*b,a)

    def finish(self,name,rig=None):
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(self.v,[],self.f)
        mesh.update()
        assert not mesh.validate(), name
        if rig:
            self.shade_creases(mesh)
        mesh.uv_layers.new().data.foreach_set('uv',[x for p in self.uv for x in p])
        colors=mesh.color_attributes.new(name="Dye",type="FLOAT_COLOR",domain="POINT")
        colors.data.foreach_set('color',[x for p in self.colors for x in p])
        for key in ['forge','clay','embers'][:1+max(self.tiles)]:
            mesh.materials.append(bpy.data.materials.get(key) or surface(key))
        mesh.polygons.foreach_set('material_index',self.tiles)
        mesh.polygons.foreach_set('use_smooth',self.shapes)
        tri=bmesh.new()
        tri.from_mesh(mesh)
        bmesh.ops.triangulate(tri,faces=tri.faces[:])
        tri.to_mesh(mesh)
        tri.free()
        obj=bpy.data.objects.new(name,mesh)
        bpy.context.collection.objects.link(obj)
        if rig:
            assert sum(map(len,self.groups.values())) == len(self.v)
            obj.parent=rig
            mod=obj.modifiers.new("Harness",'ARMATURE')
            mod.object=rig
            for key,indices in self.groups.items():
                assert key in rig.data.bones
                obj.vertex_groups.new(name=key).add(indices,1,'REPLACE')
        return obj


def boss(m,p,r,mat=gold):
    m.ball(p,(r,r*.58,r),mat,8,4)


def crest(m,p,s,mat):
    with m.at(p,Matrix.Scale(s,4)):
        for k in (-1,1):
            m.plate([(k*.44,.24),(k*.19,.13),(k*.12,-.07),(k*.35,.03),(0,-.42),(k*.04,-.15),(k*.04,.19),(k*.44,.42)],0,.025,mat,0)
        m.plate([(0,.49),(.1,.3),(0,.19),(-.1,.3)],0,.026,mat,0)
