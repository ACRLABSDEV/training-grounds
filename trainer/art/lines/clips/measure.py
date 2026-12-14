from pathlib import Path
from collections import OrderedDict
import json, csv, sys, math
import numpy as np
from PIL import ImageDraw, Image
from strips import here, Rush, strip, film, label, gold, blue, base, ink, soft

bar=np.array([160/267,170/283])
origin=np.array([724,447])
axes=np.stack([np.cos(np.arange(0,2*math.pi,math.pi/720)),np.sin(np.arange(0,2*math.pi,math.pi/720))])
norm=lambda pts: np.linalg.norm(pts,axis=-1)

def separation(a,b):
    return np.max((a@axes).min(0)-(b@axes).max(0))

def sample(im,xy):
    uv=xy-.5
    x,y=np.floor(uv).astype(int).T
    assert x.min()>=0 and y.min()>=0 and x.max()<im.shape[1]-1 and y.max()<im.shape[0]-1
    fx,fy=(uv-np.floor(uv)).T[:,:,None]
    return (1-fx)*((1-fy)*im[y,x]+fy*im[y+1,x])+fx*((1-fy)*im[y,x+1]+fy*im[y+1,x+1])

def contour(image,hull):
    dv=np.roll(hull,-1,axis=0)-hull
    edges=norm(dv)
    steps=np.linspace(0,sum(edges),88,endpoint=False)
    loc=np.cumsum(edges)
    idx=loc.searchsorted(steps,side='right')
    u=(loc[idx]-steps)/edges[idx]
    pts=hull[idx]+dv[idx]*(1-u[:,None])
    nn=(dv[idx]/edges[idx,None])[:,::-1]*[1,-1]
    grid=np.arange(-2.5,2.51,.5)
    shifts=np.array(np.meshgrid(grid,grid)).reshape(2,-1).T
    coord=pts[None]+shifts[:,None]
    a,b=[sample(image,(coord+sg*nn[None]).reshape(-1,2)).reshape(len(shifts),len(pts),3) for sg in (.86,-.86)]
    contrast=np.minimum(norm(b-a),180).mean(1)
    best=(contrast-.98*norm(shifts)**2).argmax()
    return shifts[best],contrast[best]

def trace(im,data,offset,scale,hand):
    rgb=np.asarray(im,dtype=np.float32)
    result={}
    for s in 'lr':
        model=data[s]
        hull=np.array(model['outline'])
        shift,fit=contour(rgb,hull-offset)
        pos={k:np.array(model[k])+shift for k in ['tip','head','outline']}
        pos.update(fit=float(fit),shift=shift)
        result[s]=pos
    active=result[hand]
    outline=np.array(data['hull'])
    gap=separation(active['outline']*scale,outline*scale)
    return dict(**result,gap=gap,modelGap=data[hand]['separation'] if scale[0]<1 else data[hand]['separation']/bar[0],hip=np.array(data['hip']),mid=np.array(data['mid']),hull=outline)

