import type {
  CombatEvent,
  CommandInfo,
  CommandState,
  DenyReason,
  PressResult,
  Session,
  SessionReport,
  SourceLine,
  Stance,
  TrainerEngine,
  TallySummary,
} from "../../../contracts/engine";

function ability(
  name: string,
  rageCost = 0,
  cooldown = 0,
  stances: Stance[] | null = null,
  onGcd = true,
): CommandInfo {
  return {
    id: name,
    name,
    spellNames: [name],
    kind: name.endsWith(" Stance") ? "stance" : "ability",
    rageCost,
    cooldown,
    stances,
    onGcd,
  };
}
const actions = [
  ability("Battle Stance", 0, 0, null, false),
  ability("Berserker Stance", 0, 0, null, false),
  ability("Bloodthirst", 30, 6),
  ability("Whirlwind", 25, 8, ["berserker"]),
  ability("Execute", 10),
  ability("Overpower", 5, 5, ["battle"]),
  ability("Heroic Strike", 12, 0, null, false),
  ability("Bloodrage", 0, 60, null, false),
  ability("Berserker Rage", 0, 30, ["berserker"]),
  ability("Battle Shout", 10),
  ability("Death Wish", 10, 180),
  ability("Sunder Armor", 15),
];
const version = "stand-in • synthetic data";
const empty = (): TallySummary => ({
  seconds: 0,
  damage: 0,
  dps: 0,
  sources: [],
  procs: [],
  uses: [],
  utility: [],
  rageGained: 0,
  rageWasted: 0,
  flurryUptime: 0,
  enrageUptime: 0,
  battleStanceShare: 0,
});

const createSession: TrainerEngine["createSession"] = (config, seed, mode): Session => {
  const { duration, executeFraction } = config.encounter;
  const tally = empty();
  const sources = new Map<string, SourceLine>();
  const report: SessionReport = {
    config,
    seed,
    mode,
    tally,
    engineVersion: version,
    presses: [],
    deniedByReason: {},
    gcdIdleSeconds: 0,
    castableIdleSeconds: 0,
    overpowerWindows: { opened: 0, used: 0 },
    stanceChanges: { count: 0, rageLost: 0 },
    decisions: [],
    agreement: null,
  };
  let started = false,
    queued = false,
    t = 0,
    tick = 0,
    rage = 40,
    gcd = 0,
    op = 0,
    random = seed;
  let stance: Stance = "berserker";
  let events: CombatEvent[] = [];
  const ready: Record<string, number> = {};
  const buffs: Record<string, number> = {};
  const timer = (end: number, total: number) => ({ remaining: Math.max(0, end - t), total });
  const execute = () => t >= duration * (1 - executeFraction);
  function reason(a: CommandInfo): DenyReason | undefined {
    if (!started) return "not_started";
    if (t >= duration) return "fight_over";
    if (a.stances && !a.stances.includes(stance)) return "stance";
    if ((a.name === "Execute" && !execute()) || (a.name === "Overpower" && op <= t))
      return "unavailable";
    if (ready[a.id] > t) return "cooldown";
    if (a.onGcd && gcd > t) return "gcd";
    if (rage < (a.rageCost ?? 0)) return "rage";
  }
  function advise() {
    return (
      ["Execute", "Whirlwind", "Bloodthirst"].find(
        (id) => !reason(actions.find((a) => a.id === id)!),
      ) ?? null
    );
  }
  function gain(value: number) {
    tally.rageGained += value;
    tally.rageWasted += Math.max(0, rage + value - 100);
    rage = Math.min(100, rage + value);
  }
  function hit(source: string, hand?: "main" | "off") {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    const roll = random % 100;
    const outcome = roll < 5 ? "dodge" : roll < 9 ? "miss" : roll < 30 ? "crit" : "hit";
    if (outcome === "dodge") {
      op = t + 5;
      report.overpowerWindows.opened++;
    }
    const amount =
      roll < 9
        ? 0
        : ((hand === "main" ? 225 : hand ? 110 : 480) + roll) * (outcome === "crit" ? 2 : 1);
    const line = sources.get(source) ?? { source, label: source, count: 0, damage: 0, crits: 0 };
    line.count++;
    line.damage += amount;
    if (outcome === "crit") line.crits++;
    sources.set(source, line);
    tally.damage += amount;
    events.push({ kind: "damage", t, source, label: source, amount, outcome, hand });
  }
  function press(command: string): PressResult {
    const a = actions.find((x) => x.id === command);
    const denied = a ? reason(a) : "not_modeled";
    const result: PressResult = { t, command, outcome: "denied" };
    report.presses.push(result);
    if (!a || denied) {
      result.reason = denied;
      if (denied) report.deniedByReason[denied] = (report.deniedByReason[denied] ?? 0) + 1;
      return result;
    }
    if (a.onGcd) {
      report.decisions.push({ t, pressed: command, advised: advise() });
      gcd = t + 1.5;
    }
    ready[command] = t + a.cooldown;
    result.outcome = "cast";
    if (command === "Heroic Strike") {
      queued = true;
      result.outcome = "queued";
    } else {
      rage -= a.rageCost ?? 0;
      if (a.kind === "stance") {
        const to = command === "Battle Stance" ? "battle" : "berserker";
        if (stance !== to) {
          const rageLost = Math.max(0, rage - 25);
          rage -= rageLost;
          report.stanceChanges.count++;
          report.stanceChanges.rageLost += rageLost;
          stance = to;
          events.push({ kind: "stance", t, to, rageLost });
        }
      } else if (command === "Bloodrage" || command === "Berserker Rage") gain(10);
      else if (command === "Death Wish" || command === "Battle Shout" || command === "Sunder Armor")
        buffs[command] = t + (command === "Battle Shout" ? 180 : 30);
      else {
        if (command === "Overpower") {
          op = 0;
          report.overpowerWindows.used++;
        }
        hit(command);
      }
    }
    events.push({ kind: "cast", t, command, queued });
    return result;
  }
  function swing(hand: "main" | "off") {
    if (hand === "main" && queued && rage >= 12) {
      rage -= 12;
      hit("Heroic Strike");
    } else {
      hit(hand === "main" ? "Main hand" : "Off hand", hand);
      gain(hand === "main" ? 12 : 6);
    }
    if (hand === "main") queued = false;
  }
  function advance(seconds: number) {
    const end = Math.min(duration, t + seconds);
    while (started && (tick + 1) / 10 <= end) {
      t = ++tick / 10;
      if (tick % 24 === 0) swing("main");
      if (tick % 18 === 0) swing("off");
      if (mode === "autopilot" && t < duration) {
        const next = advise();
        if (next) press(next);
      }
      if (gcd <= t) {
        report.gcdIdleSeconds += 0.1;
        if (advise()) report.castableIdleSeconds += 0.1;
      }
      if (stance === "battle") tally.battleStanceShare += 0.1 / duration;
    }
    t = end;
    tally.seconds = t;
    tally.dps = t ? tally.damage / t : 0;
    tally.sources = [...sources.values()];
    const batch = events;
    events = [];
    return batch;
  }
  function snapshot() {
    const commands: Record<string, CommandState> = {};
    for (const a of actions)
      commands[a.id] = {
        usable: !reason(a),
        reason: reason(a),
        cooldown: timer(ready[a.id] ?? 0, a.cooldown),
      };
    const swingTimer = (ticks: number) => timer((tick - (tick % ticks) + ticks) / 10, ticks / 10);
    const active = Object.entries(buffs)
      .filter(([, end]) => end > t)
      .map(([name, end]) => ({ name, id: name, remaining: end - t, stacks: 1 }));
    return {
      started,
      finished: t >= duration,
      duration,
      t,
      rage,
      stance,
      gcd: timer(gcd, 1.5),
      commands,
      heroicStrikeQueued: queued,
      overpowerWindow: Math.max(0, op - t),
      inExecute: execute(),
      targetHealthPct: 1 - t / duration,
      swing: { main: swingTimer(24), off: swingTimer(18) },
      attackPower: 0,
      damage: tally.damage,
      dps: tally.dps,
      auras: active.filter((x) => x.id !== "Sunder Armor"),
      targetAuras: active.filter((x) => x.id === "Sunder Armor"),
    };
  }
  return {
    start() {
      started = true;
    },
    advance,
    press,
    snapshot,
    advise,
    finish() {
      const d = report.decisions;
      report.agreement = d.length
        ? d.filter((x) => x.advised === x.pressed).length / d.length
        : null;
      return report;
    },
    dispose() {
      events = [];
    },
  };
};

