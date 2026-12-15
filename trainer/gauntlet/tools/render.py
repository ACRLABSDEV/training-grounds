import fcntl
import html
import json
import os
import time
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import quote

HERE = Path(__file__).resolve().parents[1]
STATUS = {
    "building": "Builder working",
    "testing": "Testing",
    "judging": "Critic judging",
    "queued": "Queued",
    "built": "Built",
    "blocked": "Blocked",
    "gap": "Lost: gap named",
    "waiting": "Waiting",
    "beats": "Beats the bar",
}


@contextmanager
def locked_board():
    directory = os.open(HERE, os.O_RDONLY)
    try:
        fcntl.flock(directory, fcntl.LOCK_EX)
        yield json.loads((HERE / "state.json").read_text())
    finally:
        os.close(directory)


def write_file(name, text):
    target = HERE / name
    temp = HERE / f".{name}.tmp"
    temp.write_text(text)
    return temp.replace(target)


def esc(text):
    return html.escape(str(text))


def paragraphs(text):
    return "".join(f"<p>{esc(part)}</p>" for part in str(text).split("\n") if part.strip())


def local_path(path):
    return quote(path.lstrip("/"))


def evidence_link(item):
    path = local_path(item["path"])
    label = esc(item["label"])
    if path.lower().endswith((".png", ".jpg", ".jpeg")):
        return (f'<figure><a href="{path}"><img loading="lazy" src="{path}" alt="{label}"></a>'
                f'<figcaption>{label}</figcaption></figure>')
    return f'<p class="file"><a href="{path}">{label}</a></p>'


def history_row(entry):
    verdict = entry["verdict"]
    path = entry.get("path")
    if not path and (verdict.startswith(("rounds/", "./", "../")) or verdict.lower().endswith((".md", ".txt", ".html", ".json"))):
        path = verdict
    label = esc(entry.get("critic") or f"Round {entry['round']} verdict")
    link = f'<a href="{local_path(path)}">{label}</a>' if path else esc(entry.get("critic", ""))
    text = verdict if verdict != path else ""
    winner = entry.get("winner", "")
    summary = paragraphs(text) + (paragraphs(winner) if winner != text else "")
    proof = paragraphs(entry.get("proof", ""))
    change = paragraphs(entry.get("change", ""))
    if change:
        change = f"<b>What changed</b>{change}"
    return (f'<tr><td>{esc(entry["round"])}</td><td>{link}{summary}</td>'
            f'<td>{esc(entry.get("gap", ""))}</td><td>{proof}{change}</td></tr>')


def piece_section(piece):
    shots = "".join(evidence_link(item) for item in reversed(piece.get("evidence", [])))
    history = "".join(history_row(entry) for entry in reversed(piece.get("history", [])))
    table = (
        '<div class="history"><table><thead><tr><th>Round</th><th>Verdict</th>'
        '<th>Biggest gap</th><th>Proof or change</th></tr></thead>'
        f'<tbody>{history}</tbody></table></div>'
        if history
        else ""
    )
    status = piece["status"]
    return f"""
<section class="piece {esc(status)}" id="piece-{esc(piece['id'])}">
  <header><h2>{esc(piece['title'])}</h2><span class="status">{esc(STATUS.get(status, status))} · round {esc(piece['round'])}</span></header>
  <p class="bar"><b>Bar</b> {esc(piece['bar'])}</p>
  <p class="now"><b>Now</b> {esc(piece.get('now', ''))}</p>
{('<div class="verdict"><b>Latest critic</b>' + paragraphs(piece['verdict']) + '</div>') if piece.get('verdict') else ''}
{table}
  <div class="shots">{shots}</div>
  <a class="back" href="#overview">Back to overview ↑</a>
</section>"""


