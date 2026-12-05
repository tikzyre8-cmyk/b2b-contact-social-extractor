# n8n Showcase Post: Zero-Browser B2B Lead Contact, Role Email & Social Profile Enrichment at \$2/1k Domains

**Title:** Free n8n Template: Enrich Company Domains with Role/Personal Emails, Phones, 7 Social Networks & JSON-LD HQ Addresses (128 MB RAM)

RevOps, sales ops, and cold-outreach builders often burn massive credits on heavyweight headless-browser scrapers just to pull a prospect's `/contact`, `/about`, and `/legal` pages—or end up with `hero@2x.png` and `@sentry.io` false positives inside their CRM.

I built an importable n8n template (`n8n_workflow.json`) powered by **[B2B Contact, Email, Phone & Social Profile Extractor](https://apify.com/deliberate_gratitude_shj/b2b-contact-social-extractor)** (Actor ID: `KcK0HeoGaOza1Jb5Q`) in pure Node.js + Cheerio at **\$2.00 / 1,000 domains** (`$0.002 / domain`, `$0` start fee):

1. Accepts raw domains or full URLs (auto-normalized & deduplicated).
2. Crawls the homepage plus auto-discovered `/contact`, `/contact-us`, `/about`, `/about-us`, `/team`, `/imprint`, and `/legal` pages (up to `maxPagesPerDomain`, default `4`).
3. Extracts deduplicated emails (strictly filtering `.png`/`.jpg`/`sentry.io`/`wixpress.com`/`example.com` and tagging `role` vs. `personal`), normalized phones, 7 social networks (`LinkedIn`, `X/Twitter`, `Instagram`, `Facebook`, `YouTube`, `GitHub`, `TikTok`), and `Organization`/`LocalBusiness` JSON-LD addresses.
4. Splits leads automatically into:
   - **Direct Email Branch:** Formats `primaryEmail`, `roleEmails`, `personalEmails`, `phones`, `linkedinUrl`, and JSON-LD HQ address for HubSpot, Attio, Airtable, or Google Sheets.
   - **Social / Phone Outreach Branch:** Routes email-less domains with LinkedIn/X profiles and phone numbers for multi-channel outreach.

### Setup (2 Minutes)
1. Import `n8n_workflow.json` into n8n.
2. Add an HTTP Query Auth credential (`token=<YOUR_APIFY_TOKEN>`) to **Run B2B Contact Extractor (Apify KcK0HeoGaOza1Jb5Q)**.
3. Pass your domain list into `domains` and execute!
