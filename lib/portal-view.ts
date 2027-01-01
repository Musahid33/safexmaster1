import type { VaultDocument } from '@/app/components/DocumentVault';
import type { RecognitionGalleryItem } from '@/app/components/RewardCarousel';
import { alertCategoryLabel } from '@/lib/alerts/catalog';
import { DOCUMENT_TYPES, POLICY_KINDS, vaultCategoryFromDbKey, type DocumentType, type PolicyKind } from '@/lib/content/catalog';
import type { HomeFeedItem } from '@/lib/home-content';
import type { PublicContent } from '@/lib/public-content';
import type { SafetyAlert } from '@/lib/safety-alerts';
import type { TrainingMaterial } from '@/lib/training';
import type { LifeSavingRule, Site } from '@/lib/types';

/** A row that is either company-wide (`siteId` null) or published for one site. */
type SiteScoped<T> = T & { siteId: string | null };

/**
 * The company's published content in the shapes the master UI's components already take.
 * Every list is still site-tagged, so the page can narrow it to the selected site.
 */
export type PortalView = {
  feed: HomeFeedItem[];
  documents: SiteScoped<VaultDocument>[];
  recognitions: SiteScoped<Omit<RecognitionGalleryItem, 'siteId'>>[];
  training: SiteScoped<TrainingMaterial>[];
  alerts: SiteScoped<SafetyAlert>[];
};

const SUMMARY_LENGTH = 180;
function summarise(value: string | null): string {
  const flat = (value ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > SUMMARY_LENGTH ? `${flat.slice(0, SUMMARY_LENGTH - 1).trimEnd()}…` : flat;
}

function trainingMaterial(row: PublicContent['training'][number]): SiteScoped<TrainingMaterial> {
  const contentType = (row.contentType ?? '').trim();
  // Older rows kept their caption in content_type (Toolbox Talk, Induction…).
  const legacyCaption = contentType && !['video', 'module', 'document'].includes(contentType.toLowerCase()) ? contentType : null;
  const description = row.description ?? legacyCaption;
  if (row.kind === 'video') return { id: row.id, siteId: row.siteId, title: row.title, type: 'video', url: row.resourceUrl, description };
  return { id: row.id, siteId: row.siteId, title: row.title, type: 'module', format: row.format ?? 'document', url: row.resourceUrl, description };
}

export function buildPortalView(content: PublicContent): PortalView {
  const feed: HomeFeedItem[] = [
    ...content.events.map((row): HomeFeedItem => ({
      id: row.id, type: 'Event', title: row.title, date: row.startsAt,
      summary: summarise(row.description), details: row.description ?? '',
      location: row.siteName ?? undefined, siteId: row.siteId
    })),
    ...content.circulars.map((row): HomeFeedItem => ({
      id: row.id, type: row.kind === 'notice' ? 'Notice' : 'Circular', title: row.title, date: row.publishedAt,
      summary: summarise(row.body), details: row.body ?? '', siteId: row.siteId, attachmentUrl: row.attachmentUrl
    }))
  ];

  const documents: PortalView['documents'] = [];
  for (const row of content.documents) {
    // A shelf key this build does not know stays unpublished rather than landing on a wrong shelf.
    const category = vaultCategoryFromDbKey(row.categoryKey);
    if (!category) continue;
    documents.push({
       id: row.id, siteId: row.siteId, category, title: row.title, summary: row.summary, documentCode: row.documentCode,
       documentType: (DOCUMENT_TYPES as readonly string[]).includes(row.documentType) ? row.documentType as DocumentType : 'document',
       policyKind: (POLICY_KINDS as readonly string[]).includes(row.policyKind ?? '') ? row.policyKind as PolicyKind : null,
      revision: row.revision, department: row.department, section: row.section, effectiveDate: row.effectiveDate,
      validUpto: row.validUpto, publishedAt: row.publishedAt, fileUrl: row.externalUrl, fileName: null, mimeType: null,
      external: row.externalUrl !== null
    });
  }

  return {
    feed,
    documents,
    recognitions: content.rewards.map((row) => ({
      id: row.id, siteId: row.siteId, altText: row.title, imageUrl: row.imageUrl, isPublished: true, createdAt: row.createdAt,
      employeeName: row.recipientName, designation: row.designation, rewardFor: row.description ?? row.title
    })),
    training: content.training.map(trainingMaterial),
    alerts: content.alerts.map((row) => ({
      id: row.id, siteId: row.siteId, category: alertCategoryLabel(row.categoryKey), title: row.title, date: row.occurredAt,
      site: row.siteName ?? '', area: row.area ?? '', description: row.description, rootCause: row.rootCause ?? '',
      immediateActions: row.immediateActions, correctiveActions: row.correctiveActions, lessonsLearned: row.lessonsLearned
    }))
  };
}

/** Attach each site's published rules: its own first, then the company-wide ones. */
export function sitesWithRules(sites: readonly Site[], content: PublicContent | null): Site[] {
  if (!content) return [...sites];
  return sites.map((site) => {
    const own = content.lifeSavingRules.filter((rule) => rule.siteId === site.id);
    const shared = content.lifeSavingRules.filter((rule) => rule.siteId === null);
    const rules: LifeSavingRule[] = [...own, ...shared].map((rule) => ({ title: rule.title, text: rule.text, scope: 'site' }));
    return { ...site, lifeSavingRules: rules };
  });
}
