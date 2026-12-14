from pathlib import Path
import json,sys
here=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(here.parent/"skeleton"))
from boards import Sheet,amber,white,mono,panel,jade
folder=here/"pass21"
poses=json.loads((folder/"contacts.json").read_bytes())
takes={n:p for n,p in poses.items() if "@" in n}
assert len(takes)==112 and len(poses)==242 and len({k.split("@")[0] for k in takes})==28
print("Samples",len(poses),"  clip samples",len(takes))
print("Pair                         All  Clips   Most intersecting face pairs")
for pair in sorted({k for p in poses.values() for k in p}):
    rows=[n for n,p in poses.items() if pair in p]
    print(f"{pair:28} {len(rows):3}   {sum(n in takes for n in rows):3}    {max(rows,key=lambda n:poses[n][pair])}")
for pair in ("Reef_head/shoulder","Reef_Ivory/shoulder","head/shoulder","back/ranged"):
    assert not any(pair in pose for pose in poses.values()),pair
    print("Clear across samples",pair)
if "sheet" in sys.argv:
    page=Sheet(1840,1670,"05    /    ARMOR     +     FIT","Where to check the fit","Cycles    /    Current body and worn set    /    Frame indices at 30 Hz    /    The right hand stays equipped in this test")
    for i,(pose,label) in enumerate([
        ("whirlwind@2","Shoulder clears jaw and tusks"),
        ("bloodthirst@5","Bracer crosses shoulder"),
        ("overpower@2","Braid meets cloak at the clasp"),
        ("hamstring@9","Cuff reaches the helm"),
        ("whirlwind@9","Tabard crosses thigh armor"),
        ("potion@6","Drink needs the prop swap")
    ]):
        x,y=48+588*(i%3),222+712*(i//3)
        page.box(x,y,x+567,y+687,panel)
        page.image(folder/(pose+".png"),x,y,"-resize","568x606")
        page.text(x+16,y+632,pose,22,jade if i==0 else amber,mono)
        page.text(x+16,y+667,label,24,white)
    page.save(here/"fit.png")
