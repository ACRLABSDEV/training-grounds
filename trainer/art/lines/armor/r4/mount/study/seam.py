import sys,json,math
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path.insert(0,str(root))
from ribbons import transforms,dome,anchors,ends
from clasp import fixture
from math import pi,sin,cos
from mathutils.bvhtree import BVHTree
import numpy as np
import forge as f
def strap(k,u,v,d,radius,bulge,tip):
    a=u*2*pi
    h=.12+v*(1.345+.49*sin(a))
    n=[sin(a)*sin(h),cos(h),cos(a)*sin(h)]
    pos,w=dome(u,v,d)
    b=ends[k]+[0,0,-tip]
    q=f.P(pos,n,dict(zip(['pauldron_l','spine_04','upper_arm_l'],w)))
    r=f.P((-b[0],1.815+b[1],-.235-b[2]),-f.Z,'spine_04')
    c=q.mix(r,.5).slide(-f.Z*bulge)
    g=f.Mesh('strap')
    g.pipe([q,c,r],radius,f.dark,8)
    g.stud(r,.012,f.rimsteel)
    g.stud(q,.011,f.bronze)
    return g
def plate(k,length):
    _,orient=fixture()
    g=f.Mesh('mount')
    ref=f.P(anchors[k],-orient[:,2])
    g.disk(ref,[(-.012,.027),(.012,.029),(length,.024)],f.rimsteel,8,up=orient[:,1])
    return g
def xyz(g):
    return np.asarray(g.xyz)[:,[0,2,1]]*[1,1,-1]
def faces(g):
    return [[q[0],q[j],q[j+1]] for q in g.faces for j in range(1,len(q)-1)]
def bind(g):
    p=np.column_stack([xyz(g),np.ones(len(g.xyz))])
    a=np.array([[e.get(n,0.) if isinstance(e,dict) else float(n==e) for n in ('pauldron_l','spine_04','upper_arm_l')] for e in g.weights])
    tri=faces(g)
    weighted=p[:,None,:]*a[:,:,None]
    def bvh(mat):
        pts=np.einsum('nkj,kij->ni',weighted,mat)
        return BVHTree.FromPolygons(pts.tolist(),tri,all_triangles=True),pts
    return bvh
def test():
    layouts=[
        ((.40,.89,.052,.007),(.40,.66,.037,.009),.009),
        ((.405,.76,.053,.010),(.41,.63,.045,.010),.009),
        ((.41,.84,.057,.008),(.41,.60,.048,.008),.009),
        ((.41,.84,.057,.008),(.41,.60,.048,.008),.0),
        ((.4,.89,.052,.007),(.4,.66,.037,.007),.0),
        ((.41,.84,.057,.010),(.41,.60,.048,.010),.009),
    ]
    lengths=[.022,.019,.018,.017,.016]
    links=[(bind(strap(0,*a,b,0)),bind(strap(1,*c,b,0))) for a,c,b in layouts]
    plates=[[BVHTree.FromPolygons(xyz(g).tolist(),faces(g),all_triangles=True) for g in (plate(0,h),plate(1,h))] for h in lengths]
    counts=np.zeros((len(layouts),1+len(lengths)*2),int)
    failures=[{} for _ in links]
    for i,(tag,back,mat) in enumerate(transforms('all',60)):
        mats=np.array([mat[n] for n in ('pauldron_l','spine_04','upper_arm_l')])
        for j,(lower,upper) in enumerate(links):
            a,pa=lower(mats)
            b,pb=upper(mats)
            if a.overlap(b):
                counts[j,0]+=1
                failures[j].setdefault('link',tag)
            for m,(p,q) in enumerate(plates):
                for k,(s,t) in enumerate(((a,p),(b,q))):
                    if s.overlap(t):
                        counts[j,1+m*2+k]+=1
                        failures[j].setdefault(f'{lengths[m]}_{k}',tag)
    print('frames',i+1,flush=True)
    for config,total,row in zip(layouts,counts,failures):
        print(config,total,row,flush=True)
    (root/'seam-hits.json').write_text(json.dumps(dict(frames=i+1,layouts=layouts,lengths=lengths,counts=counts.tolist(),first=failures),indent=1))
if __name__=='__main__':test()
