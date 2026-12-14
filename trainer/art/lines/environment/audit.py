from pathlib import Path
import sys,json,runpy
import numpy as np
from PIL import Image

DIR = Path(__file__).resolve().parent
ROOT = DIR.parents[2]
CRITIC = ROOT/'gauntlet/rounds/r3/verdicts/environment/work'
measures = runpy.run_path(str(CRITIC/'measure.py'))
palettes = {'white':(255,255,255),'yellow':(255,209,0)}
buffs = [(1338,30,1514,106)]
probes = {**measures['PROBES'],**measures['OURS_TRUE'],'buff_row':buffs}
out = DIR/'r4'


def rects(im):
    return {label:measures['stats'](im,area,im.shape[1]/1728,palettes) for label,area in probes.items()}


def timings(src):
    result = []
    for entry in (src/'drive.out').read_text().splitlines():
        if '"frameTimesMs"' not in entry:
            continue
        stats = json.loads(entry)['value']
        times = np.asarray(stats['frameTimesMs'])
        stats['above30'] = int((times>30).sum())
        stats['median'] = round(float(np.median(times)),3)
        stats['p95'] = round(float(np.percentile(times,95)),3)
        result.append(stats)
    return result


def energy(img,box):
    x,y,u,v = box
    a = img[y:v,x:u]
    return float(np.abs(4*a[1:-1,1:-1]-a[:-2,1:-1]-a[2:,1:-1]-a[1:-1,:-2]-a[1:-1,2:]).mean().round(2))


def read(source):
    return np.asarray(Image.open(source).convert('RGB'),dtype='f')


def audit(name):
    src = ROOT/'.eyes/results'/('tarn4-'+name)
    summary = {}
    summary['stats'] = timings(src)
    summary['logical'] = rects(read(src/'clean1728.png'))
    for shot in ['play','middle','far','near']:
        f = src/(shot+'_nohud_3456.png')
        if not f.exists():
            continue
        im = measures['load'](f,1728)
        values = rects(im)
        print(name,shot)
        for zone,v in values.items():
            print(zone,*[v[k] for k in ['tile_contrast','strong_edge_pct','cell_step','luma_mean','luma_p5_p95_range','pct_bg_under_3to1_vs_yellow','pct_bg_under_3to1_vs_white']])
        summary[shot] = values
    original = measures['luma'](read(src/'play_nohud_3456.png'))
    summary['native_laplacian'] = {area:energy(original,box) for area,box in {
        'beside fighters':(1910,1140,2070,1240),'under near bars':(1150,1780,1330,1930),
        'lower left':(700,1900,900,2050),'right skyline':(2600,250,3200,500),
        'numbers':(1600,520,1800,760)}.items()}
    print(summary['native_laplacian'])
    (out/name/'audit.json').write_text(json.dumps(summary,indent=2)+'\n')


def idle():
    src = ROOT/'.eyes/results/tarn4-wind'
    views = np.stack([measures['luma'](read(src/(frame+'.png'))) for frame in ['start','five','ten','end']])
    diff = np.ptp(views,axis=0)
    result = {}
    for zone,areas in {
        **measures['PROBES'], 'upper air':[(70,0,540,100)],'slopes':[(1130,100,1400,190)],
        'belfry':[(140,320,390,566)],'grass':[(448,510,692,586)],
        'fir':[(495,180,695,440)],'rowan':[(1460,338,1702,503)],
        'buff_row':buffs
    }.items():
        d = np.concatenate([diff[y0:y1,x0:x1].ravel() for x0,y0,x1,y1 in areas])
        result[zone] = dict(pixels=len(d),over10=round(float((d>10).mean()*100),3),mean=round(float(d.mean()),3))
    print(result)
    (out/'idle.json').write_text(json.dumps(result,indent=2)+'\n')
    Image.fromarray(np.clip(diff*4,0,255).astype('B')).save(out/'motion.png')


for arg in sys.argv[1:]:
    if arg=='wind':
        idle()
    else:
        audit(arg)
