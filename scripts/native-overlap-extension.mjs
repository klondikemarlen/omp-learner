import { appendFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const { QA_AGENT_DIR: agentDir, QA_NATIVE_MODE: mode, QA_PACKAGE_DIR: packageDir, QA_RUN_DIR: runDir } = process.env;
const entry = pathToFileURL(path.join(packageDir, 'omp-plugin', 'learner.mjs'));
const { registerLearnerPlugin } = await import(entry);
const { runFixtureConfig } = await import(pathToFileURL(path.join(packageDir, 'scripts', 'learner-fixture-config.mjs')));

export default function nativeOverlapExtension(pi) {
  const record = (kind, details = {}) => {
    appendFileSync(path.join(runDir, 'operations.jsonl'), `${JSON.stringify({ at: Date.now(), kind, ...details })}\n`);
  };
  let firstSourceCall = true;

  // Keep OMP's configured model and auth. Only Learner's own files use the fixture directory.
  registerLearnerPlugin({
    ...pi,
    pi: { ...pi.pi, getAgentDir: () => agentDir },
    on(name, handler) {
      pi.on(name, (event, context) => handler(event, withFixtureAgentDir(context)));
    },
    registerCommand(name, command) {
      pi.registerCommand(name, {
        ...command,
        handler: (args, context) => command.handler(args, withFixtureAgentDir(context)),
      });
    },
    registerTool(tool) {
      if (mode !== 'overlap' && mode !== 'resume') {
        pi.registerTool(tool);
        return;
      }

      const { name, execute } = tool;
      pi.registerTool({
        ...tool,
        async execute(callId, params, signal, onUpdate, context) {
          record('tool-start', { name, callId, params });
          if (mode === 'overlap' && name === 'learner_current_source' && firstSourceCall) {
            firstSourceCall = false;
            record('source-gated');
            await waitForRelease(path.join(runDir, 'release-source'), signal);
            record('source-released');
          }

          const result = await execute(callId, params, signal, onUpdate, withFixtureAgentDir(context));
          record('tool-result', { name, callId, details: result.details });
          return result;
        },
      });
    },
  }, { runConfig: runFixtureConfig });
}

function withFixtureAgentDir(context) {
  return Object.create(Object.getPrototypeOf(context), {
    ...Object.getOwnPropertyDescriptors(context),
    agentDir: { value: agentDir, enumerable: true },
  });
}

async function waitForRelease(gatePath, signal) {
  const deadline = Date.now() + 180_000;
  while (!existsSync(gatePath)) {
    if (Date.now() >= deadline) throw new Error('Overlap source gate expired');
    await delay(40, undefined, { signal });
  }
}
