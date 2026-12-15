use super::*;
use std::borrow::Cow;

type Link = Option<usize>;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(untagged)]
pub enum HistoryOutcome {
    Attack(Outcome),
    Input(PressOutcome),
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CombatHistoryEntry {
    pub id: usize,
    pub kind: Cow<'static, str>,
    pub t: f64,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub prep: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parent_id: Link,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub trigger_id: Link,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source: Option<Cow<'static, str>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<Cow<'static, str>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hand: Option<Cow<'static, str>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub amount: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub outcome: Option<HistoryOutcome>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<DenyReason>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rage_before: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rage_after: Option<f64>,
}

#[derive(Clone, Copy, Default)]
pub(in crate::sim) struct Frame {
    pub(super) press: Link,
    cast: Link,
    hit: Link,
    effect: Link,
    extra: Link,
}

#[derive(Clone, Default)]
pub(in crate::sim) struct History {
    rows: Option<Rc<Vec<CombatHistoryEntry>>>,
    pub(super) frame: Frame,
    pub(super) swing: Link,
    slam: Link,
    intercept: Link,
    rend: Link,
    dots: Vec<Link>,
    pending: Vec<Link>,
    pub(super) prep: bool,
}

impl History {
    pub(super) fn live() -> Self {
        Self {
            rows: Some(Rc::default()),
            ..Self::default()
        }
    }

    pub(super) fn entries(&self) -> Vec<CombatHistoryEntry> {
        self.rows.as_deref().cloned().unwrap_or_default()
    }

    pub(super) fn pull(&mut self, elapsed: f64) {
        self.prep = false;
        if let Some(rows) = &mut self.rows {
            for row in Rc::make_mut(rows) {
                row.t -= elapsed;
            }
        }
    }

    fn row(&self, index: Link) -> Option<&CombatHistoryEntry> {
        self.rows.as_ref()?.get(index?)
    }

    fn edit(&mut self, index: Link) -> Option<&mut CombatHistoryEntry> {
        let index = index?;
        Rc::make_mut(self.rows.as_mut()?).get_mut(index)
    }

    fn push(&mut self, parent: Link, mut row: CombatHistoryEntry) -> Link {
        let rows = Rc::make_mut(self.rows.as_mut()?);
        let index = rows.len();
        if row.id == 0 {
            row.id = 2 * (index + 1);
        }
        row.parent_id = parent.map(|i| rows[i].id);
        row.prep = self.prep;
        rows.push(row);
        Some(index)
    }

    pub(super) fn press(&mut self, id: usize, t: f64, command: &str, rage: f64) -> Link {
        self.rows.as_ref()?;
        let press = self.push(
            None,
            CombatHistoryEntry {
                id,
                t,
                kind: "press".into(),
                command: Some(command.into()),
                rage_before: Some(rage),
                ..Default::default()
            },
        );
        self.frame.press = press;
        press
    }

    pub(super) fn pressed(&mut self, index: Link, result: &PressResult, rage: f64, started: bool) {
        if let Some(row) = self.edit(index) {
            if started {
                row.prep = false;
                row.t = result.t;
            }
            row.outcome = Some(HistoryOutcome::Input(result.outcome.clone()));
            row.reason = result.reason;
            row.rage_after = Some(rage);
        }
        self.finish(rage);
    }

    pub(super) fn release_denied(&mut self, index: Link, t: f64, reason: DenyReason, rage: f64) {
        if let Some(row) = self.row(index) {
            self.push(
                index,
                CombatHistoryEntry {
                    t,
                    kind: "release".into(),
                    command: row.command.clone(),
                    reason: Some(reason),
                    outcome: Some(HistoryOutcome::Input(PressOutcome::Denied)),
                    rage_before: Some(rage),
                    rage_after: Some(rage),
                    ..Default::default()
                },
            );
        }
    }

    pub(in crate::sim) fn failed_swing(&mut self, t: f64, rage: f64) {
        let root = self.swing.take();
        self.release_denied(root, t, DenyReason::Rage, rage);
    }

    pub(in crate::sim) fn cast(&mut self, t: f64, action: Command, rage: f64) {
        if self.rows.is_none() {
            return;
        }
        let press = if matches!(action, Command::HeroicStrike | Command::Cleave) {
            self.swing.take()
        } else {
            self.frame.press
        };
        let trigger_id = press.and_then(|_| self.row(self.frame.extra).map(|r| r.id));
        let cast = self.push(
            press.or(self.frame.extra),
            CombatHistoryEntry {
                t,
                kind: "cast".into(),
                command: Some(action.id()),
                trigger_id,
                rage_before: Some(rage),
                ..Default::default()
            },
        );
        self.frame = Frame {
            cast,
            ..Frame::default()
        };
        match action {
            Command::Intercept => self.intercept = cast,
            Command::Reactive(actions::Reactive::Slam) => self.slam = cast,
            _ => {}
        }
    }

    pub(super) fn resume_slam(&mut self, rage: f64) {
        self.frame.cast = self.slam.take();
        if let Some(row) = self.edit(self.frame.cast) {
            row.rage_before = Some(rage);
        }
    }

