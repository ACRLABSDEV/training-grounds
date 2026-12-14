import json
from collections import Counter, defaultdict
from pathlib import Path
from statistics import median

COMBAT = Path(__file__).resolve().parents[1] / "trainer/gauntlet/bar/combat"
COST = {
    "Whirlwind": 25, "Bloodthirst": 30, "Heroic Strike": 12, "Sunder Armor": 15,
    "Overpower": 5, "Battle Shout": 10, "Death Wish": 10, "Intercept": 10,
}


def swing_clock(rows):
    flurry = berserk = False
    clock = last = 0
    for i, row in enumerate(rows):
        t, event, spell = row["t"], row["event"], row.get("spell")
        clock += (t - last) * (1.3 if flurry else 1) * (1.1 if berserk else 1)
        last = t
        if event in ("SPELL_AURA_APPLIED", "SPELL_AURA_REMOVED"):
            if spell == "Flurry":
                flurry = event == "SPELL_AURA_APPLIED"
            if spell == "Berserking":
                berserk = event == "SPELL_AURA_APPLIED"
        if event == "SWING_DAMAGE":
            yield i, clock, None
        if event == "SWING_MISSED":
            yield i, clock, "O" if row["offHand"] else "M"
        if event == "SPELL_CAST_SUCCESS" and spell == "Heroic Strike":
            yield i, clock, "M"


def fit(swings, force=None):
    states = {(None, None): (0, "")}
    for i, t, fixed in swings:
        new = {}
        for prev, (score, path) in states.items():
            for hand in fixed or (force[1] if force and force[0] == i else "MO"):
                before = prev[int(hand == "O")]
                error = 0 if before is None else t - before - (2.7 if hand == "O" else 2.8)
                penalty = min(abs(error) / .05, 5)
                if error < -.16:
                    penalty = 5 + min(40, (-error - .16) / .04)
                key = (prev[0], t) if hand == "O" else (t, prev[1])
                if key not in new or score + penalty < new[key][0]:
                    new[key] = (score + penalty, path + hand)
        states = new
    return min(states.values())


def infer(rows):
    swings = list(swing_clock(rows))
    best, path = fit(swings)
    hands = {}
    for (i, _, anchor), hand in zip(swings, path):
        other = "M" if hand == "O" else "O"
        margin = 100 if anchor else fit(swings, (i, other))[0] - best
        hands[i] = hand, margin
    return hands


def interference(rows):
    flags = set()
    for row in rows:
        event, spell = row["event"], row.get("spell")
        if event == "SPELL_CAST_SUCCESS" and spell in COST:
            flags.add("spend")
        if event == "SPELL_MISSED" and spell in ("Bloodthirst", "Heroic Strike"):
            flags.add("refund")
        if event == "SPELL_DAMAGE" and spell == "Windfury Totem":
            flags.add("Windfury")
        if event == "SPELL_PERIODIC_ENERGIZE":
            flags.add("Bloodrage_tick")
        if spell in ("Lightning Strike", "Flame Lash", "Holy Strength", "Deep Wound"):
            if event in ("SPELL_DAMAGE", "SPELL_MISSED", "SPELL_HEAL"):
                flags.add("nonrage_proc_or_tick")
    return flags


