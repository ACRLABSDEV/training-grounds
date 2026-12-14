from pathlib import Path
import subprocess as sp
import sys,json,shutil

DIR=Path(__file__).resolve().parent
ROOT=DIR.parents[2]
CRITIC=ROOT/'gauntlet/rounds/r3/verdicts/environment/work'
BAR=ROOT/'gauntlet/bar/screens'
name=sys.argv[1]
source=ROOT/'.eyes/results'/('tarn4-'+name)
output=DIR/'r4'/name
output.mkdir(exist_ok=True,parents=True)
assert json.loads((source/'done.json').read_text())['ok']
shutil.copyfile(ROOT/'.eyes/taken'/('tarn4-'+name+'.json'),output/'request.json')
for size,file in [(1728,'play1728'),(3456,'play_hud_3456')]:
    w=f'{size}x'
    sp.run(['magick',str(BAR/'live_combat_a.jpg'),'-resize',w,str(source/(file+'.png')),'+append','-quality','91',str(output/f'pair{size}.jpg')],check=True)
sp.run(['magick',str(output/'pair1728.jpg'),'-crop','+0+605','+repage','-quality','94',str(output/'interface.jpg')],check=True)
for key in ['play','far','near','middle']:
    if not (source/f'{key}_nohud_3456.png').exists(): continue
    scratch=DIR/'.bakes'/name/key
    scratch.mkdir(exist_ok=True,parents=True)
    for hud in ['hud','nohud']:
        link=scratch/f'play_{hud}_3456.png'
        if not link.exists(): link.symlink_to(source/f'{key}_{hud}_3456.png')
    for tool in ['measure','hot']:
        shutil.copyfile(CRITIC/(tool+'.py'),scratch/(tool+'.py'))
        result=sp.check_output([sys.executable,str(scratch/(tool+'.py'))],text=True)
        (output/(key+'-'+tool+'.txt')).write_text(result)
        print(key,*[s for s in result.splitlines() if s.startswith(('1728|ours_play|','ours '))][:4],sep='\n',flush=True)
    shutil.copyfile(scratch/'measure.json',output/(key+'.json'))
    shutil.copyfile(scratch/'probes_ours.jpg',output/(key+'-probes.jpg'))
    shutil.copyfile(scratch/'true_regions_ours.jpg',output/(key+'-hud.jpg'))
