import * as cheerio from 'cheerio';
import type {
  EmailKind,
  PageExtractionResult,
  SocialProfiles,
  StructuredAddress,
  StructuredContactPoint,
  StructuredOrganizationData,
} from './types.js';
import { extractApexDomain } from '../utils/validate.js';

const ASSET_EXTENSION_RE =
  /\.(?:png|jpe?g|gif|svg|webp|ico|bmp|tiff?|avif|css|js|mjs|cjs|jsx|ts|tsx|woff2?|ttf|eot|otf|pdf|zip|gz|tar|rar|7z|mp4|mp3|wav|ogg|webm|avi|mov|xml|json|map|wasm|php|asp|aspx)$/i;

const JUNK_EMAIL_DOMAINS = new Set([
  'sentry.io',
  'ingest.sentry.io',
  'sentry.wixpress.com',
  'sentry-next.wixpress.com',
  'wixpress.com',
  'wix.com',
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'domain.com',
  'yourdomain.com',
  'yoursite.com',
  'company.com',
  'email.com',
  'placeholder.com',
  'localhost',
  'schema.org',
  'w3.org',
  'creativecommons.org',
  'googleapis.com',
  'gstatic.com',
  'gravatar.com',
  'duckduckgo.com',
  'noreply.github.com',
  'users.noreply.github.com',
  'acme.com',
  'acme.org',
  'foo.com',
  'bar.com',
]);

const JUNK_LOCAL_PARTS = new Set([
  'yourname',
  'your-name',
  'your.name',
  'firstname.lastname',
  'name',
  'user',
  'username',
  'someone',
  'youremail',
  'your-email',
  'email',
  'example',
  'john.doe',
  'jane.doe',
  'test',
  'testing',
  'sample',
  'placeholder',
]);

const ROLE_EMAIL_CATEGORIES: Array<{ category: string; prefixes: string[] }> = [
  { category: 'sales', prefixes: ['sales', 'revenue', 'deals', 'enterprise', 'demo', 'quotes'] },
  {
    category: 'support',
    prefixes: ['support', 'help', 'helpdesk', 'service', 'customerservice', 'care', 'concierge', 'desk'],
  },
  {
    category: 'info',
    prefixes: ['info', 'contact', 'hello', 'hi', 'hey', 'general', 'enquiries', 'inquiries', 'mail', 'office', 'team'],
  },
  { category: 'press', prefixes: ['press', 'media', 'pr', 'news', 'comms', 'communications'] },
  { category: 'hr', prefixes: ['hr', 'jobs', 'careers', 'recruiting', 'recruitment', 'talent', 'people'] },
  { category: 'legal', prefixes: ['legal', 'privacy', 'dpo', 'compliance', 'gdpr', 'dmca', 'copyright'] },
  { category: 'security', prefixes: ['security', 'infosec', 'abuse', 'postmaster', 'hostmaster', 'webmaster'] },
  { category: 'billing', prefixes: ['billing', 'accounts', 'accounting', 'finance', 'invoices', 'ap', 'ar'] },
  { category: 'marketing', prefixes: ['marketing', 'growth', 'events', 'community', 'social'] },
  { category: 'partnership', prefixes: ['partners', 'partnerships', 'bizdev', 'bd', 'alliances', 'affiliate'] },
  { category: 'executive', prefixes: ['founders', 'founder', 'ceo', 'exec', 'admin'] },
  { category: 'automated', prefixes: ['noreply', 'no-reply', 'donotreply', 'do-not-reply', 'notifications', 'mailer'] },
];

const EMAIL_TEXT_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,24}/g;
const EMAIL_STRICT_RE = /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

const PHONE_TEXT_RE =
  /(?:(?:\+|00)\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?\d{2,4}[\s.-]?\d{3,4}(?:[\s.-]?\d{1,4})?|\+\d{1,3}[\s.-]?\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{3,4}(?:[\s.-]?\d{1,4})?)/g;

