import sys
from pathlib import Path
sys.dont_write_bytecode = True
sys.path.insert(0,str(Path(__file__).parent))
from studio import *

requested=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
parts=[]

def material(name,color,metal=.12,rough=.28,fire=0):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    shader=m.node_tree.nodes.get('Principled BSDF')
    tint=tuple((v/255)**2.2 for v in bytes.fromhex(color))+(1,)
    shader.inputs['Base Color'].default_value=tint
    shader.inputs['Metallic'].default_value=metal
    shader.inputs['Roughness'].default_value=rough
    if fire:
        shader.inputs['Emission Color'].default_value=tint
        shader.inputs['Emission Strength'].default_value=fire
        shader.inputs['Coat Weight'].default_value=.5
    return m

brass=material('Sun','e49c3a',.76)
alloy=material('White gold','ffd890',.8)
iron=material('Blue iron','425674',.74)
silver=material('Sky silver','b1d7f6',.72)
umber=material('Hide','743428',.15,.54)
ivory=material('Ivory','fae6b7',.1,.46)
bone=material('Jade','338b89',.24)
coal=material('Coal','100e21',.32)
scarlet=material('Coral','ed2b16',.37,.3,.24)
sky=material('Aqua','10baca',.33,.19,.34)
leaf=material('Leaf','06ad58',.4,.2,.33)
lilac=material('Star','8849f2',.35,.2,.31)
turmeric=material('Mango','ff9405',.15,.33)
honey=material('Honey','d85e09',.1,.47)
cloth=material('Linen','f1d9a6',0,.79)
blue=material('Strand','164795',.2)
red=material('Red silk','b10c2b',.27)

def add(obj,m,edge=0):
    obj.data.materials.append(m)
    if edge:
        bevel=obj.modifiers.new('Light catching edge','BEVEL')
        bevel.width=edge
        bevel.segments=3
        bevel.harden_normals=True
    parts.append(obj)
    return obj

def block(m,center,size,edge=.05,angle=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1,location=center)
    obj=bpy.context.object
    obj.data.transform(Matrix.Diagonal(Vector((*size,1))))
    obj.rotation_euler=tuple(radians(x) for x in angle)
    return add(obj,m,edge)

def globe(m,center,radius,facets=3):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=facets,radius=1,location=center)
    obj=bpy.context.object
    obj.scale=radius
    return add(obj,m)

def lathe(m,coords,n=16,edge=.014,center=(0,0,0),angle=(0,0,0)):
    verts=[(r*sin((i+.5)*2*pi/n),-r*cos((i+.5)*2*pi/n),z) for z,r in coords for i in range(n)]
    faces=[]
    for row in range(len(coords)-1):
        for i in range(n):
            a=row*n+i
            b=row*n+(i+1)%n
            faces.append((a,b,b+n,a+n))
    end=(len(coords)-1)*n
    faces += [tuple(reversed(range(n))),tuple(range(end,end+n))]
    geom=bpy.data.meshes.new(m.name)
    geom.from_pydata(verts,[],faces)
    geom.update()
    obj=bpy.data.objects.new(m.name,geom)
    obj.location=center
    obj.rotation_euler=tuple(radians(x) for x in angle)
    scene.collection.objects.link(obj)
    return add(obj,m,edge)

def ring(m,z,r,h=.12,n=16):
    return lathe(m,[(z-h*.5,r*.93),(z-h*.31,r),(z+h*.31,r),(z+h*.5,r*.93)],n)

def cord(m,points,r=.04):
    data=bpy.data.curves.new(m.name,'CURVE')
    data.dimensions='3D'
    data.bevel_depth=r
    data.bevel_resolution=3
    spline=data.splines.new('BEZIER')
    spline.bezier_points.add(len(points)-1)
    for p,co in zip(spline.bezier_points,points):
        p.co=co
        p.handle_left_type=p.handle_right_type='AUTO'
    obj=bpy.data.objects.new(m.name,data)
    scene.collection.objects.link(obj)
    return add(obj,m)

def finish(name,a=10,e=15):
    if not requested or name in requested:
        render(name,parts,a,e)
    parts.clear()

