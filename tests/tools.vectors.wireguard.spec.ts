/**
 * Known-answer vectors for the WireGuard generator's addressing.
 *
 * Expected addresses were computed with Python's ipaddress module: the router
 * takes the first address after the network address, client n the one at offset
 * n + 1, and no IPv4 client takes the broadcast address.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { blockCloudflare } from "./utils";

const EN = "/tools/wireguard-config-generator/";
const ES = "/es/tools/wireguard-config-generator/";

/** Every field id is `<data-wg-id>-<suffix>`. */
async function openGenerator(page: Page, url = EN) {
  await page.goto(url);
  const container = page.locator("[data-wg-id]");
  const id = await container.getAttribute("data-wg-id");
  const field = (suffix: string) => page.locator(`#${id}-${suffix}`);
  return {
    field,
    ipv4: container.locator(".wg-peer-ipv4"),
    ipv6: container.locator(".wg-peer-ipv6"),
    routeros: field("output-routeros"),
    client: field("output-client"),
  };
}

/* eslint-disable sonarjs/no-hardcoded-ip -- the addresses are the vectors */
const ipv4Subnets = [
  ["10.8.0.0/24", "10.8.0.1/24", "10.8.0.2", "10.8.0.3"],
  ["10.8.0.16/28", "10.8.0.17/28", "10.8.0.18", "10.8.0.19"],
  ["172.16.5.77/20", "172.16.0.1/20", "172.16.0.2", "172.16.0.3"],
];

const ipv6Prefixes = [
  [
    "2001:db8:1:2:3::/80",
    "2001:db8:1:2:3::1/80",
    "2001:db8:1:2:3::2",
    "2001:db8:1:2:3::3",
  ],
  ["fd00::10:0/112", "fd00::10:1/112", "fd00::10:2", "fd00::10:3"],
  [
    "fd12:3456:789a:1:0:0:0:0/64",
    "fd12:3456:789a:1::1/64",
    "fd12:3456:789a:1::2",
    "fd12:3456:789a:1::3",
  ],
];

