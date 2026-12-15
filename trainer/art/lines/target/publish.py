import bpy
import struct
import json
import numpy as np
from pathlib import Path
from rigging import ANCHORS,FRAMES


def metadata(path):
    buf = path.read_bytes()
    length = struct.unpack_from('<I',buf,12)[0]
    doc = json.loads(buf[20:20+length])
    binary = memoryview(buf)[28+length:]
    nodes = doc['nodes']
    joints = [nodes[i]['name'] for i in doc['skins'][0]['joints']]
    anchors = {node['name'] for node in nodes if node.get('name') in ANCHORS}
    assert anchors==set(ANCHORS)
    def read(i):
        view = doc['bufferViews'][i]
        start = view.get('byteOffset',0)
        return binary[start:start+view['byteLength']]
    def samples(i):
        accessor = doc['accessors'][i]
        block = read(accessor['bufferView'])
        return np.frombuffer(block,dtype='<f4',offset=accessor.get('byteOffset',0)).reshape(accessor['count'],-1)
    textures = {}
    for image in doc['images']:
        block = read(image['bufferView'])
        textures[image['name']] = list(struct.unpack_from('>II',block,16))
        assert textures[image['name']]==[4096,4096]
    assert len(textures)==3,textures
    pbr = next(m for m in doc['materials'] if 'normalTexture' in m)
    assert pbr['occlusionTexture']['index']==pbr['pbrMetallicRoughness']['metallicRoughnessTexture']['index']
    poses = {}
    for anim in doc['animations']:
        name = anim['name']
        last = FRAMES[name]
        for channel in anim['channels']:
            target = channel['target']
            track = anim['samplers'][channel['sampler']]
            times = samples(track['input']).ravel()
            values = samples(track['output'])
            assert np.allclose(times,np.arange(last+1)/30,atol=.000001)
            assert np.isfinite(values).all()
            bone = nodes[target['node']]['name']
            if bone=='plinth':
                assert np.allclose(values,values[0],atol=1e-6)
            if name=='idle':
                assert np.allclose(values[0],values[-1],atol=1e-6)
            poses.setdefault(name,{})[(bone,target['path'])] = values
    assert set(poses)==set(FRAMES)
    for name,tracks in poses.items():
        if name in ('defeated','beaten'):
            continue
        for key,v in tracks.items():
            assert np.allclose(v[-1],poses['idle'][key][0],atol=1e-6),(name,key)
        if name.startswith('hit') or name=='execute':
            a = tracks['rock','rotation']
            deviation = np.linalg.norm(a-a[-1],axis=1)
            assert .003<deviation[0]<deviation[1]<deviation[2]
            assert deviation[2]>.87*deviation.max() and FRAMES[name]<=18
    triangles = 0
    low,high = [],[]
    for mesh in doc['meshes']:
        for part in mesh['primitives']:
            attr = part['attributes']
            pos = doc['accessors'][attr['POSITION']]
            low.append(pos['min'])
            high.append(pos['max'])
            assert set(['WEIGHTS_0','JOINTS_0','TANGENT','NORMAL','TEXCOORD_0'])<=attr.keys()
            triangles += doc['accessors'][part['indices']]['count']//3
    bounds = {'min':np.min(low,axis=0).round(5).tolist(),'max':np.max(high,axis=0).round(5).tolist()}
    return dict(path='target.glb',bytes=len(buf),triangles=triangles,boundsMeters=bounds,textures=textures,
                fps=30,clipsSeconds={k:round(v/30,6) for k,v in FRAMES.items()},bones=joints,anchors=list(ANCHORS))


def publish(rig,here,out):
    path = here/'.bakes'/'target.glb'
    bpy.context.scene.frame_set(0)
    result = bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',export_yup=True,
        export_animation_mode='ACTIONS',export_frame_range=False,export_force_sampling=True,
        export_optimize_animation_size=False,export_image_format='AUTO',export_tangents=True)
    assert 'FINISHED' in result
    info = metadata(path)
    assert set(info['bones'])=={b.name for b in rig.pose.bones}
    print(info,flush=True)
    fragment = here/'.bakes'/'target.json'
    fragment.write_text(json.dumps({'assets':{'target':info}},indent=2)+'\n')
    (out/'manifest.d').mkdir(parents=True,exist_ok=True)
    path.replace(out/'target.glb')
    fragment.replace(out/'manifest.d'/'target.json')
