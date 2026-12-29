import { createStep, createWorkflow } from '@mastra/core/workflows';
import { z } from 'zod/v4';

/** Both arms declare the same resumeSchema. */
export const RESUME_SCHEMA = z.object({ approved: z.boolean() });

/** Schema-valid resume data. */
export const VALID_RESUME_DATA = { approved: true };

/** What each arm actually received as its `resumeData`. */
export const seen: Array<{ step: string; resumeData: unknown }> = [];

const first = createStep({
  id: 'first',
  inputSchema: z.object({ n: z.number() }),
  outputSchema: z.object({ n: z.number() }),
  execute: async ({ inputData }) => ({ n: inputData.n }),
});

function approval(id: string) {
  return createStep({
    id,
    inputSchema: z.object({ n: z.number() }),
    outputSchema: z.object({ answer: z.string() }),
    resumeSchema: RESUME_SCHEMA,
    suspendSchema: z.object({ why: z.string() }),
    execute: async ({ resumeData, suspend }) => {
      seen.push({ step: id, resumeData: resumeData === undefined ? '<undefined>' : resumeData });
      if (resumeData === undefined) {
        return await suspend({ why: `need-${id}` });
      }
      return { answer: `${id}:${JSON.stringify(resumeData)}` };
    },
  });
}

const after = createStep({
  id: 'after',
  inputSchema: z.any(),
  outputSchema: z.object({ done: z.string() }),
  execute: async () => ({ done: 'done' }),
});

function base(id: string) {
  return createWorkflow({
    id,
    inputSchema: z.object({ n: z.number() }),
    outputSchema: z.any(),
  }).then(first);
}

/** `first -> .parallel([armA, armB]) -> after`; both arms suspend on the first run. */
export function makeParallel(id: string) {
  return base(id).parallel([approval('armA'), approval('armB')]).then(after).commit();
}

/** Control: `first -> armA -> after`, the same arm outside any parallel entry. */
export function makeFlat(id: string) {
  return base(id).then(approval('armA')).then(after).commit();
}
