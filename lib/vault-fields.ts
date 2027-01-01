import type { DocumentType, PolicyKind } from './content/catalog';

export type VaultCategoryId = 'sop-swp' | 'risk-assessments' | 'legal-compliance' | 'policies-procedures';

/** A document as the publishing panel saved it, and as /api/content returns it. */
export type VaultDocument = {
  id: string;
  /** Location this document was published for; null means company-wide. */
  siteId?: string | null;
  category: VaultCategoryId;
  title: string;
  summary: string | null;
  documentCode: string | null;
  documentType: DocumentType;
  /** Fixed Policy & Procedures section; null for other shelves or unclassified policies. */
  policyKind?: PolicyKind | null;
  revision: string | null;
  department: string | null;
  section: string | null;
  effectiveDate: string | null;
  validUpto: string | null;
  publishedAt: string | null;
  fileUrl: string | null;
  fileName: string | null;
  mimeType: string | null;
  /** True for a row that points at an external link instead of an uploaded file. */
  external: boolean;
};