const HIGH_VALUE_PATH_SCORES: Array<{ pattern: RegExp; score: number }> = [
  { pattern: /^\/contact(?:-us)?\/?$/i, score: 100 },
  { pattern: /\/contact(?:-us)?(?:\/|$)/i, score: 90 },
  { pattern: /^\/about(?:-us)?\/?$/i, score: 85 },
  { pattern: /\/about(?:-us)?(?:\/|$)/i, score: 75 },
  { pattern: /^\/team\/?$/i, score: 70 },
  { pattern: /\/(?:team|leadership|people|company)(?:\/|$)/i, score: 65 },
  { pattern: /^\/imprint\/?$/i, score: 62 },
  { pattern: /\/(?:imprint|impressum)(?:\/|$)/i, score: 60 },
  { pattern: /^\/legal\/?$/i, score: 55 },
  { pattern: /\/(?:legal|support|get-in-touch|reach-us)(?:\/|$)/i, score: 50 },
];

export const STANDARD_HIGH_VALUE_PATHS = [
  '/contact',
  '/contact-us',
  '/about',
  '/about-us',
  '/team',
  '/imprint',
  '/legal',
];

/**
 * Decodes Cloudflare's XOR-obfuscated data-cfemail hex string.
 */
export function decodeCloudflareEmail(hex: string): string | null {
  const clean = hex.trim();
  if (!/^[0-9a-fA-F]{4,}$/.test(clean) || clean.length % 2 !== 0) return null;
  const key = Number.parseInt(clean.slice(0, 2), 16);
  let decoded = '';
  for (let i = 2; i < clean.length; i += 2) {
    const code = Number.parseInt(clean.slice(i, i + 2), 16) ^ key;
    decoded += String.fromCharCode(code);
  }
  return decoded;
}

/**
 * Validates and normalizes an email address, filtering out asset filenames and junk/tracker domains.
 */
