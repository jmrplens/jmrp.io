import assert from "node:assert/strict";
import { test } from "node:test";

import {
  documentLabel,
  getDiscardReason,
  getNotificationKey,
  getNotifySuppressReason,
  isBotUserAgent,
  isCrawlerNetwork,
  isExtensionViolation,
  isInjectedThirdPartyResource,
} from "./csp-filters.mjs";

test("isBotUserAgent: AI crawlers/assistants", () => {
  const aiCrawlerUserAgents = [
    "Mozilla/5.0 AppleWebKit/537.36 (compatible; GPTBot/1.1; +https://openai.com/gptbot)",
    "Mozilla/5.0 (compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)",
    "Mozilla/5.0 (compatible; ChatGPT-User/1.0; +https://openai.com/bot)",
    "Mozilla/5.0 AppleWebKit/537.36 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
    "Mozilla/5.0 (compatible; Claude-Web/1.0; +https://www.anthropic.com)",
    "Mozilla/5.0 (compatible; anthropic-ai)",
    "Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/bot)",
    "Mozilla/5.0 (compatible; Amazonbot/0.1; +https://developer.amazon.com/amazonbot)",
    "Mozilla/5.0 (compatible; Applebot/0.1; +http://www.apple.com/go/applebot)",
    "Mozilla/5.0 AppleWebKit/537.36 (compatible; Bytespider; +http://www.bytedance.com)",
  ];
  for (const ua of aiCrawlerUserAgents) {
    assert.equal(isBotUserAgent(ua), true, `expected bot UA: ${ua}`);
  }
});

test("isBotUserAgent: SEO/indexing crawlers", () => {
  const seoCrawlerUserAgents = [
    "Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)",
    "Mozilla/5.0 (compatible; SemrushBot/7~bl; +http://www.semrush.com/bot.html)",
    "Mozilla/5.0 (compatible; DataForSeoBot/1.0; +https://dataforseo.com/dataforseo-bot)",
    "Mozilla/5.0 (compatible; Google-InspectionTool/1.0)",
    "meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)",
  ];
  for (const ua of seoCrawlerUserAgents) {
    assert.equal(isBotUserAgent(ua), true, `expected bot UA: ${ua}`);
  }
});

test("isBotUserAgent: ordinary browser UAs are not flagged (no false positives)", () => {
  const realBrowserUserAgents = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
  ];
  for (const ua of realBrowserUserAgents) {
    assert.equal(isBotUserAgent(ua), false, `expected real browser UA: ${ua}`);
  }
});

test("isBotUserAgent: suffix regex avoids false positives on words merely containing a bot keyword", () => {
  // "bot" is a substring of "robot"/"robotics", but there the keyword is
  // followed by more letters, so the suffix regex ((bot|crawl|…)(?![a-z]))
  // must not match. None of these strings contains a SPECIFIC_BOT_UA_TOKENS
  // entry or trips the Chrome-less AppleWebKit/537.36 heuristic either.
  const nonBotUserAgents = [
    // "robot": vacuum/appliance UA that happens to mention the device kind.
    "Mozilla/5.0 (compatible; RobotVacuum/3.2; +https://example.com/robotvacuum)",
    // "automotive": real in-car infotainment browser UA (Chrome/ present).
    "Mozilla/5.0 (Linux; automotive; InfotainmentOS 4.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36",
    // "Robotics": capitalized, embeds "bot" with no boundary before it.
    "Mozilla/5.0 (compatible; RoboticsControlPanel/2.1; +https://example.com/robotics)",
  ];
  for (const ua of nonBotUserAgents) {
    assert.equal(
      isBotUserAgent(ua),
      false,
      `expected non-bot UA (word-boundary false positive): ${ua}`,
    );
  }
});