def plot(src,sample,offset,hand):
    mag=2
    canvas=src.resize(tuple(i*mag for i in src.size),Image.Resampling.NEAREST)
    pen=ImageDraw.Draw(canvas)
    def p(points):return np.rint((points-offset)*mag).astype(int)
    def closed(hull,color):
        pts=[tuple(v) for v in p(hull)]
        pen.line(pts+[pts[0]],fill=color,width=2)
    closed(sample['hull'],'#75e8c0')
    for s,color in [('r',gold if hand=='r' else blue),('l',gold if hand=='l' else blue)]:
        pts=sample[s]
        closed(pts['outline'],color)
        x,y=p(pts['head'])
        pen.ellipse((x-3,y-3,x+3,y+3),color)
        if s==hand:
            tx,ty=p(pts['tip'])
            pen.line((tx-5,ty,tx+5,ty),'white',2)
            pen.line((tx,ty-5,tx,ty+5),'white',2)
            xx,yy=p(sample['hip'])
            pen.line((x,y,xx,yy),color,1)
            pen.ellipse((xx-4,yy-4,xx+4,yy+4),color)
    w,h=canvas.size
    return canvas.crop((0,(h-422)//2,w,(h+422)//2)).resize((360,211),Image.Resampling.LANCZOS)

def track(rush,models,folder):
    view=rush.view
    root=here.parents[2]/'.eyes/results'/rush.data['request']
    lines=(root/"drive.out").read_text().splitlines()
    steps=[json.loads(l) for l in lines if l.startswith('{"step"')]
    recorded={name:sha for name,_,sha in steps[1]["value"]}
    assert recorded==models['hashes'], (recorded,models['hashes'])
    folder.mkdir(exist_ok=True,parents=True)
    (folder/'steps.json').write_text((root/'steps.json').read_text())
    (folder/'drive.out').write_text((root/'drive.out').read_text())
    scale=bar if view=='critic' else np.ones(2)
    ref=[864,600] if view=='critic' else [864,579]
    off=np.array([rush.crop['x'],rush.crop['y']])
    first=next(iter(models['clips'].values()))['frames']['0'][view]
    height=first['bottom']-first['top']
    allRows=[]
    table=OrderedDict()
    poses=[]
    for name,meta in models['clips'].items():
        if name not in rush.rows:continue
        hand=meta['hand']
        other='l' if hand=='r' else 'r'
        t0,c,finish=[meta[k] for k in ('wind','contact','finish')]
        row=rush.rows[name]
        assert t0>=row['start'] and finish<=row['last'] and c==row['contact'] and [t0,finish]==row['trail']
        count=next(t['step'] for t in steps if t['step'].get('prefix')==name)
        assert count['count']==row['last']-row['start']+1 and abs(count['dt']-1/30)<1e-8
        path={}
        cells=[]
        for f in range(t0,finish+1):
            orig=rush.original(name,f)
            data=meta['frames'][str(f)][view]
            rec=trace(orig,data,off,scale,hand)
            path[f]=rec
            if c<=f<=c+4:
                marked=plot(orig,rec,off,hand)
                cells.append((marked,f'f{f}     {norm((rec[hand]["head"]-rec["hip"])*scale):.1f} px     ·     gap {rec["gap"]:.1f}',f==c))
            item=dict(clip=name,frame=f,fromContact=f-c,active=hand,jpeg=f"{name}_{f-row['start']+1:04d}.jpg")
            for s in [hand,other]:
                pos=rec[s]
                for k in ['tip','head','shift']:
                    for ax,v in zip('xy',pos[k]):item[f'{s}_{k}_{ax}']=round(float(v),2)
                item[f'{s}_contrast']=round(float(pos['fit']),2)
            for k in ('hip','mid'):
                for ax,v in zip('xy',rec[k]):item[f'{k}_{ax}']=round(float(v),2)
            for key,p in [('hip',rec['hip']),('mid',rec['mid']),('fixed',ref)]:
                item['radius_'+key]=round(float(norm((rec[hand]['head']-p)*scale)),3)
            item['gap']=round(float(rec['gap']),3)
            item['posedGap']=round(float(rec['modelGap']),3)
            allRows.append(item)
        poses.append((name,cells))
        accent=list(range(c,c+5))
        def dist(s,marker='head',frames=accent):
            return sum(norm((path[f][s][marker]-path[f-1][s][marker])*scale) for f in frames[1:])
        def r(f,s=hand,k='hip'):
            return norm((path[f][s]['head']-path[f][k])*scale)
        def fmt(n):return round(float(n),2)
        radius=[fmt(r(f)) for f in accent]
        chord=(path[finish][hand]['tip']-path[t0][hand]['tip'])*scale
        whole=[(x[hand]['outline']-(origin if view=='critic' else off))*scale for x in path.values()]
        minxy=np.min(np.vstack(whole),0)
        maxxy=np.max(np.vstack(whole),0)
        centerDelta=0
        for f in accent:
            outline=path[f][hand]['outline']
            nextPoint=np.roll(outline,-1,0)
            weight=outline[:,0]*nextPoint[:,1]-outline[:,1]*nextPoint[:,0]
            centroid=((outline+nextPoint)*weight[:,None]).sum(0)/(3*weight.sum())
            centerDelta=max(centerDelta,norm((centroid-path[f][hand]['head'])*scale))
        table[name]=dict(hand=hand,start=t0,contact=c,finish=finish,radii=radius,
            centroidDelta=fmt(centerDelta),guard72Radius=fmt(min(norm(path[f][hand]['head']-path[f]['hip']) for f in accent)*72/height),
            guard72Chord=fmt(norm(chord/scale)*72/height),minimumAt55=fmt(.55*min(norm(path[f][hand]['head']-path[f]['hip']) for f in accent)),
            headSteps=[fmt(dist(hand,'head',[f,f+1])) for f in accent[:-1]],
            braceSteps=[fmt(dist(other,'head',[f,f+1])) for f in accent[:-1]],
            fixed=fmt(min(norm((path[f][hand]['head']-ref)*scale) for f in accent)),mid=fmt(min(r(f,k='mid') for f in accent)),
            gap=fmt(min(path[f]['gap'] for f in accent)),pathGap=fmt(min(p['gap'] for p in path.values())),
            projectedGap=fmt(min(p['modelGap'] for p in path.values())),chord=fmt(norm(chord)),width=fmt(abs(chord[0])),
            travel=fmt(dist(hand,'tip',list(path))),strike=fmt(dist(hand)),brace=fmt(dist(other)),braceMax=fmt(max(r(f,other) for f in accent)),
            activeTip=fmt(dist(hand,'tip')),otherTip=fmt(dist(other,'tip')),
            minX=fmt(minxy[0]),maxX=fmt(maxxy[0]),minY=fmt(minxy[1]),maxY=fmt(maxxy[1]),
            medianShift=fmt(np.median([norm(p[hand]['shift']) for p in path.values()])),
            maxShift=fmt(max(norm(p[hand]['shift']) for p in path.values())),contrast=fmt(min(p[hand]['fit'] for p in path.values())))
        q=table[name]
        print(name,*radius,'|',*(q[k] for k in ('fixed','mid','gap','pathGap','chord','width','strike','brace','braceMax','minX','maxX','medianShift','maxShift','contrast')),flush=True)
    for start in range(0,len(poses),6):
        strip(poses[start:start+6],"Impact     /     "+('Critic camera, values at bar size' if view=='critic' else 'Product play view, values at native size'),"Gold joins striking head to hips. Blue marks the other head. Green encloses the equipped warrior. Cross marks the tip. Labels give radius and clearance.",folder/f"trace-{1+start//6}.jpg")
    (folder/'metrics.json').write_text(json.dumps(dict(scale=scale.tolist(),guardHeight=height,guardInStrip=height*scale[1],hashes=recorded,clips=table),indent=2)+'\n')
    with (folder/'marks.csv').open('w') as stream:
        writer=csv.DictWriter(stream,fieldnames=allRows[0].keys())
        writer.writeheader()
        writer.writerows(allRows)

if __name__=='__main__':
    tag,request=sys.argv[1:3]
    track(Rush(request),json.loads((here/f'r4/{tag}-screens.json').read_text()),here/'r4'/(request+'-proof'))