export function sanitizeEmail(raw: string, targetApexDomain?: string): string | null {
  let cleaned = raw
    .trim()
    .replace(/^mailto:/i, '')
    .split('?')[0]
    .split('#')[0];

  try {
    cleaned = decodeURIComponent(cleaned);
  } catch {
    // Keep raw string if malformed URI component.
  }

  cleaned = cleaned
    .trim()
    .replace(/^[<("'`\s,;:|]+/, '')
    .replace(/[>)"'`\s,;:|.!?]+$/, '')
    .toLowerCase();

  if (!cleaned || cleaned.length > 120 || cleaned.includes('..')) return null;
  if (ASSET_EXTENSION_RE.test(cleaned)) return null;
  if (!EMAIL_STRICT_RE.test(cleaned)) return null;

  const [localPart, domainPart] = cleaned.split('@');
  if (!localPart || !domainPart) return null;
  const domainLabels = domainPart.split('.');
  const tld = domainLabels[domainLabels.length - 1] ?? '';
  if (tld.length < 2 || tld.length > 14) return null;
  if (/^\d+x$/i.test(domainLabels[0] ?? '')) return null;

  const emailApex = extractApexDomain(domainPart);
  if (!targetApexDomain || emailApex !== targetApexDomain) {
    if (JUNK_EMAIL_DOMAINS.has(domainPart)) return null;

    for (const junk of JUNK_EMAIL_DOMAINS) {
      if (domainPart.endsWith(`.${junk}`)) return null;
    }
  }

  if (JUNK_LOCAL_PARTS.has(localPart) && (domainPart === 'domain.com' || domainPart === 'company.com')) {
    return null;
  }
  if (localPart === 'yourname' || localPart === 'youremail' || localPart === 'firstname.lastname') {
    return null;
  }

  // Filter hex-hash sentry/tracking addresses like 4a9e8b7c6d5e4f3a2b1c@o12345.ingest.sentry.io
  if (/^[0-9a-f]{24,}$/i.test(localPart)) return null;

  return cleaned;
}

/**
 * Classifies an email address as role-based or personal/general.
 */
export function classifyEmail(
  email: string,
  targetApexDomain: string,
): { type: EmailKind; roleCategory: string | null; isSameDomain: boolean } {
  const [localPart = '', domainPart = ''] = email.toLowerCase().split('@');
  const normalizedLocal = localPart.split('+')[0] ?? localPart;
  const isSameDomain = extractApexDomain(domainPart) === targetApexDomain;

  for (const group of ROLE_EMAIL_CATEGORIES) {
    for (const prefix of group.prefixes) {
      if (
        normalizedLocal === prefix ||
        normalizedLocal.startsWith(`${prefix}.`) ||
        normalizedLocal.startsWith(`${prefix}-`) ||
        normalizedLocal.startsWith(`${prefix}_`)
      ) {
        return { type: 'role', roleCategory: group.category, isSameDomain };
      }
    }
  }

  return { type: 'personal', roleCategory: null, isSameDomain };
}

/**
 * Normalizes a candidate phone string and filters false positives like dates, IDs, or repeating digits.
 */
export function sanitizePhone(raw: string): { phone: string; normalized: string } | null {
  const cleaned = raw
    .trim()
    .replace(/^tel:/i, '')
    .split(';')[0]
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return null;
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(cleaned)) return null; // ISO date
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(cleaned)) return null; // IPv4

  const hasPlus = cleaned.startsWith('+');
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;

  // Reject all identical digits (e.g. 0000000, 9999999999) or trivial sequential 1234567890
  if (/^(\d)\1+$/.test(digits)) return null;
  if (digits === '1234567890' || digits === '0123456789') return null;

  const normalized = hasPlus ? `+${digits}` : digits;
  const formatted = cleaned.replace(/[^\d+\-().\s]/g, '').replace(/\s+/g, ' ').trim();
  if (formatted.length < 7) return null;

  return { phone: formatted, normalized };
}

function emptySocialProfiles(): SocialProfiles {
  return {
    linkedin: [],
    twitter: [],
    instagram: [],
    facebook: [],
    youtube: [],
    github: [],
    tiktok: [],
  };
}

function cleanSocialUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    parsed.protocol = 'https:';
    parsed.hash = '';
    const keepParams = new URLSearchParams();
    for (const [k, v] of parsed.searchParams.entries()) {
      if (k === 'id' && parsed.hostname.includes('facebook.com')) {
        keepParams.set(k, v);
      }
    }
    parsed.search = keepParams.toString() ? `?${keepParams.toString()}` : '';
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Classifies and canonicalizes social profile URLs across 7 supported networks while filtering share links.
 */
export function classifySocialUrl(
  rawUrl: string,
): { platform: keyof SocialProfiles; url: string } | null {
  const parsed = cleanSocialUrl(rawUrl);
  if (!parsed) return null;

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  const path = parsed.pathname.replace(/\/+$/, '');
  const segments = path.split('/').filter(Boolean);

  if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
    if (segments.length < 2) return null;
    const prefix = segments[0].toLowerCase();
    if (!['company', 'in', 'school', 'showcase'].includes(prefix)) return null;
    return {
      platform: 'linkedin',
      url: `https://www.linkedin.com/${prefix}/${segments[1]}`,
    };
  }

  if (host === 'twitter.com' || host === 'x.com') {
    if (segments.length !== 1) return null;
    const handle = segments[0].toLowerCase();
    if (
      [
        'intent',
        'share',
        'home',
        'explore',
        'search',
        'hashtag',
        'i',
        'tos',
        'privacy',
        'login',
        'signup',
        'settings',
      ].includes(handle)
    ) {
      return null;
    }
    const canonicalHost = host === 'x.com' ? 'x.com' : 'twitter.com';
    return {
      platform: 'twitter',
      url: `https://${canonicalHost}/${segments[0]}`,
    };
  }

  if (host === 'instagram.com') {
    if (segments.length !== 1) return null;
    const handle = segments[0].toLowerCase();
    if (['p', 'reel', 'reels', 'explore', 'accounts', 'stories', 'tv', 'about'].includes(handle)) {
      return null;
    }
    return {
      platform: 'instagram',
      url: `https://www.instagram.com/${segments[0]}`,
    };
  }

  if (host === 'facebook.com' || host === 'fb.com') {
    if (segments.length === 0) return null;
    const first = segments[0].toLowerCase();
    if (
      [
        'sharer',
        'sharer.php',
        'share.php',
        'dialog',
        'plugins',
        'tr',
        'login',
        'login.php',
        'policies',
        'privacy',
        'help',
        'watch',
        'events',
      ].includes(first)
    ) {
      return null;
    }
    if (first === 'profile.php' && parsed.searchParams.has('id')) {
      return {
        platform: 'facebook',
        url: `https://www.facebook.com/profile.php?id=${parsed.searchParams.get('id')}`,
      };
    }
    if (first === 'pages' && segments.length >= 2) {
      return {
        platform: 'facebook',
        url: `https://www.facebook.com/pages/${segments[1]}`,
      };
    }
    if (segments.length <= 2) {
      return {
        platform: 'facebook',
        url: `https://www.facebook.com/${segments.join('/')}`,
      };
    }
    return null;
  }

  if (host === 'youtube.com' || host === 'youtu.be') {
    if (host === 'youtu.be' || segments.length === 0) return null;
    const first = segments[0].toLowerCase();
    if (first.startsWith('@')) {
      return {
        platform: 'youtube',
        url: `https://www.youtube.com/${segments[0]}`,
      };
    }
    if (['channel', 'c', 'user'].includes(first) && segments.length >= 2) {
      return {
        platform: 'youtube',
        url: `https://www.youtube.com/${first}/${segments[1]}`,
      };
    }
    return null;
  }

  if (host === 'github.com') {
    if (segments.length === 0) return null;
    const first = segments[0].toLowerCase();
    if (
      [
        'login',
        'signup',
        'join',
        'features',
        'pricing',
        'enterprise',
        'topics',
        'explore',
        'marketplace',
        'sponsors',
        'about',
        'security',
        'site',
        'settings',
        'collections',
        'trending',
      ].includes(first)
    ) {
      return null;
    }
    if (first === 'orgs' && segments.length >= 2) {
      return {
        platform: 'github',
        url: `https://github.com/${segments[1]}`,
      };
    }
    if (segments.length === 1) {
      return {
        platform: 'github',
        url: `https://github.com/${segments[0]}`,
      };
    }
    return null;
  }

  if (host === 'tiktok.com') {
    if (segments.length !== 1 || !segments[0].startsWith('@')) return null;
    return {
      platform: 'tiktok',
      url: `https://www.tiktok.com/${segments[0]}`,
    };
  }

  return null;
}

function asString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || null;
  }
  return null;
}

