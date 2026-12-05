import type {
  ContactExtractorInput,
  DomainEntry,
  NormalizedTarget,
  ValidatedContactOptions,
} from '../core/types.js';

export class InputValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InputValidationError';
  }
}

const TWO_PART_PUBLIC_SUFFIXES = new Set([
  'co.uk',
  'org.uk',
  'ac.uk',
  'gov.uk',
  'me.uk',
  'net.uk',
  'com.au',
  'net.au',
  'org.au',
  'edu.au',
  'gov.au',
  'co.jp',
  'ne.jp',
  'or.jp',
  'ac.jp',
  'com.br',
  'net.br',
  'org.br',
  'com.mx',
  'co.in',
  'net.in',
  'org.in',
  'co.nz',
  'net.nz',
  'org.nz',
  'co.za',
  'com.sg',
  'com.hk',
  'com.tr',
  'co.kr',
  'com.ar',
  'com.cn',
  'org.cn',
  'net.cn',
  'co.id',
  'com.tw',
  'com.ua',
  'co.il',
  'com.pl',
  'com.es',
]);

const HOSTNAME_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

function parseOptionalInt(
  value: unknown,
  field: string,
  min: number,
  max: number,
): number | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new InputValidationError(
      `Invalid "${field}": expected an integer between ${min} and ${max}. Received: ${JSON.stringify(value)}.`,
    );
  }
  return value;
}

function extractEntryString(entry: DomainEntry, idx: number): string {
  if (typeof entry === 'string') {
    return entry.trim();
  }
  if (entry && typeof entry === 'object') {
    if (typeof entry.domain === 'string') return entry.domain.trim();
    if (typeof entry.url === 'string') return entry.url.trim();
  }
  throw new InputValidationError(
    `Invalid "domains[${idx}]": expected a domain/URL string or {"domain": "example.com"} object.`,
  );
}

/**
 * Extracts the registrable apex domain (e.g. app.company.co.uk -> company.co.uk).
 */
export function extractApexDomain(hostname: string): string {
  const parts = hostname.toLowerCase().split('.').filter(Boolean);
  if (parts.length <= 2) {
    return parts.join('.');
  }
  const lastTwo = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
  if (TWO_PART_PUBLIC_SUFFIXES.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return parts.slice(-2).join('.');
}

/**
 * Normalizes a raw domain, email address, or HTTP/HTTPS URL into a clean lowercase hostname.
 */
export function normalizeDomain(rawInput: string): { domain: string; apexDomain: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new InputValidationError('Domain entry cannot be empty.');
  }

  let candidate = trimmed;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(candidate);
    } catch {
      throw new InputValidationError(
        `Invalid URL "${rawInput}": provide a valid domain or HTTP/HTTPS URL such as "apify.com".`,
      );
    }
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new InputValidationError(
        `Unsupported protocol "${parsedUrl.protocol}" in "${rawInput}": only domain names and http(s):// URLs are supported.`,
      );
    }
    candidate = parsedUrl.hostname;
  } else {
    if (candidate.includes('@') && !candidate.includes('/')) {
      const atIdx = candidate.lastIndexOf('@');
      candidate = candidate.slice(atIdx + 1);
    }
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(`https://${candidate}`);
    } catch {
      throw new InputValidationError(
        `Invalid domain "${rawInput}": provide a valid domain or URL such as "apify.com".`,
      );
    }
    candidate = parsedUrl.hostname;
  }

  let domain = candidate.toLowerCase().replace(/\.+$/, '');
  if (domain.startsWith('www.') && domain.split('.').length >= 3) {
    domain = domain.slice(4);
  }

  const labels = domain.split('.');
  if (
    labels.length < 2 ||
    domain.length > 253 ||
    labels.some((label) => !HOSTNAME_LABEL_RE.test(label)) ||
    /^\d+$/.test(labels[labels.length - 1])
  ) {
    throw new InputValidationError(
      `Invalid domain "${rawInput}": "${domain}" is not a valid public DNS hostname.`,
    );
  }

  return {
    domain,
    apexDomain: extractApexDomain(domain),
  };
}

export const DEFAULT_DOMAINS: readonly string[] = [
  'apify.com',
  'posthog.com',
  'basecamp.com',
  'supabase.com',
  'resend.com',
];

/**
 * Validates and normalizes Actor input, deduplicating domains and applying maxDomains cap.
 */
export function validateInput(
  raw: ContactExtractorInput | null | undefined,
): ValidatedContactOptions {
  if (raw !== undefined && raw !== null && typeof raw !== 'object') {
    throw new InputValidationError(
      'Invalid input: expected a JSON object, e.g. {"domains": ["apify.com", "posthog.com"]}.',
    );
  }

  const input = raw ?? {};
  const maxDomains = parseOptionalInt(input.maxDomains, 'maxDomains', 1, 5000) ?? 50;
  const maxPagesPerDomain =
    parseOptionalInt(input.maxPagesPerDomain, 'maxPagesPerDomain', 1, 10) ?? 4;
  const includeSubpages =
    input.includeSubpages === undefined ? true : Boolean(input.includeSubpages);
  const includeStructuredData =
    input.includeStructuredData === undefined ? true : Boolean(input.includeStructuredData);
  const includeDetailedMatches =
    input.includeDetailedMatches === undefined ? true : Boolean(input.includeDetailedMatches);
  const concurrency = parseOptionalInt(input.concurrency, 'concurrency', 1, 12) ?? 3;
  const timeoutMs = parseOptionalInt(input.timeoutMs, 'timeoutMs', 2000, 30000) ?? 8000;

  const targets: NormalizedTarget[] = [];
  const seen = new Set<string>();

  const domainEntries: DomainEntry[] | undefined =
    input.domains !== undefined ? input.domains : [...DEFAULT_DOMAINS];

  if (!Array.isArray(domainEntries)) {
    throw new InputValidationError(
      'Invalid "domains": expected an array of domains or URLs, e.g. ["apify.com", "https://posthog.com"].',
    );
  }

  domainEntries.forEach((entry, idx) => {
    const rawValue = extractEntryString(entry, idx);
    if (!rawValue) return;
    const { domain, apexDomain } = normalizeDomain(rawValue);
    if (!seen.has(domain)) {
      seen.add(domain);
      targets.push({ inputValue: rawValue, domain, apexDomain });
    }
  });

  return {
    targets: targets.slice(0, maxDomains),
    maxDomains,
    maxPagesPerDomain,
    includeSubpages,
    includeStructuredData,
    includeDetailedMatches,
    concurrency,
    timeoutMs,
  };
}
