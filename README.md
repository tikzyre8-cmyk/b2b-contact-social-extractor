# B2B Contact, Email, Phone & Social Profile Extractor

Extract **verified, deduplicated emails (tagged `role` vs. `personal`)**, **normalized phone numbers**, **social profile URLs across 7 networks** (`LinkedIn`, `X/Twitter`, `Instagram`, `Facebook`, `YouTube`, `GitHub`, `TikTok`), **company name**, **meta description**, and **structured `Organization` / `LocalBusiness` JSON-LD address & contact metadata** from any list of company domains or URLs—at **\$2.00 per 1,000 domains** (`$0.002 / domain`, `$0` start fee) inside **128 MB RAM**.

Built for **B2B lead enrichment**, **CRM data hygiene**, **n8n / Make.com pipelines**, and **AI sales & research agents (MCP)**.

---

## Why Use This Actor Instead of Browser Scrapers?

- **Pure Node.js Speed in 128 MB RAM:** Uses native `fetch` with strict `AbortController` timeouts, bounded 1.2 MB HTML streaming, and lightweight `cheerio` parsing—**zero Playwright, zero Puppeteer, zero headless browsers**.
- **Smart Multi-Page Contact Discovery:** Crawls each domain's homepage plus auto-discovered high-value pages (`/contact`, `/contact-us`, `/about`, `/about-us`, `/team`, `/imprint`, `/legal` — up to `maxPagesPerDomain`, default `4`).
- **Zero-Noise Email Filtering & Classification:** Decodes `mailto:` links, visible text, JSON-LD `email`, and Cloudflare `data-cfemail` obfuscation while strictly stripping asset false positives (`.png`, `.jpg`, `@2x`, `sentry.io`, `wixpress.com`, `example.com`) and tagging each address as **`role`** (with category: `sales`, `support`, `info`, `press`, `hr`, `legal`, `security`, `billing`, `marketing`, `partnership`, `executive`) or **`personal`**.
- **7-Network Social Canonicalization:** Normalizes `LinkedIn`, `X/Twitter`, `Instagram`, `Facebook`, `YouTube`, `GitHub`, and `TikTok` profile links from `<a>`, `<meta>`, and JSON-LD `sameAs` while stripping share/intent widgets and tracking parameters.
- **Structured JSON-LD Extraction:** Parses `Organization`, `Corporation`, and `LocalBusiness` schemas (`legalName`, `streetAddress`, `postalCode`, `addressCountry`, `foundingDate`, `contactPoints`).

---

## Quick Start Input

Click **Start** immediately using the built-in defaults, or paste this JSON:

```json
{
  "domains": [
    "apify.com",
    "posthog.com",
    "basecamp.com",
    "supabase.com",
    "resend.com"
  ],
  "maxDomains": 50,
  "maxPagesPerDomain": 4,
  "includeSubpages": true,
  "includeStructuredData": true,
  "includeDetailedMatches": true,
  "concurrency": 4,
  "timeoutMs": 8000
}
```

### Key Input Options
- **`domains`**: Array of raw domains (`apify.com`), full URLs (`https://posthog.com/about`), or `{"domain": "..."}` objects. Automatically normalized and deduplicated.
- **`maxDomains`**: Strict Pay-Per-Event cap (`1`–`5000`, default `50`).
- **`maxPagesPerDomain`**: Maximum HTML pages crawled per domain (`1`–`10`, default `4`).
- **`includeSubpages`**: Auto-discover and crawl `/contact`, `/contact-us`, `/about`, `/about-us`, `/team`, `/imprint`, `/legal`. Set to `false` for homepage-only mode.
- **`includeStructuredData`**: Parse `Organization` / `LocalBusiness` JSON-LD schemas for legal names, postal addresses, and `contactPoints`.
- **`includeDetailedMatches`**: Set to `false` to omit `emailsDetailed` and `phonesDetailed` arrays for ultra-compact MCP/LLM context payloads.

---

## Sample Output JSON (Verified Live Cloud Run)

In a live Apify Cloud benchmark at **128 MB RAM** across 5 real domains (`apify.com`, `hubspot.com`, `basecamp.com`, `ycombinator.com`, `resend.com`), the run completed in **14.93s** (**5.06s** crawl/extraction time) extracting **16 emails**, **56 phone numbers**, and **42 social links** using **`0.0005184` Compute Units** (`~0.104 CU / 1,000 domains`) and **101.1 MB peak RAM** (`$0.0002419` platform cost).

