import evidenceRecords from '../../src/data/evidence.json' with { type: 'json' };

export const projectSlugs = new Set([
  'ai-local-inference',
  'hvc-implementation-evolution',
  'labvnua-student-app',
  'nanobio-local-cloud',
  'study2work-contracts',
]);

export const evidenceIds = new Set(
  evidenceRecords.map((record) => record.id),
);