test("isBotUserAgent: crawler names that end in a keyword (the regression)", () => {
  // Every one of these was classified as *real traffic* by the previous
  // `\b(bot|crawl|spider|slurp)\b` regex: the keyword ends the name, so it is
  // preceded by a letter and a leading word boundary can never match. Yandex
  // alone accounted for 167 of the 490 surviving reports in production.
  const crawlerUserAgents = [
    "Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0.0.0",
    "Mozilla/5.0 (compatible; YandexRenderResourcesBot/1.0; +http://yandex.com/bots) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0.0.0",
    // Yandex also renders with a spoofed iPhone prefix and only the suffix gives it away.
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1 (compatible; YandexRenderResourcesBot/1.0; +http://yandex.com/bots)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/143.0.0.0 Safari/537.36",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0.0.0 Safari/537.36",
    "AdsBot-Google (+http://www.google.com/adsbot.html)",
    "YisouSpider",
  ];
  for (const ua of crawlerUserAgents) {
    assert.equal(isBotUserAgent(ua), true, `expected crawler UA: ${ua}`);
  }
});

test("isCrawlerNetwork: Google/Yandex crawler ranges vs everything else", () => {
  // Addresses observed in production sending browser-masqueraded reports.
  const crawlerIps = [
    "66.249.88.3", // Googlebot 66.249.64.0/19
    "64.233.172.103", // Google 64.233.160.0/19
    "74.125.209.38", // Google 74.125.0.0/16
    "74.125.210.8",
    "95.108.213.234", // Yandex 95.108.128.0/17
    "213.180.203.4", // Yandex 213.180.192.0/19
    "2a02:6b8:c42:26a3:0:492c:3c00:0", // Yandex 2a02:6b8::/29
  ];
  for (const ip of crawlerIps) {
    assert.equal(isCrawlerNetwork(ip), true, `expected crawler network: ${ip}`);
  }

  const userIps = [
    "83.49.10.109", // Spanish residential ISP (real visitor)
    "79.116.156.140",
    "167.71.96.241", // DigitalOcean: a scanner, but NOT a crawler we trust
    "34.72.10.1", // Google *Cloud* customer VM, deliberately excluded
    "35.184.0.1",
    "2806:103e:19:a0d7:e808:225f:d15b:d429", // Mexican residential IPv6
    "not-an-ip",
    "",
  ];
  for (const ip of userIps) {
    assert.equal(isCrawlerNetwork(ip), false, `expected non-crawler: ${ip}`);
  }
});

test("getNotifySuppressReason: crawlers are suppressed, real clients are not", () => {
  const report = {
    "csp-report": {
      "violated-directive": "script-src-elem",
      "effective-directive": "script-src-elem",
      "blocked-uri": "inline",
      "document-uri": "https://jmrp.io/tools/modbus-frame-builder/",
    },
  };
  const browser =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";

  assert.equal(
    getNotifySuppressReason(
      report,
      "Mozilla/5.0 (compatible; YandexBot/3.0)",
      "1.2.3.4",
    ),
    "crawler-ua",
  );
  // Google's renderer masquerades as a browser; only the netblock gives it away.
  assert.equal(
    getNotifySuppressReason(report, browser, "66.249.88.3"),
    "crawler-network",
  );
  // A real visitor's inline-script violation must always be notified.
  assert.equal(getNotifySuppressReason(report, browser, "83.49.10.109"), null);
});

test("getNotifySuppressReason: an injected eval under an outdated Chrome stays quiet", () => {
  const evalReport = (extra = {}) => ({
    "csp-report": {
      "violated-directive": "script-src",
      "effective-directive": "script-src",
      "blocked-uri": "eval",
      "document-uri": "https://jmrp.io/uses/",
      "line-number": 4,
      ...extra,
    },
  });
  const chrome = (major) =>
    `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;

  assert.equal(
    getNotifySuppressReason(evalReport(), chrome(118), "83.49.10.109"),
    "stale-chrome-eval",
  );
  // A current Chrome, or an eval that names its file, still pages.
  assert.equal(
    getNotifySuppressReason(evalReport(), chrome(154), "83.49.10.109"),
    null,
  );
  assert.equal(
    getNotifySuppressReason(
      evalReport({ "source-file": "https://jmrp.io/_astro/page.js" }),
      chrome(118),
      "83.49.10.109",
    ),
    null,
  );
  // And it is still logged: this tier only decides who gets paged.
  assert.equal(getDiscardReason(evalReport()), null);
});

test("getNotifySuppressReason: only a verified SRI mismatch or an HTTP error pages", () => {
  const browser =
    "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Mobile Safari/537.36";
  const ip = "83.49.10.109";
  const beacon = "https://jmrp.io/scripts/cf-beacon.b929e98b003b.js";
  const loadReport = (status, sample) => ({
    "csp-report": {
      "violated-directive": "resource-load",
      "effective-directive": "resource-load",
      "blocked-uri": beacon,
      "document-uri": "https://jmrp.io/blog/009-running-tor-bridge/",
      "status-code": status,
      "script-sample": sample,
    },
  });

  // The request never completed: a blocker or a crawler skipped the file.
  assert.equal(
    getNotifySuppressReason(
      loadReport(0, "Request blocked or failed in the client"),
      browser,
      ip,
    ),
    "client-load-failure",
  );
  // The bytes arrived and matched the pinned hash.
  assert.equal(
    getNotifySuppressReason(
      loadReport(
        200,
        "Bytes match the pinned hash; the load failed in the client",
      ),
      browser,
      ip,
    ),
    "client-load-failure",
  );
  // The server failed to serve it: that is the site's problem.
  assert.equal(
    getNotifySuppressReason(loadReport(404, "HTTP 404"), browser, ip),
    null,
  );
  assert.equal(
    getNotifySuppressReason(loadReport(503, "HTTP 503"), browser, ip),
    null,
  );

  // A verified mismatch from a real browser always pages.
  const mismatch = {
    "csp-report": {
      "violated-directive": "sri-integrity",
      "effective-directive": "sri",
      "blocked-uri": beacon,
      "status-code": 200,
      "script-sample": "SRI mismatch (application/javascript; charset=utf-8)",
      "sri-expected": "sha512-AAAA",
      "sri-received": "sha512-BBBB",
    },
  };
  assert.equal(getNotifySuppressReason(mismatch, browser, ip), null);

  // The listener before byte verification: a mismatch and a blocked request
  // were the same report, so it cannot page anyone.
  const unverified = {
    "csp-report": {
      "violated-directive": "sri-integrity",
      "effective-directive": "sri",
      "blocked-uri": beacon,
      "status-code": 0,
      "script-sample": "SRI check failed",
    },
  };
  assert.equal(
    getNotifySuppressReason(unverified, browser, ip),
    "unverified-sri",
  );

  // All of them are still written to the log.
  for (const report of [loadReport(0, ""), mismatch, unverified]) {
    assert.equal(getDiscardReason(report), null);
  }
});

test("getNotificationKey: a load failure and a mismatch of one file page separately", () => {
  const build = (directive) => ({
    "csp-report": {
      "effective-directive": directive,
      "blocked-uri": "https://jmrp.io/_astro/page.CVHypVBz.js",
    },
  });
  assert.notEqual(
    getNotificationKey(build("resource-load")),
    getNotificationKey(build("sri")),
  );
});

test("getDiscardReason: crawler reports are kept in the log", () => {
  // Crawler classification lives in the notification tier now, so a crawler
  // report must still be written to logs/csp-violations.log.
  const report = {
    "csp-report": {
      "violated-directive": "sri-integrity",
      "effective-directive": "sri",
      "blocked-uri": "https://jmrp.io/_astro/page.CVHypVBz.js",
      "document-uri": "https://jmrp.io/",
      "script-sample": "SRI check failed",
    },
  };
  assert.equal(getDiscardReason(report), null);
});

test("getNotificationKey: ignores client IP and document URI", () => {
  const build = (documentUri) => ({
    "csp-report": {
      "effective-directive": "sri",
      "blocked-uri": "https://jmrp.io/_astro/page.CVHypVBz.js",
      "document-uri": documentUri,
    },
  });
  assert.equal(
    getNotificationKey(build("https://jmrp.io/")),
    getNotificationKey(build("https://jmrp.io/blog/009-running-tor-bridge/")),
  );
  assert.equal(
    getNotificationKey({
      "csp-report": { "violated-directive": "script-src" },
    }),
    "script-src|inline/eval",
  );
});

test("isExtensionViolation: AV_EXTENSION_HOSTS (antivirus/security-suite hosts)", () => {
  const avHosts = [
    "kaspersky-labs.com",
    "avast.com",
    "avcdn.net",
    "avg.com",
    "eset.com",
    "mcafee.com",
    "malwarebytes.com",
    "bitdefender.net",
    "bitdefender.com",
  ];
  for (const host of avHosts) {
    const report = { "source-file": `https://sub.${host}/injected.js` };
    assert.equal(
      isExtensionViolation(report),
      true,
      `expected AV extension host to be detected: ${host}`,
    );
  }
});

