# mastra-bug-reproduction-21

Minimal reproduction for a `timeTravel()` defect on the **default (in-process) engine** of
`@mastra/core` 1.91.0.

## Run

```bash
npm install
npm run repro
```

No API keys, LLM provider, database or Docker services are needed; storage is `InMemoryStore`.

## What it shows

Two arms of a `.parallel()` block suspend with `resumeSchema: z.object({ approved: z.boolean() })`.
`timeTravel({ step: <arm>, resumeData: { approved: true } })` — schema-valid data — is then called.

1. **Target is the first arm.** The payload is silently dropped: the arm is re-entered with
   `resumeData === undefined` and suspends again, `timeTravel()` resolves `status: 'suspended'`,
   `result.error` is `null`, the result object has no `error` key, and nothing is logged.
2. **Target is a later arm.** The targeted arm never executes at all, `suspendedPaths` ends up
   empty although both arms are still recorded as `suspended`, every `resume()` is refused, and a
   following `timeTravel({ step: 'after' })` completes the run as `success` with both approvals
   never collected.

Controls on the same steps behave correctly: the identical arm outside a parallel entry receives
the payload through `timeTravel()`, and inside a parallel entry it receives it through `resume()`.
