import { randomBytes } from 'node:crypto';

import { ORIGIN_MARKER_TYPE, readLearnerUpdate } from './origin-journal.mjs';

const MARKER_LIMIT = 128;
const ACTIVE_CALL_LIMIT = 128;
const TICKET_TOOL = 'learner_file_ticket';
const LEARNER_TOOLS = new Set(['learner_current_source', TICKET_TOOL]);
const RESET_EVENTS = ['session_start', 'session_switch', 'session_branch', 'session_tree', 'session_compact', 'session_shutdown'];

export function registerLearnerOrigin(pi, isEnabled) {
  const markers = new Map();
  const evals = new Map();
  const directCalls = new Map();
  let ambiguousCalls = false;
  let replayBoundary;
  let manualFiling;

  for (const event of RESET_EVENTS) {
    pi.on(event, () => {
      markers.clear();
      evals.clear();
      directCalls.clear();
      ambiguousCalls = false;
      replayBoundary = undefined;
      manualFiling = undefined;
    });
  }

  pi.on('message_start', ({ message }, ctx) => {
    if (ctx.agent?.kind !== 'main') return;

    if (message.role === 'custom' && message.attribution === 'user') {
      manualFiling = message.customType === 'skill-prompt' && message.details?.name === 'learner-file'
        ? { used: false }
        : undefined;
    } else if (isRealUserMessage(message)) {
      manualFiling = undefined;
    }
  });

  pi.on('agent_end', (_event, ctx) => {
    if (ctx.agent?.kind === 'main') manualFiling = undefined;
  });

  function capturePrimary(toolName, call, ctx) {
    if (toolName !== TICKET_TOOL) return { kind: 'direct' };
    if (call.manualFiling) return { kind: 'direct', manualFiling: call.manualFiling };
    return isEnabled(ctx) ? { kind: 'direct' } : { kind: 'manual-required' };
  }

  pi.on('before_agent_start', (event, ctx) => {
    if (event.reason !== 'prompt' || ctx.agent?.kind !== 'main' || !isEnabled(ctx)) return;

    const manager = ctx.sessionManager;
    const sessionFile = manager?.getSessionFile?.();
    if (!sessionFile?.endsWith('.jsonl') || typeof manager.getEntry !== 'function') return;

    // The preparation hook has no attribution/synthetic flag. The eventual
    // persisted marker only acquires authority after proving its own real user row.
    const nonce = randomBytes(12).toString('hex');
    const preparationLeafId = manager.getLeafId();
    if (replayBoundary === undefined) replayBoundary = preparationLeafId;
    markers.set(nonce, { sessionFile, preparationLeafId });
    if (markers.size > MARKER_LIMIT) markers.delete(markers.keys().next().value);

    // OMP omits hidden generic custom messages from the advisor delta. Keep the
    // visible companion to one short, opaque token with no copied prompt text.
    return { message: { customType: ORIGIN_MARKER_TYPE, content: nonce, display: true, attribution: 'agent' } };
  });

  pi.on('tool_call', (event, ctx) => {
    const { toolCallId, toolName } = event;
    let calls;
    if (toolName === 'eval') {
      calls = evals;
    } else if (LEARNER_TOOLS.has(toolName) && !isEvalBridgeCall(toolName, toolCallId)) {
      calls = directCalls;
    } else {
      return;
    }

    if (calls.has(toolCallId) || calls.size === ACTIVE_CALL_LIMIT) {
      ambiguousCalls = true;
      return;
    }
    const primary = ctx.agent?.kind === 'main';
    calls.set(toolCallId, {
      toolName,
      sessionFile: ctx.sessionManager?.getSessionFile?.(),
      primary,
      advisor: ctx.agent?.kind === 'sub' && ctx.agent.id === 'advisor',
      manualFiling: primary ? manualFiling : undefined,
    });
  });

  pi.on('tool_result', ({ toolName, toolCallId }) => {
    if (toolName === 'eval') evals.delete(toolCallId);
    if (LEARNER_TOOLS.has(toolName)) directCalls.delete(toolCallId);
  });

  async function withOrigin(invocation, signal, apply) {
    if (invocation?.kind !== 'advisor') {
      return null;
    }

    const { evalCallId, call, manager } = invocation;
    const { sessionFile } = call;
    const isCurrent = () => !signal?.aborted && !ambiguousCalls && evals.get(evalCallId) === call
      && manager.getSessionFile() === sessionFile;
    const update = await readLearnerUpdate(sessionFile, evalCallId, isCurrent);
    if (!update || !isCurrent()) {
      return null;
    }

    const marker = markers.get(update.nonce);
    if (marker?.sessionFile !== sessionFile || (marker.updateId && marker.updateId !== update.updateId)) {
      return null;
    }

    const leafId = manager.getLeafId();
    const sourceId = sourceBeforeMarker(manager, leafId, marker.preparationLeafId, update.nonce);
    if (!sourceId || (marker.sourceId && marker.sourceId !== sourceId)) {
      return null;
    }
    if (update.replayedNonces && !matchesReplayPrefix(manager, leafId, replayBoundary, update.replayedNonces)) {
      return null;
    }

    return apply({ marker, sourceId, updateId: update.updateId, leafId });
  }

  return {
    capture(toolName, toolCallId, ctx) {
      if (ambiguousCalls || ctx?.agent?.kind !== 'main') return null;

      const manager = ctx.sessionManager;
      const sessionFile = manager?.getSessionFile?.();
      if (!isEvalBridgeCall(toolName, toolCallId)) {
        const call = directCalls.get(toolCallId);
        if (!call?.primary || call.toolName !== toolName || call.sessionFile !== sessionFile) return null;
        return capturePrimary(toolName, call, ctx);
      }

      // OMP's JS bridge creates a new call ID and supplies the primary context
      // even for advisors. A concurrent or unknown outer eval is not manual.
      if (evals.size !== 1) return null;
      const [evalCallId, call] = evals.entries().next().value;
      if (call.sessionFile !== sessionFile) return null;
      if (call.primary) return capturePrimary(toolName, call, ctx);
      if (!call.advisor || !sessionFile?.endsWith('.jsonl') || typeof manager.getEntry !== 'function' || !isEnabled(ctx)) {
        return null;
      }

      return { kind: 'advisor', evalCallId, call, manager };
    },

    async readSource(invocation, signal, readDirect, readBound) {
      if (invocation?.kind === 'direct') {
        return readDirect();
      }

      return withOrigin(invocation, signal, ({ marker, sourceId, updateId, leafId }) => {
        // Continuing evals in the same native update may inspect the same source.
        // Only that update may use the marker, even if it has already filed.
        marker.updateId = updateId;
        marker.sourceId = sourceId;
        const candidates = new Map();
        const snapshot = readBound(walkBranch(invocation.manager, leafId), sourceId, candidates);
        marker.retirementCandidates = candidates;
        return snapshot;
      });
    },
    async readRetirement(invocation, signal, expectedSource, callId) {
      return withOrigin(invocation, signal, ({ marker, sourceId, updateId }) => {
        if (sourceId !== expectedSource || marker.sourceId !== sourceId || marker.updateId !== updateId) return null;
        return marker.retirementCandidates?.get(callId) ?? null;
      });
    },
    async authorizeTicket(invocation, evidence, signal) {
      if (invocation?.kind === 'manual-required') {
        throw new Error('Automatic Learner review is off. Invoke /skill:learner-file to file manually.');
      }
      if (invocation?.kind === 'direct') {
        const permission = invocation.manualFiling;
        if (permission) {
          if (permission !== manualFiling || permission.used) {
            throw new Error('This /skill:learner-file invocation no longer authorizes a proposal.');
          }
          permission.used = true;
        }
        return;
      }

      const authorized = await withOrigin(invocation, signal, ({ marker, sourceId, updateId }) => {
        if (marker.sourceId !== sourceId || marker.updateId !== updateId
          || marker.ticketUsed || !citesSource(evidence, sourceId, invocation.manager)) {
          return false;
        }

        marker.ticketUsed = true;
        return true;
      });
      if (!authorized) {
        throw new Error('Learner ticket has no valid source bound to this native advisor update.');
      }
    },
  };
}

