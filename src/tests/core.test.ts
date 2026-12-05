import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyEmail,
  classifySocialUrl,
  decodeCloudflareEmail,
  extractPageContacts,
  sanitizeEmail,
  sanitizePhone,
} from '../core/extractors.js';
import { InputValidationError, normalizeDomain, validateInput } from '../utils/validate.js';

test('normalizeDomain & validateInput normalize URLs, default on {}, deduplicate, and enforce limits', () => {
  const defaults = validateInput({});
  assert.equal(defaults.targets.length, 5);
  assert.equal(defaults.concurrency, 3);

  const explicitEmpty = validateInput({ domains: [] });
  assert.equal(explicitEmpty.targets.length, 0);

  assert.deepEqual(normalizeDomain('https://www.PostHog.com/about'), {
    domain: 'posthog.com',
    apexDomain: 'posthog.com',
  });
  assert.deepEqual(normalizeDomain('sales@acme.co.uk'), {
    domain: 'acme.co.uk',
    apexDomain: 'acme.co.uk',
  });

  const validated = validateInput({
    domains: ['https://www.apify.com/pricing', 'apify.com', 'posthog.com'],
    maxPagesPerDomain: 5,
    maxDomains: 10,
  });

  assert.equal(validated.targets.length, 2);
  assert.equal(validated.targets[0].domain, 'apify.com');
  assert.equal(validated.targets[1].domain, 'posthog.com');
  assert.equal(validated.maxPagesPerDomain, 5);

  assert.throws(
    () => validateInput({ domains: ['ftp://example.com'] }),
    InputValidationError,
  );
});

test('sanitizeEmail & classifyEmail filter asset/junk emails and tag role vs personal', () => {
  assert.equal(sanitizeEmail('hero@2x.png'), null);
  assert.equal(sanitizeEmail('banner-1200@2x.jpg'), null);
  assert.equal(sanitizeEmail('abc123@o450123.ingest.sentry.io'), null);
  assert.equal(sanitizeEmail('605a7baede844d278b89dc95ae0a9123@sentry-next.wixpress.com'), null);
  assert.equal(sanitizeEmail('john@example.com'), null);
  assert.equal(sanitizeEmail('anna@acme.com', 'resend.com'), null);
  assert.equal(sanitizeEmail('mailto:Sales@Acmerobotics.io?subject=Demo'), 'sales@acmerobotics.io');
  assert.equal(sanitizeEmail('mailto:Sales@Acme.com?subject=Demo', 'acme.com'), 'sales@acme.com');

  const role = classifyEmail('sales@acme.com', 'acme.com');
  assert.equal(role.type, 'role');
  assert.equal(role.roleCategory, 'sales');
  assert.equal(role.isSameDomain, true);

  const personal = classifyEmail('jane.doe@acme.com', 'acme.com');
  assert.equal(personal.type, 'personal');
  assert.equal(personal.roleCategory, null);
  assert.equal(personal.isSameDomain, true);
});

test('decodeCloudflareEmail decodes cfemail XOR hex strings', () => {
  // Key = 0x28, encodes "sales@acme.com"
  const key = 0x28;
  const plain = 'sales@acme.com';
  const hex =
    key.toString(16).padStart(2, '0') +
    [...plain].map((ch) => (ch.charCodeAt(0) ^ key).toString(16).padStart(2, '0')).join('');
  assert.equal(decodeCloudflareEmail(hex), 'sales@acme.com');
});

test('sanitizePhone normalizes numbers and rejects dates/IPs/repeating digits', () => {
  assert.deepEqual(sanitizePhone('tel:+1 (415) 555-0199'), {
    phone: '+1 (415) 555-0199',
    normalized: '+14155550199',
  });
  assert.equal(sanitizePhone('2026-12-05'), null);
  assert.equal(sanitizePhone('192.168.1.1'), null);
  assert.equal(sanitizePhone('0000000000'), null);
});

