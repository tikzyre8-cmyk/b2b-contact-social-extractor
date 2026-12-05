# Problem-First Launch Posts (`b2b-contact-social-extractor`)

---

## 1. Dev.to Technical Engineering Article

**Title:** Extracting Clean B2B Emails, Phones, 7 Social Networks & JSON-LD Addresses in 128 MB RAM (Zero Headless Browsers)

**Tags:** `typescript`, `webdev`, `ai`, `automation`

Most B2B contact scrapers make two expensive mistakes: they boot a full Chromium instance just to read static `/contact` and `/about` pages, and they run naive email regexes over `$('body').text()` that leak `logo@2x.png`, `ingest.sentry.io`, `wixpress.com`, and fused HTML table text like `hello@company.comProduct`.

We built an open-source TypeScript + Cheerio Apify Actor ([GitHub](https://github.com/tikzyre8-cmyk/b2b-contact-social-extractor) | [Apify Store](https://apify.com/deliberate_gratitude_shj/b2b-contact-social-extractor)) that extracts clean B2B contact graphs inside a **128 MB RAM** container at **\$2.00 / 1,000 domains**:

### Key Engineering Decisions
1. **Direct Node Entrypoint + Bounded Streaming (`128 MB` RAM):** Launching via `CMD ["node", "--max-old-space-size=88", "dist/main.js"]` removes ~35 MB of `npm` parent overhead, and bounding HTML stream reads at 750 KB with sequential per-domain subpage crawling keeps peak container memory at **101.1 MB** (`35.7 MB` average).
2. **Tag-Boundary Text Extraction (Zero Fused Emails):** Instead of calling Cheerio's `$('body').text()` directly (which glues adjacent `<td>` or `<span>` nodes together into bogus TLDs like `.comproduct`), walking DOM text nodes and joining with spaces prevents element boundary bleed completely.
3. **Cloudflare `data-cfemail` Decoding + Strict Junk Filtering:** Automatically decodes XOR-obfuscated Cloudflare emails, strips asset suffixes (`.png`, `.jpg`, `.svg`, `.woff2`), blocks tracker/placeholder domains (`sentry.io`, `wixpress.com`, `example.com`), and classifies every address as **`role`** (`sales`, `support`, `info`, `legal`, `hr`, `press`, `billing`, `security`) or **`personal`**.
4. **7-Network Social Canonicalization + JSON-LD:** Extracts and canonicalizes `LinkedIn`, `X/Twitter` (deduped across `twitter.com` and `x.com` handles), `Instagram`, `Facebook`, `YouTube`, `GitHub`, and `TikTok`, alongside `Organization` / `LocalBusiness` JSON-LD `address` and `contactPoints`.

### Verified Live Apify Cloud Benchmark (128 MB RAM)
Across 5 real business domains (`apify.com`, `hubspot.com`, `basecamp.com`, `ycombinator.com`, `resend.com`, up to 4 pages/domain):
- **Total Run Time:** `14.93s` (`5.06s` extraction)
- **Peak Container RAM:** `101.1 MB` (`35.7 MB` average)
- **Extracted:** `16` verified emails, `56` phone numbers, `42` social profile URLs, and full JSON-LD addresses
- **Compute Units:** `0.0005184 CU` (`~0.104 CU / 1,000 domains`, `$0.0002419` platform cost)

### Use as a Hosted MCP Server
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

---

## 2. Reddit `r/n8n` / `r/coldemail` Post

**Title:** Built a \$2/1k pure-Node B2B Contact, Role/Personal Email, Phone & Social Extractor for n8n (128 MB RAM, zero Playwright)

If you enrich company domains in n8n or Clay, spinning up Puppeteer just to grab `/contact`, `/about`, and `/legal` pages wastes 95% of your compute—and naive regexes still dump `hero@2x.png` and `sentry.io` into your CRM.

I open-sourced a TypeScript Actor ([GitHub](https://github.com/tikzyre8-cmyk/b2b-contact-social-extractor) | [Apify Store](https://apify.com/deliberate_gratitude_shj/b2b-contact-social-extractor)) that crawls each homepage + up to 3 auto-discovered `/contact`, `/about`, `/team`, `/imprint`, `/legal` pages inside `128 MB` RAM:
- **Clean Emails (`role` vs. `personal`):** Decodes `mailto:` and Cloudflare `data-cfemail`, strips `.png`/`.jpg`/`sentry.io`/`wixpress.com`/`example.com`.
- **Phones + 7 Socials:** Normalizes `tel:`/text phones and deduplicates `LinkedIn`, `X/Twitter`, `Instagram`, `Facebook`, `YouTube`, `GitHub`, and `TikTok`.
- **JSON-LD HQ & ContactPoints:** Pulls structured `Organization` / `LocalBusiness` addresses.

Includes an importable `distribution/n8n_workflow.json` (`$0.002/domain`, `$0` start fee).

---

## 3. Reddit `r/mcp` / `r/LocalLLaMA` Post

**Title:** [Show r/mcp] B2B Contact, Email, Phone, Social & JSON-LD MCP server in 128 MB RAM (zero browser)

Published an open-source TypeScript MCP-ready Actor ([GitHub](https://github.com/tikzyre8-cmyk/b2b-contact-social-extractor) | [Apify Store](https://apify.com/deliberate_gratitude_shj/b2b-contact-social-extractor)) so AI agents can enrich company domains with verified emails (`role` vs. `personal`), phones, 7 social profiles, and JSON-LD HQ metadata in ~5s.

- **MCP Endpoint:** `https://mcp.apify.com/?actors=deliberate_gratitude_shj/b2b-contact-social-extractor`
- **Compact Mode:** Set `includeDetailedMatches: false` to keep LLM context lean.
- **Live Cloud Benchmark (128 MB RAM):** 5 domains in 14.93s (`0.0005184 CU`, 101.1 MB peak RAM).
