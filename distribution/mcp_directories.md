# MCP & Developer Directory Submission Kit (`b2b-contact-social-extractor`)

- **Actor Name:** B2B Contact, Email, Phone & Social Profile Extractor
- **Actor ID:** `KcK0HeoGaOza1Jb5Q`
- **Live Apify Store URL:** https://apify.com/deliberate_gratitude_shj/b2b-contact-social-extractor
- **GitHub Repository:** https://github.com/tikzyre8-cmyk/b2b-contact-social-extractor
- **MCP Endpoint:** `https://mcp.apify.com/?actors=deliberate_gratitude_shj/b2b-contact-social-extractor`

---

## 1. Glama.ai Submission (`https://glama.ai/mcp/connectors`)
- **Server Name:** `apify-b2b-contact-social-extractor`
- **Category:** `B2B Lead Enrichment / Marketing & Sales / Data Extraction`
- **Short Description (160 chars):**
  Zero-browser B2B contact & social MCP server: crawls homepages + /contact, /about, /team, /imprint for role/personal emails, phones, 7 socials & JSON-LD.
- **Tags:** `mcp`, `apify`, `b2b`, `lead-generation`, `email-extractor`, `contact-scraper`, `social-links`, `json-ld`, `n8n`
- **Connection Config (Remote Streamable HTTP via Apify MCP):**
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

## 2. ToolSDK / MCP Registry Entry (`toolsdk-ai/toolsdk-mcp-registry`)
- **Slug:** `apify-b2b-contact-social-extractor`
- **Repository URL:** `https://github.com/tikzyre8-cmyk/b2b-contact-social-extractor`
- **Summary:**
  Zero-browser Node.js/TypeScript MCP Actor (101 MB peak RAM) that crawls company homepages plus auto-discovered /contact, /about, /team, /imprint, and /legal pages to extract deduplicated emails (tagged role vs. personal), normalized phone numbers, 7 social network profiles, company name, meta description, and JSON-LD Organization/LocalBusiness addresses.

---

## 3. Awesome-MCP GitHub PR Entry (for `TensorBlock/awesome-mcp-servers`, `Sagargupta16/awesome-mcp-servers`)
```markdown
- [B2B Contact, Email, Phone & Social Profile Extractor](https://apify.com/deliberate_gratitude_shj/b2b-contact-social-extractor) - Zero-browser Node.js/TypeScript Actor & hosted MCP server crawling company homepages + `/contact`, `/about`, `/team`, `/imprint` in 128 MB RAM for verified emails (role vs. personal), phones, 7 social networks, and JSON-LD addresses.
```
