from forge import *

def ease(t):
    t=clamp(t)
    return t*t*(3-2*t)

def at(y,points):
    if y<=points[0][0]:return points[0][1:]
    for a,b in zip(points,points[1:]):
        if y<=b[0]:
            t=clamp((y-a[0])/(b[0]-a[0]))
            return tuple(lerp(j,k,t) for j,k in zip(a[1:],b[1:]))
    return points[-1][1:]

def hood(spec):
    bones={b["name"]:b for b in spec["bones"]}
    def bone(b,key="head"):return V(bones[b][key])
    hip=bone("hips").y
    belt=bone("spine_01").y
    rib=bone("spine_02").y
    shoulder=bone("upper_arm_l")
    high=bone("spine_04","tail").y
    half=shoulder.x
    root=bone("braid_01")
    links=[bone("braid_0"+str(i)) for i in range(1,5)]
    tip=bone("braid_04","tail")
    d=abs(spec["sockets"]["back"]["position"][2])
    sy=(root.y-hip)/1.091
    height=root.y+.03*sy
    profile=[
        (hip,1.07,1.82,1.49,.0),
        (belt,1.062,1.849,1.435,.02),
        (rib,1.119,2.075,1.49,.124),
        (tip.y,1.165,2.249,1.55,.212),
        (bone("spine_04").y,1.187,2.116,1.312,.36),
        (links[3].y,1.185,1.928,1.246,.397),
        (high,1.035,1.873,1.167,.426),
        (links[2].y,.566,1.514,1.108,.547),
        (links[1].y,.538,.981,.186,.84),
        (height,.421,.573,-.101,1.)]
    levels=[(hip,"hips"),(belt,"spine_01"),(rib,"spine_02"),(tip.y,"spine_03"),(bone("spine_04").y,"spine_04"),(high,"spine_04"),(links[2].y,"neck"),(links[1].y,"head"),(height,"head")]
    knots=[(hip,"braid_04")]
    for i in [3,2,1,0]:
        b=links[i]
        nxt=links[i-1] if i else b
        prev=links[i+1] if i<3 else tip
        key="braid_0"+str(i+1)
        knots.append((b.y*.64+prev.y*.36,key))
        if i:knots.append((b.y*.64+nxt.y*.36,"braid_0"+str(i)))
        else:knots.append((height,"head"))
    def shell(a,y):
        w,z,lip,t=at(y,profile)
        nape=ease((y-high+.045*sy)/(.29*sy))
        edge=abs(a)
        angle=a*1.39
        x=w*half*lerp(a,sin(angle)/sin(1.39),nape)
        bow=lerp(edge**2.39,(1-cos(angle))/(1-cos(1.39)),nape)
        wing=ease((y-rib)/(.151*sy))*ease((links[1].y-y)/(.186*sy))
        z=-d*(lerp(z,lip,bow)+wing*(.043+.887*ease(a*1.38)+.431*max(0,-a)))
        z-=.017*sy*ease((y-links[1].y)/(.09*sy))*(1-.45*edge**2)
        n=V((.94*a,.36*nape,-1+.41*nape*edge))
        mix=t*(1-.614*edge**2*(1-nape))
        wt=blend(ramp(y,levels),ramp(y,knots),mix)
        wt=blend(wt,"spine_04",ease((a-.28)/.52)*ease((y-hip)/(.19*sy))*ease((shoulder.y-y)/(.189*sy)))
        return P((x,y,z),n,wt)
    return shell,height