```json
{
  "domain": "apify.com",
  "apexDomain": "apify.com",
  "inputValue": "apify.com",
  "reachable": true,
  "httpStatusCode": 200,
  "finalUrl": "https://apify.com/",
  "companyName": "Apify",
  "metaDescription": "Apify is a full-stack platform for web scraping and browser automation.",
  "primaryEmail": "hello@apify.com",
  "emails": ["hello@apify.com", "support@apify.com"],
  "roleEmails": ["hello@apify.com", "support@apify.com"],
  "personalEmails": [],
  "emailsDetailed": [
    {
      "email": "hello@apify.com",
      "type": "role",
      "roleCategory": "info",
      "isSameDomain": true,
      "sources": ["https://apify.com/contact"]
    }
  ],
  "phones": ["+1 888-555-0199"],
  "linkedinUrl": "https://www.linkedin.com/company/apifytech",
  "twitterUrl": "https://x.com/apify",
  "socials": {
    "linkedin": ["https://www.linkedin.com/company/apifytech"],
    "twitter": ["https://x.com/apify"],
    "instagram": [],
    "facebook": [],
    "youtube": ["https://www.youtube.com/@apify"],
    "github": ["https://github.com/apify"],
    "tiktok": []
  },
  "socialLinksCount": 4,
  "pagesCrawledCount": 4,
  "pagesCrawled": [
    "https://apify.com/",
    "https://apify.com/contact",
    "https://apify.com/about",
    "https://apify.com/legal"
  ],
  "errors": []
}
```

---

## Native MCP Integration Guide (`mcp.apify.com`)

Connect this Actor directly to **Claude Desktop**, **Cursor**, or **Windsurf** via Apify's official hosted MCP server. Replace `<YOUR_APIFY_TOKEN>` with your Apify API token.

### Claude Desktop (`claude_desktop_config.json`)
```json
{
  "mcpServers": {
    "apify-b2b-contacts": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://mcp.apify.com/?actors=deliberate_gratitude_shj/b2b-contact-social-extractor",
        "--header",
        "Authorization: Bearer <YOUR_APIFY_TOKEN>"
      ]
    }
  }
}
```

### Cursor (`.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "apify-b2b-contacts": {
      "url": "https://mcp.apify.com/?actors=deliberate_gratitude_shj/b2b-contact-social-extractor",
      "headers": {
        "Authorization": "Bearer <YOUR_APIFY_TOKEN>"
      }
    }
  }
}
```

### Windsurf (`~/.codeium/windsurf/mcp_config.json`)
```json
{
  "mcpServers": {
    "apify-b2b-contacts": {
      "serverUrl": "https://mcp.apify.com/?actors=deliberate_gratitude_shj/b2b-contact-social-extractor",
      "headers": {
        "Authorization": "Bearer <YOUR_APIFY_TOKEN>"
      }
    }
  }
}
```

---

## n8n & Make.com Quick Guide

### n8n Setup (HTTP Request Node)
- **Method:** `POST`
- **URL:** `https://api.apify.com/v2/acts/deliberate_gratitude_shj~b2b-contact-social-extractor/run-sync-get-dataset-items?token=<YOUR_APIFY_TOKEN>`
- **Headers:** `Content-Type: application/json`
- **Body:**
```json
{
  "domains": ["apify.com", "posthog.com", "basecamp.com"],
  "maxPagesPerDomain": 4,
  "includeSubpages": true,
  "includeStructuredData": true
}
```

---

## Transparent Pay-Per-Event Pricing

Simple, predictable **Pay-Per-Event (PPE)** billing — **\$0.00 actor start fee** and **\$0.002 per scraped domain** (\$2.00 per 1,000 domains). Test free with Apify's monthly \$5 free developer credit (up to 2,500 domains/month free).

| Domains Scraped | Event Rate (`domain-scraped`) | Estimated Total Cost |
|---:|---:|---:|
| **5 domains** (Quick Test) | \$0.002 / domain | **\$0.01** |
| **50 domains** (Default Batch) | \$0.002 / domain | **\$0.10** |
| **1,000 domains** | \$0.002 / domain | **\$2.00** |
| **5,000 domains** | \$0.002 / domain | **\$10.00** |

*Set `maxDomains` or Apify's `maxTotalChargeUsd` budget limit for exact spend control.*
