import { Actor, log } from 'apify';
import { extractB2BContacts } from './core/crawler.js';
import type { ContactExtractorInput } from './core/types.js';
import { InputValidationError, validateInput } from './utils/validate.js';

const CHARGE_EVENT_NAME = 'domain-scraped';
const CHARGE_BATCH_SIZE = 10;

await Actor.init();

try {
  const rawInput = await Actor.getInput<ContactExtractorInput>();

  let options;
  try {
    options = validateInput(rawInput);
  } catch (error) {
    const message = error instanceof InputValidationError ? error.message : String(error);
    await Actor.fail(message);
    process.exit(1);
  }

  if (options.targets.length === 0) {
    log.warning(
      'No domains were provided in "domains". Returning 0 results. Provide at least one domain or URL such as "apify.com".',
    );
    await Actor.setValue('RUN_SUMMARY', {
      status: 'EMPTY_INPUT',
      domainsRequested: 0,
      domainsExtracted: 0,
      domainsPushed: 0,
      finishedAt: new Date().toISOString(),
    });
    await Actor.exit();
  }

  log.info('Starting B2B Contact, Email, Phone & Social Profile extraction', {
    domainsCount: options.targets.length,
    maxPagesPerDomain: options.maxPagesPerDomain,
    includeSubpages: options.includeSubpages,
    includeStructuredData: options.includeStructuredData,
    concurrency: options.concurrency,
    timeoutMs: options.timeoutMs,
  });

  const { results, summary } = await extractB2BContacts(options);

  const pricingInfo = Actor.getChargingManager().getPricingInfo();
  let pushedCount = 0;
  let chargeLimitReached = false;

  for (let i = 0; i < results.length; i += CHARGE_BATCH_SIZE) {
    const batch = results.slice(i, i + CHARGE_BATCH_SIZE);
    const chargeResult = await Actor.pushData(batch, CHARGE_EVENT_NAME);

    if (pricingInfo.isPayPerEvent) {
      pushedCount += chargeResult.chargedCount;
      if (chargeResult.eventChargeLimitReached) {
        chargeLimitReached = true;
        log.info(
          `User spending limit reached after pushing ${pushedCount} extracted domains. Stopping cleanly while preserving partial results.`,
        );
        break;
      }
    } else {
      pushedCount += batch.length;
    }
  }

  const runSummary = {
    status: chargeLimitReached ? 'CHARGE_LIMIT_REACHED' : 'SUCCEEDED',
    ...summary,
    domainsPushed: pushedCount,
    finishedAt: new Date().toISOString(),
  };

  await Actor.setValue('RUN_SUMMARY', runSummary);
  log.info('B2B Contact & Social extraction complete', {
    domainsExtracted: summary.domainsExtracted,
    domainsPushed: pushedCount,
    reachableDomains: summary.reachableDomains,
    totalEmailsExtracted: summary.totalEmailsExtracted,
    totalPhonesExtracted: summary.totalPhonesExtracted,
    totalSocialLinksExtracted: summary.totalSocialLinksExtracted,
    durationMs: summary.durationMs,
    rssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
  });
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  log.error(`Unexpected Actor error: ${message}`);
  await Actor.fail(message);
}

await Actor.exit();
