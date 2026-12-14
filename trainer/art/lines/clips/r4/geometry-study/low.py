from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from survey import *
from pose import X,Y,Z,bound,align,vcm
from math import sqrt,degrees,radians,sin,cos,hypot
from random import randint as ri,seed
from collections import defaultdict
import heapq
seed(71)
target=Targets()
origin={b['name']:V(b['head']) for b in spec['bones']}
s=sin(.5)
c=cos(.5)
def proj(p):
    x,y,z=p
    z=1.42-z
    y-=1.2
    f=(1117/2/sqrt(1/3))*(160/267)/(18-y*s-z*c)
    return -f*x,(600.28-558.5)*160/267+f*(y*c-z*s)
def sub(u,v):
    return hypot(u[0]-v[0],u[1]-v[1])
def row(r):
    k,g,h,hand,p,w,q,d,tip,a,b,score,sign,depth,shoulder=r
    return ' '.join((str(k),g,h,hand,str(p),str(w),str(tuple(round(j,3) for j in q)),str(tuple(round(j,1) for j in d)),str(tuple(round(j,1) for j in tip)),str(round(a,1)),str(round(b,1)),str(round(score,2)),str(round(sign,2)),str(round(depth,3)),str(tuple(round(j,2) for j in shoulder))))
def run():
    directions={'r':-1,'l':1}
    modes=list(directions)
    heap=defaultdict(list)
    n=170000
    for idx in range(n):
        hand="r";sg=directions[hand]
        cross=1 if idx//2%2 else -1
        sign=-cross*sg
        x=ri(10,30)*sign
        h=ri(75,97)
        z=ri(14,32)
        yaw=-sg*ri(12,29) if cross>0 else -sg*ri(-1,15)
        ribs=-sg*ri(45,72) if cross>0 else -sg*ri(8,30)
        pitch=ri(22,43)
        bank=sg*ri(1,25) if cross>0 else sg*ri(-10,12)
        p=(x,h,z,yaw,ribs,pitch,bank)
        hip=vcm(x,h,z)
        side='_'+hand
        thigh=origin['thigh'+side]
        trunk=Y(yaw) @ Z(bank*.17)
        bad=False
        for gl,angle in [(1,0),(-1,20)]:
            sid='_l' if gl==1 else '_r'
            ankle=origin['toes'+sid]-origin['foot'+sid]
            base=V((.405*gl,.148,.184 if gl==1 else -.344))
            foot=base+Y(-3 if gl==1 else -12)@(ankle-Y(11*gl)@X(angle)@Y(-11*gl)@ankle)
            thigh=hip+trunk@(origin['thigh'+sid]-origin['hips'])
            if (thigh-foot).length>1.15: bad=True
        if bad: continue
        last='hips'
        q=trunk
        spine=hip.copy()
        for i,amount in enumerate([.21,.46,.76,1],1):
            name='spine_0'+str(i)
            spine+=q@(origin[name]-origin[last])
            q=Y(yaw+(ribs-yaw)*amount)@X(pitch*amount)@Z(bank*(.17+.83*amount))
            last=name
        clav='clavicle'+side
        clavpos=spine+q@(origin[clav]-origin[last])
        wx=sign*(ri(49,125) if cross>0 else ri(55,125))
        wy=ri(88,165)
        wz=ri(112,168)
        az=sign*(ri(-3,66) if cross>0 else ri(-12,67))
        el=ri(-35,25)
        cant=-sg*ri(-77,15) if cross>0 else -sg*ri(-62,63)
        lift=bound(6+(wy-154)*.16,1,23)
        reach=bound((wz-44)*.19,0,18)
        w=(wx,wy,wz,az,el,cant)
        shoulder=clavpos+q@Z(lift*sg)@Y(-sg*(4+reach))@(origin['upper_arm'+side]-origin[clav])
        pole=Y(ribs*.5)@V((sg*.91,-.78,-1.13))
        aim=vcm(wx,wy,wz)-shoulder
        axis=aim.normalized()
        d=min(aim.length,.90454)
        if d<.57: continue
        elbow=(pole-axis*axis.dot(pole)).normalized()
        a,b=.47038,.47016
        along=(a*a-b*b+d*d)/(2*d)
        bend=axis*along+elbow*sqrt(max(0,a*a-along*along))
        fore=axis*d-bend
        weapon=Y(az)@X(-el)@Z(cant)
        palm=weapon@X(16.260205)
        base=origin['weapon'+side]-origin['hand'+side]
        direction=palm@base
        bend=degrees(direction.angle(fore))
        limit=46
        if bend>limit:
            amount=(1-limit/bend)**1.24
            palm=Q().slerp(align(direction,fore),amount)@palm
        shaft=palm@base
        handpos=shoulder+axis*d
        grip=handpos+shaft
        head=V((0,0,.66)) if sg==-1 else V((-.103,-.05,.58))
        active=palm @ X(-.12)@Y(.24*sg)@X(-16.260205)
        pos=grip+active@head
        xy=proj(pos);hxy=proj(hip)
        radial=hypot(*xy)
        distance=sub(xy,hxy)
        if radial<48: continue
        near,normal,t,depth=target.tree.find_nearest(pos,.25)
        if near is None: continue
        if (pos-near).dot(normal)<0:depth=-depth
        if depth<.04: continue
        tip=grip+active@(V((0,0,.871)) if sg==-1 else V((-.158864,-.069226,.81205)))
        tipxy=proj(tip)
        newbend=degrees(shaft.angle(fore))
        penalty=max(0,newbend-51)*.65+max(0,bend-70)*.015+abs(depth-.14)*14
        scores={
          'wide': min(radial,distance,65)*2+abs(xy[0])*.75-penalty,
          'low': min(distance,67)*4-pos.y*28+abs(xy[0])*.25-penalty,
          'lowest': min(distance,60)*7-pos.y*36+abs(xy[0])*.25-penalty,
          'guardlow': min(radial,63)*7-pos.y*32+abs(xy[0])*.25-penalty,
          'guard': min(radial,61)*9-pos.y*32+abs(xy[0])*.25-penalty,
          'trunk': min(radial,distance,67)*4-h*.18-pos.y*12-penalty-abs(x)*.4,
        }
        for k,score in scores.items():
            key=(hand,'cross' if cross>0 else 'same',k)
            cand=(score,idx,p,w,pos,xy,tipxy,radial,distance,newbend,bend,depth,shoulder,grip,palm)
            if len(heap[key])<125: heapq.heappush(heap[key],cand)
            elif score>heap[key][0][0]: heapq.heapreplace(heap[key],cand)
    seen=set()
    for key in sorted(heap):
        n=0
        print(*key)
        for score,idx,p,w,pos,xy,tipxy,radial,distance,newbend,bend,depth,shoulder,grip,palm in sorted(heap[key],reverse=True):
            if idx in seen:continue
            hand=key[0];sg=directions[hand]
            deform=palm@X(-.12)@Y(.24*sg)
            m=deform.to_matrix().to_4x4()
            m.translation=grip-deform@origin['weapon_'+hand]
            hits=target.overlaps(hand,m)
            if not 15<=hits<=1800: continue
            seen.add(idx)
            print(row((hits,*key,p,w,pos,xy,tipxy,radial,distance,newbend,bend,depth,shoulder)),flush=True)
            n+=1
            if n==5: break
run()
