import { open } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

// OMP 19.4 records one synthetic user row per rendered chunk in the named
// advisor's journal. The writer runs asynchronously after tool dispatch.
export const ORIGIN_MARKER_TYPE = 'learner-origin';
const JOURNAL_WINDOW_BYTES = 512 * 1024;
const JOURNAL_WAIT_MS = 500;
const JOURNAL_POLL_MS = 25;
const UPDATE_HEADING = '### Session update\n\n';
const markerLine = new RegExp(`^\\[${ORIGIN_MARKER_TYPE}\\] ([a-f0-9]{24})$`, 'gm');

export async function readLearnerUpdate(sessionFile, evalCallId, isCurrent) {
  const journal = path.join(sessionFile.slice(0, -'.jsonl'.length), '__advisor.learner.jsonl');

  try {
    for (let waited = 0; waited <= JOURNAL_WAIT_MS && isCurrent(); waited += JOURNAL_POLL_MS) {
      const lines = await readJournalTail(journal);
      const update = lines && findUpdate(lines, evalCallId);
      if (update !== null) {
        return update === false ? null : update;
      }

      if (waited < JOURNAL_WAIT_MS) await delay(JOURNAL_POLL_MS);
    }
  } catch {
    // An unreadable or unrecognized journal cannot supply provenance.
  }

  return null;
}

async function readJournalTail(journal) {
  let file;
  try {
    file = await open(journal, 'r');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }

  try {
    const { size } = await file.stat();
    const start = Math.max(0, size - JOURNAL_WINDOW_BYTES);
    const buffer = Buffer.allocUnsafe(size - start);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, start);
    const lines = buffer.toString('utf8', 0, bytesRead).split('\n');
    if (start > 0) lines.shift();
    lines.pop(); // The suffix after the last newline may still be in flight.
    return lines;
  } finally {
    await file.close();
  }
}

// null: the eval row has not reached the journal yet. false: it has no valid update.
function findUpdate(lines, evalCallId) {
  let expectedParent;
  let foundEval = false;
  let pendingNonce;
  let nonce;
  let replayedNonces;

  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const { type, id, parentId, message } = JSON.parse(lines[index]);
    if (type !== 'message' || typeof id !== 'string' || !message
      || (parentId !== null && typeof parentId !== 'string')) {
      return foundEval ? false : null;
    }

    if (expectedParent !== undefined && expectedParent !== id) {
      return false;
    }
    expectedParent = parentId;

    if (!foundEval) {
      if (message.role === 'toolResult') {
        if (message.toolCallId === evalCallId) {
          return false;
        }
        continue;
      }

      if (message.role !== 'assistant' || !message.content.some((part) =>
        part.type === 'toolCall' && part.name === 'eval' && part.id === evalCallId)) {
        return null;
      }
      foundEval = true;
      continue;
    }

    if (message.role === 'toolResult') continue;
    if (message.role === 'assistant' && message.stopReason === 'toolUse') continue;
    if (message.role !== 'user' || message.synthetic !== true || message.attribution !== 'agent') {
      return false;
    }

    const [part, extraPart] = message.content;
    if (part?.type !== 'text' || typeof part.text !== 'string' || extraPart !== undefined) {
      return false;
    }

    const startsUpdate = part.text.startsWith(UPDATE_HEADING);
    const text = startsUpdate ? part.text.slice(UPDATE_HEADING.length) : part.text;
    const isUserChunk = text.startsWith('**user**:\n');
    if (text.includes(`[${ORIGIN_MARKER_TYPE}]`)) {
      for (const [line, candidate] of text.matchAll(markerLine)) {
        if (pendingNonce || isUserChunk || text.trimEnd() !== line) {
          return false;
        }
        pendingNonce = candidate;
      }
    }

    if (isUserChunk) {
      if (!pendingNonce) return false;
      if (nonce) (replayedNonces ??= []).push(pendingNonce);
      else nonce = pendingNonce;
      pendingNonce = undefined;
    }

    if (startsUpdate) {
      if (pendingNonce || !nonce || hasEarlierMarker(lines, index, nonce)) {
        return false;
      }
      return { updateId: id, nonce, replayedNonces };
    }
  }

  return foundEval ? false : null;
}

function hasEarlierMarker(lines, headingIndex, nonce) {
  const marker = `[${ORIGIN_MARKER_TYPE}] ${nonce}`;
  for (let index = headingIndex - 1; index >= 0; index -= 1) {
    if (!lines[index].includes(marker)) continue;

    const { message } = JSON.parse(lines[index]);
    if (message?.role === 'user' && message.synthetic === true && message.attribution === 'agent'
      && message.content?.[0]?.text?.trimEnd() === marker) {
      return true;
    }
  }
  return false;
}
