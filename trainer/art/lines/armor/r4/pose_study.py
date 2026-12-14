import bpy, subprocess, json
from pathlib import Path
from mathutils import Vector as V, Matrix as M
from math import pi, atan2, degrees
from pose import neutral
from study import render

def look(rig,folder,out,mount):
    here=Path(__file__).resolve().parent
    views=[
        ("idle_combat",.50,"rest",180,28,3.26),
        ("attack_mh",.25,"swing",180,28,3.26),
        ("attack_oh",.25,"off",180,28,3.26),
        ("idle_combat",.50,"turn",93,4,1.84),
        ("attack_mh",.25,"follow",-106,7,1.84),
        ("execute",.30,"down",120,6,1.84),
        ("whirlwind",.25,"loop",168,18,2.94),
        ("whirlwind",.40,"spin",120,0,2.94),
        ("whirlwind",.55,"tail",200,7,2.94)]
    cmd=["node",str(here/"contacts/sample.mjs"),str(out/"warrior_clips.glb"),str(out/"skeleton.json")]
    js=subprocess.run(cmd,input=json.dumps([[n,s] for n,s,*_ in views]).encode(),stdout=subprocess.PIPE,check=True)
    lines=iter(js.stdout.splitlines())
    meta=json.loads(next(lines))
    def matrices(values):
        return {name:M([values[16*j+4*i:16*j+4*i+4] for i in range(4)]).transposed() for j,name in enumerate(meta["names"])}
    rest=matrices(meta["bind"])
    fix=M.Rotation(pi/2,4,'X')
    files=[]
    for (_,_,name,ang,high,size),line in zip(views,lines):
        world=matrices(json.loads(line))
        delta={k:world[k]@v.inverted() for k,v in rest.items()}
        pose={b.name:fix@delta[b.name]@fix.inverted()@b.bone.matrix_local for b in rig.pose.bones}
        for b in rig.pose.bones:
            loc=b.bone.matrix_local
            goal=pose[b.name]
            if b.parent:
                loc=b.parent.bone.matrix_local.inverted()@loc
                goal=pose[b.parent.name].inverted()@goal
            b.matrix_basis=loc.inverted()@goal
        bpy.context.view_layer.update()
        assert max((b.matrix.translation-pose[b.name].translation).length for b in rig.pose.bones)<.0001
        mount()
        center=V((0,1.24,.07))
        if name not in ["rest","swing","off"]:
            chest=delta["spine_04"]
            base=chest.to_3x3()@V((0,0,1))
            ang+=degrees(atan2(base.x,base.z))
            if size<2:center=chest@V((0,1.88,-.17))
        path=folder/(name+".png")
        files.append(str(path))
        render(path,648,624,center,ang,high,size,samples=5)
    neutral(rig)
    mount()
    subprocess.run(["magick","montage",*files,"-tile","3x3","-background","#bdb3a3","-geometry","370x354+1+1",str(here/"review"/("motion"+folder.name[4:]+".png"))],check=True)
