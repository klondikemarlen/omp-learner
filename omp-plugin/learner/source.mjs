import { isRealUserEntry } from './origin.mjs';

const TOOL_NAME = 'learner_current_source';
const HISTORY_PROMPT_LIMIT = 12;
const HISTORY_REPORT_LIMIT = 8;
const HISTORY_TEXT_LIMIT = 2000;
const STOCK_LEARNING_LIMIT = 8;

function getMessageText(message) {
  return typeof message.content === 'string'
    ? message.content
    : message.content.filter((part) => part.type === 'text').map((part) => part.text).join('\n');
}

function getMessagePreview(message) {
  const content = message.content;
  if (typeof content === 'string') {
    return { text: content.slice(0, HISTORY_TEXT_LIMIT), truncated: content.length > HISTORY_TEXT_LIMIT };
  }

  let text = '';
  let hasTextPart = false;
  for (const part of content) {
    if (part.type !== 'text') continue;

    if (hasTextPart) {
      if (text.length === HISTORY_TEXT_LIMIT) return { text, truncated: true };
      text += '\n';
    }
    hasTextPart = true;

    const partText = part.text == null ? '' : String(part.text);
    const remaining = HISTORY_TEXT_LIMIT - text.length;
    if (partText.length > remaining) {
      return { text: text + partText.slice(0, remaining), truncated: true };
    }
    text += partText;
  }
  return { text, truncated: false };
}

export function createLearnerSourceTool({ origin, z }) {
  return {
    name: TOOL_NAME,
    label: 'Read Current Learner Source',
    description: 'Read the originating real user message, its acknowledged stock learn calls, and bounded recent prompts and Learner reports. A direct primary call reads the latest real user message. No reporting, storage, or execution.',
    approval: 'read',
    parameters: z.object({ compact: z.boolean().optional().describe('Return the current source and newest report only once.') }),
    async execute(toolCallId, { compact = false }, signal, _onUpdate, ctx) {
      const invocation = origin?.capture(TOOL_NAME, toolCallId, ctx);
      const readDirect = () => snapshot(reverseBranch(ctx?.sessionManager), { compact });
      const readBound = (entries, sourceId, retirementCandidates) => snapshot(entries, { compact, sourceId, retirementCandidates });
      const source = origin ? await origin.readSource(invocation, signal, readDirect, readBound) : readDirect();
      const details = source ?? snapshot([], { compact });

      return {
        content: [{ type: 'text', text: JSON.stringify(details) }],
        details,
      };
    },
  };
}

function* reverseBranch(manager) {
  if (typeof manager?.getBranch !== 'function') {
    throw new Error('Current Learner source is unavailable: native session branch access is required.');
  }

  const branch = manager.getBranch();
  for (let index = branch.length - 1; index >= 0; index -= 1) {
    yield branch[index];
  }
}

// Walk only the primary branch. Advisor calls live in their own journals.
// Results precede calls in the reverse walk; match within one assistant batch.
function collectStockLearnings(message, acknowledged, learnings, retirementCandidates) {
  if (message.role === 'toolResult' && message.toolName === 'learn' && !message.isError) {
    const receipt = message.content.find((part) =>
      part.type === 'text' && /^Lesson (?:stored|queued for retention)\./.test(part.text));
    if (receipt) acknowledged.set(message.toolCallId, receipt.text === 'Lesson stored.' ? message.timestamp : null);
    return;
  }

  if (message.role !== 'assistant' || !acknowledged.size) return;
  if (Array.isArray(message.content)) {
    for (const call of message.content) {
      if (learnings.length === STOCK_LEARNING_LIMIT) break;
      if (call.type !== 'toolCall' || call.name !== 'learn' || !acknowledged.has(call.id)) continue;
      const completedAt = acknowledged.get(call.id);
      acknowledged.delete(call.id);

      const memory = call.arguments?.memory;
      // A partial memory could describe a different lesson.
      if (typeof memory === 'string' && memory.length <= HISTORY_TEXT_LIMIT && memory.trim()) {
        // Parallel calls share a time window and cannot identify which call created the row.
        const singleWrite = retirementCandidates && !message.content.some((part) => part.type === 'toolCall' && part !== call);
        const candidate = singleWrite && projectWrite(call, message.timestamp, completedAt);
        if (candidate) {
          retirementCandidates.set(call.id, candidate);
          learnings.push({ memory, callId: call.id, context: candidate.context });
        } else {
          learnings.push({ memory });
        }
      }
    }
  }
  acknowledged.clear();
}

