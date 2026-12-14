import sys
import time
import struct
import json
from pathlib import Path
import os
import traceback
import bpy
import numpy as np

DIR = Path(__file__).resolve().parent
sys.path.insert(0,str(DIR))
from mesh import Mesh,random
import paint
import land
import valley

OUT = DIR.parents[1]/'out'
CACHE = paint.CACHE
ARGS = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []


def yard():
    random.seed(5294)
    outcrops = Mesh('Tumbled slate')
    land.stonework(outcrops)
    grass = land.Wind()
    land.meadow(grass)
    parts = [outcrops,grass]
    import lodge
    structure,banners = lodge.build(grass)
    floor = land.ground([*parts,structure,banners])
    structure.combine(outcrops)
    grass.attach(banners)
    for piece in [structure,grass,floor]:
        piece.finish()


def export(name,build):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build()
    bpy.context.view_layer.update()
    result = bpy.ops.export_scene.gltf(filepath=str(CACHE/(name+'.glb')),export_format='GLB',
        export_yup=True,export_vertex_color='ACTIVE',export_animations=False,export_image_format='AUTO',
        export_morph_normal=False,export_tangents=True)
    assert 'FINISHED' in result
    return verify(name)


def verify(name):
    data = (CACHE/(name+'.glb')).read_bytes()
    magic,version,length,n,kind = struct.unpack_from('<4sIII4s',data)
    assert (magic,version,length,kind)==(b'glTF',2,len(data),b'JSON')
    doc = json.loads(data[20:20+n])
    mats = doc['materials']
    for mat in mats:
        params = mat['pbrMetallicRoughness']
        assert 'baseColorTexture' in params
        if name=='yard':
            assert 'metallicRoughnessTexture' in params and 'normalTexture' in mat and 'occlusionTexture' in mat,mat
        else:
            assert 'KHR_materials_unlit' in mat['extensions'] and mat['alphaMode']=='MASK'
    def read(idx):
        acc = doc['accessors'][idx]
        view = doc['bufferViews'][acc['bufferView']]
        offset = 28+n+view.get('byteOffset',0)+acc.get('byteOffset',0)
        size = {'SCALAR':1,'VEC2':2,'VEC3':3}[acc['type']]
        dtype = {5121:'B',5123:'<u2',5125:'<u4',5126:'<f4'}[acc['componentType']]
        return np.frombuffer(data,dtype,acc['count']*size,offset).reshape(-1,size)
    bounds = []
    objects = {}
    for item in doc['meshes']:
        count = 0
        for prim in item['primitives']:
            attr = prim['attributes']
            pos = read(attr['POSITION'])
            tri = read(prim['indices']).reshape(-1,3)
            assert np.isfinite(pos).all() and max(tri.max(),0)<len(pos)
            bounds += [pos.min(0),pos.max(0)]
            count += len(tri)
            if item['name']=='Boughs, grass, bell pull and banners':
                assert item['extras']['targetNames']==['Crosswind','Leeward']
                assert len(prim['targets'])==2
                for shape in prim['targets']:
                    delta = read(shape['POSITION'])
                    assert np.all(np.isfinite(delta))
                    assert np.max(np.abs(delta))<.41
                    assert (np.abs(delta[:,0])>.005).sum()>10000
            if name=='yard':
                assert {'TANGENT','COLOR_0','TEXCOORD_0'}<=attr.keys()
                test = pos[tri]
                xz = test[:,:,(0,2)]
                minimum = xz.min(1)
                maximum = xz.max(1)
                d2 = np.square(np.maximum(np.maximum(minimum,-maximum),0)).sum(1)
                if item['name']=='Worn clay and banks':
                    assert np.all(test[d2<4.4**2,:,1]==0)
                    assert np.ptp(pos[:,1])>5
                    uv = read(attr['TEXCOORD_0'])[tri]
                    edges = uv[:,1:]-uv[:,0:1]
                    assert (edges[:,0,0]*edges[:,1,1]<edges[:,0,1]*edges[:,1,0]).all(), 'Inverted ground UVs'
                    expected = paint.coord(2*uv-1)
                    expected[:,:,1] += 1.1
                    assert np.max(np.abs(expected-xz))<.001, 'Ground UVs do not match the wear map'
                    assert np.all(pos[:,(0,2)].min(0)<-14) and np.all(pos[:,(0,2)].max(0)>14)
                else:
                    assert min(d2)>=4.4**2,(item['name'],np.sqrt(min(d2)),test[np.argmin(d2)])
        objects[item['name']] = count
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(CACHE/(name+'.glb')))
    reloaded = {o.name:len(o.data.loop_triangles) for o in bpy.context.scene.objects if o.type=='MESH'}
    assert sum(reloaded.values())==sum(objects.values()),(reloaded,objects)
    textures = {i.name:list(i.size) for i in bpy.data.images if i.type=='IMAGE'}
    assert all('bufferView' in im for im in doc['images'])
    assert len(textures)>=4 and all(min(size)>=2048 for size in textures.values()),textures
    entry = dict(path=name+'.glb',bytes=len(data),triangles=sum(objects.values()),objects=objects,
        boundsMeters={k:[round(float(v),5) for v in fn(bounds,axis=0)] for k,fn in [('min',np.min),('max',np.max)]},
        textures=textures,clipsSeconds={},bones=[])
    if name=='yard':
        entry['clearRadiusMeters'] = 4.4
        entry['groundY'] = 0
    print(json.dumps(entry),flush=True)
    return entry


def publish(entries):
    for name,entry in entries.items():
        temp = CACHE/(name+'.publish')
        temp.write_bytes((CACHE/entry['path']).read_bytes())
        temp.replace(OUT/entry['path'])
    (OUT/'manifest.d').mkdir(exist_ok=True)
    fragment = CACHE/'environment.json'
    fragment.write_text(json.dumps(dict(assets=entries),indent=2)+'\n')
    fragment.replace(OUT/'manifest.d'/'environment.json')


def main():
    start = time.monotonic()
    if 'cached' not in ARGS:
        paint.earth()
        paint.workshop()
        valley.paint()
    entries = {'horizon':export('horizon',valley.build),'yard':export('yard',yard)}
    if 'proof' not in ARGS:
        publish(entries)
    print(f'Build and validation took {time.monotonic()-start:.2f} s',flush=True)


if __name__=='__main__':
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.stdout.flush()
        sys.stderr.flush()
        os._exit(1)

