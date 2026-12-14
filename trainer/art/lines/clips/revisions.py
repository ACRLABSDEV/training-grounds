from hashlib import sha256
from pathlib import Path
from struct import unpack_from
import json

here=Path(__file__).resolve().parent
r4=here/'r4'
out=here.parents[1]/'out'
targets={'heroic_strike','bloodthirst','hamstring','sunder_armor','execute','potion','dynamite'}
targets.update('attack_'+hand+variant for hand in ['mh','oh'] for variant in ['','_2','_3'])

def read(path,description):
    file=path.read_bytes()
    size=unpack_from('<I',file,12)[0]
    data=json.loads(file[20:20+size])
    binary=memoryview(file)[28+size:]
    manifest=json.loads(description.read_bytes())['assets']['warriorClips']
    assert manifest['bytes']==len(file)
    assert len(data['nodes'])==len(manifest['bones'])==74
    assert {v['name'] for v in data['nodes']}==set(manifest['bones'])
    assert len(data['animations'])==len(manifest['clips'])==28
    assert manifest['rootMotion']==[0,0,0]
    def array(index):
        a=data['accessors'][index]
        view=data['bufferViews'][a['bufferView']]
        start=view.get('byteOffset',0)
        assert a.get('byteOffset',0)==0 and 'byteStride' not in view
        return binary[start:start+view['byteLength']]
    hashes={}
    for a in data['animations']:
        name=a['name']
        m=manifest['clips'][name]
        assert m==a['extras'] and m['length']==manifest['clipsSeconds'][name]
        h=sha256()
        for channel in a['channels']:
            sampler=a['samplers'][channel['sampler']]
            h.update(json.dumps(channel['target'],sort_keys=True).encode())
            h.update(sampler['interpolation'].encode())
            for k in ['input','output']:
                h.update(array(sampler[k]))
        hashes[name]=h.hexdigest()
    rig=sha256(json.dumps(data['nodes'],sort_keys=True).encode())
    rig.update(json.dumps(manifest['bones']).encode())
    rig.update(array(data['skins'][0]['inverseBindMatrices']))
    return dict(sha256=sha256(file).hexdigest(),fragmentSHA256=sha256(description.read_bytes()).hexdigest(),skeleton=rig.hexdigest(),channels=hashes),manifest['clips']

def timing(row):
    markers=row['markers']
    return [round(markers[f]*30) for f in ('contact','trail_start','trail_end')]+[round(row['length']*30)]

a,before=read(r4/'base/warrior_clips.glb',r4/'base/clips.json')
b,after=read(out/'warrior_clips.glb',out/'manifest.d/clips.json')
assert a['skeleton']==b['skeleton'] and list(before)==list(after)
changed={}
same=[]
for name,old in before.items():
    new=after[name]
    assert old['markers'].keys()==new['markers'].keys()
    assert old.keys()==new.keys()
    assert all(old[f]==new[f] for f in old if f not in ['length','markers','plantWindows','prop'])
    assert all(old['markers'][k]==new['markers'][k] for k in ['foot_l','foot_r'])
    assert (name in targets)==(a['channels'][name]!=b['channels'][name])
    assert (name in targets)==(new!=old)
    if name in targets:
        changed[name]=dict(r3=timing(old),r4=timing(new))
        print(name,changed[name])
    else:
        same.append(name)
result=dict(old=a,new=b,identical=same,frames=['contact','trail_start','trail_end','end'],changed=changed)
print(b['sha256'],len(changed),'changed,',len(same),'unchanged')
(r4/'contract.json').write_text(json.dumps(result,indent=2)+'\n')