function asStringArray(value: unknown): string[] {
  if (typeof value === 'string') {
    const s = value.trim();
    return s ? [s] : [];
  }
  if (Array.isArray(value)) {
    return value.map((item) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean);
  }
  return [];
}

function parseAddress(raw: unknown): StructuredAddress | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    return {
      streetAddress: trimmed,
      addressLocality: null,
      addressRegion: null,
      postalCode: null,
      addressCountry: null,
      formatted: trimmed,
    };
  }
  if (typeof raw !== 'object') return null;

  const obj = raw as Record<string, unknown>;
  const streetAddress = asString(obj.streetAddress);
  const addressLocality = asString(obj.addressLocality);
  const addressRegion = asString(obj.addressRegion);
  const postalCode = asString(obj.postalCode);
  const countryRaw = obj.addressCountry;
  const addressCountry =
    typeof countryRaw === 'object' && countryRaw !== null
      ? asString((countryRaw as Record<string, unknown>).name)
      : asString(countryRaw);

  const parts = [streetAddress, addressLocality, addressRegion, postalCode, addressCountry].filter(
    (part): part is string => Boolean(part),
  );
  if (parts.length === 0) return null;

  return {
    streetAddress,
    addressLocality,
    addressRegion,
    postalCode,
    addressCountry,
    formatted: parts.join(', '),
  };
}

