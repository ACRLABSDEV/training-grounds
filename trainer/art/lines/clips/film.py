from pathlib import Path
import time
import sys
import json

here=Path(__file__).resolve().parent
eyes=here.parents[2]/'.eyes'
tables=json.loads((here.parents[1]/'out/manifest.d/clips.json').read_text())['assets']['warriorClips']['clips']
request=sys.argv[1]
view=sys.argv[2]
out=here/'r4'/request
out.mkdir(exist_ok=True,parents=True)
cameras={
    'critic':dict(distance=18,yaw=0,pitch=.5,height=1.2,fov=60,lookAt=[0,0,.9]),
    'stage':'play',
    'side':dict(distance=6.35,yaw=1.57,pitch=.1,height=1.48,fov=46,lookAt=[0,0,1.1]),
    'front':'warrior_front',
    'back':'warrior_back',
    'profile':'warrior_side',
}
sizes={'critic':(1728,1117,684,402,360,334),'stage':(1728,1117,732,411,264,260),'side':(864,558,148,15,556,492),'front':(864,558,66,0,732,558),'back':(864,558,66,0,732,558),'profile':(864,558,64,0,736,558)}
w,h,x,y,cw,ch=sizes[view]
crop=dict(x=x,y=y,width=cw,height=ch)
fixed='moving' not in sys.argv
meta=dict(view=view,crop=crop,request=request,target='idle 0' if fixed else 'natural idle',names={})
steps=[dict(do='open',query='?duration=120',quiet=True),dict(do='viewport',w=w,h=h,quiet=True)]
def js(expr):
    steps.append(dict(do='eval',js=expr))
def frames(n,prefix,dt=1/30):
    steps.append(dict(do='frames',count=n,dt=dt,prefix=prefix,dir=str(out),clip=crop,quality=99))

js('window.__trainer.freeze(true);__trainer.hud(false);__trainer.view('+json.dumps(cameras[view])+');__trainer.stats().triangles')
js('Promise.all(["warrior_clips","warrior_armor","warrior_body","weapons","target"].map(async x=>{const b=await (await fetch("/assets/"+x+".glb")).arrayBuffer(); return [x,b.byteLength, Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),v=>v.toString(16).padStart(2,"0")).join("")]}))')
if fixed: js('__trainer.pose("target","idle",0);true')
js('__trainer.pose("warrior","idle_combat",0);true')
frames(1,'guard',0)
if view=='side':
    js('__trainer.view('+json.dumps(dict(cameras[view],yaw=-1.57))+');true')
    frames(1,'guard_oh',0)
selection=[n for n in sys.argv[3:] if n in tables] or [n for n,v in tables.items() if v['trailHands'] and n not in ['rend','overpower','whirlwind']]
for name in selection:
    row=tables[name]
    c=round(row['markers']['contact']*30)
    n=round(row['length']*30)
    a,b=1,n
    if 'impact' in sys.argv: a,b=max(1,c-4),min(n,max(c+5,round(row['markers']['trail_end']*30)))
    if 'hit' in sys.argv: a,b=c,c
    if 'short' in sys.argv: a,b=max(1,c-6),min(n,c+8)
    if 'sweep' in sys.argv and row['trailHands']: a,b=max(1,round(row['markers']['trail_start']*30)-1),round(row['markers']['trail_end']*30)+1
    if view=='side':
        cam=dict(cameras[view],yaw=-1.57 if name.startswith('attack_oh') else 1.57)
        js('__trainer.view('+json.dumps(cam)+')')
    js(f'__trainer.play("warrior","{name}");__trainer.fastForward({a-1}/30);true')
    frames(b-a+1,name)
    meta['names'][name]=dict(start=a,last=b,contact=c,end=n,trail=[round(row['markers'][k]*30) for k in ['trail_start','trail_end']])
(out/'frames.json').write_text(json.dumps(meta,indent=2))
file=eyes/'requests'/request
assert len(steps)<400 and not file.with_suffix('.json').exists() and not (eyes/'taken'/file.with_suffix('.json').name).exists()
file.with_suffix('.tmp').write_text(json.dumps(dict(video=False,steps=steps)))
file.with_suffix('.tmp').rename(file.with_suffix('.json'))
done=eyes/'results'/request/'done.json'
for _ in range(90):
    if done.exists():
        print(done.read_text(),flush=True)
        assert json.loads(done.read_text())['ok']
        assert len(list(out.glob('*.jpg')))==sum(s.get('count',0) for s in steps)
        print((done.parent/'drive.out').read_text()[:1000], flush=True)
        break
    time.sleep(2)
else:
    raise RuntimeError(request)
