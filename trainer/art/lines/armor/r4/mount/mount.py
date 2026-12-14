import sys,json,time,subprocess,math
from pathlib import Path
sys.dont_write_bytecode=True
root = Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent/'contacts'))
import check
from check import Surface, GLB, BVHTree, checked_poses
import numpy as np
out=root.parents[3]/'out'
base=root.parent/'base'
def frames(sweep='whirlwind',fps=60,current=False,cape=False):
    folder=out if current else base
    armor=json.load(open((folder/'manifest.d' if current else folder)/'armor.json'))['assets']
    body=json.load(open(out/'manifest.d/body.json'))['assets']['warriorBody']
    clips=json.load(open(out/'manifest.d/clips.json'))['assets']['warriorClips']
    poses=checked_poses(clips['clips'],sweep,fps)
    result=subprocess.run(['node',str(root.parent/'contacts/sample.mjs'),str(out/clips['path']),str(out/'skeleton.json')],input=json.dumps(poses).encode(),stdout=subprocess.PIPE,check=True)
    it=iter(result.stdout.splitlines())
    meta=json.loads(next(it))
    names=meta['names']
    sockets=meta['mounts']
    getter=lambda k:len(names)+sockets.index(k)
    skin=GLB(out/body['path'])
    gear=GLB(folder/'warrior_armor.glb')
    held=GLB(folder/'weapons.glb')
    for glb in skin,gear:glb.bind(names)
    hidden={m for arm in armor['warriorArmor']['slots'].values() for key in arm['hides'] for m in body['regions'][key]}
    forms={n:Surface(skin,n) for n in skin.meshes if n not in hidden}
    forms.update({n:Surface(gear,n) for n in gear.meshes if n!='armor_back' or current or cape})
    forms.update({v['model']:Surface(held,v['model'],getter(v['socket'])) for v in armor['weapons']['slots'].values() if v['socket']!='back'})
    for (label,t),line in zip(poses,it):
        world=np.array(json.loads(line)).reshape(-1,4,4).transpose((0,2,1))
        back=world[getter('back')]
        world=np.linalg.inv(back)@world
        mat={m:m.matrices(world) for m in (skin,gear)}
        hide=clips['clips'][label].get('prop',{}).get('hideWeapon')
        active=dict(forms)
        if hide and hide[0]<=t<hide[1]:active.pop('mace')
        for ob in active.values():ob.update(world,mat)
        yield f'{label}@{t:.4f}',back,active

def profile(sweep,fps,current=False):
    step=.01
    d=np.full((111,181),-1.,dtype='f')
    which={}
    for label,back,active in frames(sweep,fps,current):
        for name,obj in active.items():
            if obj.low[0]>0 or obj.high[1]<-.61 or obj.high[2]<-.35:continue
            p=obj.xyz
            ix=np.round(-p[:,0]/step).astype(int)
            iy=np.round(p[:,1]/step).astype(int)+60
            valid=(ix>=0)&(ix<=110)&(iy>=0)&(iy<=180)
            np.maximum.at(d,(ix[valid],iy[valid]),p[valid,2])
            dw=which.setdefault(name,np.full_like(d,-1.))
            np.maximum.at(dw,(ix[valid],iy[valid]),p[valid,2])
    pad=6
    def grow(obj):
        res=np.full_like(obj,-1.)
        obj=np.pad(obj,pad,constant_values=-1.)
        for a in range(-pad,pad+1):
            for b in range(-pad,pad+1):
                if a*a+b*b>pad*pad:continue
                np.maximum(res,obj[pad+a:pad+a+111,pad+b:pad+b+181]+math.sqrt(pad*pad-a*a-b*b)*step,out=res)
        return res
    labels=list(which)
    sectors=np.stack([grow(which[k]) for k in labels])
    route=sectors.argmax(axis=0)
    z=grow(d)
    print('Profile:',len(labels),labels)
    print('height|'+''.join(f' {x:4}' for x in range(20,86,5)))
    for y in range(80,-46,-5):
        print(f'{y:5} |'+''.join(f' {int(z[x,y+60]*100):4}' for x in range(20,86,5)))
    print('height|'+''.join(f' {x:4}' for x in range(20,86,5)))
    for y in range(80,-46,-5):
        print(f'{y:5} |'+''.join(f' {route[x,y+60]:4}' if z[x,y+60]>-.35 else '    .' for x in range(20,86,5)))
    np.savez_compressed(root/'study'/f'profile-{sweep}-{fps}.npz',z=z,route=route,labels=labels,sectors=sectors)
if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    profile(args[0] if args else 'whirlwind',int(args[1]) if len(args)>1 else 60,'current' in args)