function parseContactPoints(raw: unknown): StructuredContactPoint[] {
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const points: StructuredContactPoint[] = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const contactType = asString(obj.contactType);
    const telephone = asString(obj.telephone);
    const email = asString(obj.email);
    const areaServedList = asStringArray(obj.areaServed);
    const langList = asStringArray(obj.availableLanguage);

    if (!contactType && !telephone && !email) continue;
    points.push({
      contactType,
      telephone,
      email,
      areaServed: areaServedList.length > 0 ? areaServedList.join(', ') : null,
      availableLanguage: langList.length > 0 ? langList.join(', ') : null,
    });
  }

  return points;
}

function collectJsonLdNodes(node: unknown, out: Array<Record<string, unknown>>): void {
  if (!node) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectJsonLdNodes(item, out);
    }
    return;
  }
  if (typeof node !== 'object') return;

  const obj = node as Record<string, unknown>;
  out.push(obj);

  if (obj['@graph']) {
    collectJsonLdNodes(obj['@graph'], out);
  }
  if (obj.publisher && typeof obj.publisher === 'object') {
    collectJsonLdNodes(obj.publisher, out);
  }
  if (obj.mainEntity && typeof obj.mainEntity === 'object') {
    collectJsonLdNodes(obj.mainEntity, out);
  }
}

const ORG_TYPES = new Set([
  'organization',
  'corporation',
  'localbusiness',
  'store',
  'professionalservice',
  'onlinebusiness',
  'medicalbusiness',
  'financialservice',
  'restaurant',
  'softwarecompany',
  'educationalorganization',
  'ngo',
  'governmentorganization',
]);

function matchesOrgType(rawType: unknown): string | null {
  const types = asStringArray(rawType);
  for (const t of types) {
    const short = t.replace(/^https?:\/\/schema\.org\//i, '').toLowerCase();
    if (ORG_TYPES.has(short)) {
      return t.replace(/^https?:\/\/schema\.org\//i, '');
    }
  }
  return null;
}

/**
 * Extracts structured Organization / LocalBusiness JSON-LD records from HTML.
 */
export function extractStructuredOrganizations($: cheerio.CheerioAPI): StructuredOrganizationData[] {
  const rawNodes: Array<Record<string, unknown>> = [];

  $('script[type="application/ld+json"]').each((_, el) => {
    const rawJson = $(el).html();
    if (!rawJson || !rawJson.trim()) return;
    try {
      const parsed = JSON.parse(rawJson);
      collectJsonLdNodes(parsed, rawNodes);
    } catch {
      // Ignore malformed JSON-LD blocks cleanly.
    }
  });

  const orgs: StructuredOrganizationData[] = [];
  for (const node of rawNodes) {
    const matchedType = matchesOrgType(node['@type']);
    if (!matchedType) continue;

    const logoRaw = node.logo;
    const logo =
      typeof logoRaw === 'object' && logoRaw !== null
        ? asString((logoRaw as Record<string, unknown>).url)
        : asString(logoRaw);

    const employeesRaw = node.numberOfEmployees;
    const numberOfEmployees =
      typeof employeesRaw === 'object' && employeesRaw !== null
        ? asString((employeesRaw as Record<string, unknown>).value) ??
          (typeof (employeesRaw as Record<string, unknown>).value === 'number'
            ? String((employeesRaw as Record<string, unknown>).value)
            : null)
        : typeof employeesRaw === 'number'
          ? String(employeesRaw)
          : asString(employeesRaw);

    orgs.push({
      organizationName: asString(node.name),
      legalName: asString(node.legalName),
      type: matchedType,
      description: asString(node.description),
      url: asString(node.url),
      logo,
      foundingDate: asString(node.foundingDate),
      numberOfEmployees,
      telephone: asString(node.telephone),
      email: asString(node.email),
      address: parseAddress(node.address),
      contactPoints: parseContactPoints(node.contactPoint),
      sameAs: asStringArray(node.sameAs),
    });
  }

  return orgs;
}

/**
 * Discovers high-value same-site contact/about/team/imprint/legal links ordered by priority.
 */
export function discoverHighValueLinks(
  $: cheerio.CheerioAPI,
  pageUrl: string,
  targetApexDomain: string,
): string[] {
  const scored = new Map<string, number>();

  $('a[href]').each((_, el) => {
    const href = $(el).attr('href')?.trim();
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) {
      return;
    }

    let resolved: URL;
    try {
      resolved = new URL(href, pageUrl);
    } catch {
      return;
    }

    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return;
    if (extractApexDomain(resolved.hostname) !== targetApexDomain) return;

    resolved.hash = '';
    resolved.search = '';
    const pathname = resolved.pathname.replace(/\/+$/, '') || '/';
    if (pathname === '/') return;
    if (ASSET_EXTENSION_RE.test(pathname)) return;

    const anchorText = $(el).text().trim().toLowerCase();
    let bestScore = 0;

    for (const rule of HIGH_VALUE_PATH_SCORES) {
      if (rule.pattern.test(pathname)) {
        bestScore = Math.max(bestScore, rule.score);
      }
    }

    if (bestScore === 0 && /^(contact|contact us|about|about us|team|imprint|legal)$/i.test(anchorText)) {
      bestScore = 60;
    }

    if (bestScore > 0) {
      const normalizedUrl = resolved.toString();
      const prev = scored.get(normalizedUrl) ?? 0;
      if (bestScore > prev) {
        scored.set(normalizedUrl, bestScore);
      }
    }
  });

  return [...scored.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([url]) => url);
}

/**
 * Derives a clean company name from page title, og:site_name, or JSON-LD metadata.
 */
export function cleanTitleToCompanyName(title: string | null): string | null {
  if (!title) return null;
  const trimmed = title.replace(/\s+/g, ' ').trim();
  if (!trimmed) return null;

  const separators = [' | ', ' — ', ' – ', ' - ', ' :: ', ': '];
  for (const sep of separators) {
    if (trimmed.includes(sep)) {
      const parts = trimmed.split(sep).map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        // Often "Company | Tagline" or "About | Company" -> pick concise non-generic part
        const first = parts[0];
        const last = parts[parts.length - 1];
        if (/^(home|about|about us|contact|contact us|team|imprint|legal)$/i.test(first) && last.length <= 45) {
          return last;
        }
        if (first.length <= 45) return first;
      }
    }
  }

  return trimmed.length <= 60 ? trimmed : trimmed.slice(0, 60).trim();
}

