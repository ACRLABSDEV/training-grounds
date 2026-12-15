import bpy
import math
import numpy as np
import random
from mathutils import Vector as V, Matrix, Euler
from math import sin,cos,tau,pi,radians,atan2,hypot,sqrt,exp
from random import uniform as rnd,choice
from contextlib import contextmanager
from functools import lru_cache
from paint import CACHE

X,Y,Z = V((1,0,0)),V((0,1,0)),V((0,0,1))
WOOD,END,STONE,IRON,CLOTH,PINE,GRASS,ROWAN = range(8)


def rot(x=0,y=0,z=0):
    return Euler(tuple(map(radians,(x,y,z)))).to_matrix().to_4x4()


@lru_cache(None)
def rgb(code):
    return V([((b/255+.055)/1.055)**2.4 for b in bytes.fromhex(code)])


def mat(name,unlit):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = bpy.data.materials.new(name)
    tree = m.node_tree
    node = tree.nodes.new
    wire = tree.links.new
    def image(role):
        img = node('ShaderNodeTexImage')
        img.image = bpy.data.images.load(str(CACHE/(name+role)))
        if role and 'color' not in role:
            img.image.colorspace_settings.name = 'Non-Color'
        return img
    if unlit:
        tex = image('.png')
        mask = node('ShaderNodeMath')
        mask.operation = 'GREATER_THAN'
        mask.inputs[1].default_value = .45
        mix = node('ShaderNodeMixShader')
        wire(tex.outputs[1],mask.inputs[0])
        wire(mask.outputs[0],mix.inputs[0])
        wire(node('ShaderNodeBsdfTransparent').outputs[0],mix.inputs[1])
        wire(tex.outputs[0],mix.inputs[2])
        wire(mix.outputs[0],tree.nodes['Material Output'].inputs[0])
        tex.image.colorspace_settings.name = 'sRGB'
    else:
        shader = tree.nodes['Principled BSDF']
        pigment = image('_color.png' if name=='Joinery' else '_color.jpg')
        wire(pigment.outputs[0],shader.inputs['Base Color'])
        if name=='Joinery':
            mask = node('ShaderNodeMath')
            mask.operation = 'GREATER_THAN'
            mask.inputs[1].default_value = .32
            wire(pigment.outputs[1],mask.inputs[0])
            wire(mask.outputs[0],shader.inputs['Alpha'])
        sep = node('ShaderNodeSeparateColor')
        wire(image('_orm.jpg').outputs[0],sep.inputs[0])
        wire(sep.outputs[1],shader.inputs['Roughness'])
        wire(sep.outputs[2],shader.inputs['Metallic'])
        normal = node('ShaderNodeNormalMap')
        wire(image('_normal.jpg').outputs[0],normal.inputs[1])
        wire(normal.outputs[0],shader.inputs['Normal'])
        gltf = 'glTF Material Output'
        if gltf not in bpy.data.node_groups:
            g = bpy.data.node_groups.new(gltf,'ShaderNodeTree')
            g.interface.new_socket(name='Occlusion',in_out='INPUT',socket_type='NodeSocketFloat')
            g.nodes.new('NodeGroupInput')
            g.nodes.new('NodeGroupOutput')
        group = node('ShaderNodeGroup')
        group.node_tree = bpy.data.node_groups[gltf]
        wire(sep.outputs[0],group.inputs[0])
    return m


