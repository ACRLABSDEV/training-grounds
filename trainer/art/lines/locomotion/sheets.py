from pathlib import Path
import json
import sys

from PIL import Image, ImageDraw, ImageFont

proof = Path(__file__).resolve().parents[3]/"gauntlet/rounds/r5/locomotion"
folder = proof/sys.argv[1]
index = json.loads((folder/"index.json").read_text())
n = index["count"]
title = ImageFont.load_default(size=15)
mono = ImageFont.load_default(size=12)
ink = "#ede7d5"
gold = "#ffc16c"
back = "#151b24"


def tile(name, view, i):
    return Image.open(folder/f"{view}-{name}-{i}.png").convert("RGB")


def row(sheet,y,heading,values,w,h,color):
    draw = ImageDraw.Draw(sheet)
    draw.text((12,y+4),heading,font=title,fill=color)
    for k,v in enumerate(values):
        image, text = v
        if image.width>w or image.height>h:
            image.thumbnail((w,h),Image.Resampling.LANCZOS)
        left = k*(w+2)+6
        sheet.paste(image,(left+(w-image.width)//2,y+26+(h-image.height)//2))
        if text:
            draw.text((left+3,y+28),text,font=mono,fill=ink,stroke_width=1,stroke_fill="#14181e")


def reference(kind):
    take, first, span = {
        "run":(2,127,24),"side":(2,238,24),"jump":(2,499,25),
        "approach":(1,197,23),"stop":(1,217,10),
    }[kind]
    for i in range(n):
        f = first+round(i*span/(n if kind in ("run","side") else n-1))
        yield Image.open(proof/"bar"/f"f{take}-{f:03}.jpg"),str(f)


def clip(name,view):
    for i in range(n):
        yield tile(name,view,i),""


def save(group,name):
    w,h = tile(group[0],"play",0).size
    a,b = tile(group[0],"side",0).size
    scale = min(1.,w/a)
    size = int(a*scale),int(b*scale)
    step = h+size[1]+57
    sheet = Image.new("RGB",((w+2)*n+10,step*len(group)+6),back)
    for j,id in enumerate(group):
        row(sheet,step*j,id.replace("_"," ").capitalize()+"   /   play",clip(id,"play"),w,h,gold)
        row(sheet,step*j+h+27,"Side",clip(id,"side"),*size,ink)
    sheet.save(folder/f"{name}.jpg",quality=96,subsampling=0)


groups = index["clips"]
for i in range(0,len(groups),3):
    save(groups[i:i+3],f"poses{i//3+1:02}")
w,h = tile(groups[0],"play",0).size
if "run" in groups:
    specs = [
        ("Recorded run, behind   /   fight 2, 30 fps",reference("run"),ink),
        ("Equipped run   /   play",clip("run","play"),gold),
        ("Recorded approach   /   fight 1, ability unknown",reference("approach"),ink),
        ("Charge   /   play",clip("charge","play"),gold),
        ("Intercept   /   play",clip("intercept","play"),gold),
        ("Recorded jump   /   fight 2",reference("jump"),ink),
        ("Jump   /   play, isolated clip before world height",clip("jump","play"),gold),
    ]
    sheet = Image.new("RGB",((w+2)*n+10,(h+28)*len(specs)+6),back)
    for i,(heading,images,color) in enumerate(specs):
        row(sheet,i*(h+28),heading,images,w,h,color)
    sheet.save(folder/"compare.jpg",quality=97,subsampling=0)
for name in groups:
    size = tile(name,"side",0).size
    strip = Image.new("RGB",(size[0]*n,size[1]),back)
    for i in range(n):
        strip.paste(tile(name,"side",i),(i*size[0],0))
    strip.save(folder/f"{name}-side.jpg",quality=93)
