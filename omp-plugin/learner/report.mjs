export function formatLearningOperations(records) {
  const headings = {
    created: 'Improvement ticket created',
    reused: 'Improvement ticket reused',
    blocked: 'Improvement ticket blocked',
    failed: 'Improvement ticket failed',
  };

  return records.filter((record) => record.operation === 'learner_file_ticket').map((record) => {
    const evidence = record.evidence.split('\n').map((line) => `  ${line}`).join('\n');
    return `${headings[record.outcome]}\n${record.subject}\n${evidence}`;
  }).join('\n\n');
}

export function createLearnerReportTool({ z }) {
  return {
    name: 'learner_report_operations',
    label: 'Report Learner Operations',
    description: 'Render ticket outcomes as readable text. All supplied records remain in details.records. Does not execute or retry actions.',
    approval: 'read',
    parameters: z.object({
      records: z.array(z.object({
        operation: z.enum(['guidance_coverage', 'learn', 'learner_file_ticket']),
        outcome: z.enum(['covered', 'not_covered', 'incomplete', 'acknowledged', 'created', 'reused', 'blocked', 'failed']),
        subject: z.string(),
        evidence: z.string(),
      })),
    }),
    async execute(_toolCallId, { records }) {
      return {
        content: [{ type: 'text', text: formatLearningOperations(records) }],
        details: { records },
      };
    },
  };
}
