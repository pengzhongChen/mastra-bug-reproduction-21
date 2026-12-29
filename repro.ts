import { mastra, logged } from './src/mastra';
import { seen, VALID_RESUME_DATA } from './src/mastra/workflows/parallel-approvals';

console.log('core version =', (await import('@mastra/core/package.json', { with: { type: 'json' } })).default.version);
console.log('resumeSchema = z.object({ approved: z.boolean() })');
console.log('resumeData   = { approved: true }   (schema-valid)');
console.log('');

let defects = 0;
let unexpected = 0;

function expectDefect(cond: boolean, label: string) {
  if (cond) defects++;
  else unexpected++;
  console.log(`    ${cond ? 'CONFIRMED' : 'NOT REPRODUCED'}  ${label}`);
}

function expectHealthy(cond: boolean, label: string) {
  if (!cond) unexpected++;
  console.log(`    ${cond ? 'OK        ' : 'UNEXPECTED'}  ${label}`);
}

const paths = (s: any) => JSON.stringify(Object.keys(s?.suspendedPaths ?? {}));
const relevant = () => JSON.stringify(logged.filter(l => /resume|travel|valid/i.test(l)));

// --- control A: the same arm outside a parallel entry ---
console.log('--- control A: flat workflow, timeTravel({ step: "armA", resumeData }) ---');
{
  const workflow = mastra.getWorkflow('flat') as any;
  const run = await workflow.createRun({ runId: 'ctl-flat' });
  await run.start({ inputData: { n: 1 } });
  seen.length = 0;
  const result: any = await run.timeTravel({ step: 'armA', resumeData: VALID_RESUME_DATA });
  console.log(`    status = ${result?.status}   seen = ${JSON.stringify(seen)}`);
  expectHealthy(result?.status === 'success' && (seen[0]?.resumeData as any)?.approved === true, 'payload delivered, run completed');
}
console.log('');

// --- control B: parallel workflow, resume() instead of timeTravel() ---
console.log('--- control B: .parallel() workflow, resume({ step: "armA", resumeData }) ---');
{
  const workflow = mastra.getWorkflow('parallel') as any;
  const run = await workflow.createRun({ runId: 'ctl-resume' });
  await run.start({ inputData: { n: 1 } });
  seen.length = 0;
  const result: any = await run.resume({ step: 'armA', resumeData: VALID_RESUME_DATA });
  console.log(`    status = ${result?.status}   seen = ${JSON.stringify(seen)}`);
  expectHealthy((seen[0]?.resumeData as any)?.approved === true, 'payload delivered by resume()');
}
console.log('');

// --- defect 1: timeTravel to the FIRST arm of a parallel entry ---
console.log('--- defect 1: .parallel(), timeTravel({ step: "armA", resumeData }) ---');
{
  const workflow = mastra.getWorkflow('parallel') as any;
  const run = await workflow.createRun({ runId: 'def-first-arm' });
  await run.start({ inputData: { n: 1 } });
  const before: any = await run.runStorage.loadFull();
  console.log(`    before: suspendedPaths = ${paths(before)}`);
  seen.length = 0;
  logged.length = 0;
  const result: any = await run.timeTravel({ step: 'armA', resumeData: VALID_RESUME_DATA });
  const snap: any = await run.runStorage.loadFull();
  console.log(`    timeTravel -> ${result?.status}`);
  console.log(`    armA saw resumeData = ${JSON.stringify(seen)}`);
  console.log(`    result.error = ${JSON.stringify(result?.error ?? null)}`);
  console.log(`    result keys  = ${JSON.stringify(Object.keys(result ?? {}))}`);
  console.log(`    relevant logs = ${relevant()}`);
  console.log(`    after: suspendedPaths = ${paths(snap)}`);
  expectDefect(seen.length === 1 && seen[0]!.resumeData === '<undefined>', 'schema-valid payload was dropped; armA saw undefined');
  expectDefect(result?.status === 'suspended', 'timeTravel() resolved as a normal suspension');
  expectDefect((result?.error ?? null) === null && !('error' in (result ?? {})), 'no error surfaced and no error field on the result');
  expectDefect(relevant() === '[]', 'nothing was logged about the dropped payload');
}
console.log('');

// --- defect 2: timeTravel to a NON-first arm of a parallel entry ---
console.log('--- defect 2: .parallel(), timeTravel({ step: "armB", resumeData }) ---');
{
  const workflow = mastra.getWorkflow('parallel') as any;
  const run = await workflow.createRun({ runId: 'def-second-arm' });
  await run.start({ inputData: { n: 1 } });
  const before: any = await run.runStorage.loadFull();
  console.log(`    before: suspendedPaths = ${paths(before)}`);
  seen.length = 0;
  logged.length = 0;
  const result: any = await run.timeTravel({ step: 'armB', resumeData: VALID_RESUME_DATA });
  const snap: any = await run.runStorage.loadFull();
  console.log(`    timeTravel -> ${result?.status}`);
  console.log(`    arms that ran = ${JSON.stringify(seen)}`);
  console.log(`    after: suspendedPaths = ${paths(snap)}   snapshot.status = ${snap?.status}`);
  console.log(`    context.armA = ${JSON.stringify(snap?.context?.armA)}`);
  console.log(`    context.armB = ${JSON.stringify(snap?.context?.armB)}`);
  console.log(`    relevant logs = ${relevant()}`);
  expectDefect(seen.length === 0, 'the targeted arm never executed at all');
  expectDefect(paths(snap) === '[]', 'no suspended path is left although both arms are still recorded as suspended');

  let resumeRejected = 0;
  for (const step of ['armA', 'armB']) {
    try {
      await run.resume({ step, resumeData: VALID_RESUME_DATA });
      console.log(`    resume({ step: "${step}" }) -> resolved`);
    } catch (error: any) {
      resumeRejected++;
      console.log(`    resume({ step: "${step}" }) -> threw: ${String(error?.message ?? error).slice(0, 110)}`);
    }
  }
  try {
    await run.resume({ resumeData: VALID_RESUME_DATA });
    console.log('    resume() -> resolved');
  } catch (error: any) {
    resumeRejected++;
    console.log(`    resume() -> threw: ${String(error?.message ?? error).slice(0, 110)}`);
  }
  expectDefect(resumeRejected === 3, 'every resume() is refused, so the run can no longer be resumed');

  const skipped: any = await run.timeTravel({ step: 'after' });
  console.log(`    timeTravel({ step: "after" }) -> ${skipped?.status}`);
  expectDefect(skipped?.status === 'success', 'the run then completes as success with both approvals never collected');
}
console.log('');

console.log(`defects confirmed = ${defects}/8`);
console.log(`unexpected results = ${unexpected}`);
process.exit(0);