test("isInjectedThirdPartyResource: translator hosts", () => {
  const translatorHosts = [
    "translate.google.com",
    "translator.microsoft.com",
    "edge.microsoft.com",
    "deepl.com",
    "mc.yandex.ru",
  ];
  for (const host of translatorHosts) {
    const report = { "blocked-uri": `https://${host}/some-asset.js` };
    assert.equal(
      isInjectedThirdPartyResource(report),
      true,
      `expected translator host to be detected: ${host}`,
    );
  }
});

/**
 * Builds a wrapped legacy report the way `report-uri` delivers it.
 *
 * @param {string} directive - The effective directive.
 * @param {string} blocked - The blocked-uri.
 * @param {string} [documentUri] - The page that sent the report.
 * @returns {Record<string, unknown>}
 */
function wrapped(directive, blocked, documentUri) {
  return {
    "csp-report": {
      "effective-directive": directive,
      "blocked-uri": blocked,
      ...(documentUri && { "document-uri": documentUri }),
    },
  };
}

test("getDiscardReason: a font or video of the reporting site is notified", () => {
  // kleidos.dev reports here with font-src 'self' and media-src 'self': its
  // own resources failing to load are real, not injected.
  const own = [
    wrapped(
      "font-src",
      "https://kleidos.dev/_astro/inter.woff2",
      "https://kleidos.dev/guide/",
    ),
    wrapped(
      "media-src",
      "https://kleidos.dev/demo.mp4",
      "https://kleidos.dev/",
    ),
    wrapped(
      "media-src",
      "https://cdn.kleidos.dev/demo.webm",
      "https://www.kleidos.dev/",
    ),
    wrapped(
      "font-src",
      "https://docs.jmrp.io/_astro/font.woff2",
      "https://docs.jmrp.io/libgen-mcp/",
    ),
    // jmrp.io stays own on every report, whatever the page.
    wrapped(
      "font-src",
      "https://jmrp.io/fonts/x.woff2",
      "https://kleidos.dev/",
    ),
    wrapped("font-src", "https://cdn.jmrp.io/x.woff2", "https://jmrp.io/blog/"),
  ];
  for (const report of own) {
    assert.equal(
      getDiscardReason(report),
      null,
      `expected own resource to be kept: ${JSON.stringify(report)}`,
    );
  }
});

