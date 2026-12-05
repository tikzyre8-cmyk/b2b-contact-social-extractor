import {
  STANDARD_HIGH_VALUE_PATHS,
  classifyEmail,
  cleanTitleToCompanyName,
  extractPageContacts,
} from './extractors.js';
import type {
  DomainContactResult,
  EmailDetail,
  NormalizedTarget,
  PageExtractionResult,
  PhoneDetail,
  RunSummary,
  SocialProfiles,
  StructuredOrganizationData,
  ValidatedContactOptions,
} from './types.js';
import { fetchHomepageWithFallbacks, fetchHtmlPage } from '../utils/http.js';

function normalizePathKey(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    return `${parsed.hostname.replace(/^www\./, '').toLowerCase()}${pathname.toLowerCase()}`;
  } catch {
    return rawUrl.toLowerCase();
  }
}

function mergeStructuredOrganizations(
  orgs: StructuredOrganizationData[],
): StructuredOrganizationData | null {
  if (orgs.length === 0) return null;

  const sorted = [...orgs].sort((a, b) => {
    const scoreA =
      (a.address ? 4 : 0) +
      (a.contactPoints.length > 0 ? 3 : 0) +
      (a.legalName ? 2 : 0) +
      (a.organizationName ? 1 : 0);
    const scoreB =
      (b.address ? 4 : 0) +
      (b.contactPoints.length > 0 ? 3 : 0) +
      (b.legalName ? 2 : 0) +
      (b.organizationName ? 1 : 0);
    return scoreB - scoreA;
  });

  const primary = { ...sorted[0] };
  const seenContactKeys = new Set(
    primary.contactPoints.map(
      (cp) => `${cp.contactType ?? ''}|${cp.telephone ?? ''}|${cp.email ?? ''}`,
    ),
  );
  const sameAsSet = new Set(primary.sameAs);

  for (const other of sorted.slice(1)) {
    primary.organizationName ??= other.organizationName;
    primary.legalName ??= other.legalName;
    primary.description ??= other.description;
    primary.url ??= other.url;
    primary.logo ??= other.logo;
    primary.foundingDate ??= other.foundingDate;
    primary.numberOfEmployees ??= other.numberOfEmployees;
    primary.telephone ??= other.telephone;
    primary.email ??= other.email;
    primary.address ??= other.address;

    for (const cp of other.contactPoints) {
      const key = `${cp.contactType ?? ''}|${cp.telephone ?? ''}|${cp.email ?? ''}`;
      if (!seenContactKeys.has(key)) {
        seenContactKeys.add(key);
        primary.contactPoints.push(cp);
      }
    }
    for (const link of other.sameAs) {
      sameAsSet.add(link);
    }
  }

  primary.sameAs = [...sameAsSet];
  return primary;
}

