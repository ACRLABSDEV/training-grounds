import json,sys,subprocess
from pathlib import Path
import numpy as np
sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
sys.path[:0]=[str(here.parent/"contacts"),str(here.parents[2]/"skeleton")]
from check import GLB,Surface
from screen import mask
from boards import Sheet,white,jade,faint,amber,mono,bold
folder=here/"comparison"
poses=np.load(here.parent/"poses"/"2821566f-30.npz")
names=poses["bones"].tolist()
D=poses["D"][0]
def mesh(path,name):
    source=GLB(path)
    source.bind(names)
    m=Surface(source,name)
    m.update(D,{source:{0:D[source.bones[0][0],:3]}})
    return m
ear=mesh(here.parents[3]/"out/warrior_body.glb","Reef_head")
s=Sheet(1544,756,"04    /    ARMOR     +     TILE F","What covered the left ear","Same idle pose and close camera    /    Teal marks the ear, amber the shoulder and rose the hidden part of the ear.")
for i,(tag,name,file) in enumerate([("baseline","Round cap",here.parent/"studio/pass11/warrior_armor.glb"),("champion","Broad rim with bellows",here/"champion/shoulder.glb"),("heron","Lower leading edge",here/"heron/shoulder.glb")]):
    x=48+489*i
    score=next((here/tag).glob("audit-30-2821566f-pass11*.json"))
    count=json.loads(score.read_bytes())["projected"]["close"]
    shoulder=mesh(file,"armor_shoulder")
    active={"armor_shoulder":shoulder,"Reef_head":ear}
    a=mask("ear_l",active,"frontr",False)[0]
    b=mask("armor_shoulder",active,"frontr",False)[0]
    assert int(((a>0)&(b>a)).sum())==count["shoulder_in_front"]
    rgb=np.empty((*a.shape,3),np.uint8)
    rgb[:]=[30,46,54]
    rgb[b>0]=[231,168,106]
    rgb[a>0]=[113,223,204]
    rgb[(a>0)&(b>a)]=[232,78,109]
    tile=folder/(tag+"-ear.png")
    subprocess.run(["magick","-size","1728x1117","-depth","8","rgb:-","-crop","230x195+832+59","+repage","-sample","200%","-strip",str(tile)],input=rgb.tobytes(),check=True)
    s.text(x,246,name,27,white,bold)
    s.image(tile,x,265)
    s.text(x,706,f'{count["shoulder_in_front"]:,} / {count["ear_pixels"]:,} px hidden',21,jade if tag=="heron" else amber,mono)
s.save(folder/"ear.png")
