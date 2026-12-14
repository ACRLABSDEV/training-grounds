import json
import sys
import time
from pathlib import Path

here = Path(__file__).resolve().parent
eyes = here.parents[2] / ".eyes"
name = sys.argv[1]
isolated = "isolated" in sys.argv
steps = []


def step(task, **kwargs):
    steps.append(dict(do=task, quiet=task != "eval", **kwargs))


def js(src):
    step("eval", js=src)


def shot(label):
    step("wait", ms=420)
    step("shot", path=label + ".png")


step("open", query="?duration=60")
step("viewport", w=1728, h=1117)
js(
    """(async()=>{await __trainer.ready;const {assets}=await(await fetch('./assets/manifest.json')).json();const buf=await(await fetch('./assets/'+assets.warriorBody.path)).arrayBuffer();const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf)),n=>n.toString(16).padStart(2,'0')).join('');return [Object.keys(assets),assets.warriorBody.bytes,hash,assets.warriorArmor?.bodySha256]})()"""
)
if isolated:
    js(
        """(async()=>{__trainer.freeze(true);const frame=document.createElement('iframe');frame.style.cssText='position:fixed;inset:0;z-index:2147483647;border:0;width:100%;height:100%';const html=await(await fetch('/?duration=60')).text();const probe="<script>const original=window.fetch.bind(window);window.fetch=async(url,...options)=>{const result=await original(url,...options);if(String(url).endsWith('/assets/manifest.json')){const data=await result.json();const armor=data.assets.warriorArmor;armor.slots=Object.fromEntries(Object.entries(armor.slots).map(([k,v])=>['off_'+k,v]));return Response.json(data)}return result}</script>";frame.srcdoc=html.replace('<head>','<head>'+probe);const loaded=new Promise(r=>frame.onload=r);document.body.append(frame);await loaded;window.t=frame.contentWindow.__trainer;await t.ready;t.freeze(true);t.hud(false);t.pose('warrior','idle_combat',.25);return t.stats().triangles})()"""
    )
else:
    js("window.t=__trainer;t.freeze(true);t.hud(false);t.stats().triangles")
    shot("setup")
    js("t.start('autopilot',5);t.freeze(true);t.hud(false);t.pose('warrior','idle_combat',0.25)")
for view in ["warrior_close", "warrior_front", "warrior_back", "play"]:
    js("t.view('" + view + "'); t.stats().triangles")
    shot(view)
if "samples" in sys.argv:
    for clip, frame in [
        ("idle_combat", 78),
        ("heroic_strike", 10),
        ("overpower", 10),
        ("whirlwind", 14),
        ("potion", 13),
    ]:
        js(f"t.pose('warrior','{clip}',{frame}/30); t.view('warrior_front')")
        shot(clip)
        if clip in ("heroic_strike", "overpower"):
            js("t.view('warrior_back')")
            shot(clip + "-back")
path = eyes / "requests" / (name + ".json")
tmp = path.with_suffix(".tmp")
tmp.write_text(json.dumps(dict(video=False, steps=steps)))
tmp.replace(path)
result = eyes / "results" / name
for _ in range(60):
    if (result / "done.json").exists():
        print((result / "done.json").read_text())
        print((result / "drive.out").read_text()[-2500:])
        break
    time.sleep(3)
else:
    print("No result after three minutes")
