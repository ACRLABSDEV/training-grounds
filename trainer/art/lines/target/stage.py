import json
import os
from pathlib import Path
import shutil
import struct
from tempfile import NamedTemporaryFile


base = Path(__file__).resolve().parents[3]/'gauntlet'/'rounds'/'r5'/'target'
fragment = Path('manifest.d')/'target.json'
model = Path('target.glb')


def inspect(root):
    info = json.loads((root/fragment).read_text())['assets']['target']
    path = root/model
    assert path.stat().st_size==info['bytes']
    with path.open('rb') as stream:
        magic,version,size,length,kind = struct.unpack('<4sIII4s',stream.read(20))
        assert (magic,version,size,kind)==(b'glTF',2,info['bytes'],b'JSON')
        doc = json.loads(stream.read(length))
        for name in doc['images']:
            view = doc['bufferViews'][name['bufferView']]
            stream.seek(28+length+view['byteOffset']+16)
            assert list(struct.unpack('>II',stream.read(8)))==info['textures'][name['name']]
    return info


def place(source,dest):
    for name in (model,fragment):
        path = dest/name
        path.parent.mkdir(parents=True,exist_ok=True)
        with NamedTemporaryFile(dir=path.parent,delete=False) as tmp:
            with (source/name).open('rb') as stream:
                shutil.copyfileobj(stream,tmp)
        os.chmod(tmp.name,0o644)
        os.replace(tmp.name,path)


def stage():
    out = base/'assets'
    master = base/'master'/'assets'
    mid = base/'mid'/'assets'
    current = inspect(out)
    runtime = inspect(mid)
    assert runtime['textures']==dict(bell_color=[3072]*2,bell_normal=[2048]*2,bell_orm=[2048]*2)
    if current==runtime and inspect(master)['bytes']>runtime['bytes']:
        print('Runtime set already in place')
        return
    assert all(size==[4096,4096] for size in current['textures'].values())
    keys = current.keys()-{'textures','bytes'}
    assert all(current[k]==runtime[k] for k in keys)
    place(out,master)
    assert inspect(master)==current
    place(mid,out)
    assert inspect(out)==runtime
    print('Master',current['bytes'],'runtime',runtime['bytes'])


if __name__=='__main__':
    stage()
