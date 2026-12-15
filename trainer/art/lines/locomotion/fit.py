import sys

sys.dont_write_bytecode = True

from coverage import File, proof, np, json, camera


def measure():
    armor=File("warrior_armor.glb").load()
    motion=File("warrior_locomotion.glb")
    clips={a["name"]:a for a in motion.doc["animations"]}
    metres_per_yard=clips["run"]["extras"]["metersPerSecond"]/7
    rest={k:np.linalg.inv(v) for k,v in motion.world({}).items()}
    armor.pieces = [part for part in armor.pieces if part[0] in ("armor_hands","armor_feet","armor_head","armor_shoulder","armor_back")]
    _,_,r,cam = camera("play")
    rows={}
    for name,meta,keys,end in motion.poses():
        data=[]
        clock=motion.read(clips[name]["samplers"][0]["input"]).ravel()
        for index in range(0,end+1,4 if name=="prepull_idle" else 1):
            matrix=motion.world({key:seq[index] for key,seq in keys.items()})
            lo,hi=np.array([9e6,9e6]),np.array([-9e6,-9e6])
            labels=["",""]
            feet=[9e6,9e6]
            for key,verts,*_ in armor.pose(matrix,rest):
                if key=="armor_feet":
                    feet[0]=min(feet[0],float(verts[verts[:,0]>0,1].min(initial=9e6)))
                    feet[1]=min(feet[1],float(verts[verts[:,0]<=0,1].min(initial=9e6)))
                v=verts[:,:3]-cam[:3]
                z=v@cam[3:6]
                pixels=np.stack((v@cam[6:9],v@cam[9:12]))*cam[12]/(z*r)
                a,b=pixels.min(axis=1),pixels.max(axis=1)
                if a[0]<lo[0]:
                    labels[0]=key
                if b[0]>hi[0]:
                    labels[1]=key
                lo=np.minimum(lo,a)
                hi=np.maximum(hi,b)
            w,h=hi-lo
            time=float(clock[index])
            floor=min(feet)
            if name=="jump":
                floor+=(7.5*time-9.375*time*time)*metres_per_yard
            data.append(dict(frame=index,time=time,height=round(h,3),width=round(w,3),ratio=round(h/w,3),
                             extent=labels,bottomMM=round(1000*floor,3)))
        rows[name]=data
        worst=min(data,key=lambda r:r["bottomMM"])
        wide=min(data,key=lambda r:r["ratio"])
        print(name,"Widest",wide["frame"],wide["ratio"],wide["extent"],"floor",worst["frame"],worst["bottomMM"],flush=True)
    (proof/(sys.argv[1]+"-fit.json")).write_text(json.dumps(rows,indent=1))


if __name__=="__main__":
    measure()
