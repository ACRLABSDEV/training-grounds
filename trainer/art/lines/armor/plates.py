from pathlib import Path
import json
import sys
import math
import csv

sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent/"skeleton"))
from boards import Sheet,amber,jade,white,mono,rule,panel,faint,bold

root=here.parents[2]/"gauntlet/rounds/r5/armor"
run=sys.argv[1]
assert run.replace("-","").isalnum()
folder=root/run
proof=folder/"projection"
proof.mkdir(exist_ok=True)
source=proof if len(sys.argv)<3 else root/sys.argv[2]/"projection"
d=json.loads((source/"visibility.json").read_bytes())
record=json.loads((folder/"input.json").read_bytes())
assert all(d["input"][k]==v for k,v in record["hashes"].items())
poses=d["poses"]
hits={k:v for k,v in poses.items() if v.get("rel")==0}
rows=math.ceil(len(hits)/4)
cyan="#75d9ff"
orange="#ffa96b"
sheet=Sheet(1488,256+rows*365,"01    /    WEAPON VISIBILITY     +     PLAY CAMERA",
            "The instant each swing lands",
            "The counts show visible and projected pixels for each head. Orange marks the mace and blue marks the axe.")
table=[]
for i,(key,frame) in enumerate(hits.items()):
    x=48+(i%4)*350
    y=219+(i//4)*365
    sheet.box(x,y,x+339,y+351,panel)
    sheet.text(x+14,y+31,frame["clip"].replace("_"," ").title(),22,white,bold)
    sheet.text(x+253,y+31,f'{frame["time"]:.2f} s',18,faint,mono)
    sheet.image(source/(key+".png"),x+8,y+46,"-crop","324x247+14+21","+repage")
    for side,label,dx,tint in [("r","mace",14,orange),("l","axe",182,cyan)]:
        stations=[poses[frame["clip"]+"_c"+str(j)] for j in range(-3,5)]
        visible=[fr[label]["visible"] for fr in stations]
        ratios=[fr[label]["visible"]/fr[label]["total"] for fr in stations]
        contact=frame[label]
        sheet.text(x+dx,y+328,f'{contact["visible"]}/{contact["total"]} px',21,tint,mono)
        table.append(dict(clip=frame["clip"],hand=side,weapon=label,active=side in frame["hands"],time=round(frame["time"],6),
                          total_px=contact["total"],visible_px=contact["visible"],open_px=contact["open"],target_px=contact["overTarget"],
                          minimum_visible_px=min(visible),minimum_percent=round(100*min(ratios),1),
                          hidden_at_contact=contact["visible"]==0,contact_percent=round(ratios[3]*100,1),
                          before_3=visible[0],before_2=visible[1],before_1=visible[2],after_1=visible[4],after_2=visible[5],after_3=visible[6],after_4=visible[7]))
sheet.text(48,234+rows*365,"Geometry only    /    3456 × 2234    /    The target holds its idle pose. These crops use flat labels to show overlap.",20,faint,mono)
sheet.save(proof/"contact.png")
with (proof/"contact.csv").open("w") as f:
    writer=csv.DictWriter(f,fieldnames=table[0])
    writer.writeheader()
    writer.writerows(table)
for active in [True,False]:
    sample=[r for r in table if r["active"]==active]
    print("Active" if active else "Other",len(sample),"visible at contact",sum(not r["hidden_at_contact"] for r in sample))
    print("Weakest",[(r["clip"],r["weapon"],r["visible_px"],r["contact_percent"]) for r in sorted(sample,key=lambda e:e["contact_percent"])[:5]])
if "sharedShots" in json.loads((folder/"input.json").read_bytes()):
    shared=Path(record["source"])
    names=["attack_mh","attack_oh","heroic_strike","bloodthirst","execute","whirlwind"]
    frame_sheet=Sheet(1276,2110,"02    /    WARRIOR     +     TRAINING TARGET","Six attacks in the play view",
                      "Each row shows the preceding frame, the contact marker and the next frame at 30 Hz.")
    for i,label in enumerate(["−33 ms","Contact","+33 ms","Geometry at contact"]):
        frame_sheet.text(60+296*i,240,label,21,white,bold)
    for i,clip in enumerate(names):
        y=286+i*300
        frame_sheet.text(60,y,clip.replace("_"," ").title(),21,jade)
        for j in [-1,0,1]:
            frame_sheet.image(shared/(clip+f"_C{j:+}.png"),60+296*(j+1),y+11)
        frame_sheet.image(source/(clip+"_c0.png"),60+296*3,y+11,"-background","#17191d","-gravity","NorthWest","-extent","528x520-88-150","+gravity","-sample","50%")
    frame_sheet.save(proof/"strikes.png")
