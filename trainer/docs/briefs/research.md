# Brief: can this run inside ChatGPT

Working directory: `/Users/quanta/forever/trainer/research`. Write only `FINDINGS.md` and `REPORT.md` here. Build nothing.

The owner asked for a rotation-practice simulator "for ChatGPT". The trainer is a real-time 3D program (WebGL2, WebAssembly, about 30 MB of models) driven by the keyboard and mouse, including binds on Cmd plus number keys, Alt plus number keys, Shift plus Cmd plus number keys, and the mouse wheel.

Using current official OpenAI documentation (web search, and the OpenAI developer docs MCP server if you have it), answer with a source link for every claim, and mark each claim "from the docs" or "inferred":

1. How does an app inside ChatGPT show its own interface today (the Apps SDK or its successor)? What sandbox, size, content-security and asset-hosting limits apply? Are WebGL2 and WebAssembly allowed?
2. Input: can the embedded interface receive key-down events, including Cmd, Alt and Shift combinations with number keys, and wheel events? Fullscreen? Pointer lock?
3. What must be hosted, and can an app stay private to one account (developer mode) without public review?
4. Storage: can it keep session history between visits?
5. What else could "for ChatGPT" reasonably mean here (a custom GPT, a Codex task, a connector that reads session reports)? One line each.
6. Recommendation, one paragraph: the whole trainer inside ChatGPT, or a desktop trainer plus a ChatGPT surface that reads a saved session report and coaches from it. Say what evidence would change the answer.

`FINDINGS.md`: at most 600 words plus the source list. Where the docs are silent, say "not documented" rather than guessing.
