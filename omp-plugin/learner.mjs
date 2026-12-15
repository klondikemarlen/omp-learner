import { createLearnerTicketTool } from './learner/ticket.mjs';
import { readConfiguration, resolveAgentDir } from './learner/config.mjs';
import { createLearnerPreferences, LEARNER_COMMANDS } from './learner/preferences.mjs';
import { createLearnerReportTool } from './learner/report.mjs';
import { createLearnerRetirementTool } from './learner/retirement.mjs';
import { registerLearnerOrigin } from './learner/origin.mjs';
import { createLearnerSourceTool } from './learner/source.mjs';

export function registerLearnerPlugin(pi, { runConfig } = {}) {
  const preferences = (ctx) => createLearnerPreferences(agentDir(pi, ctx), runConfig);
  let ready = false;
  let startupConfiguration;
  const activeAgentDir = (ctx) => {
    if (!ready) throw new Error('Learner settings have not been applied.');
    return agentDir(pi, ctx);
  };

  const z = pi.zod?.z;
  if (z) {
    const origin = registerLearnerOrigin(pi, (ctx) => ready && learnerEnabled(pi, ctx));
    pi.registerTool?.(createLearnerTicketTool({
      agentDir: activeAgentDir,
      origin,
      z,
      readManualRepository: (ctx) => preferences(ctx).readKnowledgeBaseRepository(),
    }));
    pi.registerTool?.(createLearnerReportTool({ z }));
    pi.registerTool?.(createLearnerRetirementTool({
      origin, z, knowledgeBaseRepository: (ctx) => readConfiguration(activeAgentDir(ctx)).knowledgeBaseRepository,
    }));
    pi.registerTool?.(createLearnerSourceTool({ origin, z }));
  }

  pi.registerCommand('learner', {
    description: 'Configure the learning classification and integration advisor.',
    getArgumentCompletions: completeCommand,
    handler: async (args, ctx) => {
      const tokens = (args.trim() || 'status').split(/\s+/);
      try {
        const message = await preferences(ctx).command(tokens, { startupConfiguration });
        const [command] = tokens;
        if (command !== 'status' && !message.startsWith('Usage:')) ready = true;
        return display(pi, message, command === 'status' ? 'learner-status' : 'learner');
      } catch (error) {
        return display(pi, `Learner command failed: ${error.message}`);
      }
    },
  });

  const reconcile = async (event, ctx) => {
    try {
      if (event.type === 'session_start') startupConfiguration = readConfiguration(agentDir(pi, ctx));
      await preferences(ctx).apply();
      ready = true;
    } catch (error) {
      ready = false;
      ctx?.ui?.notify?.(`Learner advisor setup failed: ${error.message}`, 'warning');
    }
  };
  pi.on?.('session_start', reconcile);
  pi.on?.('session_shutdown', reconcile);
}

function completeCommand(argumentPrefix) {
  if (argumentPrefix.includes(' ')) return null;
  return LEARNER_COMMANDS.filter((command) => command.startsWith(argumentPrefix.toLowerCase())).map((command) => ({ value: `${command} `, label: command }));
}

function display(pi, content, customType = 'learner') {
  return pi.sendMessage?.({
    customType,
    content,
    display: true,
    attribution: 'system',
  }, {
    deliverAs: 'followUp',
  });
}

function agentDir(pi, ctx) {
  return resolveAgentDir(process.env, ctx?.agentDir || pi.pi?.getAgentDir?.());
}

function learnerEnabled(pi, ctx) {
  try {
    return readConfiguration(agentDir(pi, ctx)).enabled;
  } catch {
    return false;
  }
}