if 'potion' not in scene.objects:
    bpy.ops.import_scene.gltf(filepath=str(assets/'weapons.glb'))
base=scene.objects['potion']
for name,color,trim,angle in [('swift','03a9db',silver,22),('speed','03a9db',silver,9),('free','dbbc0a',brass,-12),
                              ('stoneguard','5258c5',iron,-6),('frenzy','ab1efc',alloy,26),
                              ('invulnerable','f2dca2',brass,-9),('fireguard','10b283',iron,-2),
                              ('rage','f94a04',iron,-10),('heal','e71029',silver,-18)]:
    obj=base.copy()
    obj.data=base.data.copy()
    scene.collection.objects.link(obj)
    obj.matrix_world=turn('X',90) @ Matrix.Scale(10,4) @ base.matrix_world
    obj.data.materials[0]=material(name,color,.32,.16,.32)
    parts.append(obj)
    if name!='rage':
        import bmesh
        mesh=bmesh.new()
        mesh.from_mesh(obj.data)
        bmesh.ops.delete(mesh,geom=[v for v in mesh.verts if (obj.matrix_world@v.co).z < -.53],context='VERTS')
        mesh.to_mesh(obj.data)
        mesh.free()
        stop={'free':.44,'stoneguard':.31,'frenzy':.57,'invulnerable':.46,'fireguard':.33,'heal':.43}.get(name,.86)
        obj.matrix_world=Matrix.Scale(stop,4,Vector((0,0,1))) @ obj.matrix_world
        glass=obj.data.materials[0]
        ring(trim,1.52*stop,.48,.24,10)
        ring(alloy,.58*stop,.43,.15)
    else:
        ring(trim,1.5,.46,.24,10)
        ring(alloy,.53,.41,.14)
        ring(trim,-.55,.63,.25,10)
    if name=='swift':
        lathe(glass,[(-2.04,.26),(-1.74,.59),(-.18,.66),(.13,.34)],10)
        ring(silver,-1.73,.59,.2,10)
        ring(silver,-.11,.66,.21,10)
        for s in [-1,1]:
            for j in range(3):
                block(silver,(s*(.77+j*.13),-.08,-1.14+j*.41),(.79+j*.36,.24,.29),.085,(0,-s*36,0))
    elif name=='speed':
        lathe(glass,[(-2.06,.42),(-1.86,.81),(-1.36,.97),(-.84,.86),(-.37,.49),(.14,.32)],16)
        ring(silver,-.33,.49,.24,12)
        for s in (-1,1):
            block(silver,(s*.96,0,-.78),(1.14,.27,.39),.105,(0,-s*49,0))
    elif name=='free':
        lathe(glass,[(-2,.42),(-1.5,.81),(-.77,1.04),(-.51,1.04),(-.04,.35)],14)
        for s in [-1,1]:
            cord(alloy,[(.33*s,0,.23),(1.24*s,0,.2),(1.37*s,0,-.49),(.78*s,0,-1.4)],.134)
        ring(brass,-2,.65,.23)
        ring(brass,-.51,1.04,.21)
    elif name=='stoneguard':
        block(glass,(0,0,-.99),(2.14,1.7,1.89),.28)
        for z in (-1.74,-.28):
            block(iron,(0,0,z),(2.23,1.82,.32),.085)
            for x in (-.82,0,.82):
                globe(silver,(x,-.914,z),(.1,)*3,2)
        for x in [-.88,.88]:
            block(silver,(x,-.806,-1.0),(.21,.16,1.25))
        block(silver,(0,-.874,-1.02),(.62,.12,.62),.04,(0,45,0))
        block(iron,(0,-.955,-1.0),(.39,.08,.39),.04,(0,45,0))
    elif name=='frenzy':
        lathe(glass,[(-2.57,.06),(-1.22,1.17),(-.8,1.17),(-.02,.33)],6)
        ring(alloy,-.84,1.21,.21,6)
        for s in (-1,1):
            cord(alloy,[(s*.81,0,-1.64),(s*1.06,0,-1.24),(1.39*s,0,-.58),(s*1.55,0,.04)],.126)
        lathe(brass,[(-2.67,.03),(-2.06,.53)],6)
    elif name=='invulnerable':
        lathe(glass,[(-1.98,1.36),(-1.84,1.36),(-.11,.4),(.03,.34)],16)
        ring(brass,-1.96,1.45,.26)
        ring(brass,-.63,.78,.15)
        block(brass,(0,-1.046,-1.33),(.91,.16,.91),.075,(-27,37,0))
        globe(sky,(.04,-1.21,-1.27),(.34,.19,.34),2)
    elif name=='fireguard':
        globe(glass,(0,0,-1.22),(1.24,1.24,1.24))
        ring(brass,-.06,.62,.24)
        ring(brass,-2.41,.56,.22)
        for j in range(5):
            t=j*pi*2/5
            x,y=sin(t),-cos(t)
            cord(brass,[(.44*x,.44*y,-2.38),(1.17*x,1.17*y,-1.72),(1.20*x,1.20*y,-1.04),(.44*x,.44*y,-.06)],.078)
    elif name=='rage':
        for z in (-1.9,-.77,.9):
            ring(trim,z,.87 if z<0 else .41,.19,9)
        for x in (-.66,0,.66):
            globe(brass,(x,-.95+.36*abs(x),-1.26),(.143,.148,.151),2)
    elif name=='heal':
        block(glass,(0,0,-.94),(1.72,1.22,2.04),.195)
        for z in (-1.94,.014):
            block(silver,(0,0,z),(1.79,1.29,.18),.072)
        block(leaf,(0,-.624,-.94),(.56,.17,1.41),.06)
        block(leaf,(0,-.63,-.94),(1.38,.17,.56),.06)
        block(ivory,(0,-.725,-.94),(.32,.1,1.18),.04)
        block(ivory,(0,-.729,-.94),(1.13,.1,.32),.04)
    finish(name,angle,13 if name!='stoneguard' else 23)