def tileuv(tile,u,v):
    if tile is None:
        return u,v
    if tile in (END,ROWAN):
        return (.637 if tile==ROWAN else .512)+.101*u,.012+.101*v
    if tile==GRASS:
        return .512+.226*u,.137+.101*v
    if tile==PINE:
        return .512+.226*u,.262+.226*v
    if tile==CLOTH:
        return .762+.226*u,.012+.476*v
    return (.012+.5*(tile%2)+.476*u,.012+.5*(tile//2)+.476*v)


def stoneuv(points):
    mid = sum(points,V())/len(points)
    u = (points[1]-points[0]).normalized()
    v = u.cross(points[-1]-points[0]).normalized().cross(u)
    plane = [((p-mid).dot(u),(p-mid).dot(v)) for p in points]
    span = max(1.56,2.14*max(max(abs(x),abs(y)) for x,y in plane))
    return [(.5+x/span,.5+y/span) for x,y in plane]


class Mesh:
    def __init__(self,name,material='Joinery',unlit=False):
        self.name,self.material,self.unlit = name,material,unlit
        self.M = Matrix.Identity(4)
        self.points,self.colors,self.faces,self.smooth,self.uv = [],[],[],[],[]

    @contextmanager
    def at(self,p=(0,0,0),rotation=None):
        old = self.M
        self.M = old @ Matrix.Translation(p)
        if rotation is not None:
            self.M @= rotation
        yield
        self.M = old

    def vert(self,p,color):
        self.points.append(self.M@V(p))
        self.colors.append((*color,1))
        return len(self.points)-1

    def face(self,indices,tile,uv,smooth=False):
        if len(indices)>4:
            for j in range(1,len(indices)-1):
                self.face([indices[0],indices[j],indices[j+1]],tile,[uv[0],uv[j],uv[j+1]],smooth)
            return
        self.faces.append(indices)
        self.smooth.append(smooth)
        self.uv.extend(tileuv(tile,*p) for p in uv)

    def patch(self,points,color,tile=STONE):
        ids = [self.vert(p,color) for p in points]
        self.face(ids,tile,[(.15,.16),(.83,.12),(.82,.84),(.14,.8)][:len(ids)])

    def loft(self,rows,color,tile,soft=False,caps=True,buried=False):
        n = len(rows[0])
        q = rnd(.32,.94)
        x,y = rnd(0,1-q),rnd(0,.14)
        prev = None
        total = len(rows)-1
        for j,row in enumerate(rows):
            c = color[j] if isinstance(color,list) else color
            ids = [self.vert(p,c) for p in row]
            if caps and (j==total or (j==0 and not buried)):
                cap = END if tile==WOOD else tile
                if cap==STONE:
                    uv = stoneuv([self.points[i] for i in ids])
                else:
                    hx = max(.001,max(abs(p[0]) for p in row))*2.1
                    hy = max(.001,max(abs(p[1]) for p in row))*2.1
                    uv = [(.5+p[0]/hx,.5+p[1]/hy) for p in row]
                self.face(ids if j else ids[::-1],cap,uv if j else uv[::-1],soft and cap==STONE)
            if prev:
                lo,hi = y+.84*(j-1)/total,y+.84*j/total
                for i in range(n):
                    k = (i+1)%n
                    face = (prev[i],prev[k],ids[k],ids[i])
                    if tile==STONE:
                        self.face(face,tile,stoneuv([self.points[index] for index in face]),soft)
                        continue
                    if soft or n>9:
                        a,b = x+q*i/n,x+q*(i+1)/n
                    else:
                        a = (x+.421*i)%.46
                        b = a+(.46 if i%2==0 else .13)
                    self.face(face,tile,[(a,lo),(b,lo),(b,hi),(a,hi)],soft)
            prev = ids

    def profile(self,p,levels,color,tile=IRON,n=12,soft=True,caps=True):
        with self.at(p):
            self.loft([[(r*cos(tau*i/n),r*sin(tau*i/n),z) for i in range(n)] for z,r in levels],color,tile,soft,caps)

    def rod(self,a,b,r,color,tile=WOOD,n=9,end=None,caps=True):
        d = V(b)-V(a)
        with self.at(a,Z.rotation_difference(d).to_matrix().to_4x4()):
            self.profile((0,0,0),[(0,r),(d.length,end if end!=None else r)],color,tile,n,caps=caps)

    def box(self,p,size,color,tile=WOOD,bevel=.02):
        w,d,h = size
        with self.at(p):
            v = min(bevel,min(size)*.21)
            rows = []
            for z,t in [(-h/2,.78*v),(-h/2+v,0),(h/2-v,0),(h/2,.78*v)]:
                a,b = w/2-t,d/2-t
                k = v-t
                rows.append([(u,vv,z) for u,vv in [(-a+k,-b),(a-k,-b),(a,-b+k),(a,b-k),(a-k,b),(-a+k,b),(-a,b-k),(-a,-b+k)]])
            self.loft(rows,[color*.74,color,color*1.06,color*1.18],tile)

    def beam(self,a,b,w,d,color,tile=WOOD,bevel=.021):
        length = V(b)-V(a)
        with self.at((V(b)+V(a))*.5,Z.rotation_difference(length).to_matrix().to_4x4()):
            self.box((0,0,0),(w,d,length.length),color,tile,bevel)

    def combine(self,other):
        assert self.material==other.material
        offset = len(self.points)
        self.points.extend(other.points)
        self.faces.extend([[index+offset for index in face] for face in other.faces])
        self.smooth.extend(other.smooth)
        self.colors.extend(other.colors)
        self.uv.extend(other.uv)

    def finish(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.points,[],self.faces)
        mesh.polygons.foreach_set('use_smooth',np.array(self.smooth,'?'))
        mesh.uv_layers.new().data.foreach_set('uv',np.array(self.uv,'f').ravel())
        if not self.unlit:
            col = mesh.color_attributes.new(name='Weathering',type='BYTE_COLOR',domain='POINT')
            col.data.foreach_set('color',np.array(self.colors,'f').ravel())
            mesh.color_attributes.active_color = col
        mesh.materials.append(mat(self.material,self.unlit))
        mesh.update()
        obj = bpy.data.objects.new(self.name,mesh)
        bpy.context.collection.objects.link(obj)
        return obj

