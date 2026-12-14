from pathlib import Path
import sys
sys.path.insert(0, str(Path.cwd() / 'art/lines/clips'))
from asset import *
from contact import *
scale = 160 / 267
def screen(p):
    p=np.asarray(p)
    x,y,z=p.T
    y=y-1.2
    z=1.42-z
    s=np.sin(.5)
    c=np.cos(.5)
    depth=18-y*s-z*c
    f=1117/2/np.tan(np.pi/6)/depth
    return np.array([864-f*x,558.5-f*(y*c-z*s)]).T

def center():
    return screen([0,1.15,0])

def radii(p):
    q=(screen(p)-center())*scale
    return np.column_stack((np.linalg.norm(q,axis=1),q))

def survey():
    print("body center", center())
    for name in ['weapons','target']:
        g=Glb(out/(name+'.glb'))
        print(name,[(n.get('name'),n.get('translation'),n.get('extras')) for n in g.nodes if n.get('name') in ('trail_tip','axe','mace','trail_base')])
        if name=='weapons':
            for item in ['mace','axe']:
                v,f=get_mesh(g,item)
                print(item, v.min(axis=0),v.max(axis=0))
                for z in np.arange(-.2,1.15,.1):
                    q=v[(v[:,2]>=z)&(v[:,2]<z+.1)]
                    if len(q)>0:
                        print(np.round(z,2),len(q),np.round(q.min(axis=0),3),np.round(q.max(axis=0),3),np.round(q.mean(axis=0),3))
        if name=='target':
            v,f=get_mesh(g,'Bellwether')
            v=v*[-1,1,-1]+[0,0,2.32]
            p=v[v[:,0]>0]
            for h in np.arange(.1,3.5,.1):
                q=p[(p[:,1]>h-.05)&(p[:,1]<=h+.05)]
                depths=[]
                for x in np.arange(0,1.51,.1):
                    s=q[(q[:,0]>=x-.05)&(q[:,0]<x+.05)]
                    if len(s): depths.append('%3d'%round(100*min(s[:,2])))
                    else: depths.append('  -')
                print('%3d'%round(h*100),' '.join(depths))
    asset=Glb(out/'warrior_clips.glb')
    target=Targets()
    rest=asset.world()
    for clip,times,tracks in asset.clips():
        name=clip['name']
        m=clip['extras']
        hands=m['trailHands']
        if not hands: continue
        b=round(m['markers']['contact']*30)
        for h in hands:
            bone='weapon_'+h
            world=lambda i: asset.world({k:{p:t[i] for p,t in a.items()} for k,a in tracks.items()})
            tip=[]; shoulder=[]; hips=[]; head=[]
            for i in range(len(times)):
                pose=world(i)
                d=pose[bone]@rest[bone].inverted()
                tip.append(d@target.tips[h])
                shoulder.append(pose['upper_arm_'+h].translation)
                hips.append(pose['hips'].translation)
                head.append(pose['head'].translation)
            print(name, h,'shoulder',np.round(shoulder[b],3),'hips',np.round(hips[b],3),'head',np.round(head[b],3),'tip',np.round(tip[b],3))
            print('  tip r',np.round(radii(tip)[b:b+5].T,2))
            print('  max',np.round(np.max(radii(tip),axis=0),2),'tip-to-shoulder reach',np.round(np.linalg.norm(np.array(shoulder)-np.array(tip),axis=1).max(),3))

if __name__ == '__main__': survey()
