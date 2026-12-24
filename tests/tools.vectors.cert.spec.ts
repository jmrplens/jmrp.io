/**
 * Known-answer vectors for the certificate inspector.
 *
 * The certificates were made with openssl (P-256, fixed -not_before and
 * -not_after) for this file, and their validity in days was computed from
 * "openssl x509 -dates" in python: both ends count and a started day is a day
 * (CA/Browser Forum Baseline Requirements 2.3.2, section 6.3.2). The limits are
 * the table of that same section: 398 days for certificates issued before
 * 2026-03-15, 200 from that day, 100 from 2027-03-15 and 47 from 2029-03-15.
 * The 398 days date from 2020-09-01: version 1.7.1 of the same section allowed
 * 825 days until then, so older certificates are not judged.
 *
 * The browser clock is fixed in every test, and the Certificate Transparency
 * request is answered here: nothing leaves the machine and nothing expires.
 */
// cspell:ignore excede máximo días emitido certificado válido público restantes validez empieza expirado

import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { blockCloudflare } from "./utils";

const EN = "/tools/cert-inspector/";
const ES = "/es/tools/cert-inspector/";

// cspell:disable
/* eslint-disable no-secrets/no-secrets -- public test certificates */
const PEM = {
  root: `-----BEGIN CERTIFICATE-----
MIIBgDCCASagAwIBAgIUdqizV+FQT1zM8Us8LJ4xaIclOlgwCgYIKoZIzj0EAwIw
JjEQMA4GA1UECgwHVGVzdCBDQTESMBAGA1UEAwwJVGVzdCBSb290MB4XDTIwMDEw
MTAwMDAwMFoXDTM5MTIzMTIzNTk1OVowJjEQMA4GA1UECgwHVGVzdCBDQTESMBAG
A1UEAwwJVGVzdCBSb290MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEHy8xWK8h
Gxv3QoQt6NEs4lwyfrOusKg4DS6ssCepXHPWO5FcDw8P7Z/A8Nixy6X/lStyn+Km
G050eTumw7bDfKMyMDAwHQYDVR0OBBYEFPgdQpZfcABBPFOCZRd73TzOJO3SMA8G
A1UdEwEB/wQFMAMBAf8wCgYIKoZIzj0EAwIDSAAwRQIgHylmoi+eFmqoWqCTHGkM
BFluiRIH1CLcLFfcRRy4DTYCIQCTpSawTUmzfLSGFRaQlGOTtLSjo8yIG7NIOgsQ
sjrLxA==
-----END CERTIFICATE-----`,
  days825Before2020: `-----BEGIN CERTIFICATE-----
MIIBaTCCAQ+gAwIBAgICEjQwCgYIKoZIzj0EAwIwJjEQMA4GA1UECgwHVGVzdCBD
QTESMBAGA1UEAwwJVGVzdCBSb290MB4XDTIwMDgzMTIzNTk1OVoXDTIyMTIwNDIz
NTk1OFowFjEUMBIGA1UEAwwLZXhhbXBsZS5jb20wWTATBgcqhkjOPQIBBggqhkjO
PQMBBwNCAAT0GFpQ4W3L34jM1C5MwlRGo9YtL9cjt6eGb1Q8lqJe1XYmhvTkDprd
lLyyRtOsXr2yVarsa+tz4jWui8IajSEhoz0wOzAWBgNVHREEDzANggtleGFtcGxl
LmNvbTAMBgNVHRMBAf8EAjAAMBMGA1UdJQQMMAoGCCsGAQUFBwMBMAoGCCqGSM49
BAMCA0gAMEUCIBYMZm25+iFNMqXBrUzTe8RrisEWDGm9InfAYa5RXHe0AiEAj6qp
ABmuqSkRcTjIwPid9UVlsZd9asMpx/Q+i6NXYIA=
-----END CERTIFICATE-----`,
  days399From2020: `-----BEGIN CERTIFICATE-----
MIIBaDCCAQ+gAwIBAgICEjQwCgYIKoZIzj0EAwIwJjEQMA4GA1UECgwHVGVzdCBD
QTESMBAGA1UEAwwJVGVzdCBSb290MB4XDTIwMDkwMTAwMDAwMFoXDTIxMTAwNDIz
NTk1OVowFjEUMBIGA1UEAwwLZXhhbXBsZS5jb20wWTATBgcqhkjOPQIBBggqhkjO
PQMBBwNCAAT0GFpQ4W3L34jM1C5MwlRGo9YtL9cjt6eGb1Q8lqJe1XYmhvTkDprd
lLyyRtOsXr2yVarsa+tz4jWui8IajSEhoz0wOzAWBgNVHREEDzANggtleGFtcGxl
LmNvbTAMBgNVHRMBAf8EAjAAMBMGA1UdJQQMMAoGCCsGAQUFBwMBMAoGCCqGSM49
BAMCA0cAMEQCIA9fIA6rP1xe7BDw/p6fL+Un5azf4RwCynjj7KKkjG56AiAe4E1e
Wf0c9nDQjHAgwH/eJq8g2RdkgVHQKZemHBuYZA==
-----END CERTIFICATE-----`,
  days398Before2026: `-----BEGIN CERTIFICATE-----
MIIBaTCCAQ+gAwIBAgICEjQwCgYIKoZIzj0EAwIwJjEQMA4GA1UECgwHVGVzdCBD
QTESMBAGA1UEAwwJVGVzdCBSb290MB4XDTI2MDMxNDIzNTk1OVoXDTI3MDQxNjIz
NTk1OFowFjEUMBIGA1UEAwwLZXhhbXBsZS5jb20wWTATBgcqhkjOPQIBBggqhkjO
PQMBBwNCAAT0GFpQ4W3L34jM1C5MwlRGo9YtL9cjt6eGb1Q8lqJe1XYmhvTkDprd
lLyyRtOsXr2yVarsa+tz4jWui8IajSEhoz0wOzAWBgNVHREEDzANggtleGFtcGxl
LmNvbTAMBgNVHRMBAf8EAjAAMBMGA1UdJQQMMAoGCCsGAQUFBwMBMAoGCCqGSM49
BAMCA0gAMEUCICBo2hrE1qc4+ArdEJOb/DHUbTvUvdNznbJ+iIvlpg3pAiEAlUvk
4KpDcNEgdSWvY7A4d9fBlbEzewBoXl7Et6DmrRI=
-----END CERTIFICATE-----`,
  days398From2026: `-----BEGIN CERTIFICATE-----
MIIBaDCCAQ+gAwIBAgICEjQwCgYIKoZIzj0EAwIwJjEQMA4GA1UECgwHVGVzdCBD
QTESMBAGA1UEAwwJVGVzdCBSb290MB4XDTI2MDMxNTAwMDAwMFoXDTI3MDQxNjIz
NTk1OVowFjEUMBIGA1UEAwwLZXhhbXBsZS5jb20wWTATBgcqhkjOPQIBBggqhkjO
PQMBBwNCAAT0GFpQ4W3L34jM1C5MwlRGo9YtL9cjt6eGb1Q8lqJe1XYmhvTkDprd
lLyyRtOsXr2yVarsa+tz4jWui8IajSEhoz0wOzAWBgNVHREEDzANggtleGFtcGxl
LmNvbTAMBgNVHRMBAf8EAjAAMBMGA1UdJQQMMAoGCCsGAQUFBwMBMAoGCCqGSM49
BAMCA0cAMEQCIDVFU79h/2tpfyJ6QUPN2HihZ/WuV/0zhQM2I+6fwMYWAiBIl66R
crjZ5HSR426z9NalOPJ5kS8ELBP8pPeW6JGwVg==
-----END CERTIFICATE-----`,
  days200From2026: `-----BEGIN CERTIFICATE-----
MIIBajCCAQ+gAwIBAgICEjQwCgYIKoZIzj0EAwIwJjEQMA4GA1UECgwHVGVzdCBD
QTESMBAGA1UEAwwJVGVzdCBSb290MB4XDTI2MDMxNTAwMDAwMFoXDTI2MDkzMDIz
NTk1OVowFjEUMBIGA1UEAwwLZXhhbXBsZS5jb20wWTATBgcqhkjOPQIBBggqhkjO
PQMBBwNCAAT0GFpQ4W3L34jM1C5MwlRGo9YtL9cjt6eGb1Q8lqJe1XYmhvTkDprd
lLyyRtOsXr2yVarsa+tz4jWui8IajSEhoz0wOzAWBgNVHREEDzANggtleGFtcGxl
LmNvbTAMBgNVHRMBAf8EAjAAMBMGA1UdJQQMMAoGCCsGAQUFBwMBMAoGCCqGSM49
BAMCA0kAMEYCIQCflThupYRpWGc0bEJs6oXGpPbdn0c22G5AkzKAp9gwZwIhAKiQ
aMpXK4DnpBl7tavI7jtlqbtRXJ33SF1pPfKIyICr
-----END CERTIFICATE-----`,
  days200PlusOneSecond: `-----BEGIN CERTIFICATE-----
MIIBaTCCAQ+gAwIBAgICEjQwCgYIKoZIzj0EAwIwJjEQMA4GA1UECgwHVGVzdCBD
QTESMBAGA1UEAwwJVGVzdCBSb290MB4XDTI2MDMxNTAwMDAwMFoXDTI2MTAwMTAw
MDAwMFowFjEUMBIGA1UEAwwLZXhhbXBsZS5jb20wWTATBgcqhkjOPQIBBggqhkjO
PQMBBwNCAAT0GFpQ4W3L34jM1C5MwlRGo9YtL9cjt6eGb1Q8lqJe1XYmhvTkDprd
lLyyRtOsXr2yVarsa+tz4jWui8IajSEhoz0wOzAWBgNVHREEDzANggtleGFtcGxl
LmNvbTAMBgNVHRMBAf8EAjAAMBMGA1UdJQQMMAoGCCsGAQUFBwMBMAoGCCqGSM49
BAMCA0gAMEUCIQDAFqMrBTnyVRmDbIr681fkskpJOfQLB/9X0Dp74SWLjwIgXAe/
zf59+O10tq78ZHfwqUIDtTG1408HU9418MLMt3o=
-----END CERTIFICATE-----`,
  days200From2027: `-----BEGIN CERTIFICATE-----
MIIBajCCAQ+gAwIBAgICEjQwCgYIKoZIzj0EAwIwJjEQMA4GA1UECgwHVGVzdCBD
QTESMBAGA1UEAwwJVGVzdCBSb290MB4XDTI3MDMxNTAwMDAwMFoXDTI3MDkzMDIz
NTk1OVowFjEUMBIGA1UEAwwLZXhhbXBsZS5jb20wWTATBgcqhkjOPQIBBggqhkjO
PQMBBwNCAAT0GFpQ4W3L34jM1C5MwlRGo9YtL9cjt6eGb1Q8lqJe1XYmhvTkDprd
lLyyRtOsXr2yVarsa+tz4jWui8IajSEhoz0wOzAWBgNVHREEDzANggtleGFtcGxl
LmNvbTAMBgNVHRMBAf8EAjAAMBMGA1UdJQQMMAoGCCsGAQUFBwMBMAoGCCqGSM49
BAMCA0kAMEYCIQDanNJYtcaVrzP7trM2IgzqaUc4VSCGz768PZNsUdNrMwIhAIKo
lGAGnHD3BHQ6TGMP3dwEAE5qVfKKukANknZ8ZFaq
-----END CERTIFICATE-----`,
  days100From2027: `-----BEGIN CERTIFICATE-----
MIIBajCCAQ+gAwIBAgICEjQwCgYIKoZIzj0EAwIwJjEQMA4GA1UECgwHVGVzdCBD
QTESMBAGA1UEAwwJVGVzdCBSb290MB4XDTI3MDMxNTAwMDAwMFoXDTI3MDYyMjIz
NTk1OVowFjEUMBIGA1UEAwwLZXhhbXBsZS5jb20wWTATBgcqhkjOPQIBBggqhkjO
PQMBBwNCAAT0GFpQ4W3L34jM1C5MwlRGo9YtL9cjt6eGb1Q8lqJe1XYmhvTkDprd
lLyyRtOsXr2yVarsa+tz4jWui8IajSEhoz0wOzAWBgNVHREEDzANggtleGFtcGxl
LmNvbTAMBgNVHRMBAf8EAjAAMBMGA1UdJQQMMAoGCCsGAQUFBwMBMAoGCCqGSM49
BAMCA0kAMEYCIQCqWAP/izw9Jqkq2z4matkEZ8jjNu/ZQdD4LcFGGUDYrgIhALca
YSl3uYOyaqJqoK3s0XR4PjUoAxNuTOoxhg3cYaw+
-----END CERTIFICATE-----`,
  days100From2029: `-----BEGIN CERTIFICATE-----
MIIBaTCCAQ+gAwIBAgICEjQwCgYIKoZIzj0EAwIwJjEQMA4GA1UECgwHVGVzdCBD
QTESMBAGA1UEAwwJVGVzdCBSb290MB4XDTI5MDMxNTAwMDAwMFoXDTI5MDYyMjIz
NTk1OVowFjEUMBIGA1UEAwwLZXhhbXBsZS5jb20wWTATBgcqhkjOPQIBBggqhkjO
PQMBBwNCAAT0GFpQ4W3L34jM1C5MwlRGo9YtL9cjt6eGb1Q8lqJe1XYmhvTkDprd
lLyyRtOsXr2yVarsa+tz4jWui8IajSEhoz0wOzAWBgNVHREEDzANggtleGFtcGxl
LmNvbTAMBgNVHRMBAf8EAjAAMBMGA1UdJQQMMAoGCCsGAQUFBwMBMAoGCCqGSM49
BAMCA0gAMEUCIHLZvFaHWuaHGO+OQf0i9LAAVJsgY6vJQetUJseeRieBAiEAuCje
i8EsFfvagfU+CAeEvvS8hi2KvDFlX0mRmeeWfC8=
-----END CERTIFICATE-----`,
  days47From2029: `-----BEGIN CERTIFICATE-----
MIIBaTCCAQ+gAwIBAgICEjQwCgYIKoZIzj0EAwIwJjEQMA4GA1UECgwHVGVzdCBD
QTESMBAGA1UEAwwJVGVzdCBSb290MB4XDTI5MDMxNTAwMDAwMFoXDTI5MDQzMDIz
NTk1OVowFjEUMBIGA1UEAwwLZXhhbXBsZS5jb20wWTATBgcqhkjOPQIBBggqhkjO
PQMBBwNCAAT0GFpQ4W3L34jM1C5MwlRGo9YtL9cjt6eGb1Q8lqJe1XYmhvTkDprd
lLyyRtOsXr2yVarsa+tz4jWui8IajSEhoz0wOzAWBgNVHREEDzANggtleGFtcGxl
LmNvbTAMBgNVHRMBAf8EAjAAMBMGA1UdJQQMMAoGCCsGAQUFBwMBMAoGCCqGSM49
BAMCA0gAMEUCIQCruRcOoKANK7/ZfNRLnl2/ZG4Zked3Fb3ye/H2KT4T4QIgAelx
HYHU07VZ1Q+9N1yKgBC6nF8wl98iiXVYiFO6QQY=
-----END CERTIFICATE-----`,
  from2030: `-----BEGIN CERTIFICATE-----
MIIBazCCARGgAwIBAgICEjQwCgYIKoZIzj0EAwIwKDERMA8GA1UECgwIT3RoZXIg
Q0ExEzARBgNVBAMMCk90aGVyIFJvb3QwHhcNMzAwMTAxMDAwMDAwWhcNMzAwMjE2
MjM1OTU5WjAWMRQwEgYDVQQDDAtleGFtcGxlLmNvbTBZMBMGByqGSM49AgEGCCqG
SM49AwEHA0IABPQYWlDhbcvfiMzULkzCVEaj1i0v1yO3p4ZvVDyWol7VdiaG9OQO
mt2UvLJG06xevbJVquxr63PiNa6LwhqNISGjPTA7MBYGA1UdEQQPMA2CC2V4YW1w
bGUuY29tMAwGA1UdEwEB/wQCMAAwEwYDVR0lBAwwCgYIKwYBBQUHAwEwCgYIKoZI
zj0EAwIDSAAwRQIhAJo9d/nlctvz6zMaz6isSKItdctlVqdpTifRhwP24SnQAiBr
1gXKg6rYF/rG6ky9yJUII+tx1IocIXe0MSfEaf3Wvg==
-----END CERTIFICATE-----`,
};
/* eslint-enable no-secrets/no-secrets */
// cspell:enable