test.describe("WireGuard generator vectors", () => {
  test.beforeEach(async ({ page }) => {
    await blockCloudflare(page);
  });

  for (const [subnet, router, first, second] of ipv4Subnets) {
    test(`the clients follow the IPv4 subnet ${subnet}`, async ({ page }) => {
      const { field, ipv4, routeros, client } = await openGenerator(page);
      await field("vpn-subnet").fill(subnet);
      await expect(ipv4).toHaveValue(first);
      await field("add-peer").click();
      await expect(ipv4.nth(1)).toHaveValue(second);

      await expect(routeros).toContainText(`address=${router} `);
      await expect(routeros).toContainText(`allowed-address=${first}/32,`);
      await expect(routeros).toContainText(`client-address=${second}/32,`);
      await expect(client).toContainText(`Address = ${first}/32, `);
      await expect(routeros).not.toContainText("192.168.100.");
      await expect(client).not.toContainText("192.168.100.");
    });
  }

  for (const [prefix, router, first, second] of ipv6Prefixes) {
    test(`the clients follow the IPv6 prefix ${prefix}`, async ({ page }) => {
      const { field, ipv6, routeros, client } = await openGenerator(page);
      await field("add-peer").click();
      await field("vpn-ipv6").fill(prefix);
      await expect(ipv6.nth(0)).toHaveValue(first);
      await expect(ipv6.nth(1)).toHaveValue(second);

      await expect(routeros).toContainText(`address=${router} `);
      await expect(client).toContainText(`${first}/128`);
      await expect(client).toContainText(`${second}/128`);
      await expect(routeros).not.toContainText("fd00:1111:2222:100:");
    });
  }

  test("keeps a client address typed by hand and never repeats it", async ({
    page,
  }) => {
    const { field, ipv4 } = await openGenerator(page);
    await field("add-peer").click();
    await ipv4.nth(0).fill("10.8.0.2");
    await field("vpn-subnet").fill("10.8.0.0/24");
    await expect(ipv4.nth(0)).toHaveValue("10.8.0.2");
    await expect(ipv4.nth(1)).toHaveValue("10.8.0.3");

    // Emptying the field hands it back to the generator.
    await ipv4.nth(0).fill("10.8.0.99");
    await ipv4.nth(0).fill("");
    await ipv4.nth(0).blur();
    await expect(ipv4.nth(0)).toHaveValue("10.8.0.2");
  });

  test("moves an automatic address that is then typed for another client", async ({
    page,
  }) => {
    const { field, ipv4, ipv6, routeros } = await openGenerator(page);
    await field("vpn-subnet").fill("10.8.0.0/24");
    await field("vpn-ipv6").fill("fd00::/64");
    await field("add-peer").click();
    await field("add-peer").click();

    // Client 2 holds 10.8.0.3; the lowest address left free is 10.8.0.2.
    await ipv4.nth(0).fill("10.8.0.3");
    await ipv4.nth(0).blur();
    await expect(ipv4.nth(0)).toHaveValue("10.8.0.3");
    await expect(ipv4.nth(1)).toHaveValue("10.8.0.2");
    await expect(ipv4.nth(2)).toHaveValue("10.8.0.4");
    await expect(routeros).toContainText("allowed-address=10.8.0.2/32,");

    // The same address as fd00::3, in another spelling.
    await ipv6.nth(0).fill("FD00:0:0:0::0003");
    await ipv6.nth(0).blur();
    await expect(ipv6.nth(0)).toHaveValue("FD00:0:0:0::0003");
    await expect(ipv6.nth(1)).toHaveValue("fd00::2");
    await expect(ipv6.nth(2)).toHaveValue("fd00::4");
  });

  test("recognizes a typed IPv6 address in any spelling", async ({ page }) => {
    const { field, ipv6 } = await openGenerator(page);
    await field("vpn-ipv6").fill("fd00::/64");
    await ipv6.nth(0).fill("FD00:0:0:0::0003");
    await field("add-peer").click();
    await field("add-peer").click();
    await expect(ipv6.nth(1)).toHaveValue("fd00::2");
    await expect(ipv6.nth(2)).toHaveValue("fd00::4");
  });

  test("gives a freed address to the client left without one", async ({
    page,
  }) => {
    const { field, ipv4, ipv6, routeros } = await openGenerator(page);
    // Clients can take .250 to .254 (five) and ::2 to ::7 (six).
    await field("vpn-subnet").fill("10.8.0.248/29");
    await field("vpn-ipv6").fill("fd00::/125");
    for (let i = 0; i < 6; i++) await field("add-peer").click();
    await expect(ipv4.nth(5)).toHaveValue("");
    await expect(ipv6.nth(5)).toHaveValue("fd00::7");
    await expect(ipv6.nth(6)).toHaveValue("");

    const secondRemoveButton = page.locator(".wg-remove-peer-btn").nth(1);
    await secondRemoveButton.click();
    await expect(ipv4.nth(1)).toHaveValue("10.8.0.252");
    await expect(ipv4.nth(4)).toHaveValue("10.8.0.251");
    await expect(ipv4.nth(5)).toHaveValue("");
    await expect(ipv6.nth(1)).toHaveValue("fd00::4");
    await expect(ipv6.nth(5)).toHaveValue("fd00::3");
    await expect(field("vpn-ipv6-error")).toBeEmpty();
    await expect(field("vpn-subnet-error")).not.toBeEmpty();

    await secondRemoveButton.click();
    await expect(ipv4.nth(4)).toHaveValue("10.8.0.252");
    await expect(field("vpn-subnet-error")).toBeEmpty();
    await expect(routeros).toContainText("allowed-address=10.8.0.252/32,");
  });

  test("stops before the broadcast address and says so", async ({ page }) => {
    const { field, ipv4, routeros } = await openGenerator(page);
    const error = field("vpn-subnet-error");
    // 10.8.0.248/29: router .249, clients .250 to .254, broadcast .255.
    await field("vpn-subnet").fill("10.8.0.248/29");
    for (let i = 0; i < 4; i++) await field("add-peer").click();
    await expect(ipv4.nth(4)).toHaveValue("10.8.0.254");
    await expect(error).toBeEmpty();

    await field("add-peer").click();
    await expect(ipv4.nth(5)).toHaveValue("");
    await expect(error).toContainText(
      "10.8.0.248/29 does not have enough addresses",
    );
    await expect(routeros).not.toContainText("10.8.0.");

    await field("vpn-subnet").fill("10.8.0.0/24");
    await expect(ipv4.nth(5)).toHaveValue("10.8.0.7");
    await expect(error).toBeEmpty();
    await expect(routeros).toContainText("allowed-address=10.8.0.7/32,");
  });

  for (const [suffix, bad, good] of [
    ["vpn-subnet", "999.1.1.1/24", "10.8.0.0/24"],
    ["vpn-subnet", "10.8.0.0", "10.8.0.0/24"],
    ["lan-subnet", "192.168.0.0/33", "192.168.0.0/24"],
    ["vpn-ipv6", "fd00:1:2/64", "fd00:1:2::/64"],
  ]) {
    test(`${suffix} rejects ${bad} and drops the old output`, async ({
      page,
    }) => {
      const { field, routeros, client } = await openGenerator(page);
      const input = field(suffix);
      await expect(routeros).toContainText("/interface wireguard add");

      await input.fill(bad);
      await expect(input).toHaveAttribute("aria-invalid", "true");
      await expect(input).toHaveAccessibleDescription(/not a valid IPv[46]/);
      await expect(field(`${suffix}-error`)).toBeVisible();
      await expect(routeros).toHaveText(/^# Correct the marked/);
      await expect(client).toHaveText(/^# Correct the marked/);

      await input.fill(good);
      await expect(input).not.toHaveAttribute("aria-invalid", "true");
      await expect(field(`${suffix}-error`)).toBeEmpty();
      await expect(routeros).toContainText("/interface wireguard add");
    });
  }

  test("an IPv6 error does not block an IPv4-only tunnel", async ({ page }) => {
    const { field, routeros } = await openGenerator(page);
    await field("vpn-ipv6").fill("nonsense");
    await expect(routeros).not.toContainText("/interface wireguard add");
    await field("enable-ipv6").uncheck();
    await expect(routeros).toContainText("/interface wireguard add");
  });

  test("reports an invalid subnet in Spanish", async ({ page }) => {
    const { field } = await openGenerator(page, ES);
    await field("vpn-subnet").fill("999.1.1.1/24");
    await expect(field("vpn-subnet-error")).toContainText(
      "No es una subred IPv4",
    );
  });
});
/* eslint-enable sonarjs/no-hardcoded-ip */