/**
 * Extracts emails, phones, social profiles, metadata, JSON-LD, and high-value subpage links from one HTML page.
 */
export function extractPageContacts(
  html: string,
  requestedUrl: string,
  finalUrl: string,
  statusCode: number,
  targetApexDomain: string,
  options: { includeStructuredData: boolean },
): PageExtractionResult {
  const $ = cheerio.load(html);

  const title = $('title').first().text().replace(/\s+/g, ' ').trim() || null;
  const siteName =
    $('meta[property="og:site_name"]').attr('content')?.trim() ||
    $('meta[name="application-name"]').attr('content')?.trim() ||
    null;

  const metaDescription =
    $('meta[name="description"]').attr('content')?.trim() ||
    $('meta[property="og:description"]').attr('content')?.trim() ||
    $('meta[name="twitter:description"]').attr('content')?.trim() ||
    null;

  const structuredOrgs = options.includeStructuredData ? extractStructuredOrganizations($) : [];

  const emails: Array<{ email: string; sourceUrl: string }> = [];
  const seenEmails = new Set<string>();
  const addEmail = (raw: string | null | undefined) => {
    if (!raw) return;
    const sanitized = sanitizeEmail(raw, targetApexDomain);
    if (!sanitized || seenEmails.has(sanitized)) return;
    seenEmails.add(sanitized);
    emails.push({ email: sanitized, sourceUrl: finalUrl });
  };

  const phones: Array<{ phone: string; normalized: string; sourceUrl: string }> = [];
  const seenPhoneNums = new Set<string>();
  const addPhone = (raw: string | null | undefined) => {
    if (!raw) return;
    const sanitized = sanitizePhone(raw);
    if (!sanitized || seenPhoneNums.has(sanitized.normalized)) return;
    seenPhoneNums.add(sanitized.normalized);
    phones.push({ phone: sanitized.phone, normalized: sanitized.normalized, sourceUrl: finalUrl });
  };

  const socials = emptySocialProfiles();
  const seenSocials = new Set<string>();
  const addSocial = (rawUrl: string | null | undefined) => {
    if (!rawUrl) return;
    let resolvedUrl = rawUrl.trim();
    if (resolvedUrl.startsWith('//')) {
      resolvedUrl = `https:${resolvedUrl}`;
    }
    const classified = classifySocialUrl(resolvedUrl);
    if (!classified) return;
    let dedupKey = `${classified.platform}:${classified.url.toLowerCase()}`;
    if (classified.platform === 'twitter') {
      const handle = classified.url.split('/').pop()?.toLowerCase() ?? classified.url.toLowerCase();
      dedupKey = `twitter:${handle}`;
    }
    if (seenSocials.has(dedupKey)) return;
    seenSocials.add(dedupKey);
    socials[classified.platform].push(classified.url);
  };

  // 1. Scan structured JSON-LD fields for emails, phones, and sameAs social URLs
  for (const org of structuredOrgs) {
    addEmail(org.email);
    addPhone(org.telephone);
    for (const cp of org.contactPoints) {
      addEmail(cp.email);
      addPhone(cp.telephone);
    }
    for (const link of org.sameAs) {
      addSocial(link);
    }
  }

  // 2. Scan anchor hrefs for mailto:, tel:, Cloudflare email protection, and social links
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href')?.trim();
    if (!href) return;

    if (/^mailto:/i.test(href)) {
      addEmail(href);
      return;
    }
    if (/^tel:/i.test(href)) {
      addPhone(href);
      return;
    }
    if (href.includes('/cdn-cgi/l/email-protection#')) {
      const hex = href.split('#')[1];
      if (hex) addEmail(decodeCloudflareEmail(hex));
      return;
    }
    addSocial(href);
  });

  // 3. Decode Cloudflare data-cfemail spans
  $('[data-cfemail]').each((_, el) => {
    const hex = $(el).attr('data-cfemail');
    if (hex) addEmail(decodeCloudflareEmail(hex));
  });

  // 4. Scan meta tags for social URLs
  $('meta[property="og:see_also"], link[rel="me"]').each((_, el) => {
    const content = $(el).attr('content') || $(el).attr('href');
    addSocial(content);
  });

  // 5. Discover high-value subpage links before removing non-content tags
  const discoveredLinks = discoverHighValueLinks($, finalUrl, targetApexDomain);

  // 6. Strip script/style/noscript/svg before scanning visible text for emails & phones.
  // Walk text nodes and join with spaces so adjacent elements (e.g. <td>email</td><td>label</td>) never fuse.
  $('script, style, noscript, svg, template').remove();
  const textSegments: string[] = [];
  const collectText = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const n = node as { type?: string; data?: string; children?: unknown[] };
    if (n.type === 'text' && typeof n.data === 'string') {
      const t = n.data.trim();
      if (t) textSegments.push(t);
    }
    if (Array.isArray(n.children)) {
      for (const child of n.children) {
        collectText(child);
      }
    }
  };
  for (const root of $('body').toArray()) {
    collectText(root);
  }
  const visibleText = textSegments.join(' ').replace(/\s+/g, ' ');

  const textEmailMatches = visibleText.match(EMAIL_TEXT_RE) ?? [];
  for (const match of textEmailMatches) {
    addEmail(match);
  }

  const textPhoneMatches = visibleText.match(PHONE_TEXT_RE) ?? [];
  for (const match of textPhoneMatches) {
    addPhone(match);
  }

  return {
    url: requestedUrl,
    finalUrl,
    statusCode,
    title,
    siteName,
    metaDescription,
    emails,
    phones,
    socials,
    structuredOrgs,
    discoveredLinks,
  };
}
