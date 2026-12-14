import sys,struct,json
from pathlib import Path
import numpy as np
f=Path(__file__).resolve().parent
src=f/'probe.glb'
with src.open("rb") as stream:
    n=struct.unpack("<5I",stream.read(20))[3]
    g=json.loads(stream.read(n))
    stream.read(8)
    data=stream.read()
def rows(idx):
    a=g['accessors'][idx]
    b=g['bufferViews'][a['bufferView']]
    return np.frombuffer(data,dtype='<f4',count=a['count']*4,offset=b['byteOffset']).reshape(-1,4)
for a in g['animations']:
    c=round(30*a["extras"]["markers"]["contact"])
    side=(a['extras']['trailHands'] or ['r'])[0]
    angles={}
    for ch in a['channels']:
        name=g['nodes'][ch['target']['node']]['name']
        if name not in (b+'_'+side for b in ('upper_arm','forearm','hand')):continue
        vals=rows(a['samplers'][ch['sampler']]['output'])
        angles[name]=np.rad2deg(2*np.arccos(np.minimum(1,np.abs((vals*vals[:1]).sum(1))))).round().astype(int)
    print(a['name'],[(k,v[c-2:c+3].tolist()) for k,v in angles.items()])