export function isRealUserEntry(entry) {
  return entry.type === 'message' && isRealUserMessage(entry.message);
}

function isRealUserMessage(message) {
  return message?.role === 'user' && message.synthetic !== true
    && (message.attribution === undefined || message.attribution === 'user');
}

function isEvalBridgeCall(toolName, toolCallId) {
  return toolCallId.startsWith(`js-${toolName}-`);
}

function sourceBeforeMarker(manager, leafId, preparationLeafId, nonce) {
  let foundMarker = false;
  let sourceId;
  let reachedBoundary = false;

  // getEntry alone only proves membership in the session index. Walk the active
  // ancestry through the marker to the captured preparation boundary, without
  // copying the branch or mistaking another extension's companion for the user.
  for (const entry of walkBranch(manager, leafId)) {
    if (entry.id === preparationLeafId) {
      reachedBoundary = true;
      break;
    }

    reachedBoundary = preparationLeafId === null && entry.parentId === null;
    if (entry.type === 'custom_message' && entry.customType === ORIGIN_MARKER_TYPE && entry.content === nonce) {
      if (foundMarker || entry.attribution !== 'agent') {
        return null;
      }
      foundMarker = true;
    } else if (foundMarker && entry.type === 'message' && entry.message?.role === 'user') {
      if (sourceId || !isRealUserEntry(entry)) {
        return null;
      }
      sourceId = entry.id;
    } else if (foundMarker && !sourceId && entry.type === 'message') {
      return null;
    }
  }

  return reachedBoundary ? sourceId : null;
}

function matchesReplayPrefix(manager, leafId, boundary, nonces) {
  // A resumed advisor can seed its update with old primary chunks. Only
  // ordered markers already on this branch before this origin epoch qualify.
  let inHistory = false;
  let index = 0;
  for (const entry of walkBranch(manager, leafId)) {
    inHistory ||= entry.id === boundary;
    if (inHistory && entry.type === 'custom_message' && entry.customType === ORIGIN_MARKER_TYPE
      && entry.attribution === 'agent' && entry.content === nonces[index]) {
      index += 1;
      if (index === nonces.length) return true;
    }
  }
  return false;
}

function* walkBranch(manager, fromId) {
  for (let id = fromId; typeof id === 'string';) {
    const entry = manager.getEntry(id);
    if (entry?.id !== id) return;
    yield entry;
    id = entry.parentId;
  }
}

function citesSource(evidence, sourceId, manager) {
  const sourceLines = evidence.match(/^(?:[-*][ \t]+)?(?:\*\*)?Source\b[^\r\n]*$/gim);
  if (sourceLines?.length !== 1) {
    return false;
  }

  let citesOrigin = false;
  for (const [, id] of sourceLines[0].matchAll(/`([^`]+)`/g)) {
    if (id === sourceId) {
      citesOrigin = true;
    } else {
      const entry = manager.getEntry(id);
      if (entry && isRealUserEntry(entry)) {
        return false;
      }
    }
  }
  return citesOrigin;
}
