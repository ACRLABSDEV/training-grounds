from pathlib import Path
from PIL import Image, ImageDraw
import json
import sys
import math
from strips import Rush, film, here, label, strip, base, ink, soft, gold, blue, thumbnail, work

names=['attack_mh','attack_mh_2','attack_mh_3','attack_oh','attack_oh_2','attack_oh_3','heroic_strike','bloodthirst','execute','hamstring','sunder_armor']
special=['overpower','rend','whirlwind']
def write(im,filename,large=False):
    im.save(filename,quality=96,subsampling=0)
    if large:
        im.resize(tuple(i*2 for i in im.size),Image.Resampling.NEAREST).save(filename.with_stem(filename.stem+'_2x'),quality=97,subsampling=0)

def grid(rows,title,sub,path,columns,large=True):
    w,h=rows[0][0].size
    step=w+10
    line=h+45
    board=Image.new('RGB',(columns*step+32,90+line*math.ceil(len(rows)/columns)),base)
    p=ImageDraw.Draw(board)
    label(p,19,12,title,24,ink,True)
    label(p,20,48,sub,15,soft)
    for i,(im,text,meta,color) in enumerate(rows):
        x,y=20+i%columns*step,83+i//columns*line
        board.paste(im,(x,y))
        label(p,x,y+h+4,text,14,color,True)
        label(p,x+w,y+h+4,meta,13,soft,False,'ra')
    write(board,path,large)

def make(tag,root,side=None,stage=None):
    folder=here/'r4'/root
    folder.mkdir(exist_ok=True,parents=True)
    rush=Rush(tag)
    bar=here/'r4'/(tag+'-proof')
    metrics=json.loads((bar/'metrics.json').read_text())
    proof=metrics['clips']
    contract=json.loads((here/'r4/contract.json').read_text())
    def sign(k):
        return 'L' if k.startswith('attack_oh') else 'R'
    def f(k):
        return rush.rows[k]['contact']
    def item(k):
        return (rush.get(k,f(k)),k,'f'+str(f(k)),blue if sign(k)=='L' else ink)
    def two(a):
        return a.resize((a.width*2,a.height*2),Image.Resampling.NEAREST)
    def normalized(k,t):
        im=rush.original(k,t)
        h=metrics['guardHeight']
        w=160*h/72
        dy=170*h/72
        cx,cy=864-rush.crop['x'],600-rush.crop['y']
        return im.transform((160,170),Image.Transform.EXTENT,(cx-w/2,cy-dy/2,cx+w/2,cy+dy/2),Image.Resampling.BICUBIC)
    cards=[(film(493),'Game • Arms','f493',gold)]+[item(k) for k in names+special if k in rush.rows]
    grid(cards,'The contact frame','Gold marks the recording. Blue labels mark left-hand swings. Both hands hit in Whirlwind.',folder/'ours_contact_playdist.jpg',5)
    for group,first in enumerate(range(0,len(names),6),1):
        rows=[]
        for k in names[first:first+6]:
            old=contract['changed'][k]['r3'][0]
            current=f(k)
            cells=[]
            for offset in [0,2,4]:
                im=Image.open(work/f'fine/play/{k}__{old+offset:03}.png').convert('RGB')
                cells.append((thumbnail(im.crop((724,447,991,730)),(160,170)),f'R3  +{offset}',False))
            for offset in [0,2,4]:
                cells.append((rush.get(k,current+offset),f'R4  +{offset}',offset==0))
            rows.append((k,cells))
        strip(rows,'Follow-through    /    R3 to R4','Frames at contact, two and four steps later. The scene and equipment also changed between rounds.',folder/f'change-{group}.jpg')
        impact=[]
        for k in names[first:first+6]:
            cells=[(rush.get(k,t),f'f{t}',t==f(k)) for t in range(f(k),f(k)+5)]
            impact.append((k,cells))
        strip(impact,'Five frames    /    30 Hz','Equipped in Chrome at the crop and scale used by the critic. Gold marks contact.',folder/f'five-{group}.jpg')
    for mode in ['cmp_swing','guard72']:
        rows=[('Game • Arms',[(film(t),f'f{t}',t==493) for t in range(489,499)])]
        for k in ['attack_mh','attack_oh','execute']:
            c=f(k)
            get=rush.get if mode=='cmp_swing' else normalized
            rows.append((k,[(get(k,t),f'f{t}',t==c) for t in range(c-4,c+6)]))
        sub='267 × 283 to 160 × 170 in the trainer. Original size in the game. Gold marks contact.' if mode=='cmp_swing' else 'Trainer reduced further to 72 px from helmet to boots in guard. Game at original size. Gold marks contact.'
        path=folder/(mode+'.jpg')
        strip(rows,'A cut across the body    /    One frame every 33 ms',sub,path)
        if mode=='cmp_swing':
            strip(rows,'A cut across the body    /    One frame every 33 ms',sub,folder/'cmp_swing_2x.jpg',2)
    for name,group in [('main',names[:3]+['heroic_strike']),('off',names[3:6]),('abilities',names[7:])]:
        rows=[('Game • Arms',[(film(t),f'f{t}',t==493) for t in [483,487,490,492,493,494,495,497,500,503,506]])]
        for k in group:
            c=f(k)
            r=rush.rows[k]
            a,b=r['trail']
            n=r['end']
            frames=[0,round(a/2),a,c-1,c,c+1,c+2,c+4,b+1,round((n+b+1)*.5),n-1]
            rows.append((k,[(rush.get(k,t),f'f{t}',t==c) for t in frames]))
        strip(rows,'From guard to recovery    /    '+{'main':'Main hand','off':'Off hand','abilities':'Abilities'}[name],'Samples aligned by phase. The game reference is a single two-handed swing. Gold marks the strike.',folder/(name+'.jpg'))
    if side:
        side=Rush(side)
        for n,first in enumerate(range(0,len(names),4),1):
            rows=[]
            for k in names[first:first+4]:
                c=f(k)
                row=rush.rows[k]
                fs=[row['trail'][0],c-1,c,c+1,c+4]
                rows.append((k,[(side.get(k,t),f'f{t}',t==c) for t in fs]))
            strip(rows,'Target contact    /    '+str(n),'Each blow seen from the striking side. Wind-up, one frame before contact, contact, one frame after, then four after.',folder/f'side-{n}.jpg')
        if all(k in side.rows for k in ['potion','dynamite']):
            rows=[]
            for k,fs in [('potion',[1,4,7,10,13,17,23]),('dynamite',[1,5,7,9,10,12,15])]:
                rows.append((k,[(side.get(k,t),f'f{t}',t==f(k)) for t in fs]))
            strip(rows,'Item gestures    /    Equipped preview','The scene hides the right-hand weapon. See the Blender sheets for temporary prop placement.',folder/'items.jpg')
    if stage:
        official=Rush(stage)
        for n,first in enumerate(range(0,len(names),6),1):
            rows=[]
            for k in names[first:first+6]:
                c=f(k)
                fs=[rush.rows[k]['trail'][0],c-1,c,c+1,c+2,c+3,c+4]
                rows.append((k,[(official.get(k,t),f'f{t}',t==c) for t in fs]))
            strip(rows,'The in-game play preset    /    '+str(n),'Oblique camera at native screen scale. Wind-up, one frame before contact, then five frames starting at contact.',folder/f'play-{n}.jpg')

if __name__=='__main__':
    make(*sys.argv[1:])