async function crawlSingleDomain(
  target: NormalizedTarget,
  options: ValidatedContactOptions,
): Promise<DomainContactResult> {
  const startedAt = Date.now();
  const errors: string[] = [];

  const homepageFetch = await fetchHomepageWithFallbacks(target.domain, options.timeoutMs);

  if (!homepageFetch.ok || !homepageFetch.html) {
    if (homepageFetch.error) {
      errors.push(`Homepage (${homepageFetch.requestedUrl}): ${homepageFetch.error}`);
    }
    return {
      domain: target.domain,
      apexDomain: target.apexDomain,
      inputValue: target.inputValue,
      reachable: false,
      httpStatusCode: homepageFetch.statusCode,
      finalUrl: homepageFetch.finalUrl,
      companyName: null,
      metaDescription: null,
      primaryEmail: null,
      emails: [],
      roleEmails: [],
      personalEmails: [],
      ...(options.includeDetailedMatches ? { emailsDetailed: [], phonesDetailed: [] } : {}),
      phones: [],
      linkedinUrl: null,
      twitterUrl: null,
      socials: {
        linkedin: [],
        twitter: [],
        instagram: [],
        facebook: [],
        youtube: [],
        github: [],
        tiktok: [],
      },
      socialLinksCount: 0,
      structuredData: null,
      pagesCrawledCount: 0,
      pagesCrawled: [],
      crawlDurationMs: Date.now() - startedAt,
      errors,
      extractedAt: new Date().toISOString(),
    };
  }

  const homepageParsed = extractPageContacts(
    homepageFetch.html,
    homepageFetch.requestedUrl,
    homepageFetch.finalUrl,
    homepageFetch.statusCode ?? 200,
    target.apexDomain,
    { includeStructuredData: options.includeStructuredData },
  );

  const crawledPages: PageExtractionResult[] = [homepageParsed];
  const visitedKeys = new Set<string>([
    normalizePathKey(homepageFetch.requestedUrl),
    normalizePathKey(homepageFetch.finalUrl),
  ]);

  if (options.includeSubpages && options.maxPagesPerDomain > 1) {
    const baseOrigin = new URL(homepageFetch.finalUrl).origin;
    const candidateQueue: string[] = [];
    const queuedKeys = new Set<string>(visitedKeys);

    const enqueueCandidate = (candidateUrl: string) => {
      const key = normalizePathKey(candidateUrl);
      if (queuedKeys.has(key)) return;
      queuedKeys.add(key);
      candidateQueue.push(candidateUrl);
    };

    // Prioritize auto-discovered high-value links from homepage first
    for (const link of homepageParsed.discoveredLinks) {
      enqueueCandidate(link);
    }
    // Add standard fallback high-value paths in case nav links omit them
    for (const path of STANDARD_HIGH_VALUE_PATHS) {
      enqueueCandidate(`${baseOrigin}${path}`);
    }

    const maxExtraPages = options.maxPagesPerDomain - 1;
    const maxAttempts = Math.min(candidateQueue.length, maxExtraPages + 4);
    let successfulSubpages = 0;

    // Fetch in small batches of 2 for speed while respecting maxPagesPerDomain strictly
    let idx = 0;
    while (successfulSubpages < maxExtraPages && idx < maxAttempts) {
      const remainingNeeded = maxExtraPages - successfulSubpages;
      const batchSize = Math.min(2, remainingNeeded, maxAttempts - idx);
      const batchUrls = candidateQueue.slice(idx, idx + batchSize);
      idx += batchSize;

      const batchResults = await Promise.all(
        batchUrls.map((url) => fetchHtmlPage(url, options.timeoutMs)),
      );

      for (const res of batchResults) {
        const finalKey = normalizePathKey(res.finalUrl);
        if (res.ok && res.html && !visitedKeys.has(finalKey)) {
          visitedKeys.add(finalKey);
          crawledPages.push(
            extractPageContacts(
              res.html,
              res.requestedUrl,
              res.finalUrl,
              res.statusCode ?? 200,
              target.apexDomain,
              { includeStructuredData: options.includeStructuredData },
            ),
          );
          successfulSubpages += 1;
          if (successfulSubpages >= maxExtraPages) break;
        }
      }
    }
  }

  // Aggregate emails across all crawled pages
  const emailSourceMap = new Map<string, Set<string>>();
  for (const page of crawledPages) {
    for (const item of page.emails) {
      let sources = emailSourceMap.get(item.email);
      if (!sources) {
        sources = new Set<string>();
        emailSourceMap.set(item.email, sources);
      }
      sources.add(item.sourceUrl);
    }
  }

  const emailsDetailed: EmailDetail[] = [...emailSourceMap.entries()]
    .map(([email, sources]) => {
      const classification = classifyEmail(email, target.apexDomain);
      return {
        email,
        type: classification.type,
        roleCategory: classification.roleCategory,
        isSameDomain: classification.isSameDomain,
        sources: [...sources],
      };
    })
    .sort((a, b) => {
      if (a.isSameDomain !== b.isSameDomain) return a.isSameDomain ? -1 : 1;
      const aAuto = a.roleCategory === 'automated' ? 1 : 0;
      const bAuto = b.roleCategory === 'automated' ? 1 : 0;
      if (aAuto !== bAuto) return aAuto - bAuto;
      if (a.type !== b.type) return a.type === 'role' ? -1 : 1;
      return b.sources.length - a.sources.length;
    });

  const emails = emailsDetailed.map((e) => e.email);
  const roleEmails = emailsDetailed.filter((e) => e.type === 'role').map((e) => e.email);
  const personalEmails = emailsDetailed.filter((e) => e.type === 'personal').map((e) => e.email);
  const primaryEmail = emails[0] ?? null;

  // Aggregate phones across all crawled pages
  const phoneMap = new Map<string, { phone: string; sources: Set<string> }>();
  for (const page of crawledPages) {
    for (const item of page.phones) {
      let existing = phoneMap.get(item.normalized);
      if (!existing) {
        existing = { phone: item.phone, sources: new Set<string>() };
        phoneMap.set(item.normalized, existing);
      }
      existing.sources.add(item.sourceUrl);
    }
  }

  const phonesDetailed: PhoneDetail[] = [...phoneMap.entries()].map(([normalized, data]) => ({
    phone: data.phone,
    normalized,
    sources: [...data.sources],
  }));
  const phones = phonesDetailed.map((p) => p.phone);

  // Aggregate social profiles across all crawled pages
  const socials: SocialProfiles = {
    linkedin: [],
    twitter: [],
    instagram: [],
    facebook: [],
    youtube: [],
    github: [],
    tiktok: [],
  };
  const socialPlatforms = Object.keys(socials) as Array<keyof SocialProfiles>;
  for (const platform of socialPlatforms) {
    const seen = new Set<string>();
    for (const page of crawledPages) {
      for (const url of page.socials[platform]) {
        // Deduplicate twitter.com/<handle> and x.com/<handle> under the same lowercase handle
        const key =
          platform === 'twitter'
            ? url.replace(/^https?:\/\/(?:twitter\.com|x\.com)\//i, '').toLowerCase()
            : url.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          socials[platform].push(url);
        }
      }
    }
  }

  const socialLinksCount = socialPlatforms.reduce((sum, p) => sum + socials[p].length, 0);

  // Aggregate structured Organization / LocalBusiness JSON-LD
  const allOrgs = crawledPages.flatMap((page) => page.structuredOrgs);
  const structuredData = options.includeStructuredData ? mergeStructuredOrganizations(allOrgs) : null;

  const companyName =
    structuredData?.organizationName ??
    homepageParsed.siteName ??
    cleanTitleToCompanyName(homepageParsed.title) ??
    target.domain;

  const metaDescription =
    homepageParsed.metaDescription ??
    structuredData?.description ??
    crawledPages.find((p) => p.metaDescription)?.metaDescription ??
    null;

  const pagesCrawled = crawledPages.map((p) => p.finalUrl);

  return {
    domain: target.domain,
    apexDomain: target.apexDomain,
    inputValue: target.inputValue,
    reachable: true,
    httpStatusCode: homepageFetch.statusCode,
    finalUrl: homepageFetch.finalUrl,
    companyName,
    metaDescription,
    primaryEmail,
    emails,
    roleEmails,
    personalEmails,
    ...(options.includeDetailedMatches ? { emailsDetailed, phonesDetailed } : {}),
    phones,
    linkedinUrl: socials.linkedin[0] ?? null,
    twitterUrl: socials.twitter[0] ?? null,
    socials,
    socialLinksCount,
    structuredData,
    pagesCrawledCount: pagesCrawled.length,
    pagesCrawled,
    crawlDurationMs: Date.now() - startedAt,
    errors,
    extractedAt: new Date().toISOString(),
  };
}

