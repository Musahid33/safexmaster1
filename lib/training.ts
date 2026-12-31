/** Presentation data supplied by a future, tenant- and site-scoped training service. */
type TrainingMaterialBase = {
  id: string;
  title: string;
  description?: string | null;
  /** The published https learning link, when one has been added. */
  url?: string | null;
};
/** Formats a training module can be published in. 'document' is a legacy row with no format. */
export const TRAINING_FORMATS = ['ppt', 'pdf', 'doc', 'image', 'html'] as const;
export type TrainingFormat = (typeof TRAINING_FORMATS)[number] | 'document';

export type TrainingMaterial = TrainingMaterialBase & (
  | { type: 'video'; durationMinutes?: number | null }
  // 'document' is a published module whose file format the data source does not state.
  | { type: 'module'; format: TrainingFormat }
);

/** A null catalog means it is not connected; an empty array means no material was published. */
export type TrainingCatalog = readonly TrainingMaterial[] | null;

const MODULE_FORMATS: readonly string[] = [...TRAINING_FORMATS, 'document'];

/** Only recognized media types are placed in their corresponding sections. */
export function splitTrainingCatalog(catalog: TrainingCatalog) {
  return {
    videos: catalog?.filter((item) => item.type === 'video') ?? [],
    modules: catalog?.filter((item) => item.type === 'module' && MODULE_FORMATS.includes(item.format)) ?? []
  };
}

/**
 * Where a material link should be shown when it is previewed.
 *   embed → iframe (YouTube, Vimeo, PDF, HTML or the Office viewer for PPT/DOC)
 *   video → <video controls> for a direct video file
 *   image → <img>
 *   link  → browsers cannot preview it; open in a new tab
 */
export type TrainingPreview = {
  kind: 'embed' | 'video' | 'image' | 'link';
  /** What the preview element loads (an embed URL for YouTube/Vimeo/Office). */
  src: string;
  /** The original https link, for "Open in new tab". */
  href: string;
};

/** Only https links are ever previewed or opened. */
export function safeTrainingLink(value: string | null | undefined): string | null {
  if (typeof value !== 'string' || value.length > 2000) return null;
  try { const url = new URL(value.trim()); return url.protocol === 'https:' ? url.href : null; } catch { return null; }
}

function youtubeId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'youtu.be') return url.pathname.slice(1).split('/')[0] || null;
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') return url.searchParams.get('v');
    const match = url.pathname.match(/^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]+)/);
    return match ? match[1] : null;
  }
  return null;
}

function vimeoId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const match = url.pathname.match(/\/(\d{6,})/);
    return match ? match[1] : null;
  }
  return null;
}

/** The module format an unknown/legacy row most likely has, judged from its link. */
function formatFromLink(link: string): TrainingFormat | null {
  let path: string;
  try { path = new URL(link).pathname.toLowerCase(); } catch { return null; }
  if (/\.pdf$/.test(path)) return 'pdf';
  if (/\.(ppt|pptx)$/.test(path)) return 'ppt';
  if (/\.(doc|docx)$/.test(path)) return 'doc';
  if (/\.(png|jpe?g|webp|gif|avif)$/.test(path)) return 'image';
  if (/\.(html?|xhtml)$/.test(path)) return 'html';
  return null;
}

/**
 * How to preview one material's link. Returns null when the material has no usable https
 * link, so the viewer can say so instead of opening anything.
 */
export function trainingPreview(material: { type: 'video' | 'module'; format?: string | null; url?: string | null }): TrainingPreview | null {
  const href = safeTrainingLink(material.url);
  if (!href) return null;
  const url = new URL(href);

  if (material.type === 'video') {
    const youtube = youtubeId(url);
    if (youtube) return { kind: 'embed', src: `https://www.youtube.com/embed/${encodeURIComponent(youtube)}`, href };
    const vimeo = vimeoId(url);
    if (vimeo) return { kind: 'embed', src: `https://player.vimeo.com/video/${encodeURIComponent(vimeo)}`, href };
    if (/\.(mp4|webm|ogg|ogv|mov)$/.test(url.pathname.toLowerCase())) return { kind: 'video', src: href, href };
    return { kind: 'link', src: href, href };
  }

  const declared = typeof material.format === 'string' ? material.format : '';
  const format = declared && declared !== 'document' && (TRAINING_FORMATS as readonly string[]).includes(declared)
    ? declared
    : formatFromLink(href);
  if (format === 'image') return { kind: 'image', src: href, href };
  if (format === 'pdf' || format === 'html') return { kind: 'embed', src: href, href };
  if (format === 'ppt' || format === 'doc') {
    // Office Online previews a publicly reachable PPT/DOC link; the modal also offers the original.
    return { kind: 'embed', src: `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(href)}`, href };
  }
  return { kind: 'link', src: href, href };
}
