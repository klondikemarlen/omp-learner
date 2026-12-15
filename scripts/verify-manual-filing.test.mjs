import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../bin/omp-learner.mjs', import.meta.url));
const issueUrl = 'https://github.com/fixture/saved-guidance/issues/17';
const proposal = {
  target: 'knowledge_base',
  title: 'Assert the final retry and reject an extra call',
  proposal: 'Assert that the last permitted retry occurs and no extra call follows.',
  evidence: '- Source: Explicit fixture request.\n- Observed behavior: A test passed despite an extra call. password=fixture-secret',
  confidence: 'high',
};

function shellFixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'learner-manual-cli-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const agent = path.join(root, 'agent');
  const bin = path.join(root, 'bin');
  const operations = path.join(root, 'operations.jsonl');
  mkdirSync(agent);
  mkdirSync(bin);
  writeFileSync(operations, '');
  writeFileSync(path.join(bin, 'omp'), `#!${process.execPath}
const { deepEqual } = require('node:assert/strict');
const args = process.argv.slice(2);
if (args[0] === 'config') {
  deepEqual(args, ['config', 'path']);
  console.log(process.env.QA_AGENT);
} else {
  deepEqual(args, ['plugin', 'config', 'list', 'omp-learner', '--json']);
  deepEqual(process.cwd(), process.env.QA_AGENT);
  console.log(JSON.stringify({ settings: { advisorEnabled: false, knowledgeBaseRepository: 'fixture/saved-guidance' } }));
}
`, { mode: 0o700 });
  writeFileSync(path.join(bin, 'gh'), `#!${process.execPath}
const { strictEqual } = require('node:assert/strict');
const { appendFileSync, readFileSync } = require('node:fs');
const args = process.argv.slice(2);
const [resource, operation] = args;
strictEqual(resource, 'issue');
strictEqual(args[args.indexOf('--repo') + 1], 'fixture/saved-guidance');
const log = process.env.QA_OPERATIONS;
const previous = readFileSync(log, 'utf8');
appendFileSync(log, JSON.stringify({ operation, body: operation === 'create' ? args[args.indexOf('--body') + 1] : undefined }) + '\\n');
if (operation === 'list') console.log(previous.includes('"operation":"create"') ? JSON.stringify([{ url: ${JSON.stringify(issueUrl)} }]) : '[]');
else if (operation === 'create') console.log(${JSON.stringify(issueUrl)});
else process.exitCode = 1;
`, { mode: 0o700 });

  return {
    root,
    file(inputPath, input) {
      return spawnSync(process.execPath, [cli, 'file', inputPath], {
        cwd: root, input, encoding: 'utf8',
        env: { ...process.env, QA_AGENT: agent, QA_OPERATIONS: operations, PATH: `${bin}${path.delimiter}${process.env.PATH}` },
      });
    },
    operations() {
      return readFileSync(operations, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
    },
  };
}

test('when the advisor is off, file and stdin submissions use the saved owner and reuse the issue', (t) => {
  // Arrange
  const shell = shellFixture(t);
  writeFileSync(path.join(shell.root, 'proposal.json'), JSON.stringify(proposal));

  // Act
  const created = shell.file('proposal.json');
  const reused = shell.file('-', JSON.stringify(proposal));

  // Assert
  assert.equal(created.status, 0, created.stderr);
  assert.equal(created.stdout.trim(), `Created learner ticket: ${issueUrl}`);
  assert.equal(reused.status, 0, reused.stderr);
  assert.equal(reused.stdout.trim(), `Existing learner ticket: ${issueUrl}`);
  const operations = shell.operations();
  assert.deepEqual(operations.map(({ operation }) => operation), ['list', 'create', 'list']);
  assert.match(operations[1].body, /password: \[REDACTED\]/);
  assert.doesNotMatch(operations[1].body, /fixture-secret/);
});

test('when a JSON proposal has non-text evidence, the binary rejects it before any GitHub action', (t) => {
  // Arrange
  const shell = shellFixture(t);

  // Act
  const result = shell.file('-', JSON.stringify({ ...proposal, evidence: ['Not a Markdown string'] }));

  // Assert
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Learner ticket evidence must be text/);
  assert.deepEqual(shell.operations(), []);
});