def render(state):
    groups = {status: [] for status in STATUS}
    gate_link = ""
    for piece in state["pieces"]:
        groups.setdefault(piece["status"], []).append(piece)
        if piece["id"] == "whole":
            gate_link = '<p><a href="#piece-whole">Session evidence and verdicts</a></p>'
    overview = []
    parts = []
    for status, pieces in groups.items():
        if not pieces:
            continue
        links = " · ".join(
            f'<a href="#piece-{quote(p["id"])}" title="{esc(p["title"])}">{esc(p["id"])}</a>'
            for p in pieces
        )
        overview.append(f'<div><b>{esc(STATUS.get(status, status))} ({len(pieces)})</b><span>{links}</span></div>')
        parts.extend(piece_section(piece) for piece in pieces)
    log = "".join(
        f"<li><time>{esc(row['time'])}</time>{esc(row['text'])}</li>"
        for row in reversed(state["log"])
    )
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="refresh" content="30">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Gauntlet Loop: Fury trainer</title>
<style>
  :root {{ color-scheme: light dark; --ink: #1c1d1f; --muted: #5d6269; --line: #d9dce0; --paper: #f7f7f5; --card: #ffffff; --ok: #1f7a4d; --bad: #a8431f; --hold: #6b5a12; --active: #24599d; }}
  @media (prefers-color-scheme: dark) {{ :root {{ --ink: #e8e8e6; --muted: #a0a4aa; --line: #34373c; --paper: #17181a; --card: #1f2023; --ok: #5cc491; --bad: #e58a66; --hold: #d2bd5a; --active: #91bffc; }} }}
  body {{ margin: 0; background: var(--paper); color: var(--ink); font: 15px/1.5 -apple-system, "Helvetica Neue", Arial, sans-serif; overflow-wrap: anywhere; }}
  main {{ max-width: 1180px; margin: 0 auto; padding: 28px 22px 60px; }}
  h1 {{ font-size: 24px; margin: 0 0 4px; }}
  a {{ color: var(--active); text-underline-offset: 2px; }}
  .meta {{ color: var(--muted); margin: 0 0 18px; }}
  .top {{ display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 16px; }}
  .box, .piece {{ background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 14px 16px; min-width: 0; }}
  .box h2 {{ margin: 0 0 6px; font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); }}
  .box p, td p, .verdict p {{ margin: 4px 0; }}
  .gate {{ border-left: 5px solid var(--hold); }}
  nav div {{ display: grid; grid-template-columns: 10rem 1fr; gap: 6px; padding: 4px 0; border-top: 1px solid var(--line); }}
  details, .piece {{ margin-bottom: 16px; }}
  summary {{ cursor: pointer; color: var(--muted); }}
  details .top {{ margin: 10px 0 0; }}
  .piece {{ border-left-width: 5px; }}
  .piece.building, .piece.testing, .piece.judging {{ border-left-color: var(--active); }}
  .piece.beats {{ border-left-color: var(--ok); }}
  .piece.gap {{ border-left-color: var(--bad); }}
  .piece.blocked, .piece.waiting {{ border-left-color: var(--hold); }}
  .piece header {{ display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; }}
  .piece h2 {{ font-size: 18px; margin: 0; }}
  .status, .back {{ color: var(--muted); font-size: 13px; }}
  .bar, .now {{ margin: 6px 0; }}
  .bar b, .now b {{ margin-right: 6px; }}
  .verdict {{ border-top: 1px solid var(--line); margin-top: 10px; padding-top: 8px; }}
  .shots {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr)); gap: 10px; margin: 10px 0; }}
  figure {{ margin: 0; }}
  img {{ width: 100%; box-sizing: border-box; border-radius: 5px; border: 1px solid var(--line); display: block; }}
  figcaption, .file {{ color: var(--muted); font-size: 13px; margin: 3px 0; }}
  .history {{ overflow-x: auto; }}
  table {{ width: 100%; min-width: 610px; border-collapse: collapse; margin-top: 12px; font-size: 13px; }}
  th, td {{ text-align: left; vertical-align: top; padding: 6px 8px; border-top: 1px solid var(--line); }}
  th {{ color: var(--muted); font-weight: 600; }}
  th:first-child {{ width: 4em; }}
  th:nth-child(2) {{ width: 20%; }}
  th:nth-child(3) {{ width: 41%; }}
  ul.log {{ list-style: none; padding: 0; margin: 0; font-size: 14px; max-height: 16rem; overflow-y: auto; }}
  ul.log li {{ display: grid; grid-template-columns: 3.5rem 1fr; padding: 5px 0; border-top: 1px solid var(--line); }}
  time {{ color: var(--muted); font-variant-numeric: tabular-nums; }}
  @media (max-width: 760px) {{
    .top, nav div {{ grid-template-columns: 1fr; }}
    main {{ padding: 16px 12px; }}
    table, tbody {{ display: block; min-width: 0; }}
    thead {{ position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }}
    tbody tr {{ display: grid; grid-template-columns: 5em 1fr; gap: 6px; padding: 10px 0; border-top: 1px solid var(--line); }}
    td {{ padding: 0; border: 0; }}
    td:nth-child(n+3) {{ grid-column: 1 / -1; }}
    td:empty {{ display: none; }}
    td::before {{ color: var(--muted); font-weight: 600; }}
    td:first-child::before {{ content: "Round "; }}
    td:nth-child(3)::before {{ content: "Gap "; }}
    td:nth-child(4):has(> p:first-child)::before {{ content: "Proof"; }}
  }}
</style>
</head>
<body>
<main id="overview">
  <h1>Gauntlet Loop: Fury rotation trainer</h1>
  <p class="meta">Updated {esc(time.strftime('%Y-%m-%d %H:%M:%S'))} · this page reloads every 30 seconds</p>
  <div class="top">
    <section class="box gate"><h2>Complete-session gate</h2>{paragraphs(state.get('gate') or 'No full-session verdict recorded.')}<small>No piece counts as won until a full session passes from pull to results.</small>{gate_link}</section>
    <section class="box"><h2>Current snapshot</h2>{paragraphs(state.get('snapshot') or 'No snapshot recorded.')}</section>
    <nav class="box" aria-label="Pieces by status"><h2>Status overview · {len(state["pieces"])} pieces</h2>{''.join(overview)}</nav>
    <section class="box"><h2>Log, newest first</h2><ul class="log" tabindex="0">{log}</ul></section>
  </div>
  <details><summary>Goal, bar, roles and budget</summary>
    <div class="top">
      <div class="box"><h2>Goal</h2>{paragraphs(state['goal'])}</div>
      <div class="box"><h2>Bar</h2>{paragraphs(state['bar'])}</div>
      <div class="box"><h2>Who does what</h2>{paragraphs(state['roles'])}</div>
      <div class="box"><h2>Budget</h2>{paragraphs(state['budget'])}</div>
    </div>
  </details>
{''.join(parts)}
</main>
</body>
</html>
"""


if __name__ == "__main__":
    with locked_board() as board:
        print("wrote", write_file("index.html", render(board)))
