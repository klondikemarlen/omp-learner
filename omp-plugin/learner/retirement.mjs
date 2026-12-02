import { isDeepStrictEqual } from 'node:util';

import { DEFAULT_KNOWLEDGE_BASE_REPOSITORY } from './config.mjs';
import { resolveRetirementRuntime } from './retirement-runtime.mjs';

const TOOL_NAME = 'learner_retire_memory';
const LEARN_SOURCE = 'coding-agent-learn';
const LEARN_IMPORTANCE = 0.8;
const MAX_ID_LENGTH = 256;
const MAX_RULE_LENGTH = 136;
const MAX_TEXT_LENGTH = 6_000;

export function createLearnerRetirementTool({ origin, z, knowledgeBaseRepository, resolveRuntime = resolveRetirementRuntime }) {
  return {
    name: TOOL_NAME,
    label: 'Retire Redundant Lesson',
    description: 'Retire one freshly stored project lesson only when the current Learner review confirms that an installed shared rule fully replaces it. Use the source ID and eligible learn call ID from learner_current_source, the exact full lesson (not its context), a rule:// slug, and a verbatim quote of the covering rule text. Do not use for partial, uncertain, or project-specific coverage.',
    approval: 'write',
    parameters: z.object({
      sourceId: z.string().max(MAX_ID_LENGTH),
      callId: z.string().max(MAX_ID_LENGTH),
      memory: z.string().max(MAX_TEXT_LENGTH),
      rule: z.string().max(MAX_RULE_LENGTH),
      quote: z.string().max(MAX_TEXT_LENGTH),
    }),
    async execute(toolCallId, params, signal, _onUpdate, ctx) {
      const invocation = origin.capture(TOOL_NAME, toolCallId, ctx);
      if (invocation?.kind !== 'advisor' || signal?.aborted) {
        return retained('No active Learner review authorized retirement.');
      }

      const { sourceId, callId, memory, rule, quote } = params;
      const slug = /^rule:\/\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(rule)?.[1];
      if (!slug || rule !== `rule://${slug}` || !quote.trim()) {
        return retained('Retirement requires a shared rule reference and a verbatim quote.');
      }

      try {
        const source = await origin.readRetirement(invocation, signal, sourceId, callId);
        if (!source || source.memory !== memory || signal?.aborted) {
          return retained('The lesson does not match the current review.');
        }

        if (knowledgeBaseRepository(ctx) !== DEFAULT_KNOWLEDGE_BASE_REPOSITORY) {
          return retained('Only the installed Marlen’s Skills, Rules, and Tools knowledge base supports retirement.');
        }

        const runtime = await resolveRuntime(ctx);
        const project = runtime?.getProjectState();
        if (!project || signal?.aborted) {
          return retained('A live, project-isolated Mnemopi bank is required.');
        }

        const ruleText = runtime.readRule(slug);
        if (!ruleText?.includes(quote)) {
          return retained('The quote is not in the installed rule body.');
        }

        const currentSource = await origin.readRetirement(invocation, signal, sourceId, callId);
        if (signal?.aborted || !isDeepStrictEqual(currentSource, source) || runtime.getProjectState() !== project
          || knowledgeBaseRepository(ctx) !== DEFAULT_KNOWLEDGE_BASE_REPOSITORY || runtime.readRule(slug) !== ruleText) {
          return retained('The lesson, source, or covering rule changed before retirement.');
        }

        return forgetProjectLesson(project.getScopedRetainTarget().memory, source, ctx, rule);
      } catch {
        return retained('The installed rule or project memory could not be verified.');
      }
    },
  };
}

function forgetProjectLesson(store, source, ctx, rule) {
  // Lock the bank before looking up the exact bytes. This is the native
  // deduplication predicate, with a second hit treated as ambiguous.
  try {
    return store.conn.transaction(() => {
      const matches = store.conn.query('SELECT id FROM working_memory WHERE content = ? AND session_id = ? LIMIT 2')
        .all(source.memory, store.bank);
      if (matches.length !== 1) {
        return retained('No unique, freshly inserted lesson could be confirmed.');
      }

      const { id } = matches[0];
      const row = store.get(id);
      if (!isMatchingLesson(row, id, store.bank, source, ctx.sessionManager.getSessionId(), ctx.cwd)) {
        return retained('The stored lesson does not match the current review.');
      }

      // Doing this on the retain store avoids the scoped editor's fallback to
      // another bank. Native forget joins the transaction and purges artifacts.
      if (!store.forget(id)) {
        return retained('Mnemopi did not delete the confirmed lesson.');
      }

      return result('retired', `Retired one redundant project lesson covered by ${rule}.`);
    }).immediate();
  } catch {
    return result('unconfirmed', 'Mnemopi did not confirm the retirement.');
  }
}

function isMatchingLesson(row, id, bank, source, sessionId, cwd) {
  if (!/^[0-9a-f]{16}$/.test(id) || !row || row.id !== id || row.memory_store !== 'working' || row.session_id !== bank
    || row.source !== LEARN_SOURCE || row.content !== source.memory || row.superseded_by !== null || row.valid_until !== null
    || row.veracity !== 'tool' || row.importance !== LEARN_IMPORTANCE || !isFreshLesson(row, source)) {
    return false;
  }

  const metadata = JSON.parse(row.metadata_json);
  return metadata?.tool === 'learn' && metadata.session_id === sessionId && metadata.cwd === cwd
    && metadata.context === source.context;
}

function isFreshLesson(row, source) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(row.timestamp)
    || !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(row.created_at)) {
    return false;
  }

  const occurredAt = Date.parse(row.timestamp);
  const createdSecond = Date.parse(`${row.created_at.replace(' ', 'T')}Z`);
  // SQLite timestamps creation to the second. A duplicate refreshes timestamp
  // but not created_at. If creation could predate the call, keep the lesson.
  return createdSecond > source.timestamp && occurredAt >= createdSecond && occurredAt < createdSecond + 1_000
    && occurredAt <= source.completedAt;
}

function retained(message) {
  return result('retained', `Kept the lesson. ${message}`);
}

function result(status, text) {
  return { content: [{ type: 'text', text }], details: { status } };
}
