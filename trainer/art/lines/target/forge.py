from math import sin, cos, tau, pi, sqrt
from mathutils import Vector as V, Matrix
import bpy
import numpy as np

X,Y,Z = [V(p) for p in ((1,0,0),(0,1,0),(0,0,1))]


def clamp(t):
    return min(1,max(0,t))


def ease(t):
    t = clamp(t)
    return t*t*(3-2*t)


def mix(a,b,t):
    t = ease(t)
    return {a:1-t,b:t}


def arc(points,steps=4):
    p = [V(v) for v in points]
    out = []
    for i in range(len(p)-1):
        a,b,c,d = p[max(0,i-1)],p[i],p[i+1],p[min(i+2,len(p)-1)]
        for j in range(steps):
            t = j/steps
            out.append(b + .5*t*((c-a)+t*((2*a-5*b+4*c-d)+t*(3*(b-c)+d-a))))
    return out+[p[-1]]


def basis(n):
    n = V(n).normalized()
    u = n.cross(Z if abs(n.z)<.91 else Y).normalized()
    return u,n.cross(u),n


def circle(origin,r,n,x=X,y=Y,shift=0):
    return [V(origin)+r*(cos(tau*i/n+shift)*x+sin(tau*i/n+shift)*y) for i in range(n)]


class Shell:
    def __init__(self):
        self.verts = []
        self.faces = []
        self.weights = []
        self.patches = []
        self.bone = 'plinth'

    def skin(self,rows,mat,loop=False,bone=None,detail=1,smooth=True):
        rows = [[V(p) for p in row] for row in rows]
        n,h = len(rows[0]),len(rows)
        start = len(self.verts)
        first = len(self.faces)
        for row in rows:
            for p in row:
                self.verts.append(p)
                key = bone or self.bone
                self.weights.append(key(p) if callable(key) else {key:1})
        if loop:
            rows.append(rows[0])
        for j in range(len(rows)-1):
            a,b = start+n*j,start+n*((j+1)%h)
            for i in range(n):
                k = (i+1)%n
                self.faces.append((a+i,a+k,b+k,b+i))
        if not loop:
            self.faces.append(tuple(reversed(range(start,start+n))))
            self.faces.append(tuple(range(start+n*(h-1),start+n*h)))
        centre = rows[0][0]
        volume = 0
        for face in self.faces[first:]:
            a = self.verts[face[0]]-centre
            for i in range(2,len(face)):
                volume += a.dot((self.verts[face[i-1]]-centre).cross(self.verts[face[i]]-centre))
        flip = volume<0
        if flip:
            self.faces[first:] = [f[::-1] for f in self.faces[first:]]
        p = np.array(rows,dtype='f')
        u = np.linalg.norm(p-np.roll(p,-1,axis=1),axis=2).mean(axis=0)
        v = np.linalg.norm(np.diff(p,axis=0),axis=2).mean(axis=1)
        def lengths(a):
            d = np.maximum(a,.0001).cumsum()
            return np.r_[0.,d/d[-1]]
        self.patches.append(dict(first=first,start=start,stop=len(self.faces),mat=mat,flip=flip,loop=loop,
            size=(max(.025,u.sum())*detail,max(.018,v.sum())*detail),u=lengths(u),v=lengths(v),smooth=smooth))

    def lathe(self,o,axis,profile,mat,n=32,**kw):
        x,y,z = basis(axis)
        self.skin([circle(V(o)+z*t,r,n,x,y,pi/n) for t,r in profile],mat,**kw)

    def drum(self,a,b,r,mat,n=20,edge=.008,**kw):
        d = V(b)-V(a)
        l = d.length
        e = min(edge,l*.28,r*.42)
        self.lathe(a,d,[(0,r-e),(e*.26,r-.32*e),(e,r),(l-e,r),(l-.26*e,r-.32*e),(l,r-e)],mat,n,**kw)

    def stud(self,p,n=V((0,-1,0)),r=.024,mat='brass',**kw):
        if r>.05:
            dome = [(-.26*r,.88*r),(-.08*r,.977*r)]
            dome.extend((.72*r*sin(i*pi/16),r*cos(i*pi/16)) for i in range(8))
            dome.append((.72*r,.047*r))
            self.lathe(p,n,dome,mat,32,detail=1.1,**kw)
            return
        self.lathe(p,n,[(-.32*r,.87*r),(0,r),(.25*r,.97*r),(.56*r,.62*r),(.72*r,.058*r)],mat,10,detail=.5,**kw)

    def pipe(self,path,radii,mat,n=10,loop=False,**kw):
        rows = []
        p = [V(a) for a in path]
        for i,o in enumerate(p):
            a = p[i-1] if loop or i else o
            b = p[(i+1)%len(p)] if loop or i+1<len(p) else o
            z = (b-a).normalized()
            if i==0:
                x = basis(z)[0]
            else:
                x = (x-z*x.dot(z)).normalized()
            r = radii if isinstance(radii,(int,float)) else radii[i]
            rows.append(circle(o,r,n,x,z.cross(x)))
        self.skin(rows,mat,loop,**kw)

    def beam(self,a,b,w,d,mat,e=.012,ref=Z,**kw):
        z = (V(b)-V(a)).normalized()
        x = z.cross(ref).normalized()
        y = z.cross(x)
        l = (V(b)-V(a)).length
        rows = []
        for t,f in [(0,.75),(e*.25,.25),(e,0),(2*e,0),(l-2*e,0),(l-e,0),(l-e*.25,.25),(l,.75)]:
            row = []
            for i,j in ((1,1),(-1,1),(-1,-1),(1,-1)):
                pair = [(w/2-e*f,d/2-e),(w/2-e,d/2-e*f)]
                for u,v in (pair if i*j>0 else pair[::-1]):
                    row.append(V(a)+t*z+i*u*x+j*v*y)
            rows.append(row)
        self.skin(rows,mat,**kw)

    def facet(self,points,ridge,mat,depth=.05,edge=.009,**kw):
        p = [V(a) for a in points]
        tip = V(ridge)
        rows = [[a+Y*depth for a in p],[a+Y*edge for a in p],p,[a.lerp(tip,.065) for a in p]]
        if mat!='fire':
            rows.append([a.lerp(tip,.57)-Y*min(.012,depth*.16) for a in p])
        rows.append([a.lerp(tip,.98) for a in p])
        self.skin(rows,mat,**kw)

    def mesh(self,rig):
        data = bpy.data.meshes.new('Bellwether')
        data.from_pydata(self.verts,[],self.faces)
        data.update()
        obj = bpy.data.objects.new('Bellwether',data)
        bpy.context.collection.objects.link(obj)
        obj.parent = rig
        obj.modifiers.new('Harness','ARMATURE').object = rig
        groups = {b.name:obj.vertex_groups.new(name=b.name) for b in rig.pose.bones}
        singles = {key:[] for key in groups}
        for i,weights in enumerate(self.weights):
            for k,w in weights.items():
                if w>.99999:
                    singles[k].append(i)
                elif w>.00001:
                    groups[k].add([i],w,'REPLACE')
        for k,verts in singles.items():
            if verts:
                groups[k].add(verts,1,'REPLACE')
        for patch in self.patches:
            for i in range(patch['first'],patch['stop']-(0 if patch['loop'] else 2)):
                data.polygons[i].use_smooth = patch['smooth']
        return obj
