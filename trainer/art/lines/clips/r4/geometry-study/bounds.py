import numpy as np
import json,struct
from pathlib import Path

def positions(file,key):
    p=Path('art/out')/(file+'.glb')
    raw=p.read_bytes()
    size=struct.unpack_from('<I',raw,12)[0]
    doc=json.loads(raw[20:size+20])
    mesh=doc['meshes'][next(n['mesh'] for n in doc['nodes'] if n['name']==key)]
    groups=[]
    for primitive in mesh['primitives']:
        a=doc['accessors'][primitive['attributes']['POSITION']]
        v=doc['bufferViews'][a['bufferView']]
        groups.append(np.ndarray((a['count'],3),'<f',raw,size+28+v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',12),4)))
    return np.concatenate(groups,axis=0).astype(np.float64)

s,c=np.sin(.5),np.cos(.5)
F=1117/2/np.tan(np.pi/6)*(160/267)
v=positions('target','Bellwether')*[-1,1,-1]+[0,0,2.32]
x,y,z=v.T
D=18-s*(y-1.2)-c*(1.42-z)
def bound(r):
    low=0
    high=100
    for _ in range(32):
        q=(low+high)/2
        err=np.max(F*np.abs(x)-q*D)+r*np.hypot(F,q)
        if err>0: low=q
        else: high=q
    return high
print('constant center horizontal bound',bound(0))
for item,center,start in [('mace',[0,0,.66],.43),('axe',[-.103,-.05,.58],.3)]:
    w=positions('weapons',item)
    head=w[w[:,2]>=start]
    R=np.linalg.norm(head-center,axis=1).max()
    print(item,'R',R,'max lateral',bound(R))
    for h in [1.2,1.35,1.5,1.6,1.8,2.2,2.4]:
        dx=bound(R)
        for reach in [2.1,2.4,2.7]:
            denom=18-s*(h-1.2)-c*(1.42-reach)
            upper=(600.28-558.5)*160/267+F*((h-1.2)*c-s*(1.42-reach))/denom
            print('y <=',h,'z <=',reach,'radial <',round(np.hypot(upper,dx),2))