/**
 * Crawls all normalized target domains with bounded concurrency and summarizes extraction telemetry.
 */
export async function extractB2BContacts(
  options: ValidatedContactOptions,
): Promise<{ results: DomainContactResult[]; summary: RunSummary }> {
  const startedAt = Date.now();
  const { targets, concurrency } = options;
  const results = new Array<DomainContactResult>(targets.length);

  let cursor = 0;
  const workerCount = Math.min(concurrency, targets.length);

  const workers = Array.from({ length: workerCount }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= targets.length) break;
      results[idx] = await crawlSingleDomain(targets[idx], options);
    }
  });

  await Promise.all(workers);

  const summary: RunSummary = {
    domainsRequested: targets.length,
    domainsExtracted: results.length,
    reachableDomains: results.filter((r) => r.reachable).length,
    domainsWithEmails: results.filter((r) => r.emails.length > 0).length,
    domainsWithPhones: results.filter((r) => r.phones.length > 0).length,
    domainsWithSocials: results.filter((r) => r.socialLinksCount > 0).length,
    totalEmailsExtracted: results.reduce((sum, r) => sum + r.emails.length, 0),
    totalPhonesExtracted: results.reduce((sum, r) => sum + r.phones.length, 0),
    totalSocialLinksExtracted: results.reduce((sum, r) => sum + r.socialLinksCount, 0),
    totalPagesCrawled: results.reduce((sum, r) => sum + r.pagesCrawledCount, 0),
    durationMs: Date.now() - startedAt,
  };

  return { results, summary };
}
