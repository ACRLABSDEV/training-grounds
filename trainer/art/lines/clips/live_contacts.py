import sys,json,math
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
sys.dont_write_bytecode=True
from asset import Glb,proof,visual,V,np
from contact import Target,get_mesh
from probe import views
from silhouette import digest
from mathutils.bvhtree import BVHTree


def check(paths):
    target=Target()
    gear=Glb(visual("weapons.glb"))
    models={k:get_mesh(gear,k) for k in ("axe","mace")}
    hashes={k:digest(visual(k+".glb"))[:12] for k in ("weapons","target")}
    d,yaw,pitch,y,_,_,_,_=views['play']
    boom=V((math.sin(yaw)*math.cos(pitch)*d,y+d*math.sin(pitch),math.cos(yaw)*math.cos(pitch)*d))
    allrows={}
    for p in paths:
        replay=json.loads(p.read_text())
        for key,h in hashes.items():
            assert replay["hashes"][key]==h,(p,key,h,replay["hashes"][key])
        rows=[]
        cache={}
        for shot in replay["snapshots"]:
            k=shot["name"]
            if k not in models:continue
            frame=shot["i"]
            if frame not in cache:
                posed=target.deform(shot["matrices"])
                cache={frame:BVHTree.FromPolygons(posed.tolist(),target.faces.tolist(),all_triangles=True)}
            dummy=cache[frame]
            local,faces=models[k]
            mat=np.array(shot["weapon"]).reshape(4,4).T
            world=local@mat[:3,:3].T+mat[:3,3]
            cap=local[:,2]>(.496 if k=="mace" else .298)
            carried=BVHTree.FromPolygons(world.tolist(),faces.tolist(),all_triangles=True)
            contacts=carried.overlap(dummy)
            refs=np.array([a for a,_ in contacts],int)
            metal=cap[faces[refs]].all(axis=1)
            position=shot["actor"]["position"]
            eye=boom+V([position[t] for t in "xyz"])
            seen=0
            pts=world[cap]
            for pt in pts[::max(1,len(pts)//128)]:
                ray=V(pt)-eye
                seen+=int(dummy.ray_cast(eye,ray,ray.length)[0] is None)
            vis=round(100*seen/len(pts[::max(1,len(pts)//128)]),2)
            tip=V(shot["tip"])
            ray=tip-eye
            front=dummy.ray_cast(eye,ray,ray.length)[3]
            hidden=round(1000*(ray.length-front),1) if front is not None else 0
            nearest=min((abs(nextshot['due']-shot['due']) for nextshot in replay["snapshots"] if nextshot is not shot),default=10)
            rows.append(dict(frame=frame,take=shot["take"],hand=shot["hand"],sampleLagMS=round((shot["t"]-shot["due"])*1000,2),nearestHitMS=round(nearest*1000,2),whole=len(contacts),metal=int(metal.sum()),percentUncovered=vis,tipBehindTargetMM=hidden))
        print(p.stem,'hits',len(rows),'whole',sum(r['whole']>0 for r in rows),'head',sum(r['metal']>0 for r in rows),'near',sum(r['nearestHitMS']<=120 for r in rows),'median',np.median([r['percentUncovered'] for r in rows]),'tip',sum(r['tipBehindTargetMM']==0 for r in rows),flush=True)
        for r in rows:
            if not r['metal'] or r['percentUncovered']<30:
                print(r,flush=True)
        allrows[p.stem]=dict(hashes=replay["hashes"],rows=rows)
    (proof/"live-contacts.json").write_text(json.dumps(allrows,indent=2))


if __name__=="__main__":
    check([Path(arg) for arg in sys.argv[sys.argv.index("--")+1:]])
