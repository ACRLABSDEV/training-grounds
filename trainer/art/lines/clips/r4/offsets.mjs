import { createHash } from "node:crypto"
import { registerHooks } from "node:module"

const url = new URL("../../../../app/src/scene/animation.ts", import.meta.url).href
const requested = JSON.parse(process.env.CLIPS_MS ?? "null")
if (!requested || typeof requested !== "object" || Array.isArray(requested) || !Object.keys(requested).length)
  throw new Error("CLIPS_MS must be a nonempty JSON object of clip names and millisecond offsets")
for (const [name, ms] of Object.entries(requested))
  if (!Number.isFinite(ms) || ms < 0) throw new Error(`Invalid CLIPS_MS value for ${name}`)

let applied = false
registerHooks({
  load(id, context, next) {
    const result = next(id, context)
    if (id !== url) return result
    const source = Buffer.from(result.source).toString("utf8")
    const blocks = [...source.matchAll(/^const padEntryMs: Record<string, number> = \{[\s\S]*?^\};/gm)]
    if (blocks.length !== 1 || applied) throw new Error("Expected exactly one animation.ts padEntryMs table")
    const [block] = blocks[0]
    const changes = new Map()
    const replacement = block.replace(/^([ \t]*([a-z][a-z0-9_]*):[ \t]*)(\d+(?:\.\d+)?)(?=,?$)/gm, (line, prefix, name, value) => {
      if (!Object.hasOwn(requested, name)) return line
      if (changes.has(name)) throw new Error(`Duplicate padEntryMs key ${name}`)
      changes.set(name, { from: Number(value), to: requested[name] })
      return prefix + requested[name]
    })
    for (const name of Object.keys(requested))
      if (!changes.has(name)) throw new Error(`Missing numeric padEntryMs key ${name}`)
    const patched = source.replace(block, replacement)
    console.error("In-memory animation.ts padEntryMs overrides (ms)", JSON.stringify(Object.fromEntries(changes)))
    console.error("In-memory animation.ts SHA-256", createHash("sha256").update(patched).digest("hex"))
    applied = true
    return { ...result, source: patched }
  },
})

process.on("exit", (code) => {
  if (!applied && !code) {
    console.error("CLIPS_MS was not applied to animation.ts")
    process.exitCode = 1
  }
})
