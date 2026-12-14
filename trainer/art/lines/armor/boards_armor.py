from math import radians,pi,sin,cos
from mathutils import Vector as V,Matrix
from boards import Sheet,mono,white,bold,plain,amber,jade,panel,rule,faint
from surface import blender
import bpy,json
import numpy as np

def create(here,folder,parts,props,body,render):
    assets=json.loads((here.parents[1]/"out/manifest.d/armor.json").read_bytes())["assets"]
    info={**assets["warriorArmor"]["slots"],**{p["model"]:p for p in assets["weapons"]["slots"].values()}}
    titles={"sword":"Starfall","sword_2h":"Kingsroad","dagger":"Scullion","shield":"Wind Rose","axe_2h":"Borealis","mace_2h":"Last Word"}
    names={"sword":"Sword","sword_2h":"Two-handed sword","dagger":"Dagger","shield":"Shield","axe_2h":"Two-handed axe","mace_2h":"Two-handed mace"}
    for ob in [*parts.values(),*body.values(),*props.values()]:ob.hide_render=True
    directory=folder/"pieces"
    directory.mkdir(exist_ok=True)
    sheet=Sheet(2032,3038,"03    /    ARMOR     +     ARMORY","The Lionheart set","Seventeen equipped pieces    /    Six alternate models    /    One side shown for paired arm pieces    /    Each view fitted independently")
    sheet.text(1508,108,"RARE",25,"#6adeff",mono)
    sheet.text(1642,108,"EPIC",25,"#d099ff",mono)
    sheet.text(1780,108,"SWAP",25,amber,mono)
    objects={**parts,**{k:props[k] for k in ("mace","axe","ranged","mace_2h","axe_2h","dagger","sword","sword_2h","shield")}}
    for i,(name,obj) in enumerate(objects.items()):
        loc=directory/(name+".png")
        obj.hide_render=False
        if name in props:
            obj.matrix_world=Matrix.Identity(4)
            if name not in ("ranged","shield"):
                obj.matrix_world=Matrix.Rotation(-pi/2,4,'X') @ Matrix.Rotation(radians(32),4,'Y') @ Matrix.Rotation(radians(-17 if name.startswith("axe") else 0),4,'Z')
            elif name=="shield":
                obj.matrix_world=Matrix.Rotation(-pi/2,4,"Z")
        a,p={"head":(32,11),"shoulder":(31,24),"back":(163,10),"wrist":(63,8),"hands":(69,4),"feet":(43,14),"legs":(28,4),"neck":(4,13),"chest":(19,8),"finger1":(137,13),"finger2":(-134,17),"trinket1":(-60,9),"trinket2":(52,13),"ranged":(0,11),"shield":(0,12)}.get(name,(14,9))
        scene=bpy.context.scene
        pts=np.array([obj.matrix_world@v.co for v in obj.data.vertices])
        if name in ("wrist","hands","shoulder"):
            pts=pts[pts[:,0]>.03]
        r,e=radians(a),radians(p)
        direction=blender((cos(e)*sin(r),sin(e),cos(e)*cos(r)))
        frame=np.array((-direction).to_track_quat("-Z","Y").to_matrix())
        projected=pts@frame
        center=frame@((projected.max(axis=0)+projected.min(axis=0))*.5)
        span=np.ptp(projected,axis=0)
        height=max(span[0]*350/456,span[1])*1.17
        render(loc,456,350,(center[0],center[2],-center[1]),a,p,height,samples=6)
        obj.hide_render=True
        item=info.get(name,{})
        x=48+(i%4)*488
        y=222+(i//4)*466
        q=item.get("quality","swap")
        title=item.get("name",titles.get(name))
        subtitle=(item["itemType"]+"    /    "+str(item["id"])) if item else names[name]
        color={"rare":"#6adeff","epic":"#d099ff","swap":amber}[q]
        sheet.box(x,y,x+471,y+448,panel)
        sheet.image(loc,x+8,y+4)
        sheet.box(x+19,y+357,x+54,y+360,color)
        sheet.text(x+18,y+398,title,26,white,bold)
        sheet.text(x+19,y+429,subtitle.upper(),18,color,mono)
    x,y=48+3*488,222+5*466
    sheet.box(x,y,x+471,y+448,panel)
    sheet.image(folder/"front.png",x+70,y+6,"-resize","330x375")
    sheet.text(x+23,y+421,"FULL SET     /     FURY",22,jade,mono)
    sheet.save(folder/"inventory.png")