core=scene.objects['dynamite']
for j in range(3):
    obj=core.copy()
    obj.data=core.data.copy()
    scene.collection.objects.link(obj)
    obj.matrix_world=Matrix.Translation(((j-1)*.56,-.37*(j==1),0)) @ Matrix.Diagonal(Vector((4.9,4.9,4,1))) @ turn('X',90)
    obj.data.materials[0]=scarlet
    parts.append(obj)
    if j==1:
        lathe(brass,[(.73,.4),(.82,.38)],10,.03,(0,-.37,0))
    lathe(scarlet,[(-.96,.32),(.55,.32)],10,.035,((j-1)*.56,-.37*(j==1),0))
for z in [-.52,.21]:
    for j in range(3):
        lathe(umber,[(z-.11,.351),(z+.11,.351)],10,.02,((j-1)*.56,-.37*(j==1),0))
    block(brass,(0,-.71,z),(1.65,.11,.17),.04)
cord(cloth,[(0,-.3,.6),(-.17,-.13,1.2),(-.61,-.07,1.26)],.072)
finish('bundle',-17,15)

globe(iron,(0,0,0),(1.01,1.01,1.01),3)
ring(silver,0,1.04,.16)
lathe(brass,[(.85,.48),(1.16,.39),(1.23,.26)],9,.045)
for i in range(6):
    t=i*pi/3
    cord(bone,[(.40*sin(t),-.4*cos(t),.92),(sin(t),-cos(t),0),(.4*sin(t),-.4*cos(t),-.9)],.07)
cord(cloth,[(0,0,1.1),(.43,0,1.58),(.77,0,1.54),(.94,0,1.34)],.088)
finish('orb',-18,12)

lathe(leaf,[(-1.15,.65),(-.95,.85),(-.24,.92),(.5,.83),(.62,.64)],12,.08)
for z in (-.87,.33):
    ring(alloy,z,.94,.27,12)
ring(iron,.64,.52,.28)
cord(cloth,[(0,0,.7),(.13,0,1.27),(.75,0,1.33),(.96,0,1.1)],.122)
globe(turmeric,(.96,0,1.1),(.17,)*3,2)
finish('sapper',6,15)