function projectWrite(call, timestamp, completedAt) {
  const { memory, context = null, scope, skill } = call.arguments;
  if (skill || (scope && scope !== 'project')) {
    return null;
  }

  if (!Number.isFinite(timestamp) || !Number.isFinite(completedAt) || completedAt < timestamp) {
    return null;
  }

  if (context !== null && (typeof context !== 'string' || context.length > HISTORY_TEXT_LIMIT)) {
    return null;
  }

  return { memory, context, timestamp, completedAt };
}

function snapshot(entries, { compact, sourceId, retirementCandidates }) {
  let source = null;
  let lastReport = null;
  let historyTruncated = false;
  let readPrompts = sourceId === undefined;
  let promptsOverflow = false;
  let reportsOverflow = false;
  const recentPrompts = [];
  const recentReports = [];
  const acknowledged = new Map();
  const stockLearnings = [];

  for (const entry of entries) {
    if (!reportsOverflow && entry.type === 'custom_message' && entry.customType === 'advisor') {
      const note = entry.details?.notes?.find((item) => item.advisor === 'learner' && typeof item.note === 'string');
      if (note) {
        const newest = lastReport === null;
        if (newest) lastReport = note.note;
        if (recentReports.length === HISTORY_REPORT_LIMIT) {
          reportsOverflow = true;
          historyTruncated = true;
        } else {
          const truncated = !(compact && newest) && note.note.length > HISTORY_TEXT_LIMIT;
          const text = truncated ? note.note.slice(0, HISTORY_TEXT_LIMIT) : note.note;
          recentReports.push({ id: entry.id, text, truncated });
          historyTruncated ||= truncated;
        }
      }
    }

    // Reports can land after a newer prompt. Preserve that suppression evidence
    // while cutting off the prompt window at the actual reviewed source.
    readPrompts ||= entry.id === sourceId;
    if (!source && entry.type === 'message') {
      if (entry.message.role !== 'user') {
        collectStockLearnings(entry.message, acknowledged, stockLearnings, retirementCandidates);
      } else if (!readPrompts || !isRealUserEntry(entry)) {
        // Discard writes from a later user prompt or synthetic continuation.
        acknowledged.clear();
        stockLearnings.length = 0;
        retirementCandidates?.clear();
      }
    }

    if (readPrompts && !promptsOverflow && isRealUserEntry(entry)) {
      const { message } = entry;
      const sourceCount = compact && source !== null ? 1 : 0;
      if (recentPrompts.length + sourceCount === HISTORY_PROMPT_LIMIT) {
        promptsOverflow = true;
        historyTruncated = true;
      } else if (source === null) {
        const text = getMessageText(message);
        source = { id: entry.id, text };
        if (!compact) {
          const truncated = text.length > HISTORY_TEXT_LIMIT;
          recentPrompts.push({ id: entry.id, text: text.slice(0, HISTORY_TEXT_LIMIT), truncated });
          historyTruncated ||= truncated;
        }
      } else {
        const preview = getMessagePreview(message);
        recentPrompts.push({ id: entry.id, ...preview });
        historyTruncated ||= preview.truncated;
      }
    }

    if (source !== null && lastReport !== null && promptsOverflow && reportsOverflow) break;
  }

  if (compact) {
    if (!source) return { source: null };

    return { source, stockLearnings, earlierPrompts: recentPrompts, recentReports, historyTruncated };
  }

  return { source, stockLearnings: source ? stockLearnings : [], lastReport, recentPrompts, recentReports, historyTruncated };
}
