import records from '../data/evidence.json';
import repositories from '../data/repositories.json';
import { siteCopy, type PublicLocale } from './site-copy';

export type EvidenceKind =
  | 'verified-source'
  | 'verified-runtime'
  | 'verified-release'
  | 'sanitized-private'
  | 'user-attested'
  | 'design-doc'
  | 'learning-lab'
  | 'unverified';

export interface EvidenceRecord {
  id: string;
  kind: EvidenceKind;
  repoId?: string;
  path?: string;
  commitSha?: string;
  branch?: string;
  url?: string;
  observedAt: string;
  note: string;
  publicSafe: true;
}

interface RepositoryRecord {
  id: string;
  name: string;
  url?: string;
  state: 'available' | 'empty' | 'restricted';
}

export const evidence = records as EvidenceRecord[];
const repositoryRecords = repositories as RepositoryRecord[];

const labelKeys: Record<EvidenceKind, string> = {
  'verified-source': 'evidence.kind.source',
  'verified-runtime': 'evidence.kind.runtime',
  'verified-release': 'evidence.kind.release',
  'sanitized-private': 'evidence.kind.sanitized',
  'user-attested': 'evidence.kind.attested',
  'design-doc': 'evidence.kind.design',
  'learning-lab': 'evidence.kind.learning',
  unverified: 'evidence.kind.unverified',
};

export function evidenceLabel(kind: EvidenceKind, locale: PublicLocale = 'vi'): string {
  return siteCopy(locale, labelKeys[kind]);
}

export function evidenceFor(ids: string[]): EvidenceRecord[] {
  const wanted = new Set(ids);
  return evidence.filter((record) => wanted.has(record.id));
}

export function publicEvidenceFor(ids: string[]): EvidenceRecord[] {
  return evidenceFor(ids).filter((record) => {
    if (record.kind === 'verified-release') return Boolean(record.url);
    return ['verified-source', 'verified-runtime', 'design-doc'].includes(record.kind) && repositoryName(record.repoId);
  });
}

export function repositoryName(id: string | undefined): string | undefined {
  if (!id) return undefined;
  const repository = repositoryRecords.find((item) => item.id === id);
  return repository?.state === 'available' ? repository.name : undefined;
}
