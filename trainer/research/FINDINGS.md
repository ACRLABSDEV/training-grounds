# Fury practice in ChatGPT · 14 December 2026

**Inferred** — Keep the fight on desktop. Let ChatGPT coach from a saved report the player selects, starting with pasted results. A missed Cmd+number press could make correct play look like a mistake. Reconsider embedding only after a three-minute trial on the intended Mac and ChatGPT client loads the full 30 MB scene, runs the WebAssembly engine with WebGL2 at desktop-equivalent frame times, and records every required press and wheel event without host actions or focus loss. Require pointer lock too if camera control depends on it. [Design][1] · [Runtime][2] · [Sandbox][3]

## Interface and assets

**From the docs** — Use a plugin with MCP Apps UI. An MCP tool points to an HTML resource served by the MCP server. ChatGPT renders it in an isolated iframe communicating through JSON-RPC over `postMessage`. Strict content security policy (CSP) applies. Privileged APIs including `navigator.clipboard` are unavailable. [UI][4] · [Sandbox][3]

**From the docs** — Bundle code with the HTML or declare external origins in `_meta.ui.csp`. Use `resourceDomains` for static assets and `connectDomains` for requests. Configure CORS separately for the widget origin. Nested frames default to blocked. Declare specific `frameDomains` and justify embeds at submission. [UI][4] · [Sandbox][3]

**From the docs** — Public submission limits include a 100 MB compressed ZIP, 100 MiB per entry and 512 MiB extracted. A runtime model-download or total widget byte ceiling, WebGL2 support and permission to compile or run WebAssembly are **not documented** in the reviewed guidance. [Submission][5] · [UI][4] · [Runtime][2] · [Sandbox][3]

**Inferred** — Serve models separately and allow their host for fetch and static resources. ZIP limits cannot establish whether the scene will load. [UI][4] · [Submission][5]

## Input and space

**From the docs** — Components can request inline, picture-in-picture or fullscreen presentation. The host exposes `maxHeight`. Inline cards can grow to the mobile display height. ChatGPT’s composer stays overlaid in fullscreen. [Runtime][2] · [Layout][6]

**From the docs** — Delivery of ordinary keydown events, Cmd+number, Alt+number, Shift+Cmd+number and wheel events is **not documented**. Shortcut interception, exclusive browser fullscreen and pointer lock are also **not documented**. [Runtime][2] · [UI][4] · [Sandbox][3]

## Hosting, private access and history

**From the docs** — Connect a public HTTPS MCP endpoint supporting Streamable HTTP or use Secure MCP Tunnel to a private server. Directory submission requires public HTTPS. OpenAI also documents Sites hosting for MCP servers. [Connection][7] · [Sites][8]

**From the docs** — Plugins → Add custom MCP server requires no Developer Mode toggle. On ChatGPT web, Business admins/owners and Enterprise/Edu admins/owners or authorized developers can test privately before publishing. [Access][9]

**Inferred** — An eligible tester can skip public review for private testing. Standalone personal-account eligibility for this custom server route is **not documented** in the access guide. [Access][9] · [Connection][7]

**From the docs** — History can persist across visits in authenticated, user-specific storage you control. Widget state belongs to one instance and local storage is unreliable across sessions. [State][4]

## Other meanings

- **From the docs** — Standard custom GPT retirement was December 11, 2026. **Inferred** — Use an existing GPT coach only in an eligible deferred workspace. [GPTs][10]
- **Inferred** — A Codex task could compare local report files and summarize trends. [CLI][11]
- **Inferred** — A read-only MCP connector could retrieve a selected report for coaching without custom UI. [Access][9] · [UI][4]

## Sources

[Project design][1] · [Plugin reference][2] · [Security][3] · [MCP Apps UI and state][4] · [Submission errors][5] · [UI guidelines][6] · [Connection guide][7] · [Sites hosting][8] · [Custom server access][9] · [GPT retirement][10] · [Codex CLI][11]

[1]: ../docs/DESIGN.md
[2]: https://developers.openai.com/plugins/reference
[3]: https://developers.openai.com/plugins/guides/security-privacy
[4]: https://developers.openai.com/plugins/build/chatgpt-ui
[5]: https://developers.openai.com/plugins/deploy/submission-errors
[6]: https://developers.openai.com/plugins/concepts/ui-guidelines
[7]: https://developers.openai.com/plugins/deploy/connect-chatgpt
[8]: https://learn.chatgpt.com/docs/extend/mcp
[9]: https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt
[10]: https://help.openai.com/en/articles/8554397-creating-and-editing-gpts
[11]: https://developers.openai.com/codex/cli
