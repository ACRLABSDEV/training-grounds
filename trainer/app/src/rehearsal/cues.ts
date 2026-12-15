import type { Finding, SessionReport } from "../../../contracts/engine";
import { keyLabel, number, openerSteps, personalCheck } from "../screens/compare";

const lead = (text: string) => text[0].toUpperCase() + text.slice(1);

export function cue(f: Finding) {
  const { command, ability, key, habit, threshold, rage } = f.evidence;
  const button = key === "-" ? "Minus" : key === "0" ? "0" : keyLabel(key ?? "");
  const name = String(ability ?? f.evidence.firstMove ?? f.spans?.[0].ready ?? "");
  const press = button ? "press " + button : "use your binding";
  if (f.id === "opener") return press + " for " + (openerSteps(f)[0] ?? "preparation") + " before you pull";
  if (f.id === "movement.range") {
    const away = Number(f.evidence.seconds);
    const reason = f.evidence.stoppedAt != null ? "you stopped one step short. Hold " :
      away > 3 ? number(away, 1) + " s out of range. Hold " : "hold ";
    return reason + button + " until you’re back in melee range";
  }
  if (habit === "potion") {
    const blocked = f.evidence.flaskAt != null;
    const action = press + " for " + name + " at 30 rage or less";
    return blocked ? "Diamond Flask locked out your potion. " + lead(action) + " instead" : action;
  }
  if (f.id === "movement.facing") return "turn with " + button + " to keep the target in front of you";
  if (habit === "repeat" && command === "heroic_strike" && threshold != null)
    return "use " + button + " once for Heroic Strike when you have " + threshold + " rage";
  if (habit === "repeat" && f.evidence.main && rage)
    return name + " failed " + f.evidence.denied + " times. " + lead(press) + " when you have enough rage";
  if (habit === "repeat")
    return rage ? "wait for enough rage before using " + button + " for " + name
      : "press " + button + " once when " + name + " lights up again";
  if (f.id === "starved") return "wait for " + threshold + " rage before queuing Heroic Strike with " + button;
  if (f.id === "stance.rage") return "only swap for Rend or Overpower, then use " + button + " to switch back";
  if (f.id === "stance.return") return press + " to return to Berserker Stance after the attack";
  if (habit === "gap") return name ? f.title.toLowerCase() + ". " + lead(press) + " when " + name + " lights up, then keep attacking"
    : "follow the next lit attack instead of waiting";
  if (command === "whirlwind") return press + " for Whirlwind as soon as it lights up, before Bloodthirst";
  if (command === "bloodthirst") return press + " for Bloodthirst when it lights up and Whirlwind is cooling down";
  if (command === "execute") return press + " for Execute whenever it lights up below " +
    number(Number(f.evidence.executePercent ?? 20), 2) + "% health";
  if (command === "death_wish") return press + " for Death Wish " + (Number(f.evidence.from) > 0
    ? "as the last 30 seconds begin" : "as soon as you land with enough rage");
  if (name === "Berserking") return press + " for Berserking as the last 15 seconds begin";
  if (command === "heroic_strike" || f.id === "rage")
    return "queue Heroic Strike with " + button + (threshold != null ? " at " + threshold + "+ rage" : " before rage caps") + ", once per swing";
  if (command === "overpower" || command === "rend") {
    const [swap, hit, back] = button.split(" → ");
    const when = command === "rend" ? "when Rend lights up between main attacks" : "when Overpower lights up after a dodge";
    return back ? when + ", press " + swap + " for Battle Stance, " + hit + " for " + name + " and " +
      back + " to return to Berserker Stance" : press + " " + when;
  }
  if (command === "hamstring") return press + " for Hamstring only when it lights up between main attacks";
  if (command === "sunder_armor") return press + " for Sunder Armor while the target needs stacks";
  if (command === "battle_stance" || command === "berserker_stance") return press + " to switch to " + name;
  return name ? press + " when " + name + " lights up" : "follow the next lit attack";
}

export function instruction(f: Finding) {
  if (f.evidence.habit === "gap") return "Keep attacking through the whole pause.";
  if (f.id === "movement.range") return "Hold " + f.evidence.key + " until the target is back in reach.";
  if (f.evidence.habit === "potion") return "Press " + f.evidence.key + " for " + f.evidence.ability + " at 30 rage or less" +
    (f.evidence.flaskAt != null ? ". Save the flask for later." : ".");
  return lead(cue(f)) + ".";
}

export function gainNote(f: Finding) {
  const test = personalCheck(f);
  if (!test) return "Gain not measured";
  if (test.mean < -2 * test.error) return "Replay lost damage";
  if (test.mean <= 2 * test.error) return "No clear gain in replays";
}

export function verdict(r: SessionReport, mean: number, first?: Finding, ready = true, floor = 0) {
  const difference = r.tally.dps - mean;
  const amount = number(Math.abs(difference), Math.abs(difference) < 1 ? 1 : 0);
  const good = difference > 0.05;
  const result = good ? "You beat the script average by " + amount + " DPS"
    : difference < -0.05 ? "You were " + amount + " DPS below the script average" : "You matched the script average";
  if (!first && ready && r.tally.dps < floor) return result + " — below the usual range. No single cause stood out.";
  if (!first) return !ready ? result + "." :
    (good ? result + " — great pull! " : "") + "Clean pull, nothing clear to fix";
  const message = cue(first);
  const note = gainNote(first);
  return result + (good ? " — great pull! " + lead(message) : " — " + message) + "." +
    (note ? " " + note + "." : "");
}

export function headline(f: Finding) {
  if (f.id === "movement.range") return f.evidence.stoppedAt != null ? "One step short" : "Out of melee range";
  if (f.id === "opener") return "Skipped preparation";
  if (f.evidence.habit === "gap") return "Pause in attacks";
  if (f.id === "rage" && !f.evidence.queued && Number(f.evidence.wasted) > 0) return "Full rage without Heroic Strike";
  if (f.evidence.habit) return f.title;
  const { ability, yourCasts } = f.evidence;
  if (ability && yourCasts === 0) return ability + " unused";
  return ability && f.id.startsWith("cast.") ? String(ability) : f.title;
}

export function response(text?: string) {
  if (!text) return;
  return text.replace(/^Cast (.+) later$/, "You cast $1 late").replace(/^Cast (.+)$/, "You cast $1");
}
