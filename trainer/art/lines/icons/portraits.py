import sys
from pathlib import Path
sys.dont_write_bytecode = True
sys.path.insert(0,str(Path(__file__).parent))
from studio import *
import bmesh

requested=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []

for file in ('weapons','warrior_armor','warrior_body'):
    bpy.ops.import_scene.gltf(filepath=str(assets/(file+'.glb')))

def take(name,parts,*args):
    if requested and name not in requested: return
    render(name,[scene.objects[p] for p in parts.split()],*args)

for name in ('mace','axe','sword'):
    obj=scene.objects[name]
    obj.matrix_world=turn('X',-90) @ obj.matrix_world
take('mace','mace',31,13)
take('maul','mace',-26,-14)
take('axe','axe',-19,7)
take('edge','axe',33,-12)
take('cleaver','axe',4,2)
take('grip','mace',23,3,.52,(0,0,.068))
take('shield','shield',65,19)
take('wall','shield',89,-5)
take('ranged','ranged',-10,29)
take('bow','ranged',-18,83)
take('cuirass','armor_chest',1,4)
take('sword','sword',28,8)
take('buckle','armor_waist',0,0)
take('gorget','armor_neck',0,0)
for name,angle,height in [('head',-30,15),('trinket1',-60,6),('trinket2',52,6),('chest',-17,11),('back',153,8),('feet',42,5)]:
    take(name,'armor_'+name,angle,height)
take('hand','armor_hands Reef_hands Reef_Nails armor_wrist',-53,-9,.75,(-.818,-.20,1.125))
take('glove','armor_hands Reef_hands Reef_Nails armor_wrist',11,8,.70,(.815,-.21,1.152))
face='Reef_head Reef_Gaze Reef_Crest Reef_Strands Reef_Ivory Reef_Features Reef_torso'
body=face+' Reef_upperArms armor_head armor_chest armor_neck armor_shoulder armor_back armor_waist'
take('leader',body,18,-7,1.29,(0,-.17,2.28))
take('turn',body,-156,18,1.61,(0,-.1,2.111))
take('yell',face,-41,-15,.824,(0,-.18,2.57))
take('runner',face+' armor_chest armor_head armor_neck armor_back',66,7,.979,(0,-.202,2.421))
take('vanguard',face+' armor_chest armor_head armor_neck',-18,-6,.79,(0,-.20,2.54))
take('call',face+' armor_chest',37,-2,.781,(0,-.23,2.55))
take('sprint',face.removesuffix(' Reef_torso'),-74,-5)
take('helm','armor_head',-68,1)

def single(name,source,a,e):
    if requested and name not in requested: return
    obj=scene.objects[source].copy()
    obj.data=obj.data.copy()
    scene.collection.objects.link(obj)
    mesh=bmesh.new()
    mesh.from_mesh(obj.data)
    bmesh.ops.delete(mesh,geom=[v for v in mesh.verts if (obj.matrix_world@v.co).x>0],context='VERTS')
    mesh.to_mesh(obj.data)
    mesh.free()
    render(name,[obj],a,e)

single('boot','armor_feet',-75,4)
single('shoulder','armor_shoulder',-47,2)
single('mitten','armor_hands',-30,-15)

if not requested or 'target' in requested:
    bpy.ops.import_scene.gltf(filepath=str(root/'gauntlet/rounds/r5/stage-look/2/assets/target.glb'))
    take('target','Bellwether',17,-3,2.05,(0,-.08,2.38))
