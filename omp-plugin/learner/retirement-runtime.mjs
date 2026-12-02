import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';

const SHARED_PACKAGE = 'marlens-skills-rules-and-tools';

export async function resolveRetirementRuntime(ctx) {
  const registryModule = import('@oh-my-pi/pi-coding-agent/registry/agent-registry');
  const pluginsModule = import('@oh-my-pi/pi-coding-agent/extensibility/plugins/loader');
  const rulesModule = import('@oh-my-pi/pi-coding-agent/capability/rule');
  const [{ AgentRegistry }, { getEnabledPlugins }, { getActiveRules }] = await Promise.all([
    registryModule, pluginsModule, rulesModule,
  ]);
  const registry = AgentRegistry.global();
  const plugins = await getEnabledPlugins(ctx.cwd);
  const installed = plugins.find(plugin => plugin.name === SHARED_PACKAGE && plugin.scope === 'user');
  if (!installed) {
    return null;
  }

  return {
    readRule: slug => readActiveSharedRule(installed.path, slug, getActiveRules()),
    getProjectState: () => getProjectState(registry, ctx),
  };
}

function getProjectState(registry, ctx) {
  const sessionId = ctx.sessionManager?.getSessionId?.();
  const sessionFile = ctx.sessionManager?.getSessionFile?.();
  const cwd = ctx.cwd;
  if (ctx.agent?.kind !== 'main' || !sessionId || !sessionFile || !cwd) {
    return null;
  }

  const ref = registry.get(ctx.agent.id);
  const session = ref?.session;
  if (!session || ref.kind !== 'main' || session.sessionId !== sessionId || session.sessionFile !== sessionFile
    || session.sessionManager.getCwd() !== cwd) {
    return null;
  }

  const state = session.getMnemopiSessionState?.();
  if (!state || state.aliasOf || state.session !== session || state.sessionId !== sessionId) {
    return null;
  }

  const { globalBank, retainBank, scoping } = state.config;
  if ((scoping !== 'per-project' && scoping !== 'per-project-tagged') || !retainBank || !globalBank
    || retainBank === globalBank) {
    return null;
  }

  const target = state.getScopedRetainTarget();
  if (target.bank !== retainBank || target.memory.bank !== retainBank || target.memory.sessionId !== retainBank) {
    return null;
  }

  return state;
}

export function readActiveSharedRule(packagePath, slug, activeRules) {
  // Match rule:// selection: the first active entry wins, not any file with this slug.
  const selected = activeRules.find(rule => rule.name === slug);
  if (!selected) return null;

  const root = realpathSync(packagePath);
  const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  if (manifest.name !== SHARED_PACKAGE) {
    return null;
  }

  const rulePath = path.join(root, 'rules', `${slug}.md`);
  if (realpathSync(rulePath) !== rulePath || realpathSync(selected.path) !== rulePath) {
    return null;
  }

  const text = readFileSync(rulePath, 'utf8');
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if (!frontmatter || !frontmatter[1].split(/\r?\n/).includes(`name: ${slug}`)) {
    return null;
  }

  const installedBody = text.slice(frontmatter[0].length).trim();
  return selected.content.trim() === installedBody ? selected.content : null;
}