globe(bone,(0,.07,.03),(1,.72,.78),2)
globe(sky,(0,-.23,.1),(.87,.63,.76),2)
for s in [-1,1]:
    globe(sky,(s*.33,-.44,.04),(.53,.42,.62),1)
    cord(alloy,[(.09*s,-.847,-.36),(.54*s,-.787,.01),(.43*s,-.835,.41),(.05*s,-.86,.27)],.055)
globe(sky,(0,-.77,.08),(.32,.22,.26),2)
finish('heart',24,14)

globe(iron,(0,.12,0),(.99,.54,.92),2)
globe(lilac,(0,.0,.06),(.88,.59,.71),2)
block(iron,(0,-.5,-.1),(.79,.17,.86),.083)
block(brass,(0,-.59,-.07),(.6,.12,.72),.051)
for s in [-1,1]:
    block(alloy,(s*.31,-.63,.31),(.95,.14,.16),.037,(0,s*38,0))
block(coal,(0,-.69,-.178),(.28,.14,.52),.034)
globe(turmeric,(.093,-.775,-.185),(.037,)*3,2)
finish('hearth',4,6)

for j in range(9):
    r=.74-.071*j
    lathe(cloth if j%2==0 else ivory,[(-.57,r-.021),(-.54,r),(.57,r),(.596-.005*j,r-.018)],36,.012,angle=(90,0,0))
lathe(umber,[(.58,.146),(.62,.146)],24,.011,angle=(90,0,0))
for y in [-.35,.35]:
    lathe(blue,[(y-.065,.757),(y+.065,.757)],36,.012,angle=(90,0,0))
block(cloth,(-.795,0,-.679),(1.8,1.10,.09),.03,(0,3,0))
for y in [-.35,.35]:
    block(blue,(-.795,y,-.621),(1.8,.098,.02),.009,(0,3,0))
for i in range(3):
    block(red,(-1.45+i*.26,.0,-.62+i*.019),(.12,.51,.052),.012,(0,2,31))
for t in [0,90]:
    block(red,(-.65,0,.365),(.052,.5,.139),.012,(t,31,0))
finish('wrap',-43,26)

lathe(iron,[(-.17,.61),(-.1,.77),(.02,1.01),(.098,1.04),(.148,1),(.105,.91),(.03,.67)],20)
ring(brass,.137,1.031,.06,20)
for j,(x,y,a) in enumerate([(-.45,.14,-18),(.0,-.34,15),(.44,.21,29),(-.08,.29,-21),(.31,-.26,22)]):
    z=.21+.075*j
    lathe(honey,[(-.085,.28),(0,.33),(.091,.28)],10,.02,(x,y,z),(a*.42,-7,a))
    lathe(turmeric,[(.079,.268),(.111,.252)],10,.015,(x,y,z),(a*.42,-7,a))
    for i in range(3):
        q=i*2*pi/3
        globe(umber,(x+.071*sin(q),y+.071*cos(q),z+.116),(.028,.029,.018),1)
finish('plantains',12,54)

for x,y,k in [(-.51,.02,-23),(.52,0,22),(-.08,.08,8),(-.21,-.27,-26)]:
    h=1.87-abs(x)*1.31+y*.93
    lathe(lilac if x<-.4 else sky if k>0 else silver,[(-.17,.19),(.25,.267),(h*.79,.25),(h,.022)],5,.008,(x,y,0),(13,k,0))
for j in range(11):
    t=j*2*pi/11
    globe(iron if j%3 else brass,(.64*sin(t),-.46*cos(t),.05),(.41,.38,.29 if j%2 else .22),1)
finish('crystal',-12,16)

for z,r,hh,m in [(0,.43,.84,brass),(.76,.54,.94,iron),(1.43,.65,.81,brass)]:
    lathe(m,[(z-hh*.55,r),(z+hh*.5,r)],18,.026,angle=(90,0,0))
    for sign in [-1,1]:
        lathe(alloy,[(z+sign*hh*.47-.065,r+.06),(z+sign*hh*.47+.065,r+.06)],18,.018,angle=(90,0,0))
globe(sky,(0,-1.85,0),(.58,.14,.58))
globe(blue,(0,-1.912,0),(.42,.112,.42))
finish('scope',49,24)

for s in [-1,1]:
    block(brass,(0,0,0),(2.24,.39,.56),.091,(0,s*45,0))
    block(sky,(0,-.182,0),(2.06,.12,.36),.05,(0,s*45,0))
