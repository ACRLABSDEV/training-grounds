# Rules for every agent

You are one of several agents building a Fury warrior rotation trainer. A coordinator reviews your work and merges it with the others. Read `trainer/docs/DESIGN.md` (repo root is `/Users/quanta/forever`), then your own brief.

1. Write only inside the folders your brief names. Other folders belong to other agents who are working at the same time. Never touch `README.md`, `tools/`, `data/`, `results/`, `target/` or anything under `/Applications`.
2. No git commits, no branch changes, no stash.
3. No comments in code, doc comments included. Names and structure carry the meaning. The only exception is a directive a tool reads (a lint or type suppression, a shebang).
4. Game rules: World of Warcraft Forever launched after your training data and differs from Classic. Do not state or implement a rule from memory. Rules come from `src/sim.rs`, `src/talents.rs`, `src/setup.rs` and `/Users/quanta/forever/CLAUDE.md`. If the repo does not answer a question, write it under "Gaps" in your report and use the stated default.
5. Original art and assets only. Nothing copied, extracted or downloaded from the game client or from any third party. No imitation of the game's character models, icons, interface textures, fonts or sounds.
6. Contracts in `trainer/contracts/` are fixed. You may add optional fields. If you must change a name or a shape, stop and write why under "Contract changes" in your report.
7. Your sandbox cannot ask for approval and cannot install packages. If you need a dependency that is missing, list it under "Needs" in your report and work around it.
8. Tests must be able to fail when the behaviour breaks. No test that asserts what a mock returned, rebuilds the expected value with the code's own logic, or only proves code ran.
9. Keep every check you add runnable in under three minutes in total.
10. Finish by writing `REPORT.md` in your folder with these sections: Built, How it was checked (exact commands and their results), Gaps, Assumptions, Contract changes, Needs, Not done. State plainly what does not work. A short honest report beats a long confident one.
