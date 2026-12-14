import bpy
import json
import struct
import sys
from pathlib import Path
from math import atan2,pi
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).resolve().parent))
from build_all import fresh, root

OUT=root/'out'
LIMITS={'yard':60000,'dummy_boss':40000,'warrior':50000,'weapons':6000,'horizon':2048}
PROPS={'axe','mace','sword','shield','mace_2h','dagger'}
TIMES={'warrior':{'idle_combat':60,'attack_mh':15,'attack_oh':15,'strike_heavy':23,'whirlwind':28,'shout':33},
       'dummy_boss':{'idle':78,'hit_light':15,'hit_heavy':24,'spin':30}}


def dimensions(data,doc):
    textures={}
    for img in doc['images']:
        view=doc['bufferViews'][img['bufferView']]
        start=view.get('byteOffset',0)
        assert data[start:start+8]==b'\x89PNG\r\n\x1a\n'
        size=list(struct.unpack_from('>II',data,start+16))
        assert 0<min(size)<=max(size)<=2048
        textures[img['name']]=size
    return textures


def metadata(key):
    path=OUT/(key+'.glb')
    raw=path.read_bytes()
    magic,version,total,length,kind=struct.unpack_from('<4sIII4s',raw)
    assert (magic,version,total,kind)==(b'glTF',2,len(raw),b'JSON')
    doc=json.loads(raw[20:20+length])
    access=doc['accessors']
    textures=dimensions(memoryview(raw)[28+length:],doc)
    for material in doc['materials']:
        if key=='horizon':
            assert 'KHR_materials_unlit' in material['extensions']
            assert material['alphaMode']=='MASK'
            assert 'baseColorTexture' in material['pbrMetallicRoughness']
        elif material['name']=='embers':
            assert sum(material['emissiveFactor'])>0
        else:
            params=material['pbrMetallicRoughness']
            indices=[t['index'] for t in (params['baseColorTexture'],params['metallicRoughnessTexture'],material['normalTexture'])]
            assert len({doc['textures'][i]['source'] for i in indices})==3
    if key=='yard':
        assert {m['name'] for m in doc['materials']}=={'clay','forge','embers'}
    triangles={}
    points=[]
    for mesh in doc['meshes']:
        triangles[mesh['name']]=0
        for prim in mesh['primitives']:
            assert prim.get('mode',4)==4
            assert {'POSITION','NORMAL','TANGENT','TEXCOORD_0'}<=prim['attributes'].keys()
            if key!='horizon':
                assert 'COLOR_0' in prim['attributes']
            pos=access[prim['attributes']['POSITION']]
            points.extend([pos['min'],pos['max']])
            triangles[mesh['name']]+=access[prim['indices']]['count']//3
    clips={}
    for anim in doc.get('animations',[]):
        channels=[access[s['input']] for s in anim['samplers']]
        assert min(a['min'][0] for a in channels)==0
        clips[anim['name']]=round(max(a['max'][0] for a in channels),6)
    assert len(clips)==len(doc.get('animations',[]))
    assert clips=={n:round(f/30,6) for n,f in TIMES.get(key,{}).items()},clips
    bones=sorted(doc['nodes'][j]['name'] for skin in doc.get('skins',[]) for j in skin['joints'])
    result={'path':path.name,'bytes':len(raw),'triangles':sum(triangles.values()),
        'boundsMeters':{k:[round(fn(p[i] for p in points),5) for i in range(3)] for k,fn in [('min',min),('max',max)]},
        'textures':textures,'clipsSeconds':clips,'bones':bones,'objects':triangles}
    if key=='warrior':
        result['weaponBones']={'main':'hand_r','off':'hand_l'}
        assert {'hand_r','hand_l','pivot','spine'}<=set(bones)
    if key=='dummy_boss':
        assert {'crossbeam','sway'}<=set(bones)
    if key=='weapons':
        assert set(triangles)==PROPS and max(triangles.values())<=LIMITS[key]
    else:
        assert result['triangles']<=LIMITS[key], result
    return result