export const mockEngine: TrainerEngine = {
  synthetic: true,
  version: () => version,
  defaultConfig: (race) => ({
    race,
    talents: "30303213002-050530045122100231",
    gear: [],
    buffs: {},
    debuffs: {},
    consumables: {},
    rotation: {},
    encounter: {
      duration: 180,
      variation: 0,
      executeFraction: 0.2,
      targetLevel: 63,
      targetArmor: 3731,
      mobType: null,
      inFront: false,
    },
    session: { queueWindowMs: 400, autoPrepull: false },
  }),
  commands: () => actions,
  createSession,
  describeConfig: () => [],
  catalog: () => ({ items: [], enchants: [], races: [] }),
  expectation(config, iterations, seed) {
    const perFight = empty();
    const samples: number[] = [];
    for (let i = 0; i < iterations; i++) {
      const session = createSession(config, seed + i, "autopilot");
      session.start();
      session.advance(config.encounter.duration);
      const tally = session.finish().tally;
      samples.push(tally.dps);
      perFight.seconds = tally.seconds;
      perFight.damage += tally.damage / iterations;
      perFight.dps += tally.dps / iterations;
      for (const row of tally.sources) {
        let avg = perFight.sources.find((x) => x.source === row.source);
        if (!avg) {
          avg = { ...row, damage: 0, count: 0, crits: 0 };
          perFight.sources.push(avg);
        }
        avg.count += row.count / iterations;
        avg.damage += row.damage / iterations;
        avg.crits += row.crits / iterations;
      }
      session.dispose();
    }
    samples.sort((a, b) => a - b);
    const mean = perFight.dps;
    const sd = Math.sqrt(samples.reduce((sum, x) => sum + (x - mean) ** 2, 0) / iterations);
    const percentile = (p: number) => samples[Math.floor(p * iterations)];
    return {
      iterations,
      seed,
      perFight,
      dps: { mean, sd, p10: percentile(0.1), p50: percentile(0.5), p90: percentile(0.9) },
    };
  },
  analyze(report, expected) {
    const gap = expected.dps.mean - report.tally.dps;
    return [
      {
        id: "demo",
        severity: "info",
        title: "Illustrative session",
        detail: "Synthetic damage and timing. Load the simulator for performance advice.",
        dpsGap: gap,
        evidence: { gap },
      },
    ];
  },
};
