import sys,subprocess
from pathlib import Path
sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here))
sys.path.insert(0,str(here.parents[2].parent/"skeleton"))
from boards import Sheet,jade,white,mono,plain,bold,faint,rule,amber,panel
from metrics import *
data=json.loads((here/"inputs-stability.json").read_bytes())
assert data["clip_sha"].startswith("fddf798b") and data["armor_sha"].startswith("d5f67d91")
sheet=Sheet(1970,1446,"ARMOR    /    LOWER CLOAK    /    WHIRLWIND    /    60 Hz","A turn sampled at the hem","Two alternative skin weights on the initial fur pass. Lines trace the exported surface through a full turn.")
variants=[("base","Initial fur",faint),("feet","Foot support",amber),("flow","Shin support",jade)]
trace={}
times=np.array([float(labels[i].split("@")[1]) for i in spin])
for j,(key,label,col) in enumerate(variants):
    q,i,w=apply(key)
    pts=transform(track,spin,q,i,w).reshape(len(spin),8,3,3)
    info=data["tests"][key]
    x=48+j*630
    sheet.box(x,221,x+606,358,panel)
    sheet.text(x+20,259,label,28,col,bold)
    sheet.text(x+20,303, "Min. traced length    "+f'{info["spin_length"][0]:.3f} m',22,white,mono)
    sheet.text(x+20,337,"Opposite turn steps   "+str(info["opposing_steps"]),22,white,mono)
    hem=pts[:,0,2]-pts[:,0,0]
    yaw=np.arctan2(hem[:,2],hem[:,0])
    nominal=p[track[2]]-p[track[0]]
    yaw-=np.arctan2(nominal[2],nominal[0])
    jchange=np.linalg.norm(np.diff(pts[:,0,1],n=3,axis=0),axis=1)
    trace[key]=[np.degrees(yaw),np.linalg.norm(np.diff(pts[:,:,1,:],axis=1),axis=2).sum(axis=1),1000*jchange]
def line(points,col,t):
    sheet.args.extend(["-fill","none","-stroke",col,"-strokewidth",str(t),"-draw","polyline "+" ".join(f"{x:.2f},{y:.2f}" for x,y in points),"-stroke","none"])
for j,(head,unit,low,high,ticks) in enumerate([("Yaw relative to the hips","degrees",-36,36,[-30,-15,0,15,30]),("Length along the centre","metres",1.02,1.82,[1.1,1.3,1.5,1.7]),("Change in acceleration at the hem","mm per frame³",0,165,[0,50,100,150])]):
    left,right=165,1904
    top=438+j*287
    bottom=top+188
    sheet.text(48,top-26,head,27,white,bold)
    sheet.text(1655,top-26,unit,21,faint,mono)
    X=lambda v:left+v/times[-1]*(right-left)
    Y=lambda v:bottom-(v-low)/(high-low)*(bottom-top)
    for tick in ticks:
        y=round(Y(tick))
        sheet.text(64,y+7,str(tick),19,faint,mono)
        sheet.box(left,y,right,y+1,rule if tick else faint)
    for k in range(8):
        x=round(X(k/10))
        sheet.box(x,top,x+1,bottom,rule)
        if j==2:sheet.text(x-18,bottom+32,f"{k/10:.1f}",19,faint,mono)
    for key,_,col in variants:
        val=trace[key][j]
        tx=times if j<2 else (times[:len(val)]+times[3:])/2
        line(zip(X(tx),Y(val)),col,4)
sheet.text(1833,1232,"s",20,faint,mono)
sheet.box(48,1266,1922,1267,rule)
sheet.text(48,1318,"With shin weights, the lower rows stay in order through the turn. Their closest vertical spacing is 28 mm.",25,white)
sheet.text(48,1365,"The initial fur intersects the boots. Shin support clears the sampled legs while the cloak bunches during the tightest part of the turn.",24,faint)
sheet.text(48,1410,"PINNED PASS     armor d5f67d91     clips fddf798b     /     45 spin samples     /     3 columns and 8 markers per column",20,jade,mono)
sheet.save(here/"turn.png")
subprocess.run(["magick",str(here/"turn.png"),"-resize","1100x",str(here/"turn-small.jpg")],check=True)

