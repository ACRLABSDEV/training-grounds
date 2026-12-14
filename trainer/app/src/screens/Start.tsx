import { lazy, Suspense, useState } from "react";
import { Settings2Icon } from "lucide-react";
import { Badge } from "@/components/reui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ProfileNote } from "../../../contracts/profile";
import type { App } from "../controller";
import { clock, number, percent } from "./compare";
import "../setup/scope.css";

const Setup = lazy(() => import("../setup/Setup").then(({ Setup }) => ({ default: Setup })));

function Notes({ title, items, edit }: { title: string; items: ProfileNote[]; edit?: () => void }) {
  return (
    <section>
      <h3>
        {title} <small>{items.length}</small>
      </h3>
      {items.map((note, i) => (
        <article key={note.id + i}>
          <b>{note.text}</b> {note.usedInstead}
          {note.id === "talents" && edit ? (
            <div><Button type="button" size="sm" variant="outline" onClick={edit}>Confirm the Fury talent string</Button></div>
          ) : <div>{note.howToConfirm}</div>}
        </article>
      ))}
    </section>
  );
}
export function Start({ app }: { app: App }) {
  const [editing, setEditing] = useState(() => app.setup.fields.length > 0 && !!app.report());
  const { profile: p, config: c } = app;
  const e = c.encounter;
  const { weapons, confirmed, slots } = app.setup.current;
  const assumptions = p.assumptions.filter((note) => {
    if (note.id === "talents") return !confirmed;
    if (note.id === "strike") return !!slots[101];
    if (note.id.startsWith("slot-")) return !!slots[note.id.slice(5)];
    return true;
  });
  if (editing) {
    return (
      <Suspense fallback={<main className="bg-background"><Skeleton className="mx-auto h-full max-w-6xl" /></main>}>
        <Setup app={app} back={() => setEditing(false)} />
      </Suspense>
    );
  }
  return (
    <main className="start">
      <section className="hero">
        <div className="eyebrow">
          Level {p.character.level}　 /　 {p.character.race} {p.character.class}
        </div>
        <h1>Training yard</h1>
        <p>
          {p.character.name}　·　{weapons.join(" + ") || "Unarmed"}　·　{p.binds.length} binds
        </p>
        <div className="facts">
          <div>
            <small>Duration</small>
            {clock(e.duration)}
          </div>
          <div>
            <small>Dummy</small>Level {e.targetLevel}
          </div>
          <div>
            <small>Armor</small>
            {number(e.targetArmor)}
          </div>
          <div>
            <small>Execute</small>
            {percent(e.executeFraction)}
          </div>
        </div>
        {app.setup.current.plan?.warning && (
          <Badge variant="warning-light" title={app.setup.current.plan.warning}>
            This build is not legal in the game. Check Setup for details.
          </Badge>
        )}
        <div className="actions">
          <button className="primary" onClick={() => app.start("manual")}>
            Start practice <span>→</span>
          </button>
          <button onClick={() => app.start("autopilot")}>
            <span>▷</span> Watch the scripted rotation
          </button>
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)} disabled={!app.setup.fields.length}>
            <Settings2Icon data-icon="inline-start" aria-hidden />
            Setup
          </Button>
        </div>
        <p className="hint">Drag to orbit　·　Right drag to turn　·　Shift + wheel to zoom</p>
      </section>
      <div className="notes">
        <div className="settings">
          <b>Session setup</b> {c.talents}　 /　 {c.gear.length} gear slots　 /　{" "}
          {c.session.autoPrepull ? "Automatic" : "No automatic"} pre-pull　 /　 Key down　 /　{" "}
          {c.session.queueWindowMs} ms queue　 /　 No added latency
        </div>
        {app.standIns.includes("stand-in engine") && (
          <p>
            Damage, timing and advice are illustrative. The stand-in supports a subset of commands
            and has no spell queue window.
          </p>
        )}
        <div className="columns">
          <Notes title="Assumptions" items={assumptions} edit={app.setup.fields.length ? () => setEditing(true) : undefined} />
          <Notes title="Gaps" items={p.gaps} />
        </div>
        <p>
          Health follows fight time. Movement, range and facing are not modeled. Equipment changes
          and target selection are skipped.
        </p>
        {app.warnings.map((w) => (
          <p key={w}>{w}</p>
        ))}
      </div>
    </main>
  );
}
