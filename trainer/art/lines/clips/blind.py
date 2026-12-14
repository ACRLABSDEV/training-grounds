from pathlib import Path
from strips import Rush,film,here,base,ink,soft,label
from PIL import Image, ImageDraw
import random,sys,json,subprocess

def deck(src,out,seed,skills=False):
    rng=random.Random(seed)
    white=[k for k in src.rows if k.startswith('attack_')]
    attacks=[k for k in src.rows if src.rows[k]['trail'][1] and k not in ['rend','overpower','whirlwind']]
    stack=attacks+[rng.choice([k for k in white if '_oh' in k])] if skills else white*2
    assert len(stack)==12
    rng.shuffle(stack)
    out.mkdir(parents=True,exist_ok=True)
    (out/'key.json').write_text(json.dumps(stack,indent=2))
    for first in range(0,12,4):
        board=Image.new("RGB",(1670,746),base)
        pen=ImageDraw.Draw(board)
        for j,k in enumerate(stack[first:first+4]):
            y=8+184*j
            label(pen,10,y+76,f'{first+j+1:02}',24,soft,True)
            c=src.rows[k]['contact']
            start=c-4
            for i in range(10):
                board.paste(src.get(k,start+i),(48+i*162,y))
        board.save(out/f'rows-{1+first//4}.png')
    match=Image.new("RGB",(1670,568),base)
    d=ImageDraw.Draw(match)
    names=['attack_mh',None,'attack_oh']
    rng.shuffle(names)
    (out/'compare-key.json').write_text(json.dumps(names))
    for i,k in enumerate(names):
        label(d,13,82+i*185,'ABC'[i],22,soft,True)
        for j in range(10):
            im=src.get(k,src.rows[k]['contact']-4+j) if k else film(489+j)
            match.paste(im,(48+j*162,8+i*185))
    match.save(out/'compare.png')
    if all(src.rows[k]['start']==1 and src.rows[k]['last']==src.rows[k]['end'] for k in stack):
        stream=subprocess.Popen(["ffmpeg","-y","-v","error","-f","rawvideo","-pix_fmt","rgb24","-s","288x224","-r","30","-i","-","-an","-vf","scale=864:672:flags=neighbor","-pix_fmt","yuv420p","-c:v","libx264","-crf","13","-preset","fast","-movflags","+faststart",str(out/'test.mp4')],stdin=subprocess.PIPE)
        for j,k in enumerate(stack):
            guard=src.get(k,0)
            for f in range(-10,src.rows[k]['end']+8):
                cell=guard if f<1 or f>=src.rows[k]['end'] else src.get(k,f)
                panel=Image.new("RGB",(288,224),base)
                label(ImageDraw.Draw(panel),20,24,f'{j+1:02}',19,soft,True)
                panel.paste(cell,(64,27))
                stream.stdin.write(panel.tobytes())
        stream.stdin.close()
        assert stream.wait()==0

if __name__=='__main__':
    rush=Rush(sys.argv[1])
    dest=here/'r4'/sys.argv[2]
    seed=int(sys.argv[3])
    deck(rush,dest,seed,'mixed' in sys.argv)
