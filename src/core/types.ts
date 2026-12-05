export type DomainEntry = string | { domain?: string; url?: string };

export interface ContactExtractorInput {
  domains?: DomainEntry[];
  maxDomains?: number;
  maxPagesPerDomain?: number;
  includeSubpages?: boolean;
  includeStructuredData?: boolean;
  includeDetailedMatches?: boolean;
  concurrency?: number;
  timeoutMs?: number;
}

export interface NormalizedTarget {
  inputValue: string;
  domain: string;
  apexDomain: string;
}

export interface ValidatedContactOptions {
  targets: NormalizedTarget[];
  maxDomains: number;
  maxPagesPerDomain: number;
  includeSubpages: boolean;
  includeStructuredData: boolean;
  includeDetailedMatches: boolean;
  concurrency: number;
  timeoutMs: number;
}

export type EmailKind = 'role' | 'personal';

export interface EmailDetail {
  email: string;
  type: EmailKind;
  roleCategory: string | null;
  isSameDomain: boolean;
  sources: string[];
}

export interface PhoneDetail {
  phone: string;
  normalized: string;
  sources: string[];
}

export interface SocialProfiles {
  linkedin: string[];
  twitter: string[];
  instagram: string[];
  facebook: string[];
  youtube: string[];
  github: string[];
  tiktok: string[];
}

export interface StructuredAddress {
  streetAddress: string | null;
  addressLocality: string | null;
  addressRegion: string | null;
  postalCode: string | null;
  addressCountry: string | null;
  formatted: string | null;
}

export interface StructuredContactPoint {
  contactType: string | null;
  telephone: string | null;
  email: string | null;
  areaServed: string | null;
  availableLanguage: string | null;
}

export interface StructuredOrganizationData {
  organizationName: string | null;
  legalName: string | null;
  type: string | null;
  description: string | null;
  url: string | null;
  logo: string | null;
  foundingDate: string | null;
  numberOfEmployees: string | null;
  telephone: string | null;
  email: string | null;
  address: StructuredAddress | null;
  contactPoints: StructuredContactPoint[];
  sameAs: string[];
}

export interface PageExtractionResult {
  url: string;
  finalUrl: string;
  statusCode: number;
  title: string | null;
  siteName: string | null;
  metaDescription: string | null;
  emails: Array<{ email: string; sourceUrl: string }>;
  phones: Array<{ phone: string; normalized: string; sourceUrl: string }>;
  socials: SocialProfiles;
  structuredOrgs: StructuredOrganizationData[];
  discoveredLinks: string[];
}

export interface DomainContactResult {
  domain: string;
  apexDomain: string;
  inputValue: string;
  reachable: boolean;
  httpStatusCode: number | null;
  finalUrl: string | null;
  companyName: string | null;
  metaDescription: string | null;
  primaryEmail: string | null;
  emails: string[];
  roleEmails: string[];
  personalEmails: string[];
  emailsDetailed?: EmailDetail[];
  phones: string[];
  phonesDetailed?: PhoneDetail[];
  linkedinUrl: string | null;
  twitterUrl: string | null;
  socials: SocialProfiles;
  socialLinksCount: number;
  structuredData: StructuredOrganizationData | null;
  pagesCrawledCount: number;
  pagesCrawled: string[];
  crawlDurationMs: number;
  errors: string[];
  extractedAt: string;
}

export interface RunSummary {
  domainsRequested: number;
  domainsExtracted: number;
  reachableDomains: number;
  domainsWithEmails: number;
  domainsWithPhones: number;
  domainsWithSocials: number;
  totalEmailsExtracted: number;
  totalPhonesExtracted: number;
  totalSocialLinksExtracted: number;
  totalPagesCrawled: number;
  durationMs: number;
}
