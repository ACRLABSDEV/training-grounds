from pathlib import Path
import sys
sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parents[2]/"skeleton"))
from boards import Sheet,amber,jade,bold,white,mono,faint,rule
s=Sheet(1950,1740,"04    /    ARMOR     +     PLATE STUDY","A lower shelf for the left shoulder","Studio renders on pass 11   /   Rear play projection and the same two clip times   /   Isolated warrior under studio light")
game=here.parent/"runs/snap10/metrics"
s.text(48,246,"GAME",24,amber,mono)
s.text(48,278,"Two hands on one weapon",23,white)
for j,k in enumerate(["live_idle","live_attack"]):s.image(game/(k+".png"),48,302+j*332)
for j,k in enumerate(["Out of combat","Combat"]):s.text(48,626+j*332,k,20,faint)
s.text(49,1035,"EAR OCCLUSION",23,amber,mono)
s.text(49,1074,"Closer camera, tile F",21,white)
s.text(49,1106,"Idle at 0.50 s",21,faint)
for i,(name,n) in enumerate([("Round cap",54),("With leather",1985),("Lower left",0)]):
    s.text(49,1174+i*114,name,24,white,bold)
    s.text(49,1211+i*114,f"{n:,} / 2,311 px",24,jade if i==2 else faint,mono)
s.text(49,1530,"A common pixel counts",21,faint)
s.text(49,1560,"when the shoulder sits",21,faint)
s.text(49,1590,"in front of the ear.",21,faint)
for i,(tag,title,note) in enumerate([("baseline","Round cap","The repeated dome competes"),("shelf","First flare","Too thin above the arm"),("champion","With leather","The left plate hides the ear"),("heron","Lower left","A clear ear and a wider rim")]):
    x=410+i*376
    s.text(x,246,title,25,jade if i==3 else white,bold)
    s.text(x,279,note,20,faint)
    folder=here/"comparison"/tag
    for j,label in enumerate(["idle_combat","attack_mh"]):
        s.box(x,302+j*332,x+300,602+j*332,"#5f5951")
        s.image(folder/(label+".png"),x,302+j*332,"-background","none","-gravity","NorthWest","-extent","380x388","-crop","348x348+18+40","+repage","-resize","300x300")
    for j,label in enumerate(["back","front"]):
        s.text(x,1036+j*330,label.capitalize(),22,faint,mono)
        s.box(x,1058+j*330,x+358,1286+j*330,"#5f5951")
        s.image(folder/(label+".png"),x,1058+j*330,"-resize","358x228")
s.box(48,1640,1902,1641,rule)
s.text(48,1690,"The live game and trainer are displayed at matched character height. Audit numbers count projected geometry in the separate 1728 × 1117 close view.",24,faint)
s.save(here/"comparison/board.png")
