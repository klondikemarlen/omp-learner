import manifest from '../package.json' with { type: 'json' };
import { createLearnerTicketTool } from './learner/ticket.mjs';
import { configureLearner, disableLearner, readConfiguration, resolveAgentDir } from './learner/config.mjs';
import { createLearnerReportTool } from './learner/report.mjs';
import { createLearnerRetirementTool } from './learner/retirement.mjs';
import { registerLearnerOrigin } from './learner/origin.mjs';
import { createLearnerSourceTool } from './learner/source.mjs';

const COMMANDS = ['setup', 'off', 'status'];
const NO_CHANGE_PATTERN = /\b(?:no changes?|unchanged|nothing to (?:change|do)|already up[- ]to[- ]date|did not change|stale anchor|anchor.*(?:mismatch|invalid|not found)|hash.*mismatch)\b/i;
const STATE_CHANGING_TOOLS = new Set(['ast_edit', 'edit', 'write']);

export function registerLearnerPlugin(pi) {
  const loopGuard = createToolLoopGuard();
  const z = pi.zod?.z;
  if (z) {
    const origin = registerLearnerOrigin(pi, (ctx) => learnerEnabled(pi, ctx));
    pi.registerTool?.(createLearnerTicketTool({ agentDir: (ctx) => agentDir(pi, ctx), origin, z }));
    pi.registerTool?.(createLearnerReportTool({ z }));
    pi.registerTool?.(createLearnerRetirementTool({
      origin, z, knowledgeBaseRepository: (ctx) => readConfiguration(agentDir(pi, ctx)).knowledgeBaseRepository,
    }));
    pi.registerTool?.(createLearnerSourceTool({ origin, z }));
  }

  pi.registerCommand('learner', {
    description: 'Configure the learning classification and integration advisor.',
    getArgumentCompletions: completeCommand,
    handler: async (args, ctx) => handleCommand(pi, args, ctx),
  });

  const reconcileAdvisor = (ctx) => {
    const currentAgentDir = agentDir(pi, ctx);
    if (readConfiguration(currentAgentDir).enabled) configureLearner(currentAgentDir);
  };
  const safeReconcile = (ctx) => {
    try {
      reconcileAdvisor(ctx);
    } catch (error) {
      ctx?.ui?.notify?.(`Learner advisor setup failed: ${error.message}`, 'warning');
    }
  };
  safeReconcile();
  pi.on?.('tool_call', (event, ctx) => {
    if (learnerEnabled(pi, ctx)) return loopGuard.onToolCall(event);
  });
  pi.on?.('tool_result', (event, ctx) => {
    if (learnerEnabled(pi, ctx)) return loopGuard.onToolResult(event);
  });
  pi.on?.('session_start', (_event, ctx) => {
    loopGuard.reset();
    const reconcile = () => safeReconcile(ctx);
    if (ctx?.setTimeout) ctx.setTimeout(reconcile, 0);
    else setTimeout(reconcile, 0);
  });
}

async function handleCommand(pi, args, ctx) {
  const tokens = (args.trim() || 'status').split(/\s+/);
  const [command] = tokens;
  const currentAgentDir = agentDir(pi, ctx);

  try {
    if (command === 'setup') {
      if (tokens.length > 2) return display(pi, 'Usage: /learner setup [owner/repository]');
      const configuration = configureLearner(currentAgentDir, { knowledgeBaseRepository: tokens[1] });
      const setupMessage = [
        'Learner advisor enabled. Identify and classify durable learning for shared skills, rules, and workflows; owner-local corrections stay with their project.',
        'Recurring multi-step requests can reveal maintained-guidance gaps; already-covered corrections and tasks stay silent. The primary agent owns workflow selection and execution.',
        'Post-completion user coaching belongs to the separate omp-trainer project; Learner does not enable or run it.',
        'Learner is not a general project-knowledge store. Verification proposals integrate supplied checks; omp-verifier owns their discovery and execution.',
        'Shared guidance and reusable verifier proposals use your configured GitHub repository with native approval; local/project and related destinations keep their separate boundaries.',
        `Configured shared-guidance target: ${configuration.knowledgeBaseRepository}.`,
      ].join(' ');
      return display(pi, setupMessage);
    }

    if (command === 'off') {
      if (tokens.length !== 1) return display(pi, 'Usage: /learner off');
      disableLearner(currentAgentDir);
      return display(pi, 'Learner advisor disabled.');
    }

    if (command === 'status' && tokens.length === 1) {
      return display(pi, statusText(currentAgentDir), 'learner-status');
    }

    return display(pi, 'Usage: /learner setup [owner/repository] | off | status');
  } catch (error) {
    return display(pi, `Learner setup failed: ${error.message}`);
  }
}

function statusText(currentAgentDir) {
  const { enabled } = readConfiguration(currentAgentDir);
  const advisorState = enabled ? 'on' : 'off';
  return `Version: v${manifest.version}\nAdvisor: ${advisorState}`;
}

function completeCommand(argumentPrefix) {
  if (argumentPrefix.includes(' ')) return null;
  return COMMANDS.filter((command) => command.startsWith(argumentPrefix.toLowerCase())).map((command) => ({ value: `${command} `, label: command }));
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

function isStateChangingTool(toolName) {
  return STATE_CHANGING_TOOLS.has(toolName);
}

export function createToolLoopGuard() {
  const pending = new Map();
  const failed = new Map();

  return {
    onToolCall(event = {}) {
      const fingerprint = canonicalizeToolCall(event);
      if (!fingerprint) return;
      const failedToolName = failed.get(fingerprint);
      if (failedToolName) {
        return {
          block: true,
          reason: `Repeated ${failedToolName} call blocked after no state change. Re-read the current state and retry with a fresh anchor.`,
        };
      }
      pending.set(event.toolCallId, { fingerprint, toolName: event.toolName });
    },
    onToolResult(event = {}) {
      const call = pending.get(event.toolCallId);
      pending.delete(event.toolCallId);
      if (!call) return;
      const result = safeStringify({ content: event.content, details: event.details });
      if (isStateChangingTool(call.toolName) && (event.isError || NO_CHANGE_PATTERN.test(result))) {
        failed.set(call.fingerprint, call.toolName);
      } else {
        failed.delete(call.fingerprint);
      }
    },
    reset() {
      pending.clear();
      failed.clear();
    },
  };
}

function learnerEnabled(pi, ctx) {
  try {
    return readConfiguration(agentDir(pi, ctx)).enabled;
  } catch {
    return false;
  }
}

function canonicalizeToolCall(event) {
  try {
    const fingerprint = safeStringify({ toolName: event.toolName, input: sortValue(event.input) });
    return fingerprint || null;
  } catch {
    return null;
  }
}

function safeStringify(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return '';
  }
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortValue(value[key])]));
  }
  return value;
}
