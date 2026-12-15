import json
import sys
import time

from render import STATUS, locked_board, render, write_file


def update_piece(pieces, update):
    piece_id = update["id"]
    if not isinstance(piece_id, str) or not piece_id.strip():
        raise ValueError("Expected a nonempty piece id")
    piece = next((p for p in pieces if p["id"] == piece_id), None)
    if piece is None:
        missing = [k for k in ("title", "bar", "status", "round", "now") if k not in update]
        if missing:
            raise ValueError(f"New piece {piece_id} needs {', '.join(missing)}")
        piece = {"id": piece_id, "evidence": [], "history": []}
        pieces.append(piece)
    if "status" in update and update["status"] not in STATUS:
        raise ValueError(f"Unknown status for {piece_id}: {update['status']}")
    for key, value in update.items():
        if key not in ("evidence", "history", "record", "records"):
            piece[key] = value
    evidence = piece.setdefault("evidence", [])
    for item in update.get("evidence", []):
        if item not in evidence:
            evidence.append(item)
    history = piece.setdefault("history", [])
    records = update.get("history", []) + update.get("records", [])
    if update.get("record"):
        records.append(update["record"])
    for record in records:
        entry = {"round": piece["round"], **record}
        if entry not in history:
            history.append(entry)


def main():
    change = json.load(sys.stdin)
    with locked_board() as state:
        for key in ("goal", "bar", "roles", "budget", "gate", "snapshot"):
            if key in change:
                state[key] = change[key]
        for update in change.get("pieces", []):
            update_piece(state["pieces"], update)
        for text in change.get("log", []):
            state["log"].append({"time": time.strftime("%H:%M"), "text": text})
        page = render(state)
        write_file("state.json", json.dumps(state, indent=1))
        print("wrote", write_file("index.html", page))


if __name__ == "__main__":
    try:
        main()
    except (KeyError, TypeError, ValueError) as error:
        sys.exit(f"update.py: {error}")
