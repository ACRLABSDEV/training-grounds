from pathlib import Path
import json
import struct
import sys
import zlib

import numpy as np


def plate(image):
    assert struct.unpack_from('>IIBBBBB',image,16)==(4096,4096,8,2,0,0,0)
    assert image[37:41]==b'IDAT'
    size = struct.unpack_from('>I',image,33)[0]
    raw = np.frombuffer(zlib.decompress(image[41:41+size]),dtype='B').reshape(4096,-1)
    assert np.all(raw[:,0]==1)
    return np.cumsum(raw[:,1:].reshape(4096,4096,3),axis=1,dtype='B')


def png(raw):
    def chunk(k,d):
        return struct.pack('>I',len(d))+k+d+struct.pack('>I',zlib.crc32(k+d))
    side = raw.shape[0]
    data = np.ones((side,side*3+1),dtype='B')
    channels = data[:,1:].reshape(raw.shape)
    channels[:,0] = raw[:,0]
    channels[:,1:] = raw[:,1:]-raw[:,:-1]
    return (bytes.fromhex('89504e470d0a1a0a')+chunk(b'IHDR',struct.pack('>IIBBBBB',side,side,8,2,0,0,0))
            +chunk(b'IDAT',zlib.compress(data.tobytes(),4))+chunk(b'IEND',b''))


def sample(raw,side):
    if side==2048:
        return (raw[::2,::2]+raw[1::2,::2]+raw[::2,1::2]+raw[1::2,1::2])*.25
    assert side==3072
    for axis in range(2):
        a,b,c,d = [raw[:,i::4] for i in range(4)]
        y = np.empty((raw.shape[0],3072,3),dtype='f4')
        y[:,::3] = .75*a+.25*b
        y[:,1::3] = .5*b+.5*c
        y[:,2::3] = .25*c+.75*d
        raw = y.transpose(1,0,2)
    return raw


def reduce(image,name,side):
    raw = plate(image).astype('f4')/255
    if name=='bell_color':
        raw = np.where(raw>.04045,((raw+.055)/1.055)**2.4,raw/12.92)
        raw = sample(raw,side)
        raw = np.where(raw>.0031308,1.055*raw**(1/2.4)-.055,12.92*raw)
    elif name=='bell_normal':
        raw = sample(raw*2-1,side)
        raw /= np.maximum(.000001,np.linalg.norm(raw,axis=2,keepdims=True))
        raw = (raw+1)*.5
    else:
        assert name=='bell_orm'
        raw[:,:,1] **= 2
        raw = sample(raw,side)
        raw[:,:,1] = np.sqrt(raw[:,:,1])
    return png(np.rint(np.clip(raw*255,0,255)).astype('B'))


def unpack(data):
    length = struct.unpack_from('<I',data,12)[0]
    return json.loads(data[20:20+length]), memoryview(data)[28+length:]


def view(binary,record):
    i = record.get('byteOffset',0)
    return binary[i:i+record['byteLength']]


def pack(source,dest,color):
    fragment = Path('manifest.d')/'target.json'
    info = json.loads((source/fragment).read_text())
    model = info['assets']['target']
    doc,binary = unpack((source/model['path']).read_bytes())
    images = {im['bufferView']:im['name'] for im in doc['images']}
    new = bytearray()
    for i,record in enumerate(doc['bufferViews']):
        data = view(binary,record)
        if i in images:
            name = images[i]
            side = color if name=='bell_color' else 2048
            assert model['textures'][name]==[4096,4096]
            model['textures'][name] = [side,side]
            data = reduce(data,name,side)
            print(name,side,len(data),flush=True)
        record.update(byteOffset=len(new),byteLength=len(data))
        new.extend(data)
        new.extend(b'\0'*(-len(data)%4))
    doc['buffers'][0]['byteLength'] = len(new)
    header = json.dumps(doc,separators=(',',':')).encode()
    header += b' '*(-len(header)%4)
    size = 28+len(header)+len(new)
    result = (struct.pack('<4sIII4s',b'glTF',2,size,len(header),b'JSON')+header+
              struct.pack('<I4s',len(new),b'BIN\0')+new)
    original,_ = unpack((source/model['path']).read_bytes())
    after,encoded = unpack(result)
    assert len(result)==size
    assert after['animations']==original['animations'] and after['skins']==original['skins']
    for i,record in enumerate(original['bufferViews']):
        block = view(encoded,after['bufferViews'][i])
        if i in images:
            assert list(struct.unpack_from('>II',block,16))==model['textures'][images[i]]
        else:
            assert block==view(binary,record)
    model['bytes'] = size
    (dest/'manifest.d').mkdir(parents=True,exist_ok=True)
    (dest/model['path']).write_bytes(result)
    (dest/fragment).write_text(json.dumps(info,indent=2)+'\n')
    print(size,len(doc['bufferViews'])-len(images),'unchanged geometry and animation views',flush=True)


if __name__=='__main__':
    proof = Path(__file__).resolve().parents[3]/'gauntlet'/'rounds'/'r5'/'target'
    source = proof/'assets'
    maps = json.loads((source/'manifest.d'/'target.json').read_text())['assets']['target']['textures']
    if maps['bell_color']!=[4096,4096]:
        source = proof/'master'/'assets'
    small = 'small' in sys.argv
    pack(source,proof/('small' if small else 'mid')/'assets',2048 if small else 3072)