    pub(super) fn deny_slam(&mut self, t: f64, reason: DenyReason, rage: f64) {
        self.release_denied(self.frame.cast.or(self.slam), t, reason, rage);
    }

    pub(in crate::sim) fn finish(&mut self, rage: f64) {
        let frame = self.detach();
        if let Some(row) = self.edit(frame.cast) {
            row.rage_after = Some(rage);
        }
    }

    pub(in crate::sim) fn detach(&mut self) -> Frame {
        std::mem::take(&mut self.frame)
    }

    pub(in crate::sim) fn restore(&mut self, frame: Frame) {
        self.frame = frame;
    }

    pub(in crate::sim) fn rage(&mut self, rage: f64) {
        if let Some(row) = self.edit(self.frame.effect.or(self.frame.hit)) {
            row.rage_after = Some(rage);
        }
    }

    pub(in crate::sim) fn attack_outcome(&mut self, outcome: Outcome) {
        if self.frame.hit.is_none()
            && let Some(row) = self.edit(self.frame.cast)
        {
            row.outcome = Some(HistoryOutcome::Attack(outcome));
            row.hand = Some("main".into());
            if row.command.as_deref() == Some("rend") && outcome.landed() {
                self.rend = self.frame.cast;
            }
        }
    }

    pub(in crate::sim) fn damage(
        &mut self,
        t: f64,
        source: &'static str,
        label: &'static str,
        hand: Option<&'static str>,
        amount: f64,
        outcome: Outcome,
        rage: f64,
    ) {
        if self.rows.is_none() {
            return;
        }
        let parent = match source {
            "deep_wounds" => None,
            "rend" if outcome == Outcome::Tick => self.rend,
            "intercept" => self.intercept.take(),
            _ => self.frame.effect.or(self.frame.cast).or(self.frame.extra),
        };
        let label = if source == "item_proc" {
            self.row(parent)
                .and_then(|row| row.label.clone())
                .unwrap_or(Cow::Borrowed(label))
        } else {
            Cow::Borrowed(label)
        };
        let index = self.push(
            parent,
            CombatHistoryEntry {
                t,
                kind: "damage".into(),
                source: Some(source.into()),
                label: Some(label),
                hand: hand.map(Cow::Borrowed),
                amount: Some(amount),
                outcome: Some(HistoryOutcome::Attack(outcome)),
                rage_before: Some(rage),
                rage_after: Some(rage),
                ..Default::default()
            },
        );
        if self.frame.effect.is_none() && outcome != Outcome::Tick && source != "intercept" {
            self.frame.hit = index;
        }
    }

    pub(in crate::sim) fn dot(&mut self, slot: usize) {
        if self.rows.is_some() {
            if self.dots.len() <= slot {
                self.dots.resize(slot + 1, None);
            }
            self.dots[slot] = self.frame.effect.or(self.frame.cast);
        }
    }

    pub(in crate::sim) fn tick(&mut self, slot: usize, t: f64, damage: f64, label: &str) {
        if self.rows.is_some() {
            self.push(
                self.dots.get(slot).copied().flatten(),
                CombatHistoryEntry {
                    t,
                    kind: "damage".into(),
                    source: Some("item_proc".into()),
                    label: Some(label.to_string().into()),
                    amount: Some(damage),
                    outcome: Some(HistoryOutcome::Attack(Outcome::Tick)),
                    ..Default::default()
                },
            );
        }
    }

    fn proc(
        &mut self,
        t: f64,
        source: Cow<'static, str>,
        label: Cow<'static, str>,
        hand: Hand,
        rage: f64,
    ) {
        self.frame.effect = self.push(
            self.frame.hit.or(self.frame.cast),
            CombatHistoryEntry {
                t,
                kind: "proc".into(),
                source: Some(source),
                label: Some(label),
                hand: Some(if hand == Hand::Main { "main" } else { "off" }.into()),
                rage_before: Some(rage),
                rage_after: Some(rage),
                ..Default::default()
            },
        );
    }

    pub(in crate::sim) fn gear_proc(
        &mut self,
        t: f64,
        i: usize,
        name: &str,
        hand: Hand,
        rage: f64,
    ) {
        if self.rows.is_some() {
            self.proc(
                t,
                format!("proc_{i}").into(),
                name.to_owned().into(),
                hand,
                rage,
            );
        }
    }

    pub(in crate::sim) fn finish_proc(&mut self) {
        self.frame.effect = None;
    }

    pub(in crate::sim) fn windfury(&mut self, t: f64, rage: f64) {
        if self.rows.is_some() {
            self.proc(
                t,
                "windfury".into(),
                "Windfury Totem".into(),
                Hand::Main,
                rage,
            );
            self.defer();
            self.finish_proc();
        }
    }

    pub(in crate::sim) fn defer(&mut self) {
        if self.rows.is_some() {
            self.pending.push(self.frame.effect.or(self.frame.cast));
        }
    }

    pub(in crate::sim) fn take_extra(&mut self) -> Link {
        self.pending.pop().flatten()
    }

    pub(in crate::sim) fn clear_extras(&mut self) {
        self.pending.clear();
    }

    pub(in crate::sim) fn extra(&mut self, parent: Link) {
        self.frame = Frame {
            extra: parent,
            ..Frame::default()
        };
    }
}
