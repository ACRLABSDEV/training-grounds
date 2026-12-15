import { Frame, FrameDescription, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Badge } from "@/components/reui/badge";
import { Separator } from "@/components/ui/separator";
import type { App } from "../controller";
import { number } from "../screens/compare";
import { mouseDefaults, movementKeys, practiceKeys } from "./opening";
import { bagStatus } from "./stock";
import { confirmedContact, passThrough } from "./evidence";

function KeyList({ rows }: { rows: string[][] }) {
  return (
    <dl className="flex flex-col gap-2">
      {rows.map(([name, key, time]) => (
        <div key={name} className="flex flex-wrap items-center gap-2">
          <dt className="flex min-w-0 flex-1 items-center gap-2">
            {time && <span className="text-muted-foreground w-10 shrink-0 text-xs tabular-nums">{time}</span>}
            {name}
          </dt>
          <dd><Badge variant={key === "Unbound" ? "warning-light" : "outline"}>{key}</Badge></dd>
        </div>
      ))}
    </dl>
  );
}

export function PracticeControls({ app, opening }: { app: App; opening: ReturnType<App["setup"]["opening"]> }) {
  const { source, current } = app.setup;
  const { snapshot, lookup, config } = current;
  const prep = practiceKeys(app, false);
  const combat = practiceKeys(app, true);
  const move = movementKeys(app);
  const { bar } = bagStatus(source, config);
  const z = source.binds.find((bind) => bind.key === "Z");
  const esc = source.binds.some((bind) => bind.key === "ESCAPE");
  const steps = opening.steps.map(({ time, command }) => [
    command === "walk" ? "Move into range" : lookup(command)?.name ?? command,
    command === "walk" ? move.forward : prep.get(command) ?? "Unbound",
    number(time, 2) + " s",
  ]);
  const combatRows = ["whirlwind", "bloodthirst", "sunder_armor", "execute", "heroic_strike", "cleave", "pummel",
    ...(bar && config.consumables.ragePotion !== "none" ? [bar] : [])].flatMap((id) => {
    const command = lookup(id);
    if (!command) return [];
    const detail = id === "pummel" ? ` · ${command.rageCost} rage · ${number(command.cooldown, 2)} s cooldown` : "";
    return [[command.name + detail, combat.get(command.id) ?? "Unbound"]];
  });
  return (
    <section aria-label="Practice controls" className="grid min-w-0 gap-4 lg:grid-cols-3">
      <Frame spacing="default" className="min-w-0">
        <FrameHeader>
          <FrameTitle>Script opener</FrameTitle>
          <FrameDescription>
            {config.session.autoPrepull ? "Preparation runs automatically for you." : "Press these keys yourself to follow the script."}
          </FrameDescription>
        </FrameHeader>
        <FramePanel className="flex flex-1 flex-col gap-3">
          {steps.length > 0 && <KeyList rows={steps} />}
          <p className="text-muted-foreground text-xs">
            You start with {snapshot.rage} rage. The script starts with {opening.rage} rage
            {config.rotation.prepull ? " and prepares before pulling." : " and skips preparation."}
            {" "}Times are measured from entering the yard.
          </p>
          <Separator />
          <div className="flex flex-col gap-1">
            <p className="font-medium">Targeting</p>
            <p className="text-muted-foreground text-xs">
              The trainer selects the dummy for you. {!esc && "When still, use the trainer shortcut Esc to clear your target. "}
              Click the dummy{move.target !== "Unbound" && ` or use ${move.target}`} to target it again.
              {combat.has("Cross") && combat.has("Skull") &&
                ` Mark your target or the dummy under the pointer with ${combat.get("Cross")} (Cross) or ${combat.get("Skull")} (Skull).`}
            </p>
          </div>
        </FramePanel>
      </Frame>
      <Frame spacing="default" className="min-w-0">
        <FrameHeader>
          <FrameTitle>Movement and camera</FrameTitle>
          <FrameDescription>{mouseDefaults}</FrameDescription>
        </FrameHeader>
        <FramePanel className="flex flex-1 flex-col gap-3">
          <KeyList rows={[
            ["Forward / back", move.forward + " / " + move.back],
            ["Strafe", move.strafeLeft + " / " + move.strafeRight],
            ["Turn (strafe with right mouse held)", move.left + " / " + move.right],
            ["Jump / autorun", move.jump + " / " + move.autorun],
            ["Orbit / steer", "Left drag / right drag"],
            ["Zoom out / in", move.zoomOut + " / " + move.zoomIn],
            ...(!z ? [["Reset camera (trainer only)", "Z"]] : []),
          ]} />
          <p className="text-muted-foreground text-xs">
            {!!move.confirmed.length && `You confirmed ${move.confirmed.join(", ")}. `}
            {!!move.defaults.length && `Trainer defaults fill missing binds for ${move.defaults.join(", ")}.`}
          </p>
          {confirmedContact(source) && <p className="text-muted-foreground text-xs">{passThrough}</p>}
        </FramePanel>
      </Frame>
      <Frame spacing="default" className="min-w-0">
        <FrameHeader>
          <FrameTitle>Combat keys</FrameTitle>
          <FrameDescription>Selected build in {snapshot.stance} stance.</FrameDescription>
        </FrameHeader>
        <FramePanel className="flex-1">
          <KeyList rows={combatRows} />
        </FramePanel>
      </Frame>
    </section>
  );
}
