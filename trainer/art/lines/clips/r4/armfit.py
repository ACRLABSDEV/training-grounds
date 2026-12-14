import sys
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from probe import *
from pose import X,Y,Z,bound,align,vcm,wrist_roll,Q,foot
from math import sqrt,degrees,radians,hypot,acos
from random import randint as ri,seed
from collections import defaultdict
import heapq
seed(273)
target=Targets()
rig=Glb(out/'warrior_rig.glb')
man=actor_for(rig)
hand='r'
sg=-1
side='_'+hand
clav='clavicle'+side
up='upper_arm'+side
lo='forearm'+side
grip='hand'+side
u,v=man.dirs[up],man.dirs[lo]
a,b=u.length,v.length
org=man.origins
base=org['weapon'+side]-org[grip]
tip=V(caps[hand])
take=body['attack_mh']
man.frame(take,0)
def start(p):
    x,h,z,yaw,ribs,pitch,bank=p
    head=vcm(x,h,z)
    q=Y(yaw) @ Z(bank*.17)
    for sgn,heel,tag in [(1,0,'_l'),(-1,23,'_r')]:
        plant=foot(take,0,sgn,heel,man.dirs['foot'+tag])[0]
        thigh=head+q@(org['thigh'+tag]-org['hips'])
        if (thigh-plant).length>1.15:return None
    last='hips'
    for i,amount in enumerate([.21,.46,.76,1],1):
        name='spine_0'+str(i)
        head+=q@(org[name]-org[last])
        q=Y(yaw+(ribs-yaw)*amount)@X(pitch*amount)@Z(bank*(.17+.83*amount))
        last=name
    return head+q@(org[clav]-org[last]),q
def local(cl,upper,lower,palm):
    return [cl.inverted()@upper,upper.inverted()@lower,lower.inverted()@palm]
ref=local(*[man.deform[k] for k in [clav,up,lo,grip]])
def screen(x,y,z):
    y-=1.2
    z=1.42-z
    f=(1117/2/sqrt(1/3))*.599/(18-y*sin(.5)-z*cos(.5))
    return -f*x,(600-558.5)*.599+f*(y*cos(.5)-z*sin(.5))
def run():
    top=defaultdict(list)
    n=160000
    candidates=0
    for i in range(n):
        p=(ri(-7,7),ri(94,105),ri(15,31),ri(-5,11),ri(-6,24),ri(18,39),ri(-10,10))
        valid=start(p)
        if not valid:continue
        cl,q=valid
        ribs=p[4]
        wx,wy,wz,az,el,cant=w=(ri(-89,-11),ri(141,197),ri(94,141),ri(-49,51),ri(24,74),ri(-65,45))
        lift=bound(6+(wy-154)*.16,1,23)
        reach=bound((wz-44)*.19,0,18)
        cq=q@Z(lift*sg)@Y(-sg*(4+reach))
        shoulder=cl+cq@(org[up]-org[clav])
        axis=vcm(wx,wy,wz)-shoulder
        d=min(axis.length,a+b-.036)
        axis.normalize()
        polelevel=ri(0,4)/4
        pole=(Y(ribs*.5)@V((sg*.91,-.78,-1.13))).lerp(Y(ribs*.85)@V((sg*.73,-1.06,-.32)),polelevel)
        elbow=(pole-axis*axis.dot(pole)).normalized()
        along=(a*a-b*b+d*d)/(2*d)
        bend=axis*along+elbow*sqrt(max(0,a*a-along*along))
        fore=axis*d-bend
        palm=Y(az)@X(-el)@Z(cant)@X(16.260205)
        direction=palm@base
        angle=degrees(direction.angle(fore))
        if angle>46:
            palm=Q().slerp(align(direction,fore),(1-46/angle)**1.24)@palm
        grippos=shoulder+axis*d+palm@base
        deform=palm@X(-.12)@Y(.24*sg)
        pos=grippos+deform@X(-16.260205)@tip
        x,y,z=pos
        if z<1.45 or x>.43: continue
        xy=screen(x,y,z)
        hxy=screen(*vcm(*p[:3]))
        rad=hypot(*xy)
        r=hypot(xy[0]-hxy[0],xy[1]-hxy[1])
        if min(rad,r)<62:continue
        near,normal,_,depth=target.tree.find_nearest(pos,.22)
        if near is None or (pos-near).dot(normal)<0 or depth<.03 or depth>.2:continue
        hintlevel=ri(0,4)/4
        hint=Y(ribs*(.55+.35*hintlevel))@X(-hintlevel*bound(64+(wy-170)*.32,40,90))
        upper=align(hint@u,bend)@hint
        lower=align(hint@v,fore)@hint
        twist=bound(wrist_roll(lower,palm,fore),-95,95)
        lower=Q(fore,radians(twist*.33))@lower
        angles=[degrees(acos(min(1,abs(k.dot(v)))))*2 for k,v in zip(ref,local(cq,upper,lower,palm))]
        candidates+=1
        score=max(angles)+max(0,68-rad)*1.65+abs(xy[0])*0.05+abs(depth-.11)*24+max(0,abs(ribs)-10)*.07
        if d<.60:score+=10
        kind='center' if abs(x)<.44 else 'side'
        cand=(-score,i,p,w,polelevel,hintlevel,pos,tuple(round(q,1) for q in xy),round(rad,2),round(r,2),tuple(round(y,2) for y in angles),grippos,deform)
        if len(top[kind])<80:heapq.heappush(top[kind],cand)
        elif -score>top[kind][0][0]:heapq.heapreplace(top[kind],cand)
    print(candidates)
    for key,ls in top.items():
        count=0
        for r in sorted(ls,reverse=True):
            m=r[-1].to_matrix().to_4x4()
            m.translation=r[-2]-r[-1]@org['weapon_'+hand]
            hits=target.overlaps(hand,m)
            if not hits:continue
            print(key,hits,*r[2:-2],flush=True)
            count+=1
            if count>=15:break
run()