test('classifySocialUrl extracts all 7 platforms and filters share/intent links', () => {
  assert.deepEqual(classifySocialUrl('https://www.linkedin.com/company/apify/?utm_source=web'), {
    platform: 'linkedin',
    url: 'https://www.linkedin.com/company/apify',
  });
  assert.equal(classifySocialUrl('https://www.linkedin.com/sharing/share-offsite/?url=x'), null);
  assert.deepEqual(classifySocialUrl('https://x.com/apify?s=20'), {
    platform: 'twitter',
    url: 'https://x.com/apify',
  });
  assert.equal(classifySocialUrl('https://twitter.com/intent/tweet?text=hi'), null);
  assert.deepEqual(classifySocialUrl('https://www.instagram.com/apify/'), {
    platform: 'instagram',
    url: 'https://www.instagram.com/apify',
  });
  assert.deepEqual(classifySocialUrl('https://www.facebook.com/apifytech/'), {
    platform: 'facebook',
    url: 'https://www.facebook.com/apifytech',
  });
  assert.equal(classifySocialUrl('https://www.facebook.com/sharer/sharer.php?u=x'), null);
  assert.deepEqual(classifySocialUrl('https://www.youtube.com/@apify'), {
    platform: 'youtube',
    url: 'https://www.youtube.com/@apify',
  });
  assert.deepEqual(classifySocialUrl('https://github.com/apify'), {
    platform: 'github',
    url: 'https://github.com/apify',
  });
  assert.deepEqual(classifySocialUrl('https://www.tiktok.com/@apify'), {
    platform: 'tiktok',
    url: 'https://www.tiktok.com/@apify',
  });
});

test('extractPageContacts extracts emails, phones, socials, JSON-LD, and high-value links', () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <title>Acme Robotics | AI Warehouse Automation</title>
        <meta name="description" content="Autonomous warehouse robots for B2B logistics." />
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@type": "Organization",
            "name": "Acme Robotics Inc.",
            "legalName": "Acme Robotics Incorporated",
            "telephone": "+1-415-555-0142",
            "email": "hello@acmerobotics.io",
            "address": {
              "@type": "PostalAddress",
              "streetAddress": "500 Howard St",
              "addressLocality": "San Francisco",
              "addressRegion": "CA",
              "postalCode": "94105",
              "addressCountry": "US"
            },
            "contactPoint": {
              "@type": "ContactPoint",
              "contactType": "sales",
              "telephone": "+1-415-555-0199",
              "email": "sales@acmerobotics.io"
            },
            "sameAs": ["https://www.linkedin.com/company/acme-robotics"]
          }
        </script>
      </head>
      <body>
        <a href="/contact">Contact Us</a>
        <a href="/about">About</a>
        <a href="/team">Team</a>
        <a href="mailto:jane.smith@acmerobotics.io">Jane</a>
        <a href="https://x.com/acmerobotics">X</a>
        <a href="https://github.com/acmerobotics">GitHub</a>
        <img src="logo@2x.png" />
        <p>Reach us at support@acmerobotics.io or ignore fake@sentry.io and test@example.com.</p>
      </body>
    </html>
  `;

  const parsed = extractPageContacts(
    html,
    'https://acmerobotics.io/',
    'https://acmerobotics.io/',
    200,
    'acmerobotics.io',
    { includeStructuredData: true },
  );

  assert.equal(parsed.metaDescription, 'Autonomous warehouse robots for B2B logistics.');
  assert.deepEqual(
    parsed.emails.map((e) => e.email).sort(),
    [
      'hello@acmerobotics.io',
      'jane.smith@acmerobotics.io',
      'sales@acmerobotics.io',
      'support@acmerobotics.io',
    ],
  );
  assert.deepEqual(
    parsed.phones.map((p) => p.normalized).sort(),
    ['+14155550142', '+14155550199'],
  );
  assert.deepEqual(parsed.socials.linkedin, ['https://www.linkedin.com/company/acme-robotics']);
  assert.deepEqual(parsed.socials.twitter, ['https://x.com/acmerobotics']);
  assert.deepEqual(parsed.socials.github, ['https://github.com/acmerobotics']);
  assert.equal(parsed.structuredOrgs[0]?.address?.postalCode, '94105');
  assert.deepEqual(parsed.discoveredLinks, [
    'https://acmerobotics.io/contact',
    'https://acmerobotics.io/about',
    'https://acmerobotics.io/team',
  ]);
});

test('extractPageContacts keeps adjacent table/div tags separated so emails never fuse with labels', () => {
  const html = `
    <html><body>
      <table><tr><td>hello@realcorp.io</td><td>Product</td><td>RealCorp</td></tr></table>
      <div><span>contact@realcorp.io</span><span>Support</span></div>
    </body></html>
  `;
  const parsed = extractPageContacts(
    html,
    'https://realcorp.io/',
    'https://realcorp.io/',
    200,
    'realcorp.io',
    { includeStructuredData: false },
  );
  assert.deepEqual(
    parsed.emails.map((e) => e.email).sort(),
    ['contact@realcorp.io', 'hello@realcorp.io'],
  );
});
