from carving import *
from mathutils import Euler

ANCHORS = {
    'numbers': ('plinth',(0,-.12,4.95)),
    'nameplate': ('plinth',(0,0,4.55)),
    'impact_l': ('dent_l',HEART-.311*X+OUT*.231),
    'impact_r': ('dent_r',HEART+.311*X+OUT*.231),
    'impact_c': ('pad',HEART+OUT*.226),
    'debuff': ('yoke',(.475,-.493,2.179))
}
FRAMES = dict(idle=180,glance=7,hit_light_l=10,hit_light_r=12,hit_heavy=15,hit_crit=18,
              hit_spin=17,execute=18,dodge=16,beaten=15,defeated=48,reset=24)


def skeleton():
    joints = [('plinth',V(),None),('bearing',Z*.702,'plinth'),('rock',Z*PIVOT,'bearing'),('yoke',Z*1.763,'rock'),
              ('mask',(0,0,2.45),'yoke'),('pad',HEART,'yoke')]
    for k,s in SIDES:
        joints.append(('shard_'+s,(k*.957,-.092,3.042),'mask'))
        joints.extend([('dent_'+s,HEART+.311*k*X,'pad'),('strap_'+s,(k*.898,-.225,1.893),'yoke'),('fray_'+s,(k*.987,-.265,1.46),'strap_'+s),
                       ('chain_'+s,(k*1.293,0,1.903),'yoke'),('bob_'+s,(k*1.293,0,1.5),'chain_'+s)])
    rig = bpy.data.objects.new('The Bellwether',bpy.data.armatures.new('Rocker'))
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for label,pos,parent in joints:
        b = rig.data.edit_bones.new(label)
        b.head = pos
        b.tail = V(pos)+Y*.09
        if parent:
            b.parent = rig.data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.context.view_layer.update()
    for label,(parent,p) in ANCHORS.items():
        e = bpy.data.objects.new(label,None)
        bpy.context.collection.objects.link(e)
        e.parent = rig
        e.parent_type = 'BONE'
        e.parent_bone = parent
        e.location = V(p)-rig.data.bones[parent].tail_local
    return rig


def pulse(t,points):
    if t<points[0][0] or t>points[-1][0]:
        return 0
    for (a,u),(b,v) in zip(points,points[1:]):
        if t<=b:
            return u+(v-u)*ease((t-a)/(b-a))
    return points[-1][1]


def fall(f):
    def path(*keys):
        return pulse(f,keys)
    drop = 19 + 81*((f-5)/11)**1.65 if 5<f<16 else path((0,3),(3,18),(5,19),(16,100),(19,93),(22,99),(26,97),(31,98),(48,98))
    curl = path((0,0),(3,8),(7,-5),(12,-3),(16,0),(18,-4),(22,0),(26,-1),(30,0),(48,0))
    yaw = path((0,-2),(5,-28),(10,-32),(16,-25),(22,-23),(35,-24),(48,-24))
    nod = path((0,0),(3,10),(6,-6),(12,8),(16,0),(18,11),(22,1),(26,6),(34,4),(48,4))
    cant = path((0,1.3),(5,15),(9,12),(15,0),(48,0))
    angles = {'rock':(-drop,cant,yaw),'yoke':(curl,0,0),'mask':(nod,-nod*.65,-nod*.41)}
    for k,s in SIDES:
        throw = path((0,0),(5,10),(10,24),(14,49),(16,61),(20,69),(26,60),(31,60.1),(35,59.3),(48,58.4))
        sway = path((0,0),(5,-18),(11,-37),(16,-12),(22,26),(29,-13),(37,7),(44,-2),(48,0))
        fold = path((0,0),(6,-26),(13,-48),(18,30),(23,-24),(30,14),(37,-7),(42,3),(48,0))
        angles['chain_'+s] = (drop-curl+sway, -k*throw,0)
        angles['bob_'+s] = (fold*.34,k*fold*.13,fold*.72)
        angles['strap_'+s] = (drop-curl+fold,-k*(throw*.31+fold*.22),fold*k*.56)
        gather = path((0,0),(12,0),(16,86),(17,93),(19,97),(23,66),(27,77),(31,85),(37,69),(42,74),(48,69))
        angles['fray_'+s] = (sway*.38-gather,-k*(8+fold*.38),k*(fold-sway))
    return angles,V()