test("getDiscardReason: a font or video from another site is still discarded", () => {
  const injected = [
    wrapped(
      "font-src",
      "https://fonts.example.net/x.woff2",
      "https://kleidos.dev/guide/",
    ),
    wrapped(
      "media-src",
      "https://cdn.example.org/ad.mp4",
      "https://kleidos.dev/",
    ),
    wrapped(
      "font-src",
      "https://fonts.example.net/x.woff2",
      "https://jmrp.io/",
    ),
    wrapped(
      "font-src",
      "https://kleidos.dev.example.net/x.woff2",
      "https://kleidos.dev/",
    ),
    wrapped("font-src", "data", "https://kleidos.dev/"),
    // No document-uri: only jmrp.io can be recognized as own.
    wrapped("font-src", "https://kleidos.dev/x.woff2"),
  ];
  for (const report of injected) {
    assert.equal(
      getDiscardReason(report),
      "injected-resource",
      `expected injected resource: ${JSON.stringify(report)}`,
    );
  }
});

test("documentLabel: the path for jmrp.io, host and path elsewhere", () => {
  assert.equal(documentLabel("https://jmrp.io/blog/x/?q=1"), "/blog/x/");
  assert.equal(
    documentLabel("https://kleidos.dev/guide/"),
    "kleidos.dev/guide/",
  );
  assert.equal(
    documentLabel("https://docs.jmrp.io/libgen-mcp/"),
    "docs.jmrp.io/libgen-mcp/",
  );
  assert.equal(documentLabel(""), "N/A");
  assert.equal(documentLabel(42), "N/A");
  assert.equal(documentLabel("not a url"), "not a url");
});

test("getNotifySuppressReason: phonometry's retired docs.jmrp.io pages stay quiet, the rest of the host does not", () => {
  const browser =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
  const from = (documentUri) => ({
    "csp-report": {
      "document-uri": documentUri,
      "effective-directive": "img-src",
      "blocked-uri": "https://docs.jmrp.io/phonometry/favicon.svg",
      disposition: "enforce",
    },
  });
  const reason = (documentUri) =>
    getNotifySuppressReason(from(documentUri), browser, "83.49.10.109");

  assert.equal(
    reason(
      "https://docs.jmrp.io/phonometry/reference/api/materials/airflow-resistance/?utm_source=chatgpt.com",
    ),
    "retired-page",
  );
  assert.equal(reason("https://docs.jmrp.io/phonometry"), "retired-page");
  assert.equal(reason("https://docs.jmrp.io/cs-routeros-bouncer/"), null);
  assert.equal(reason("https://docs.jmrp.io/phonometry-other/"), null);
  assert.equal(reason("https://phonometry.dev/phonometry/"), null);
  assert.equal(reason("not a url"), null);
});