def motion(rig,key):
    fps=bpy.context.scene.render.fps
    motion_data=rig.animation_data
    motion_data.use_nla=False
    for name,duration in TIMES[key].items():
        action=bpy.data.actions[name]
        motion_data.action=action
        motion_data.action_slot=action.slots[0]
        assert abs(action.frame_range[1]-duration)<.001
        samples=[]
        for f in range(duration+1):
            bpy.context.scene.frame_set(f)
            samples.append({b.name:b.matrix.copy() for b in rig.pose.bones})
        def travel(bone,point=(0,0,0)):
            pos=[s[bone] @ Vector(point) for s in samples]
            return max((p-pos[0]).length for p in pos)
        if name in ('spin','whirlwind'):
            bone='crossbeam' if name=='spin' else 'pivot'
            angles=[atan2(s[bone][1][0],s[bone][0][0]) for s in samples]
            turn=sum((b-a+pi)%(2*pi)-pi for a,b in zip(angles,angles[1:]))
            assert abs(abs(turn)-2*pi)<.001,(name,turn)
        if name.startswith('attack') or name=='strike_heavy':
            for hand in {'attack_mh':['hand_r'],'attack_oh':['hand_l'],'strike_heavy':['hand_r','hand_l']}[name]:
                reach=travel(hand,(0,.54,0))
                assert reach>.58,(name,hand,reach)
        if name.startswith('hit'):
            assert travel('sack')>(.18 if name=='hit_heavy' else .075)
        if name=='shout':
            assert travel('head')>.12
        if name.startswith('idle'):
            assert .01<travel('head' if key=='warrior' else 'sack')<.2
        for bone in samples[0]:
            assert max(abs(a-b) for row1,row2 in zip(samples[0][bone],samples[-1][bone]) for a,b in zip(row1,row2))<.0001,(name,bone)
        print('Motion OK',name,duration/fps)


def reimport(key,record):
    fresh()
    assert not bpy.context.scene.objects
    bpy.ops.import_scene.gltf(filepath=str(OUT/record['path']),disable_bone_shape=True,bone_heuristic='BLENDER')
    bpy.context.view_layer.update()
    scene=bpy.context.scene
    rigs=[o for o in scene.objects if o.type=='ARMATURE']
    meshes=[o for o in scene.objects if o.type=='MESH']
    actual={o.name:len(o.data.loop_triangles) for o in meshes}
    assert actual==record['objects'] and sum(actual.values())==record['triangles'],(actual,record)
    assert sorted(b.name for rig in rigs for b in rig.data.bones)==record['bones']
    assert {a.name for a in bpy.data.actions}==set(record['clipsSeconds'])
    assert {t.name for rig in rigs for t in rig.animation_data.nla_tracks}==set(record['clipsSeconds'])
    for name,size in record['textures'].items():
        image=bpy.data.images[name]
        assert list(image.size)==size
        texels=[image.pixels[4*i] for i in range(0,size[0]*size[1],1303)]
        if name.endswith('orm'):
            texels=[image.pixels[4*i+1] for i in range(0,size[0]*size[1],1303)]
        assert max(texels)-min(texels)>.08,name
    points=[o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
    xyz=[(p.x,p.z,-p.y) for p in points]
    for label,fn in [('min',min),('max',max)]:
        for i,val in enumerate(record['boundsMeters'][label]):
            assert abs(fn(p[i] for p in xyz)-val)<.0001
    if key in ('warrior','dummy_boss'):
        assert abs(record['boundsMeters']['min'][1])<.001
        assert abs(record['boundsMeters']['max'][1]-(2.1 if key=='warrior' else 3.2))<.1
        assert rigs[0].matrix_world.translation.length<.0001
        front=[p for p in xyz if p[1]>1.78 and p[1]<1.9] if key=='warrior' else [p for p in xyz if 2.57<p[1]<2.735]
        assert max(p[2] for p in front)>(.29 if key=='warrior' else .302)
        motion(rigs[0],key)
    if key=='yard':
        assert 29<max(p[0] for p in xyz)-min(p[0] for p in xyz)<32
    if key=='weapons':
        assert all(o.matrix_world.translation.length<.00001 for o in meshes)
        assert all(o.closest_point_on_mesh((0,0,0))[1].length<.035 for o in meshes)
    print('Round trip OK',key,actual,record['bytes'],record['boundsMeters'])


def verify(write=False):
    path=OUT/'manifest.json'
    manifest={'units':'meters','up':'+Y','forward':'+Z','assets':{key:metadata(key) for key in LIMITS}}
    if write:
        path.write_text(json.dumps(manifest,indent=2)+'\n')
    stored=json.loads(path.read_text())
    assert stored==manifest
    for key,record in stored['assets'].items():
        reimport(key,record)


def previews():
    for name in (*LIMITS,'scene','poses'):
        raw=(root/'preview'/(name+'.png')).read_bytes()
        assert raw.startswith(b'\x89PNG\r\n\x1a\n')
        assert struct.unpack_from('>II',raw,16)==(1280,720),name
        print('Preview OK',name)


if __name__=='__main__':
    verify()
    previews()
