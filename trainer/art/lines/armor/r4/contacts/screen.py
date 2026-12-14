from math import sin,cos,tan,radians
import subprocess
import numpy as np

cases = [
    ("whirlwind_front","whirlwind",.4,"frontr","armor_back","armor_legs","Cloak and thigh"),
    ("execute_side","execute",.3,"left","ranged","braid","Back prop and braid"),
    ("idle_high","idle_combat",.5,"backhigh","ranged","braid","Back prop and braid"),
    ("idle_ear","idle_combat",.5,"frontr","armor_shoulder","ear_l","Pauldron and ear"),
    ("sunder_helm","sunder_armor",.25,"frontr","axe","armor_head","Axe and helm"),
    ("whirlwind_side","whirlwind",.25,"right","ranged","mace","Back prop and mace"),
    ("whirlwind_high","whirlwind",.25,"backhigh","axe","knee_l","Axe and knee"),
    ("heroic_back","heroic_strike",.25,"backhigh","ranged","braid","Back prop and braid"),
    ("swing_high","attack_mh",.25,"backhigh","ranged","braid","Back prop and braid"),
    ("idle_high","idle_combat",.5,"backhigh","ranged","armor_back","Back prop and cloak"),
    ("tile_h","whirlwind",.25,"left","ranged","mace","Back prop and mace · tile H"),
    ("tile_l","execute",.3,"right","ranged","braid","Back prop and braid · tile L"),
    ("offhand_high","attack_oh",.25,"backhigh","armor_back","braid","Cloak and braid"),
    ("battle_high","battle_shout",.25,"backhigh","armor_back","braid","Cloak and braid"),
    ("idle_high","idle_combat",.5,"backhigh","armor_back","braid","Cloak and braid"),
    ("whirlwind_late","whirlwind",.4,"backhigh","armor_back","armor_feet","Cloak and boots"),
]
close_shots = {1:"tile_a",4:"tile_f",5:"tile_e",11:"tile_h",12:"tile_l"}
width,height=1728,1117
focal=.5*height/tan(radians(35)/2)
area=width*height

def project(points, view, wide):
    yaw = {"frontr":4.18 if wide else 4.04,"left":1.5708,"right":-1.5708,"backhigh":0}[view]
    pitch = .45 if view=="backhigh" else .1
    dist = 6.5 if wide else 5
    anchor = 1.4 if wide else 1
    right = [cos(yaw),0,-sin(yaw)]
    up = [-sin(pitch)*sin(yaw),cos(pitch),-sin(pitch)*cos(yaw)]
    back = [cos(pitch)*sin(yaw),sin(pitch),cos(pitch)*cos(yaw)]
    relative = points*[-1,1,-1] + [-.1,-anchor,.32]
    z = dist-relative@back
    assert z.min()>.08
    return np.column_stack((width/2+focal*(relative@right)/z, height/2-focal*(relative@up)/z, 1/z))


def raster(mesh, faces, view, wide, depth):
    xyz = project(mesh.xyz,view,wide)
    t = xyz[faces]
    low = np.maximum(np.ceil(t[:,:,:2].min(axis=1)-.5),[0,0]).astype(int)
    high = np.minimum(np.floor(t[:,:,:2].max(axis=1)-.5),[width-1,height-1]).astype(int)
    dims = np.maximum(0,high-low+1)
    boxes = dims[:,0]*dims[:,1]
    acc = np.cumsum(boxes)
    begin = 0
    while begin<len(t):
        to = np.searchsorted(acc,acc[begin]+400000,side="right")
        count = boxes[begin:to]
        start = np.cumsum(count)-count
        idx = np.repeat(np.arange(begin,to),count)
        begin = to
        local = np.arange(len(idx))-np.repeat(start,count)
        cols = local%dims[idx,0] + low[idx,0]
        rows = local//dims[idx,0] + low[idx,1]
        a,b,c = t[idx,0],t[idx,1],t[idx,2]
        d,e = b-a,c-a
        det = d[:,0]*e[:,1] - d[:,1]*e[:,0]
        x,y = cols+.5-a[:,0],rows+.5-a[:,1]
        good = np.abs(det)>1e-10
        det[~good]=1
        u,v = (x*e[:,1]-y*e[:,0])/det,(y*d[:,0]-x*d[:,1])/det
        valid = good & (u>=0) & (v>=0) & (u+v<=1)
        inv_z = a[:,2]+u*d[:,2]+v*e[:,2]
        np.maximum.at(depth,(rows*width+cols)[valid],inv_z[valid])


