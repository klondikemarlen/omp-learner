import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import manifest from '../../package.json' with { type: 'json' };
import {
  applyLearnerConfiguration, DEFAULT_KNOWLEDGE_BASE_REPOSITORY, normalizeRepository, readConfiguration, readLegacyConfiguration,
} from './config.mjs';

const run = promisify(execFile);
const settingsSchema = manifest.omp.settings;
const LEARNER_COMMANDS = ['install', 'uninstall', 'status', 'config'];
const SETTING_KEYS = Object.keys(settingsSchema);
const BOOLEAN_VALUES = ['true', 'false'];

export function learnerCommandUsage(command) {
  return [
    `Usage: ${command} install | uninstall | status`,
    `       ${command} config set advisorEnabled <true|false>`,
    `       ${command} config set knowledgeBaseRepository <owner/repository|HTTPS GitHub URL>`,
  ].join('\n');
}

export function completeLearnerCommand(argumentPrefix) {
  const words = argumentPrefix.trimStart().split(/\s+/);
  const prefix = words.pop().toLowerCase();
  let choices;
  if (words.length === 0) choices = LEARNER_COMMANDS;
  else if (words.length === 1 && words[0] === 'config') choices = ['set'];
  else if (words.join(' ') === 'config set') choices = SETTING_KEYS;
  else if (words.join(' ') === 'config set advisorEnabled') choices = BOOLEAN_VALUES;
  else return null;

  return choices.filter((choice) => choice.toLowerCase().startsWith(prefix)).map((choice) => ({
    label: choice,
    value: [...words, choice, ''].join(' '),
  }));
}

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

  async function saveSetting(settings, key, value) {
    const configuration = effective({ ...settings, [key]: value });
    await runConfig('set', [key, String(value)], agentDir);
    applyProjection(configuration);
  }

  return {
    async readKnowledgeBaseRepository() {
      const settings = await readSettings();
      return normalizeRepository(settings.knowledgeBaseRepository ?? settingsSchema.knowledgeBaseRepository.default);
    },
    async apply() {
      const settings = await readSettings();
      const configuration = effective(settings);
      applyProjection(configuration);
      return configuration;
    },
    async command(args, { startupConfiguration } = {}) {
      const [command = 'status', ...values] = args;
      if (command === 'config') {
        const [action, key, input] = values;
        if (action !== 'set' || values.length !== 3) return learnerCommandUsage('/learner');

        const value = parseSetting(key, input);
        await saveSetting(await readSettings(), key, value);
        return `Saved ${key}: ${value}\nRestart OMP to apply advisor changes.`;
      }

      if (!LEARNER_COMMANDS.includes(command) || values.length) return learnerCommandUsage('/learner');

      const settings = await readSettings();
      if (command === 'status') {
        return statusText(effective(settings), readConfiguration(agentDir), startupConfiguration);
      }

      const enabled = command === 'install';
      await saveSetting(settings, 'advisorEnabled', enabled);
      if (enabled) {
        return 'Learner advisor installed. Restart OMP to start it.';
      }
      return 'Learner advisor uninstalled. Package and preferences kept. Restart OMP to unload the advisor.';
    },
  };
}

function parseSetting(key, input) {
  if (key === 'advisorEnabled') {
    if (!BOOLEAN_VALUES.includes(input)) throw new Error('advisorEnabled must be true or false.');
    return input === 'true';
  }
  if (key === 'knowledgeBaseRepository') return normalizeRepository(input, { allowDefault: false });
  throw new Error(`Unknown Learner setting: ${key}. Choose ${SETTING_KEYS.join(' or ')}.`);
}

function statusText(saved, roster, startupConfiguration) {
  const lines = [
    `Version: v${manifest.version}`,
    `Saved advisor: ${saved.enabled ? 'on' : 'off'}`,
    `Managed roster on disk: ${roster.enabled ? 'on' : 'off'}`,
    `Shared-guidance repository: ${saved.knowledgeBaseRepository}`,
  ];
  const comparison = startupConfiguration ?? roster;
  if (saved.enabled !== comparison.enabled
    || (saved.enabled && saved.knowledgeBaseRepository !== comparison.knowledgeBaseRepository)) {
    lines.push('Settings pending restart.');
  }
  lines.push('Live advisor and model: /advisor status');
  return lines.join('\n');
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
