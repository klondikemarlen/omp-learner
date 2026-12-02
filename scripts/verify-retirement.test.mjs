import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createLearnerRetirementTool } from '../omp-plugin/learner/retirement.mjs';
import { readActiveSharedRule } from '../omp-plugin/learner/retirement-runtime.mjs';

const SHARED_REPOSITORY = 'klondikemarlen/marlens-skills-rules-and-tools';
const LESSON = 'For schema-only reviews, keep the migration runtime proof in a separate check.';
const RULE_QUOTE = 'For schema reviews, separate migration runtime checks from the schema review.';
const RULE_TEXT = `# Migration checks\n\n${RULE_QUOTE}\n`;
const SOURCE = {
  memory: LESSON,
  context: 'Private source context',
  timestamp: Date.parse('2026-12-02T11:20:13.500Z'),
  completedAt: Date.parse('2026-12-02T11:20:14.260Z'),
};
const SESSION_ID = 'test-session';
const CWD = '/test-project';
const BANK = 'test-project-bank';
const ROW_ID = 'f122334455667788';
const ROW = {
  id: ROW_ID,
  content: LESSON,
  source: 'coding-agent-learn',
  timestamp: '2026-12-02T11:20:14.250Z',
  created_at: '2026-12-02 11:20:14',
  session_id: BANK,
  memory_store: 'working',
  valid_until: null,
  superseded_by: null,
  veracity: 'tool',
  importance: 0.8,
  metadata_json: JSON.stringify({ session_id: SESSION_ID, cwd: CWD, context: SOURCE.context, tool: 'learn' }),
};
const PARAMS = {
  sourceId: 'real-source-id',
  callId: 'stock-learn-call-id',
  memory: LESSON,
  rule: 'rule://migration-checks',
  quote: RULE_QUOTE,
};

const z = {
  object: shape => shape,
  string: () => ({ max: () => 'string' }),
};

function setup({
  invocation = { kind: 'advisor' },
  source = SOURCE,
  initialRows = [ROW],
  repository = SHARED_REPOSITORY,
  beforeImmediate,
} = {}) {
  const rows = new Map(initialRows.map(row => [row.id, row]));
  const changed = [];
  const store = {
    bank: BANK,
    conn: {
      query() {
        return {
          all(content, bank) {
            return Array.from(rows.values())
              .filter(row => row.content === content && row.session_id === bank)
              .map(row => ({ id: row.id }))
              .slice(0, 2);
          },
        };
      },
      transaction(action) {
        return {
          immediate() {
            beforeImmediate?.(rows);
            return action();
          },
        };
      },
    },
    get: id => structuredClone(rows.get(id)),
    forget(id) {
      changed.push(id);
      return rows.delete(id);
    },
  };
  const ctx = {
    cwd: CWD,
    sessionManager: { getSessionId: () => SESSION_ID },
  };
  const target = { memory: store };
  const project = { getScopedRetainTarget: () => target };
  const runtime = { getProjectState: () => project, readRule: () => RULE_TEXT };
  const origin = { capture: () => invocation, readRetirement: async () => source };
  const tool = createLearnerRetirementTool({
    origin,
    z,
    knowledgeBaseRepository: () => repository,
    resolveRuntime: async () => runtime,
  });

  const retire = (params = PARAMS, signal) => tool.execute('active-tool-call', params, signal, undefined, ctx);
  return { retire, rows, changed, runtime, origin };
}

test('retires only the unique fresh project lesson', async () => {
  const otherId = '3333444455556666';
  const { retire, rows, changed } = setup({ initialRows: [ROW, { ...ROW, id: otherId, content: 'Unrelated lesson' }] });

  const result = await retire();

  assert.equal(result.details.status, 'retired');
  assert.deepEqual(changed, [ROW_ID]);
  assert.equal(rows.get(otherId).content, 'Unrelated lesson');
  assert.doesNotMatch(result.content[0].text, /Private source context/);
});

test('does not allow a direct invocation or an edited lesson preview to authorize deletion', async () => {
  const direct = setup({ invocation: { kind: 'direct' } });
  const editedPreview = setup();

  assert.equal((await direct.retire()).details.status, 'retained');
  assert.equal((await editedPreview.retire({ ...PARAMS, memory: 'Edited preview' })).details.status, 'retained');
  assert.deepEqual(direct.changed, []);
  assert.deepEqual(editedPreview.changed, []);
});

for (const [label, metadata] of [
  ['a different session', { session_id: 'different-session' }],
  ['a different source context', { context: 'Different private source' }],
  ['a different project', { cwd: '/other-project' }],
]) {
  test(`preserves a matching lesson from ${label}`, async () => {
    const row = { ...ROW, metadata_json: JSON.stringify({ ...JSON.parse(ROW.metadata_json), ...metadata }) };
    const { retire, rows, changed } = setup({ initialRows: [row] });

    assert.equal((await retire()).details.status, 'retained');
    assert.deepEqual(changed, []);
    assert.equal(rows.get(ROW_ID), row);
  });
}