finish('cross',-12,7)

globe(brass,(0,.1,.2),(.824,.684,.818))
globe(brass,(0,-.28,-.094),(.626,.409,.467))
for s in [-1,1]:
    globe(coal,(s*.317,-.584,.083),(.275,.182,.289),3)
    block(brass,(s*.378,-.552,.353),(.672,.238,.16),.082,(0,-19*s,0))
    globe(alloy,(s*.498,-.443,-.199),(.224,.20,.167),2)
    globe(iron,(s*.069,-.668,-.142),(.078,.091,.135),2)
    for j in range(2):
        block(alloy,(s*(.105+.214*j),-.414,-.56+.073*j),(.186,.39,.48),.055,(9,0,0))
finish('skull',23,7)

shoe=[(-.86,0,.8),(-.92,0,-.19),(-.64,0,-.78),(0,0,-.99),(.64,0,-.78),(.92,0,-.19),(.86,0,.8)]
cord(alloy,shoe,.284)
for s in (-1,1):
    block(brass,(s*.86,0,.79),(.66,.54,.36),.075)
    for x,z in ((.925,.12),(.73,-.68)):
        globe(iron,(s*x,-.273,z),(.118,.053,.118),2)
finish('horseshoe',-11,15)

for name,m in [('blue_stone',silver),('red_stone',brass)]:
    block(iron,(0,0,0),(1.78,1.06,.62),.156)
    block(m,(0,0,.257),(1.78,1.05,.191),.088)
    for y in [-.27,0,.27]:
        block(iron,(0,y,.35),(1.29,.05,.052),.022,(0,0,-11))
    finish(name,29,32)

lathe(brass,[(-.77,.41),(-.66,.52),(-.53,.31),(.42,.31),(.52,.38),(.65,.30)],10)
for z,width in [(-.51,.36),(.42,.35),(.63,.29)]:
    ring(alloy,z,width,.12,10)
globe(sky,(0,0,.83),(.37,.37,.48),2)
for s in [-1,1]:
    cord(brass,[(.17*s,0,.58),(.52*s,0,.81),(.56*s,0,1.14)],.1)
    cord(bone,[(.29*s,0,.21),(.78*s,0,.44),(.91*s,0,.88)],.14)
finish('totem',11,8)

lathe(bone,[(-.44,.39),(-.25,.58),(.02,.83),(.16,.89),(.13,.64)],18)
ring(alloy,.14,.9,.085)
for j in range(4):
    a=pi*j*.5
    x,y=sin(a)*.36,cos(a)*.36
    globe(ivory,(x,y,.28),(.34,.36,.26))
    for i in range(3):
        cord(cloth,[(x-.19,y,.38),(x-.02,y+.06*i,.55),(x+.18,y,.48)],.031)
finish('dumplings',24,26)

for i,(x,d) in enumerate([(-.52,.289),(0,.364),(.49,.32)]):
    globe(turmeric,(x,0,.05),(.22,.19,d),2)
    cord(honey,[(x,0,.0),(x*.93,0,-.41),(x*1.07,0,-.83)],.08)
    for s in [-1,1]:
        cord(leaf,[(x,0,.24),(x+s*.1,0,.59),(x+s*.23,0,.68+.09*i)],.072)
finish('root',14,15)

for z in (-.12,.03,.18):
    block(ivory,(0,0,z),(1.21,.07,1.76),.035,(0,z*54,0))
block(iron,(0,-.056,.18),(1.07,.06,1.64),.027,(0,9,0))
globe(brass,(0,-.083,.18),(.417,.066,.417),3)
globe(iron,(.113,-.133,.271),(.326,.051,.326),3)
finish('moon',-19,18)

for s in [-1,1]:
    block(umber,(s*.447,0,.035),(.31,.18,1.38),.082,(0,-s*44,0))
    block(alloy,(s*.792,-.01,-.316),(.35,.19,.14),.045,(0,-s*44,0))
globe(brass,(0,0,.452),(.263,.129,.224),2)
globe(sky,(0,-.105,.452),(.135,.13,.135),2)
finish('boomerang',-13,28)
