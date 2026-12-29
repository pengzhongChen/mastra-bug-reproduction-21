import { Mastra } from '@mastra/core';
import { InMemoryStore } from '@mastra/core/storage';
import { makeFlat, makeParallel } from './workflows/parallel-approvals';

/** Every log line the framework emitted, so the repro can show nothing was reported. */
export const logged: string[] = [];

export const mastra = new Mastra({
  workflows: {
    parallel: makeParallel('parallel-approvals'),
    flat: makeFlat('flat-approval'),
  },
  storage: new InMemoryStore(),
  logger: {
    level: 'debug',
    transports: {
      memory: {
        log: (level: string, args: unknown[]) => {
          logged.push(
            `${level}: ${args.map(a => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ')}`,
          );
        },
      },
    },
  } as any,
});
