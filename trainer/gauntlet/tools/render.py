import html
import json
import os
import time

here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
state = json.load(open(os.path.join(here, "state.json")))


def esc(text):
    return html.escape(str(text))


def paragraphs(text):
    return "".join(f"<p>{esc(part)}</p>" for part in str(text).split("\n") if part.strip())


STATUS = {
    "building": "Builder working",
    "judging": "Critic judging",
    "gap": "Lost: gap named",
    "beats": "Beats the bar",
    "blocked": "Blocked",
    "waiting": "Waiting",
}

parts = []
for piece in state["pieces"]:
    shots = "".join(
        f'<figure><a href="{esc(e["path"])}"><img src="{esc(e["path"])}" alt="{esc(e["label"])}"></a><figcaption>{esc(e["label"])}</figcaption></figure>'
        if e["path"].lower().endswith((".png", ".jpg", ".jpeg"))
        else f'<p class="file"><a href="{esc(e["path"])}">{esc(e["label"])}</a></p>'
        for e in piece.get("evidence", [])
    )
    history = "".join(
        f"<tr><td>{esc(h['round'])}</td><td>{esc(h['verdict'])}</td><td>{esc(h['gap'])}</td><td>{esc(h.get('change', ''))}</td></tr>"
        for h in piece.get("history", [])
    )
    table = (
        f"<table><thead><tr><th>Round</th><th>Verdict</th><th>Biggest gap</th><th>What changed</th></tr></thead><tbody>{history}</tbody></table>"
        if history
        else ""
    )
    parts.append(
        f"""
<section class="piece {esc(piece['status'])}">
  <header><h2>{esc(piece['title'])}</h2><span class="status">{esc(STATUS.get(piece['status'], piece['status']))} · round {esc(piece['round'])}</span></header>
  <p class="bar"><b>Bar:</b> {esc(piece['bar'])}</p>
  <p class="now"><b>Now:</b> {esc(piece.get('now', ''))}</p>
  {('<div class="verdict"><b>Latest critic:</b>' + paragraphs(piece['verdict']) + '</div>') if piece.get('verdict') else ''}
  <div class="shots">{shots}</div>
  {table}
</section>"""
    )

log = "".join(f"<li><time>{esc(row['time'])}</time> {esc(row['text'])}</li>" for row in reversed(state["log"][-40:]))

page = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="refresh" content="30">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Gauntlet Loop: Fury trainer</title>
<style>
  :root {{ color-scheme: light dark; --ink: #1c1d1f; --muted: #5d6269; --line: #d9dce0; --paper: #f7f7f5; --card: #ffffff; --ok: #1f7a4d; --bad: #a8431f; --hold: #6b5a12; }}
  @media (prefers-color-scheme: dark) {{ :root {{ --ink: #e8e8e6; --muted: #a0a4aa; --line: #34373c; --paper: #17181a; --card: #1f2023; --ok: #5cc491; --bad: #e58a66; --hold: #d2bd5a; }} }}
  body {{ margin: 0; background: var(--paper); color: var(--ink); font: 15px/1.5 -apple-system, "Helvetica Neue", Arial, sans-serif; }}
  main {{ max-width: 1180px; margin: 0 auto; padding: 28px 22px 60px; }}
  h1 {{ font-size: 24px; margin: 0 0 4px; }}
  .meta {{ color: var(--muted); margin: 0 0 18px; }}
  .top {{ display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 22px; }}
  .box, .piece {{ background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 14px 16px; }}
  .box h3 {{ margin: 0 0 6px; font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); }}
  .box p {{ margin: 4px 0; }}
  .piece {{ margin-bottom: 16px; border-left-width: 5px; }}
  .piece.beats {{ border-left-color: var(--ok); }}
  .piece.gap {{ border-left-color: var(--bad); }}
  .piece.blocked, .piece.waiting {{ border-left-color: var(--hold); }}
  .piece header {{ display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; }}
  .piece h2 {{ font-size: 18px; margin: 0; }}
  .status {{ color: var(--muted); font-size: 13px; white-space: nowrap; }}
  .bar, .now {{ margin: 6px 0; }}
  .verdict {{ border-top: 1px solid var(--line); margin-top: 10px; padding-top: 8px; }}
  .verdict p {{ margin: 4px 0; }}
  .shots {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 10px; margin-top: 10px; }}
  figure {{ margin: 0; }}
  img {{ width: 100%; border-radius: 5px; border: 1px solid var(--line); display: block; }}
  figcaption, .file {{ color: var(--muted); font-size: 12px; margin-top: 3px; }}
  table {{ width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }}
  th, td {{ text-align: left; vertical-align: top; padding: 6px 8px; border-top: 1px solid var(--line); }}
  th {{ color: var(--muted); font-weight: 600; }}
  ul.log {{ list-style: none; padding: 0; margin: 0; font-size: 13px; }}
  ul.log li {{ padding: 4px 0; border-top: 1px solid var(--line); }}
  time {{ color: var(--muted); font-variant-numeric: tabular-nums; margin-right: 8px; }}
  @media (max-width: 760px) {{ .top {{ grid-template-columns: 1fr; }} }}
</style>
</head>
<body>
<main>
  <h1>Gauntlet Loop: Fury rotation trainer</h1>
  <p class="meta">Updated {esc(time.strftime('%Y-%m-%d %H:%M:%S'))} · this page reloads every 30 seconds</p>
  <div class="top">
    <div class="box"><h3>Goal</h3><p>{esc(state['goal'])}</p></div>
    <div class="box"><h3>Bar</h3><p>{esc(state['bar'])}</p></div>
    <div class="box"><h3>Who does what</h3><p>{esc(state['roles'])}</p></div>
    <div class="box"><h3>Budget</h3><p>{esc(state['budget'])}</p></div>
  </div>
  {''.join(parts)}
  <div class="box"><h3>Log, newest first</h3><ul class="log">{log}</ul></div>
</main>
</body>
</html>
"""
open(os.path.join(here, "index.html"), "w").write(page)
print("wrote", os.path.join(here, "index.html"))
