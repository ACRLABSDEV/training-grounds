from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import json
import sys
import math

here = Path(__file__).resolve().parent
work = here.parents[2] / "gauntlet/rounds/r3/verdicts/clips/work"
ink, soft, gold, blue, red = "#eef4f7", "#a3b5c6", "#ffbf72", "#78dafa", "#fe9185"
base = "#101b23"

def font(n, bold=False):
    return ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial" + (" Bold" if bold else "") + ".ttf", n)

def film(f):
    return Image.open(work / f'bar/frames/f1_{f:04d}.png').crop((70,52,230,222)).convert('RGB')

def thumbnail(im,size):
    return im.resize(size,Image.Resampling.LANCZOS)

class Rush:
    def __init__(self,folder):
        self.path=here/'r4'/folder
        self.data=json.loads((self.path/'frames.json').read_text())
        self.view=self.data['view']
        self.crop=self.data['crop']
        self.rows=self.data['names']

    def original(self,name,frame):
        if frame==0:
            mirror=self.view=='side' and name.startswith('attack_oh') and (self.path/'guard_oh_0001.jpg').is_file()
            path=self.path/('guard_oh_0001.jpg' if mirror else 'guard_0001.jpg')
        else:
            row=self.rows[name]
            assert row['start']<=frame<=row['last'],(name,frame,row)
            path=self.path/f"{name}_{frame-row['start']+1:04d}.jpg"
        return Image.open(path).convert("RGB")

    def get(self,name,frame,bar=True):
        im=self.original(name,frame)
        if self.view=='critic':
            if bar:
                return thumbnail(im.crop((40,45,307,328)),(160,170))
            return im.crop((25,36,335,284))
        if self.view=='stage':
            return im.crop((24,49,240,229))
        if self.view=='side':
            return thumbnail(im,(312,276))
        return im

def label(d,x,y,s,n=16,color=ink,bold=False,anchor="la"):
    d.text((x,y),s,color,font(n,bold),anchor=anchor)

def strip(rows,heading,subtitle,out,mag=1,cols=None):
    w,h=rows[0][1][0][0].size
    cols=cols or max(len(cells) for name,cells in rows)
    pad=138
    board=Image.new('RGB',(pad+cols*(w+2)+14,78+sum(math.ceil(len(cells)/cols) for name,cells in rows)*(h+29)+7),base)
    d=ImageDraw.Draw(board)
    label(d,15,9,heading,23,ink,True)
    label(d,15,43,subtitle,16,soft)
    y=74
    for name,cells in rows:
        label(d,12,y+h/2-10,name,15,gold if name.startswith("Game") else ink,True)
        for i,(im,txt,mark) in enumerate(cells):
            x=pad+(w+2)*(i%cols)
            v=y+(h+29)*(i//cols)
            board.paste(im,(x,v))
            if mark:d.rectangle((x,v,x+w-1,v+h-1),outline=gold,width=2)
            label(d,x+w/2,v+h+3,txt,14,gold if mark else soft,mark,'ma')
        y+=math.ceil(len(cells)/cols)*(h+29)
    if mag>1:board=board.resize(tuple(round(s*mag) for s in board.size),Image.Resampling.NEAREST)
    board.save(out,quality=96,subsampling=0)

def review(folder):
    src=Rush(folder)
    names=list(src.rows)
    for k in range(0,len(names),6):
        rows=[]
        if src.view=='critic':
            rows.append(('Game • Arms',[(film(f),'f'+str(f),f==493) for f in range(489,499)]))
        for name in names[k:k+6]:
            r=src.rows[name]
            c=r['contact']
            seq=range(c-4,c+6)
            if not r['trail'][1] or c<4:
                seq=[round(i*r['end']/9) for i in range(10)]
            if src.view=='side':
                seq=[c-3,c-1,c,c+1,c+3,c+5]
            rows.append((name,[(src.get(name,f),f'f{f}',f==c) for f in seq if f==0 or r['start']<=f<=r['last']]))
        if src.view=='critic':
            title="Strike and carry    /    Equipped in Chrome • 30 frames per second"
            note="Game at original size above. Trainer from 267 × 283 to 160 × 170 as in the critic’s strip. Gold marks the hit."
        else:
            title="Equipped in Chrome    /    "+src.view
            note="Time steps of 1/30 s. Gold marks the contact or gesture accent."
        strip(rows,title,note,src.path.parent/(folder+f'-{k//6+1}.jpg'))
if __name__=='__main__':
    for folder in sys.argv[1:]: review(folder)
