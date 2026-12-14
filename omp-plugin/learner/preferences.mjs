import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import manifest from '../../package.json' with { type: 'json' };
import { applyLearnerConfiguration, DEFAULT_KNOWLEDGE_BASE_REPOSITORY, normalizeRepository, readLegacyConfiguration } from './config.mjs';

const run = promisify(execFile);
const settingsSchema = manifest.omp.settings;
const USAGE = 'Usage: /learner setup [owner/repository] | off | status | apply';

export function createLearnerPreferences(agentDir, runConfig = nativeConfig) {
  async function readSettings() {
    const { settings } = JSON.parse(await runConfig('list', ['--json'], agentDir));
    const legacy = readLegacyConfiguration(agentDir);
    if (legacy) {
      await importLegacySetting(settings, 'knowledgeBaseRepository', legacy.knowledgeBaseRepository);
      await importLegacySetting(settings, 'advisorEnabled', legacy.enabled);
    }
    return settings;
  }

  async function importLegacySetting(settings, key, value) {
    if (Object.hasOwn(settings, key)) return;

    await runConfig('set', [key, String(value)], agentDir);
    settings[key] = value;
  }

  function effective(settings) {
    const enabled = settings.advisorEnabled ?? settingsSchema.advisorEnabled.default;
    if (typeof enabled !== 'boolean') throw new Error('Advisor enabled must be true or false.');

    const knowledgeBaseRepository = settings.knowledgeBaseRepository ?? settingsSchema.knowledgeBaseRepository.default;
    if (!enabled) return { enabled, knowledgeBaseRepository };

    return { enabled, knowledgeBaseRepository: normalizeRepository(knowledgeBaseRepository) };
  }

  function applyProjection(configuration) {
    if (!configuration.enabled) {
      // A disabled advisor has no destination; preserve the user's saved text in native settings.
      applyLearnerConfiguration(agentDir, { enabled: false, knowledgeBaseRepository: DEFAULT_KNOWLEDGE_BASE_REPOSITORY });
      return;
    }

    applyLearnerConfiguration(agentDir, configuration);
  }

  return {
    async apply() {
      const settings = await readSettings();
      const configuration = effective(settings);
      applyProjection(configuration);
      return configuration;
    },
    async command(args) {
      const [command = 'status', ...values] = args;
      if (command === 'setup' && values.length <= 1) {
        // Validate a new destination before writing either preference.
        const destination = values.length ? normalizeRepository(values[0]) : undefined;
        const settings = await readSettings();
        if (destination !== undefined) {
          await runConfig('set', ['knowledgeBaseRepository', destination], agentDir);
          settings.knowledgeBaseRepository = destination;
        }
        const configuration = effective({ ...settings, advisorEnabled: true });
        await runConfig('set', ['advisorEnabled', 'true'], agentDir);
        applyProjection(configuration);
        return `Learner enabled. Shared-guidance repository: ${configuration.knowledgeBaseRepository}.`;
      }
      if (command === 'off' && values.length === 0) {
        await readSettings();
        await runConfig('set', ['advisorEnabled', 'false'], agentDir);
        applyProjection({ enabled: false });
        return 'Learner advisor disabled.';
      }
      if ((command === 'status' || command === 'apply') && values.length === 0) {
        const configuration = effective(await readSettings());
        const status = `Version: v${manifest.version}\nAdvisor: ${configuration.enabled ? 'on' : 'off'}\nShared-guidance repository: ${configuration.knowledgeBaseRepository}`;
        if (command === 'apply') {
          applyProjection(configuration);
          return `${status}\nRoster saved. Restart OMP or reload the advisor roster to apply it.`;
        }
        return status;
      }
      return USAGE;
    },
  };
}

export async function readProfileAgentDir() {
  const { stdout } = await run('omp', ['config', 'path']);
  return stdout.trim();
}

async function nativeConfig(action, args, cwd) {
  // Resolve the profile's settings from its agent directory, not a project's override.
  try {
    const { stdout } = await run('omp', ['plugin', 'config', action, manifest.name, ...args], { cwd });
    return stdout;
  } catch (error) {
    throw new Error(`Could not ${action} OMP Learner settings: ${error.stderr?.trim() || error.message}`, { cause: error });
  }
}
