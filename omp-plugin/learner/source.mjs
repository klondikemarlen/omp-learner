import { isRealUserEntry } from './origin.mjs';

const TOOL_NAME = 'learner_current_source';
const HISTORY_PROMPT_LIMIT = 12;
const HISTORY_REPORT_LIMIT = 8;
const HISTORY_TEXT_LIMIT = 2000;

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
    description: 'Read the originating real user message for an automatic Learner review, or the latest real user message for a direct primary call, with bounded recent prompts and Learner reports. Use before interpreting seeded advisor history. No reporting, storage, or execution.',
    approval: 'read',
    parameters: z.object({}),
    async execute(toolCallId, _params, signal, _onUpdate, ctx) {
      const invocation = origin?.capture(TOOL_NAME, toolCallId, ctx);
      const readDirect = () => snapshot(reverseBranch(ctx?.sessionManager));
      const source = origin ? await origin.readSource(invocation, signal, readDirect, snapshot) : readDirect();
      const details = source ?? snapshot([]);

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

function snapshot(entries, sourceId) {
  let source = null;
  let lastReport = null;
  let historyTruncated = false;
  let readPrompts = sourceId === undefined;
  let promptsOverflow = false;
  let reportsOverflow = false;
  const recentPrompts = [];
  const recentReports = [];

  for (const entry of entries) {
    if (!reportsOverflow && entry.type === 'custom_message' && entry.customType === 'advisor') {
      const note = entry.details?.notes?.find((item) => item.advisor === 'learner' && typeof item.note === 'string');
      if (note) {
        if (lastReport === null) lastReport = note.note;
        if (recentReports.length === HISTORY_REPORT_LIMIT) {
          reportsOverflow = true;
          historyTruncated = true;
        } else {
          const preview = {
            text: note.note.slice(0, HISTORY_TEXT_LIMIT),
            truncated: note.note.length > HISTORY_TEXT_LIMIT,
          };
          recentReports.push({ id: entry.id, ...preview });
          historyTruncated ||= preview.truncated;
        }
      }
    }

    // Reports can land after a newer prompt. Preserve that suppression evidence
    // while cutting off the prompt window at the actual reviewed source.
    readPrompts ||= entry.id === sourceId;
    if (readPrompts && !promptsOverflow && isRealUserEntry(entry)) {
      const { message } = entry;
      if (recentPrompts.length === HISTORY_PROMPT_LIMIT) {
        promptsOverflow = true;
        historyTruncated = true;
      } else {
        let preview;
        if (source === null) {
          const text = getMessageText(message);
          source = { id: entry.id, text };
          preview = { text: text.slice(0, HISTORY_TEXT_LIMIT), truncated: text.length > HISTORY_TEXT_LIMIT };
        } else {
          preview = getMessagePreview(message);
        }
        recentPrompts.push({ id: entry.id, ...preview });
        historyTruncated ||= preview.truncated;
      }
    }

    if (source !== null && lastReport !== null && promptsOverflow && reportsOverflow) break;
  }

  return { source, lastReport, recentPrompts, recentReports, historyTruncated };
}
