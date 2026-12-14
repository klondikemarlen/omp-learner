import { applyLearnerConfiguration, readConfiguration } from '../omp-plugin/learner/config.mjs';

export function runFixtureConfig(action, args, agentDir) {
  const { enabled, knowledgeBaseRepository } = readConfiguration(agentDir);
  if (action === 'list') {
    return JSON.stringify({ settings: { advisorEnabled: enabled, knowledgeBaseRepository } });
  }

  const [key, value] = args;
  return applyLearnerConfiguration(agentDir, {
    enabled: key === 'advisorEnabled' ? value === 'true' : enabled,
    knowledgeBaseRepository: key === 'knowledgeBaseRepository' ? value : knowledgeBaseRepository,
  });
}