test('preserves a deduplicated lesson whose refresh timestamp matches the current call', async () => {
  const { retire, rows, changed } = setup({ initialRows: [{ ...ROW, created_at: '2026-12-02 11:20:11' }] });

  assert.equal((await retire()).details.status, 'retained');
  assert.deepEqual(changed, []);
  assert.equal(rows.get(ROW_ID).timestamp, ROW.timestamp);
});

test('preserves a lesson when the creation second overlaps the start of the native call', async () => {
  const source = { ...SOURCE, timestamp: Date.parse('2026-12-02T11:20:14.050Z') };
  const { retire, changed } = setup({ source });

  assert.equal((await retire()).details.status, 'retained');
  assert.deepEqual(changed, []);
});

test('preserves both rows when exact provenance cannot distinguish them', async () => {
  const otherRow = { ...ROW, id: '3333444455556666' };
  const { retire, changed } = setup({ initialRows: [ROW, otherRow] });

  assert.equal((await retire()).details.status, 'retained');
  assert.deepEqual(changed, []);
});

test('does not substitute a row in another bank for the matching project lesson', async () => {
  const { retire, changed } = setup({ initialRows: [{ ...ROW, session_id: 'shared-bank' }] });

  assert.equal((await retire()).details.status, 'retained');
  assert.deepEqual(changed, []);
});

test('does not delete after the bound row changes during source revalidation', async () => {
  const { retire, rows, changed, origin } = setup();
  let firstRead = true;
  origin.readRetirement = async () => {
    if (!firstRead) rows.set(ROW_ID, { ...ROW, content: 'A subsequent edit' });
    firstRead = false;
    return SOURCE;
  };

  assert.equal((await retire()).details.status, 'retained');
  assert.deepEqual(changed, []);
  assert.equal(rows.get(ROW_ID).content, 'A subsequent edit');
});

test('preserves the lesson if the active project changes during source revalidation', async () => {
  const { retire, changed, origin, runtime } = setup();
  let firstRead = true;
  origin.readRetirement = async () => {
    if (!firstRead) runtime.getProjectState = () => null;
    firstRead = false;
    return SOURCE;
  };

  assert.equal((await retire()).details.status, 'retained');
  assert.deepEqual(changed, []);
});

test('rejects a fabricated rule quote and a filesystem path as authority to forget', async () => {
  const { retire, changed } = setup();

  assert.equal((await retire({ ...PARAMS, quote: 'Invented text' })).details.status, 'retained');
  assert.equal((await retire({ ...PARAMS, rule: 'rule://../untrusted' })).details.status, 'retained');
  assert.deepEqual(changed, []);
});

test('retains the lesson when the configured knowledge base differs from the installed rule owner', async () => {
  const { retire, changed } = setup({ repository: 'different-owner/different-knowledge-base' });

  assert.equal((await retire()).details.status, 'retained');
  assert.deepEqual(changed, []);
});

test('retains a newer version written by another session before the write lock', async () => {
  const { retire, rows, changed } = setup({
    beforeImmediate: rows => rows.set(ROW_ID, { ...ROW, importance: 0.9 }),
  });

  assert.equal((await retire()).details.status, 'retained');
  assert.deepEqual(changed, []);
  assert.equal(rows.get(ROW_ID).importance, 0.9);
});

test('only the active copy of the installed rule can replace a project lesson', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'learner-rule-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(path.join(root, 'rules'));
  writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'marlens-skills-rules-and-tools' }));
  const name = 'migration-checks';
  const installed = { name, path: path.join(root, 'rules', `${name}.md`), content: RULE_TEXT };
  const shadow = { ...installed, path: path.join(root, 'project-rule.md') };
  for (const rule of [installed, shadow]) {
    writeFileSync(rule.path, `---\nname: ${name}\n---\n${RULE_TEXT}`);
  }

  const { retire, rows, runtime } = setup();
  let active = [];
  runtime.readRule = slug => readActiveSharedRule(root, slug, active);
  assert.equal((await retire()).details.status, 'retained');

  active = [shadow, installed];
  assert.equal((await retire()).details.status, 'retained');

  active = [{ ...installed, content: 'An older loaded rule.' }];
  assert.equal((await retire()).details.status, 'retained');
  assert.equal(rows.has(ROW_ID), true);

  active = [installed];
  assert.equal((await retire()).details.status, 'retired');
  assert.equal(rows.has(ROW_ID), false);
});
