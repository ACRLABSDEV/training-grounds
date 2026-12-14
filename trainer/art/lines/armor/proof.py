from pathlib import Path
import sys,json,subprocess,hashlib
here=Path(__file__).resolve().parent
root=here.parents[2]
sys.path.insert(0,str(here.parent/"skeleton"))
sys.dont_write_bytecode=True
from boards import Sheet,jade,amber,bold,white,mono,faint,rule,panel
source=root/".eyes/results"/sys.argv[1]
assert json.loads((source/"done.json").read_text())["ok"]
live=root/"gauntlet/bar/screens/live_out_of_combat.jpg"
stats=[json.loads(line)["value"] for line in (source/"drive.out").read_text().splitlines() if line.startswith("{") and "value" in line]
served=stats[9]
if len(stats)>10:
    hashes=stats[10]
    for name in ("warrior_armor.glb","weapons.glb","warrior_body.glb","warrior_clips.glb"):
        digest=hashlib.sha256((root/"art/out"/name).read_bytes()).hexdigest()
        assert hashes[name]==digest,(name,digest,hashes[name])
        print(name,digest)
for k,v in json.loads((root/"art/out/manifest.d/armor.json").read_text())["assets"].items():
    assert served[k]==[v["path"],v["bytes"]],(served[k],v["bytes"])
print("Stage assets",served)
print("Play",{k:v for k,v in stats[5].items() if k!="frameTimesMs"})
dest=here/"product"
dest.mkdir(exist_ok=True)
for name in ["play","warrior_back","warrior_close","warrior_front","warrior_side","attack_mh","attack_oh","whirlwind"]:
    subprocess.run(["magick",str(source/(name+".png")),"-quality","94","-sampling-factor","4:4:4",str(dest/(name+".jpg"))],check=True)
w,h=1840,2160
sheet=Sheet(w,h,"03    /    ARMOR     +     PLAY CAMERA","Reading the equipped warrior","Live Arms capture and trainer Fury capture    /    1728 × 1117 points    /    Equal framing within each pair")
u,v=map(int,sys.argv[2:4])
for j,(title,path,cx,cy) in enumerate([("01     LIVE GAME     /     ARMS",live,864,576),("02     TRAINER     /     FURY",source/"play.png",u,v)]):
    x=48+880*j
    sheet.text(x,247,title,23,jade if j else amber,mono)
    sheet.image(path,x,272,"-resize","864x559")
    sheet.text(x,887,"WINDOW SCALE",20,faint,mono)
    sheet.text(x+274,887,"THREE TIMES WINDOW SCALE",20,faint,mono)
    ops=("-resize","1728x1117","-crop",f"196x172+{cx-98}+{cy-86}","+repage")
    sheet.image(path,x,931,*ops)
    sheet.image(path,x+274,908,*ops,"-sample","300%")
    sheet.text(x,1162,"196 × 172 px",21,white,mono)
sheet.box(48,1460,w-48,1462,rule)
sheet.text(48,1523,"03     TRAINER     /     FRONT",23,jade,mono)
sheet.text(928,1523,"04     TRAINER     /     REAR",23,jade,mono)
for j,label in enumerate(["warrior_front","warrior_back"]):
    sheet.image(source/(label+".png"),48+880*j,1546,"-resize","864x559")
sheet.save(here/"comparison.png")
details=Sheet(1840,1866,"04    /    ARMOR     +     MATERIALS","Steel, brass and dyed leather","Stage lighting    /    Chrome    /    Idle, main hand, off hand and Whirlwind    /    No texture or exposure edits")
details.image(source/"warrior_close.png",56,222)
for i,(title,key) in enumerate([("PERSUADER","attack_mh"),("FROSTBITE","attack_oh"),("WHIRLWIND","whirlwind")]):
    x=56+i*582
    details.text(x,1406,title,23,jade,mono)
    details.image(source/(key+".png"),x,1431,"-resize","564x365")
details.save(here/"detail.png")