/** Opens the inspector with the clock fixed at `now`. */
async function open(page: Page, url: string, now: string) {
  await page.clock.setFixedTime(new Date(now));
  await page.goto(url);
  const tool = page.locator("[data-cert-id]");
  await expect(tool).toBeVisible();
  return {
    tool,
    results: tool.locator(".cert-results"),
    row: (label: string) =>
      tool
        .locator(".cert-row", {
          has: page.getByText(label, { exact: true }),
        })
        .locator(".cert-row-value"),
  };
}

/** Pastes `text` and runs the inspection. */
async function inspect(page: Page, text: string) {
  const tool = page.locator("[data-cert-id]");
  await tool.locator("textarea").fill(text);
  await tool.locator(".cert-inspect-btn").click();
}

test.describe("Certificate inspector vectors", () => {
  test.beforeEach(async ({ page }) => {
    await blockCloudflare(page);
  });

  const tooLong = (days: number, max: number, date: string) =>
    `Certificate validity ${days} days: exceeds the ${max}-day maximum for a public TLS certificate issued on ${date} (CA/B Forum)`;
  const allowed = (days: number, max: number) =>
    `Validity period ${days} days, within the ${max}-day maximum for its issue date`;

  for (const { name, pem, now, text } of [
    {
      name: "399 days issued on 2020-09-01",
      pem: PEM.days399From2020,
      now: "2021-01-01T00:00:00Z",
      text: tooLong(399, 398, "2020-09-01"),
    },
    {
      name: "398 days issued one second before 2026-03-15",
      pem: PEM.days398Before2026,
      now: "2026-06-01T00:00:00Z",
      text: allowed(398, 398),
    },
    {
      name: "398 days issued on 2026-03-15",
      pem: PEM.days398From2026,
      now: "2026-06-01T00:00:00Z",
      text: tooLong(398, 200, "2026-03-15"),
    },
    {
      name: "200 days issued on 2026-03-15",
      pem: PEM.days200From2026,
      now: "2026-06-01T00:00:00Z",
      text: allowed(200, 200),
    },
    {
      name: "200 days and one second issued on 2026-03-15",
      pem: PEM.days200PlusOneSecond,
      now: "2026-06-01T00:00:00Z",
      text: tooLong(201, 200, "2026-03-15"),
    },
    {
      name: "200 days issued on 2027-03-15",
      pem: PEM.days200From2027,
      now: "2027-04-01T00:00:00Z",
      text: tooLong(200, 100, "2027-03-15"),
    },
    {
      name: "100 days issued on 2027-03-15",
      pem: PEM.days100From2027,
      now: "2027-04-01T00:00:00Z",
      text: allowed(100, 100),
    },
    {
      name: "100 days issued on 2029-03-15",
      pem: PEM.days100From2029,
      now: "2029-03-20T00:00:00Z",
      text: tooLong(100, 47, "2029-03-15"),
    },
    {
      name: "47 days issued on 2029-03-15",
      pem: PEM.days47From2029,
      now: "2029-03-20T00:00:00Z",
      text: allowed(47, 47),
    },
  ]) {
    test(`judges ${name}`, async ({ page }) => {
      const { results } = await open(page, EN, now);
      await inspect(page, pem);
      await expect(results).toContainText(text);
    });
  }

  test("does not judge a certificate older than the 398-day limit", async ({
    page,
  }) => {
    const { results, row } = await open(page, EN, "2021-01-01T00:00:00Z");
    await inspect(page, PEM.days825Before2020);
    await expect(row("Duration")).toHaveText("825 days");
    await expect(results).not.toContainText("CA/B Forum");
    await expect(results).not.toContainText("Validity period");
  });

  test("gives one length for a certificate made with -days 200", async ({
    page,
  }) => {
    const { results, row } = await open(page, EN, "2026-06-01T00:00:00Z");
    await inspect(page, PEM.days200PlusOneSecond);
    await expect(row("Duration")).toHaveText("201 days");
    await expect(results).toContainText("Certificate validity 201 days");
  });

  test("does not apply the limit to a CA certificate", async ({ page }) => {
    const { results, row } = await open(page, EN, "2026-06-01T00:00:00Z");
    await inspect(page, PEM.root);
    await expect(row("Type")).toHaveText("CA Certificate");
    await expect(row("Duration")).toHaveText("7305 days");
    await expect(results).not.toContainText("CA/B Forum");
    await expect(results).not.toContainText("Validity period");
  });

  test("states the limit in Spanish", async ({ page }) => {
    const { results } = await open(page, ES, "2026-06-01T00:00:00Z");
    await inspect(page, PEM.days398From2026);
    await expect(results).toContainText(
      "excede el máximo de 200 días para un certificado TLS público emitido el 2026-03-15",
    );
  });

  test("inspects the first certificate of a full chain", async ({ page }) => {
    const { results, row } = await open(page, EN, "2026-06-01T00:00:00Z");
    await inspect(page, `${PEM.days200From2026}\n${PEM.root}\n`);
    await expect(row("Type")).toHaveText("End-Entity Certificate");
    await expect(row("Common Name (CN)").first()).toHaveText("example.com");
    await expect(row("Other certificates")).toHaveText(
      "1 more in the pasted text, ignored: only the first one is inspected",
    );
    await expect(results).not.toContainText("Error parsing certificate");
  });

  test("ignores the text dump openssl prints before the block", async ({
    page,
  }) => {
    const { row } = await open(page, EN, "2026-06-01T00:00:00Z");
    await inspect(
      page,
      `Certificate:\n    Data:\n        Version: 3 (0x2)\n        Serial Number: 4660 (0x1234)\n${PEM.days200From2026}`,
    );
    await expect(row("Serial Number")).toHaveText("12:34");
    await expect(row("Other certificates")).toHaveCount(0);
  });

  for (const { url, status, label, finding } of [
    {
      url: EN,
      status: "Not valid yet",
      label: { card: "Certificate", days: "Days Remaining" },
      finding: "Certificate is not valid yet: it starts on 2030-01-01",
    },
    {
      url: ES,
      status: "Aún no válido",
      label: { card: "Certificado", days: "Días Restantes" },
      finding: "El certificado aún no es válido: su validez empieza el 2030-01",
    },
  ]) {
    test(`tells a future certificate from an expired one on ${url}`, async ({
      page,
    }) => {
      const { results, row } = await open(page, url, "2026-06-01T00:00:00Z");
      await inspect(page, PEM.from2030);
      await expect(row(label.card)).toHaveText(status);
      await expect(row(label.days)).toHaveText(status);
      await expect(results).toContainText(finding);
      await expect(results).not.toContainText(/expired|expirado/i);
    });
  }

  test("still reports an expired certificate as expired", async ({ page }) => {
    const { results, row } = await open(page, EN, "2030-06-01T00:00:00Z");
    await inspect(page, PEM.from2030);
    await expect(row("Certificate")).toHaveText("Expired");
    await expect(results).toContainText("Certificate has expired");
  });

  test("marks a future certificate in the issuer selector", async ({
    page,
  }) => {
    await page.route("https://api.certspotter.com/**", (route) =>
      route.fulfill({
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify(
          [PEM.days200From2026, PEM.from2030].map((data) => ({
            cert: { data },
          })),
        ),
      }),
    );
    const { tool } = await open(page, EN, "2026-06-01T00:00:00Z");
    await tool.locator(".cert-url-input").fill("example.com");
    await tool.locator(".cert-fetch-btn").click();

    const pills = tool.getByRole("radio");
    await expect(pills).toHaveCount(2);
    await expect(pills.filter({ hasText: "Other CA" })).toContainText(
      "Not valid yet",
    );
    // From 2026-06-01T00:00:00Z to 2026-09-30T23:59:59Z.
    await expect(pills.filter({ hasText: "Test CA" })).toContainText(
      "122d remaining",
    );
  });
});
