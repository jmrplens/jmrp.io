/**
 * Known-answer vectors for the subnet calculator's address classification.
 *
 * Expected types come from the IANA IPv6 and IPv4 Special-Purpose Address
 * registries, cross-checked with Python's ipaddress module (network membership,
 * is_link_local, is_multicast). "Reserved" rows are in no special-purpose block
 * and "Reserved by IETF" in the IANA IPv6 address space. Multicast scopes are the IANA IPv6 Multicast
 * Address Scopes (RFC 7346), read from the low four bits of the second byte.
 * IPv4-compatible forms are str(IPv6Address(int(IPv4Address(a)))).
 */
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { blockCloudflare } from "./utils";

const EN = "/tools/subnet-calculator/";

/** Opens the Address Info tab and returns its input and a value reader. */
async function openAddressInfo(page: Page, url = EN) {
  await page.goto(url);
  const container = page.locator("[data-net-id]");
  const id = await container.getAttribute("data-net-id");
  await container.locator('.net-tab[data-tab="info"]').click();
  return {
    input: page.locator(`#${id}-info-ip`),
    value: (label: string) =>
      page
        .locator(`#${id}-info-results .net-result-item`)
        .filter({ has: page.getByText(label, { exact: true }) })
        .locator(".net-result-value"),
  };
}

// cspell:ignore febf
/* eslint-disable sonarjs/no-hardcoded-ip -- the addresses are the vectors */
/** Every row of the page's "IPv6 Special Addresses" table, plus the edges. */
const ipv6Types = [
  ["::", "Unspecified (::)"],
  ["::1", "Loopback (::1)"],
  ["::ffff:192.0.2.1", "IPv4-Mapped"],
  ["64:ff9b::808:808", "NAT64 (RFC 6052)"],
  ["64:ff9b::1:0:1", "Reserved"],
  ["100::1", "Discard (RFC 6666)"],
  ["100:0:0:2::1", "Reserved"],
  ["2001::1", "Teredo (RFC 4380)"],
  ["2001:2::1", "Benchmarking (RFC 5180)"],
  ["2001:db8::5", "Documentation (RFC 3849)"],
  ["2002:c000:204::1", "6to4 (RFC 3056)"],
  ["2606:4700::1111", "Global Unicast"],
  ["fc00::1", "Unique Local Address (RFC 4193)"],
  ["fd12::1", "Unique Local Address (RFC 4193)"],
  ["fe80::1", "Link-Local (RFC 4291)"],
  ["febf::1", "Link-Local (RFC 4291)"],
  ["fec0::1", "Reserved"],
  ["ff02::1", "Multicast (RFC 4291)"],
];

const ipv6Scopes = [
  ["fe80::1", "Link-Local"],
  ["febf::1", "Link-Local"],
  ["64:ff9b::808:808", "Global"],
  ["ff01::1", "Multicast: Interface-Local"],
  ["ff02::1", "Multicast: Link-Local"],
  ["ff12::1", "Multicast: Link-Local"],
  ["ff04::1", "Multicast: Admin-Local"],
  ["ff05::2", "Multicast: Site-Local"],
  ["ff08::1", "Multicast: Organization-Local"],
  ["ff0e::101", "Multicast: Global"],
];

/** Every row of the page's "Private and Reserved Ranges" table. */
const ipv4Types = [
  ["10.0.0.5", "Private (RFC 1918)"],
  ["172.16.0.1", "Private (RFC 1918)"],
  ["172.32.0.1", "Public / Global"],
  ["192.168.1.1", "Private (RFC 1918)"],
  ["100.64.1.1", "CGNAT / Shared (RFC 6598)"],
  ["127.0.0.1", "Loopback (RFC 1122)"],
  ["169.254.3.4", "Link-Local / APIPA (RFC 3927)"],
  ["192.0.2.5", "Documentation (RFC 5737)"],
  ["198.51.100.5", "Documentation (RFC 5737)"],
  ["203.0.113.5", "Documentation (RFC 5737)"],
  ["224.0.0.5", "Multicast (RFC 5771)"],
];

const ipv4Compatible = [
  ["192.168.1.1", "::c0a8:101"],
  ["10.0.0.5", "::a00:5"],
  ["8.8.8.8", "::808:808"],
  ["1.0.0.0", "::100:0"],
];

test.describe("Subnet calculator vectors", () => {
  test.beforeEach(async ({ page }) => {
    await blockCloudflare(page);
  });

  test("classifies IPv6 addresses as the IANA registry does", async ({
    page,
  }) => {
    const { input, value } = await openAddressInfo(page);
    for (const [address, type] of ipv6Types) {
      await input.fill(address);
      await expect(value("Address Type"), address).toHaveText(type);
    }
  });

  test("names the IPv6 scope, multicast included", async ({ page }) => {
    const { input, value } = await openAddressInfo(page);
    for (const [address, scope] of ipv6Scopes) {
      await input.fill(address);
      await expect(value("Scope"), address).toHaveText(scope);
    }
  });

  test("classifies the IPv4 ranges of the reference table", async ({
    page,
  }) => {
    const { input, value } = await openAddressInfo(page);
    for (const [address, type] of ipv4Types) {
      await input.fill(address);
      await expect(value("Address Type"), address).toHaveText(type);
    }
  });

  test("writes the IPv4-compatible form as valid IPv6", async ({ page }) => {
    const { input, value } = await openAddressInfo(page);
    for (const [address, compatible] of ipv4Compatible) {
      await input.fill(address);
      await expect(
        value("IPv4-Compatible IPv6 (deprecated)"),
        address,
      ).toHaveText(compatible);
    }
  });

  test("the subnet tab gives the same type for a link-local prefix", async ({
    page,
  }) => {
    await page.goto(EN);
    const container = page.locator("[data-net-id]");
    const id = await container.getAttribute("data-net-id");
    await page.locator(`#${id}-ip`).fill("fe80::1");
    await page.locator(`#${id}-cidr`).fill("64");
    const results = page.locator(`#${id}-sub-results`);
    await expect(results).toContainText("fe80::/64");
    await expect(results).toContainText("Link-Local (RFC 4291)");
  });
});
/* eslint-enable sonarjs/no-hardcoded-ip */