def pose(name,f):
    end = FRAMES[name]
    if name=='defeated':
        return fall(f)
    if name=='beaten':
        a = ease(f/end)
        angles = {'rock':(6*a,10*a,-14*a),'yoke':(5*a,4*a,-6*a),'mask':(23*a,-14*a,16*a)}
        for k,s in SIDES:
            angles['strap_'+s] = (-9*a,(12-6*k)*a,20*k*a)
            angles['fray_'+s] = (13*k*a,-9*k*a,11*a)
            angles['chain_'+s] = (-10*a,-13*a,7*k*a)
        return angles,V()
    if f==end:
        return {},V()
    if name=='idle':
        t = tau*f/end
        a,b,c,d = sin(t),sin(2*t),sin(3*t),sin(5*t)
        angles = {'rock':(1.65*a+.54*c,2.63*b-.85*a,1.9*a),'yoke':(.68*b,.58*c,3.22*a+.83*d),
                  'mask':(-2.65*b-.8*d,2*a,-3*a+1.08*c)}
        for k,s in SIDES:
            angles['strap_'+s] = (4.65*b+k*3*c,2*a+k*d,5*k*c)
            angles['fray_'+s] = (7*c-4*b+k*d,4.12*b,10*b+k*3*d)
            angles['chain_'+s] = (2.4*b+k*2.44*a,3.61*c-2*b,6.2*a)
            angles['bob_'+s] = (3.5*d,2.55*b,7.82*b)
        return angles,V()
    if name=='reset':
        a = pulse(f,[(0,0),(5,.41),(7,.37),(12,-.17),(17,.036),(22,0)])
        b = pulse(f,[(0,0),(7,.36),(13,-.31),(19,.088),(24,0)])
        angles = {'rock':(38*a,7*a,-6*a),'yoke':(3*a,0,-6*b),'mask':(8*b,4*b,2*b)}
        for k,s in SIDES:
            angles['strap_'+s] = (-31*b,-k*6*b,4*k*a)
            angles['fray_'+s] = (-8*a,0,10*k*b)
            angles['chain_'+s] = (-39*b,7*a,9*k*a)
            angles['bob_'+s] = (-12*(b-a),1.5*b,-8*b)
        return angles,V()
    pitch,roll,turn,weight = {
        'glance':(-1.25,1.26,-5,.21),'hit_light_l':(-4.7,3.4,-12,.56),
        'hit_light_r':(-6.7,-9.6,15,.68),'hit_heavy':(-18.7,7.6,-8.5,.92),
        'hit_crit':(-23,14.5,-19,1.16),'hit_spin':(-6.4,7.7,-39,.88),
        'execute':(-17,11,-12,1.03),'dodge':(-4,16,59,.97)
    }[name]
    spin = name=='hit_spin'
    slam = name=='execute'
    t = 2+(f-2)*12/(end-2) if f>2 else f
    a = pulse(t,[(0,.109),(1,.71),(2,1),(3,.955),(6.5,-.243),(10,.069),(14,0)])
    if name=='dodge':
        a = pulse(f,[(0,.095),(3,.87),(5,1),(7,.97),(12,-.11),(16,0)])
    if name=='hit_heavy':
        a = pulse(f,[(0,.14),(1,.65),(2,.93),(4,1),(6,.83),(10,-.17),(15,0)])
    if name=='hit_crit':
        a = pulse(f,[(0,.17),(1,.77),(2,1),(4,.955),(9,-.33),(13,.13),(18,0)])
    yaw = pulse(t,[(0,.11),(1,.56),(2,.92),(3.35,1),(7,-.31),(10.8,.096),(14,0)]) if spin else a
    recoil = pulse(t,[(0,.13),(1,1),(2,.79),(4,.07),(6,-.48),(9,.138),(12,-.04),(14,0)])
    lag = pulse(t,[(0,0),(1,.08),(3,.92),(4,1),(7,-.43),(10.5,.18),(14,0)])
    swing = pulse(t,[(0,0),(1,.23),(4,1),(8,-.57),(11.3,.24),(14,0)])
    tail = pulse(t,[(0,0),(2,.2),(5.4,1),(9.4,-.46),(12,.185),(14,0)])
    squish = pulse(f,[(0,.71),(1,1),(2,.74),(4,.09),(6,0)])
    if name=='dodge':
        squish = 0
    angles = {'rock':(pitch*a,roll*a,.63*turn*yaw),
              'yoke':(weight*(7.4 if slam else 1)*recoil,roll*.085*lag,.37*turn*yaw),
              'mask':(weight*(3.2*recoil+(7 if slam else -3.3)*lag),-roll*.37*recoil,-turn*.178*recoil),
              'pad':(-.8*squish,0,turn*.026*squish)}
    for k,s in SIDES:
        lever = pitch*.58-k*turn*.59
        angles['strap_'+s] = (lever*swing,-k*(5*weight+roll*.19)*swing,5.6*k*lag)
        angles['fray_'+s] = (.72*lever*tail,-k*5*tail,k*8*tail)
        angles['chain_'+s] = (lever*lag,-k*4.1*weight*lag,-k*7*swing)
        angles['bob_'+s] = (lever*.48*tail,-k*3*weight*tail,k*13*lag)
    return angles,(-OUT*.063-Z*(.018 if slam else 0))*weight*squish


def animate(rig):
    animation = rig.animation_data_create()
    for name,last in FRAMES.items():
        action = bpy.data.actions.new(name)
        action.use_fake_user = True
        animation.action = action
        for f in range(last+1):
            angles,offset = pose(name,f)
            for b in rig.pose.bones:
                b.rotation_quaternion = Euler(tuple(map(radians,angles.get(b.name,(0,0,0)))), 'ZYX' if b.name.startswith('chain') and name=='defeated' else 'XYZ').to_quaternion()
                b.keyframe_insert('rotation_quaternion',frame=f)
            pad = rig.pose.bones['pad']
            side = name.startswith('hit_light')
            pad.location = offset*(.51 if side else 1)
            pad.keyframe_insert('location',frame=f)
            for k,s in SIDES:
                dent = rig.pose.bones['dent_'+s]
                if side:
                    dent.location = offset*(1.32 if name.endswith(s) else -.47)
                elif name=='hit_spin':
                    dent.location = offset*(-.07-k*.43*cos(pi*min(1,f/3)))
                else:
                    dent.location = -.49*offset
                dent.keyframe_insert('location',frame=f)
        animation.action = None
    bpy.context.view_layer.update()
