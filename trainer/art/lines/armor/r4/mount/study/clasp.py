import sys,json,math
from pathlib import Path
sys.dont_write_bytecode=True
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
sys.path[:0]=[str(root)]
import numpy as np
from mount import out,GLB,Surface,frames
def fixture():
    d=json.load(open(out/'manifest.d/armor.json'))['assets']['weapons']['trails']['ranged']
    origin=np.array(d['trail_base'])
    direction=origin-d['trail_tip']
    direction/=np.linalg.norm(direction)
    side=np.cross(direction,[0,0,1])
    side/=np.linalg.norm(side)
    matrix=np.array([side,direction,np.cross(side,direction)]).T
    return origin,matrix
def suggestions():
    base,rot=fixture()
    table=np.load(root/'space-all-30-new.npz')
    origin=table['origin']
    z=table['distance']
    print(base,rot)
    for y in [8,10,12,14,16,18,20,22,24,26]:
        print('y',y,'    |',''.join(f'{v:4d}' for v in range(-68,-49,2)))
        for h in range(6,-7,-2):
            a=np.arange(-68,-49,2)
            v=z[a+98,y+52,h+34]
            print(f'     {h:3d}|',''.join(f'{k:4.1f}' for k in v))
    for y in [.018,.138]:
        print('P',y,base+rot@[0,y,-.024])
if __name__=='__main__':suggestions()