def late_gains(rows, readings, hands):
    visible = [i for i in readings if rows[i]["event"] != "SPELL_ENERGIZE"]
    for i, j in zip(visible, visible[1:] + [None]):
        swing = rows[i]
        if swing["event"] != "SWING_DAMAGE" or hands[i][0] != "O":
            continue
        kind = "crit" if swing["crit"] else "glance" if swing["glancing"] else "hit"
        if hands[i][1] < 6 or j is None:
            print("late", swing["t"], kind, "weak hand or missing endpoint")
            continue
        end = rows[j]
        between = rows[i + 1:j]
        credits = Counter()
        for row in between:
            if row["event"] == "SPELL_ENERGIZE":
                credits[row["spell"]] += row["amount"]
            if row["event"] == "SPELL_PERIODIC_ENERGIZE" and row["spell"] == "Bloodrage":
                credits["tick"] += 1
            if row["event"] == "SPELL_DAMAGE" and row["spell"] == "Windfury Totem":
                credits["Windfury"] += 9.688 * (2 if row["crit"] else 1)
        dt = end["t"] - swing["t"]
        gain = end["rage"] - swing["rage"] - dt / 3
        if end["event"] == "SWING_DAMAGE":
            gain -= (9.688 if hands[j][0] == "M" else 4.671) * (2 if end["crit"] else 1)
        uw = credits.pop("Unbridled Wrath", 0)
        late = gain - sum(credits.values())
        bonus = late - uw
        if max(swing["rage"], end["rage"]) >= 100 or end.get("spell", "").endswith("Stance"):
            verdict = "cap/stance"
        elif end["event"] == "SWING_DAMAGE" and hands[j][1] < 6:
            verdict = "weak endpoint"
        elif dt < .05 and end["event"] == "SPELL_CAST_SUCCESS":
            verdict = "early"
        elif abs(bonus - 2.3355) <= .5:
            verdict = "once"
        elif abs(bonus - 4.671) <= .5:
            verdict = "twice"
        else:
            verdict = "unresolved"
        print(f"late {kind} {swing['t']:.3f} rows {i+1}-{j+1} {swing['rage']}->{end['rage']}",
              f"late={late:.3f} UW={uw:g} bonus={bonus:.3f} {verdict}", dict(credits))
        yield kind, verdict, uw, late


def swing_samples(rows, readings, hands):
    for k, i in enumerate(readings):
        row = rows[i]
        if row["event"] != "SWING_DAMAGE":
            continue
        hand, margin = hands[i]
        label = hand + ("C" if row["crit"] else "H")
        a = readings[k - 1] if k else i
        b = readings[k + 1] if hand == "O" and k + 1 < len(readings) else i
        left, right = rows[a], rows[b]
        flags = interference(rows[a + 1:b])
        if margin < 6:
            flags.add("weak_hand")
        if a == i or (hand == "O" and b == i):
            flags.add("missing")
        if max(left["rage"], row["rage"], right["rage"]) >= 100:
            flags.add("cap")
        if a != i and left["event"] == "SWING_DAMAGE" and hands[a][0] == "O":
            flags.add("prior_off")
        if hand == "O":
            if right["event"] == "SWING_DAMAGE" or right.get("spell", "").endswith("Stance"):
                flags.add("overlap")
            if right["event"] == "SPELL_CAST_SUCCESS" and right["t"] - row["t"] < .05:
                flags.add("early_read")
        if left.get("spell") in COST:
            flags.add("cost")
        if right["event"] == "SPELL_ENERGIZE":
            flags.add("credit")
        if not flags:
            tier = "direct"
        elif flags == {"credit"}:
            tier = "credit"
        elif flags <= {"credit", "cost", "nonrage_proc_or_tick"}:
            tier = "adjusted"
        else:
            tier = "excluded"
        gain = right["rage"] - left["rage"] + COST.get(left.get("spell"), 0)
        if right["event"] == "SPELL_ENERGIZE":
            gain -= right["amount"]
        net = gain - .3 * (right["t"] - left["t"])
        print(f"{i+1:3} {row['t']:7.3f} {label} margin={margin:5.1f} {tier:8}",
              f"rows {a+1}-{b+1} {left['rage']}/{row['rage']}/{right['rage']}",
              f"gain={gain:.1f} net={net:.2f}" if tier != "excluded" else "",
              ",".join(sorted(flags)))
        yield label, tier, gain, net


def passive(rows, readings):
    for a, b in zip(readings, readings[1:]):
        x, y = rows[a], rows[b]
        if "SWING_DAMAGE" in (x["event"], y["event"]) or max(x["rage"], y["rage"]) >= 100:
            continue
        if y["spell"] == "Charge" or y["spell"].endswith("Stance"):
            continue
        if interference(rows[a + 1:b]) - {"nonrage_proc_or_tick"}:
            continue
        dt = y["t"] - x["t"]
        if dt > .05:
            gain = y["rage"] - x["rage"] + COST.get(x["spell"], 0) - y.get("amount", 0)
            print(f"passive {x['t']:.3f}-{y['t']:.3f} {dt:.3f}s {gain:+.1f}")
            yield dt, gain