def mask(key,meshes,view,wide):
    z = np.zeros(area,dtype=np.float32)
    names = {"braid":["Reef_Crest","Reef_Strands"],"ear_l":["Reef_head"],"knee_l":["armor_legs"]}.get(key,[key])
    for name in names:
        m = meshes[name]
        f = m.faces
        if key=="ear_l":
            base = m.source[f].mean(axis=1)
            f = f[(base[:,0]>.165)&(base[:,1]>2.16)]
        if key=="knee_l":
            base = m.source[f].mean(axis=1)
            f = f[(base[:,0]>0)&(base[:,1]>.57)&(base[:,1]<.85)&(base[:,2]>.13)]
        if key=="armor_shoulder":
            f = f[m.source[f,0].mean(axis=1)>0]
        raster(m, f, view, wide, z)
    return z.reshape(height,width),names


def paint(path,src,first,second):
    full = np.zeros((height,width,4),dtype=np.uint8)
    for hot,color in ((first,[121,231,226,235]),(second,[255,183,83,235]),(first&second,[245,80,146,255])):
        edge = hot & ~(np.roll(hot,1,0)&np.roll(hot,-1,0)&np.roll(hot,1,1)&np.roll(hot,-1,1))
        full[hot] = [*color[:3],53]
        full[edge]=color
    y,x = np.where(first|second)
    w,h = x.max()-x.min()+49, y.max()-y.min()+49
    left = max(0,min(x.min()-24,width-w))
    top = max(0,min(y.min()-24,height-h))
    subprocess.run(["magick",str(src),"-size",f"{width}x{height}","-depth","8","rgba:-","-compose","over","-composite","-crop",f"{w}x{h}+{left}+{top}","+repage","-resize","760x680>","-quality","94",str(path)],input=full.tobytes(),check=True)


def check(dest, src, name, time, active, overlaps, results):
    for i,(shot,pose,second,view,a,b,label) in enumerate(cases,1):
        if (name,time)!=(pose,second):
            continue
        row = dict(shot=shot,clip=name,seconds=time,parts=[a,b],title=label,view=view)
        for wide,category in ((False,"close"),(True,"wide")):
            za,ka = mask(a,active,view,wide)
            zb,kb = mask(b,active,view,wide)
            ma,mb = za>0,zb>0
            both = ma&mb
            lag = (1/zb[both]-1/za[both])*1000
            row["whole_mesh_intersections"] = sum(overlaps.get(p,{}).get("faces",0) for p in (left+"/"+right for left in ka for right in kb))
            row[category]=dict(a_px=int(ma.sum()), b_px=int(mb.sum()), projected_overlap_px=int(both.sum()),
                               a_in_front_px=int((lag>0).sum()), b_in_front_px=int((lag<0).sum()),
                               depth_delta_mm=np.round(np.quantile(lag,[0,.5,1]),2).tolist() if len(lag) else [])
            if src:
                folder = src/("wide" if wide else "poses")
                if folder.is_dir():
                    path = folder/f"{pose}_{round(time*100):03}_{view}.jpg"
                elif wide and i not in (11,12):
                    path = src/(shot+".png")
                elif not wide and i in close_shots:
                    path = src/(close_shots[i]+".png")
                else:
                    continue
                if path.exists():
                    paint(dest/f"{i:02}-{category}.jpg",path,ma,mb)
        results[f"{i:02}"]=row

