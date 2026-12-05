export interface HtmlFetchResult {
  ok: boolean;
  requestedUrl: string;
  finalUrl: string;
  statusCode: number | null;
  contentType: string | null;
  html: string | null;
  error: string | null;
}

const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (compatible; ApexB2BContactBot/1.0; +https://apify.com/deliberate_gratitude_shj/b2b-contact-social-extractor)',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

const MAX_HTML_BYTES = 550_000; // 550 KB cap per page to keep peak RSS safely below 128 MB RAM

async function readBoundedText(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<string> {
  if (!body) return '';
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      const remaining = maxBytes - totalBytes;
      if (remaining <= 0) break;

      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        totalBytes += remaining;
        break;
      }

      chunks.push(value);
      totalBytes += value.byteLength;
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Ignore cancel errors on already-closed streams.
    }
  }

  return Buffer.concat(chunks, totalBytes).toString('utf8');
}

/**
 * Fetches an HTML page with a strict timeout, redirect support, and bounded body read.
 */
export async function fetchHtmlPage(url: string, timeoutMs: number): Promise<HtmlFetchResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: DEFAULT_HEADERS,
      redirect: 'follow',
      signal: controller.signal,
    });

    const contentType = response.headers.get('content-type');
    const isHtmlLike =
      !contentType ||
      contentType.toLowerCase().includes('text/html') ||
      contentType.toLowerCase().includes('application/xhtml+xml') ||
      contentType.toLowerCase().includes('text/plain');

    if (!isHtmlLike) {
      try {
        await response.body?.cancel();
      } catch {
        // Ignore stream cancel error.
      }
      return {
        ok: false,
        requestedUrl: url,
        finalUrl: response.url || url,
        statusCode: response.status,
        contentType,
        html: null,
        error: `Skipped non-HTML content-type: ${contentType}`,
      };
    }

    const html = await readBoundedText(response.body, MAX_HTML_BYTES);

    return {
      ok: response.status >= 200 && response.status < 400 && html.length > 0,
      requestedUrl: url,
      finalUrl: response.url || url,
      statusCode: response.status,
      contentType,
      html,
      error: response.status >= 400 ? `HTTP ${response.status}` : null,
    };
  } catch (error) {
    const isAbort = error instanceof Error && error.name === 'AbortError';
    const message = isAbort
      ? `HTTP request timed out after ${timeoutMs}ms`
      : error instanceof Error
        ? error.message
        : String(error);

    return {
      ok: false,
      requestedUrl: url,
      finalUrl: url,
      statusCode: null,
      contentType: null,
      html: null,
      error: message,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Attempts to fetch a domain homepage trying https://domain, https://www.domain, then http://domain.
 */
export async function fetchHomepageWithFallbacks(
  domain: string,
  timeoutMs: number,
): Promise<HtmlFetchResult> {
  const candidates = [`https://${domain}/`];
  if (!domain.startsWith('www.')) {
    candidates.push(`https://www.${domain}/`);
  }
  candidates.push(`http://${domain}/`);

  let lastResult: HtmlFetchResult | null = null;
  for (const candidate of candidates) {
    const res = await fetchHtmlPage(candidate, timeoutMs);
    lastResult = res;
    if (res.ok && res.html) {
      return res;
    }
    // If the server responded with a definitive 4xx/5xx HTML page on HTTPS, return it rather than retrying HTTP.
    if (res.statusCode !== null && res.statusCode >= 400 && candidate.startsWith('https://')) {
      if (res.statusCode === 403 || res.statusCode === 404 || res.statusCode >= 500) {
        return res;
      }
    }
  }

  return (
    lastResult ?? {
      ok: false,
      requestedUrl: `https://${domain}/`,
      finalUrl: `https://${domain}/`,
      statusCode: null,
      contentType: null,
      html: null,
      error: 'Unable to reach domain',
    }
  );
}