def bleeds(rows):
    crits = []
    for i, row in enumerate(rows):
        t = row["t"]
        if row.get("crit") and row.get("spell") not in ("Flame Lash", "Lightning Strike"):
            crits.append(t)
        if row.get("spell") != "Deep Wound":
            continue
        if row["event"] == "SPELL_AURA_APPLIED":
            start, ticks = t, []
        if row["event"] == "SPELL_DAMAGE" and row["amount"] > 1:
            ticks.append(t)
        if row["event"] == "SPELL_AURA_REMOVED":
            final = rows[i + 1]
            assert final["spell"] == "Deep Wound" and final["event"] == "SPELL_DAMAGE"
            print("bleed", start, len(crits), len(ticks), crits[-1], ticks[-1], t,
                  round(t - crits[-1], 3), sum(v > crits[-1] for v in ticks),
                  final["amount"], round(final["t"] - t, 3))
            yield start, ticks, t - crits[-1]
            crits = []


def stats(values):
    return len(values), *(round(f(values), 4) for f in (min, median, max))


def main():
    samples = defaultdict(list)
    late = defaultdict(list)
    intervals, runs = [], []
    credits, strike_delays, bloodrage = Counter(), [], []
    for pull in range(1, 6):
        rows = [json.loads(line) for line in (COMBAT / f"pull_{pull}.jsonl").read_text().splitlines()]
        readings = [i for i, r in enumerate(rows) if "rage" in r]
        print("pull", pull, len(rows), Counter(r["event"] for r in rows))
        credits.update((r["spell"], r["amount"]) for r in rows if r["event"] == "SPELL_ENERGIZE")
        times = [r["t"] for r in rows if r["event"] == "SPELL_PERIODIC_ENERGIZE" and r["spell"] == "Bloodrage"]
        bloodrage.extend(b - a for a, b in zip(times, times[1:]) if b - a < 2)
        strikes = [r for r in rows if r.get("spell") == "Heroic Strike"]
        casts = [r for r in strikes if r["event"] == "SPELL_CAST_SUCCESS"]
        results = [r for r in strikes if r["event"] in ("SPELL_DAMAGE", "SPELL_MISSED")]
        assert len(casts) == len(results)
        strike_delays.extend(r["t"] - c["t"] for c, r in zip(casts, results))
        if casts:
            print("Heroic Strike", len(casts), min(c["rage"] for c in casts), Counter(r["event"] for r in results))
        hands = infer(rows)
        for kind, verdict, uw, gain in late_gains(rows, readings, hands):
            late[kind].append((pull, verdict, uw, gain))
        for label, tier, gain, net in swing_samples(rows, readings, hands):
            samples[label, tier].append((gain, net))
        intervals.extend(passive(rows, readings))
        runs.extend(bleeds(rows))
    for kind, group in sorted(late.items()):
        for start in (3, 1):
            subset = [(v, u, g) for p, v, u, g in group if p >= start]
            print("next row", kind, f"pulls {start}-5", Counter(v for v, _, _ in subset))
            bonuses = [g - u for v, u, g in subset if v == "once"]
            if bonuses:
                print("  bonus", stats(bonuses), "within 0.2", sum(abs(b - 2.3355) <= .2 for b in bonuses))
            for point in (0, 1):
                values = [g for v, u, g in subset if v == "once" and u == point]
                if values:
                    print("  UW", point, stats(values))
    for key, group in sorted(samples.items()):
        print(*key, len(group), sorted(round(net, 2) for _, net in group) if key[1] != "excluded" else "")
    print("Heroic Strike cast to result", stats(strike_delays))
    print("credits", credits, "Bloodrage spacing", stats(bloodrage))
    quiet = [(d, g) for d, g in intervals if g < 5]
    print("passive", len(intervals), len(quiet), sum(d for d, g in quiet), sum(g for d, g in quiet),
          Counter(round(g, 1) for d, g in quiet))
    for rate in (.3, 1 / 3):
        print(rate, stats([abs(g - d * rate) for d, g in quiet]),
              sum(abs(g - d * rate) > .1001 for d, g in quiet))
    print("first", stats([ticks[0] - start for start, ticks, _ in runs]))
    print("spacing", stats([b - a for _, ticks, _ in runs for a, b in zip(ticks, ticks[1:])]))
    print("offset", stats([abs(t - start - 3 * j) for start, ticks, _ in runs for j, t in enumerate(ticks, 1)]))
    print("duration", stats([duration for _, _, duration in runs]))


if __name__ == "__main__":
    main()
