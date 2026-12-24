/**
 * Known-answer vectors for the Modbus frame builder and decoder.
 *
 * Every expected frame was computed outside the tool in python3: CRC-16/MODBUS
 * from the 0x8005 polynomial (check value 0x4B37 for "123456789"), LRC as the
 * two's complement of the byte sum, and the byte orders from
 * struct.pack(">f", 123.456). The FC 0F and FC 17 requests are the examples of
 * the Modbus Application Protocol Specification V1.1b3, sections 6.11 and 6.17.
 */
// cspell:locale es,en
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { blockCloudflare } from "./utils";

const EN = "/tools/modbus-frame-builder/";
const ES = "/es/tools/modbus-frame-builder/";

/** The frame area renders one span per byte, so its text has no spaces. */
const compact = (frame: string) => frame.replaceAll(" ", "");

/** Locators for the fields the vectors use. */
function fields(page: Page) {
  const build = page.locator(".mbus-build-panel");
  const decode = page.locator(".mbus-decode-panel");
  const response = page.locator(".mbus-response-panel");
  return {
    protocol: build.locator('[id$="-protocol"]'),
    func: build.locator('[id$="-func"]'),
    address: build.locator('[id$="-start-addr"]'),
    quantity: build.locator('[id$="-quantity"]'),
    writeAddress: build.locator('[id$="-write-addr"]'),
    writeQuantity: build.locator('[id$="-write-qty"]'),
    writeData: build.locator('[id$="-write-data"]'),
    subFunction: build.locator('[id$="-diag-sub"]'),
    format: build.locator('[id$="-data-fmt"]'),
    decimal: build.locator('[id$="-data-val"]'),
    order: build.locator('[id$="-byte-order"]'),
    convert: build.locator(".mbus-convert-btn"),
    decodeProtocol: decode.locator('[id$="-decode-protocol"]'),
    decodeInput: decode.locator('[id$="-decode-input"]'),
    decodeFormat: decode.locator('[id$="-decode-data-fmt"]'),
    decodeOrder: decode.locator('[id$="-decode-byte-order"]'),
    decodeButton: decode.locator(".mbus-decode-btn"),
    responseData: response.locator('[id$="-resp-data"]'),
    frame: page.locator(".mbus-frame-display"),
    breakdown: page.locator(".mbus-frame-breakdown"),
    values: page.locator(".mbus-data-interp"),
  };
}

/** Presses one of the copy buttons and reads the clipboard, for expect.poll. */
const copyAs = (page: Page, format: string) => async () => {
  await page.locator(`.mbus-copy-btn[data-copy="${format}"]`).click();
  return page.evaluate(() => navigator.clipboard.readText());
};

test.beforeEach(async ({ page }) => {
  await blockCloudflare(page);
});

test.describe("Modbus builder: write data", () => {
  for (const { url, prompt } of [
    { url: EN, prompt: "Enter the data to write, in hex, to build the frame" },
    {
      url: ES,
      prompt:
        "Introduce los datos que quieres escribir, en hex, para construir la trama",
    },
  ]) {
    for (const func of ["05", "06"]) {
      test(`FC ${func} has one value field and no default on ${url}`, async ({
        page,
      }) => {
        await page.goto(url);
        const f = fields(page);
        await f.func.selectOption(func);
        await expect(f.quantity).toBeHidden();
        await expect(f.writeData).toBeVisible();
        await expect(f.frame).toHaveText(prompt);
        await expect(f.breakdown).toBeEmpty();
      });
    }

    test(`builds single writes from the hex field on ${url}`, async ({
      page,
    }) => {
      await page.goto(url);
      const f = fields(page);
      await f.func.selectOption("06");
      await f.address.fill("1");
      await f.writeData.fill("00 63");
      await expect(f.frame).toHaveText(compact("01 06 00 01 00 63 98 23"));
      await f.writeData.fill("0063");
      await expect(f.frame).toHaveText(compact("01 06 00 01 00 63 98 23"));
      await f.writeData.fill("00 00");
      await expect(f.frame).toHaveText(compact("01 06 00 01 00 00 D8 0A"));
      await f.func.selectOption("05");
      await expect(f.frame).toHaveText(compact("01 05 00 01 00 00 9C 0A"));
      await f.writeData.fill("FF 00");
      await expect(f.frame).toHaveText(compact("01 05 00 01 FF 00 DD FA"));
    });
  }

  test("never pads, cuts or invents write data", async ({ page }) => {
    await page.goto(EN);
    const f = fields(page);
    await f.func.selectOption("06");
    await f.writeData.fill("99");
    await expect(f.frame).toHaveText(
      "Data bytes this request needs: 2. Bytes entered: 1",
    );
    await f.writeData.fill("00 0A 00 64");
    await expect(f.frame).toHaveText(
      "Data bytes this request needs: 2. Bytes entered: 4",
    );
    await f.writeData.fill("00 6G");
    await expect(f.frame).toHaveText(
      "Not valid hex: write each byte as two hex digits, for example 00 0A",
    );

    await f.writeData.fill("");
    await f.func.selectOption("10");
    await expect(f.quantity).toBeVisible();
    await expect(f.frame).toHaveText(
      "Enter the data to write, in hex, to build the frame",
    );
    await f.quantity.fill("2");
    await f.writeData.fill("00 0A");
    await expect(f.frame).toHaveText(
      "Data bytes this request needs: 4. Bytes entered: 2",
    );
    await f.writeData.fill("00 0A 00 64");
    await expect(f.frame).toHaveText(
      compact("01 10 00 00 00 02 04 00 0A 00 64 D2 46"),
    );
  });

  test("builds the FC 0F and FC 17 examples of the specification", async ({
    page,
  }) => {
    await page.goto(EN);
    const f = fields(page);
    await f.func.selectOption("0F");
    await f.address.fill("19");
    await f.quantity.fill("10");
    await f.writeData.fill("CD 01");
    await expect(f.frame).toHaveText(
      compact("01 0F 00 13 00 0A 02 CD 01 72 CB"),
    );

    await f.func.selectOption("17");
    await f.address.fill("3");
    await f.quantity.fill("6");
    await f.writeAddress.fill("14");
    await f.writeData.fill("00 FF 00 FF 00 FF");
    await expect(f.frame).toHaveText(
      "Data bytes this request needs: 2. Bytes entered: 6",
    );
    await f.writeQuantity.fill("3");
    await expect(f.frame).toHaveText(
      compact("01 17 00 03 00 06 00 0E 00 03 06 00 FF 00 FF 00 FF 46 91"),
    );
  });

  test("a diagnostics request takes its data in pairs of bytes", async ({
    page,
  }) => {
    await page.goto(EN);
    const f = fields(page);
    await f.func.selectOption("08");
    // Return Query Data loops back N x 2 bytes
    await f.writeData.fill("12");
    await expect(f.frame).toHaveText(
      "Data bytes this request needs: 2. Bytes entered: 1",
    );
    await f.writeData.fill("12 34 56");
    await expect(f.frame).toHaveText(
      "Data bytes this request needs: 4. Bytes entered: 3",
    );
    await f.writeData.fill("12 34 56 78");
    await expect(f.frame).toHaveText(compact("01 08 00 00 12 34 56 78 73 33"));
    // The other sub-functions define a single pair
    await f.subFunction.selectOption("0002");
    await expect(f.frame).toHaveText(
      "Data bytes this request needs: 2. Bytes entered: 4",
    );
    await f.writeData.fill("00 00");
    await expect(f.frame).toHaveText(compact("01 08 00 02 00 00 41 CB"));
  });

  test("a negative quantity counts as 1", async ({ page }) => {
    await page.goto(EN);
    const f = fields(page);
    await f.func.selectOption("0F");
    await f.quantity.fill("-1");
    await f.writeData.fill("00 0A");
    await expect(f.frame).toHaveText(
      "Data bytes this request needs: 1. Bytes entered: 2",
    );
    await f.func.selectOption("10");
    await expect(f.frame).toHaveText(
      compact("01 10 00 00 00 01 02 00 0A 26 57"),
    );
    await f.func.selectOption("17");
    await f.writeQuantity.fill("-1");
    await expect(f.frame).toHaveText(
      compact("01 17 00 00 00 01 00 00 00 01 02 00 0A D4 A9"),
    );
  });

  test("the decimal helper fills the hex field or says why it cannot", async ({
    page,
  }) => {
    await page.goto(EN);
    const f = fields(page);
    await f.func.selectOption("06");
    await f.address.fill("1");
    await f.decimal.fill("99");
    await f.convert.click();
    await expect(f.writeData).toHaveValue("00 63");
    await expect(f.frame).toHaveText(compact("01 06 00 01 00 63 98 23"));

    for (const bad of ["abc", "65536", "-1", "1.5"]) {
      await f.decimal.fill(bad);
      await f.convert.click();
      await expect(f.writeData).toHaveValue("");
      await expect(f.frame).toHaveText(
        "At least one value is not a number that fits Unsigned Int 16",
      );
    }

    await f.address.fill("0");
    await f.format.selectOption("int16");
    await f.decimal.fill("-5");
    await f.convert.click();
    await expect(f.frame).toHaveText(compact("01 06 00 00 FF FB 89 B9"));
  });

  test("an unfinished request leaves nothing to copy", async ({ page }) => {
    await page.goto(EN);
    const f = fields(page);
    await expect(f.frame).toHaveText(compact("01 03 00 00 00 0A C5 CD"));
    await page.evaluate(() => navigator.clipboard.writeText("untouched"));
    await f.func.selectOption("06");
    await page.locator('.mbus-copy-btn[data-copy="spaces"]').click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe("untouched");
  });

  for (const { preset, frame } of [
    { preset: "read10holding", frame: "01 03 00 00 00 0A C5 CD" },
    { preset: "writesinglecoil", frame: "01 05 00 00 FF 00 8C 3A" },
    { preset: "writesingleregister", frame: "01 06 00 00 00 64 88 21" },
    {
      preset: "writemultiple",
      frame: "01 10 00 00 00 02 04 00 0A 00 64 D2 46",
    },
    { preset: "diagnostics", frame: "01 08 00 00 12 34 ED 7C" },
    { preset: "exceptionresp", frame: "01 83 02 C0 F1" },
  ]) {
    test(`preset ${preset} builds its frame`, async ({ page }) => {
      await page.goto(EN);
      await page.locator(".mbus-presets-summary").click();
      await page.locator(`[data-preset="${preset}"]`).click();
      await expect(fields(page).frame).toHaveText(compact(frame));
    });
  }

  test("links shared before the change keep their frame", async ({ page }) => {
    const f = fields(page);
    await page.goto(
      `${EN}?mode=build&proto=rtu&slave=1&fc=06&addr=0&qty=1&afmt=0based&wd=00+64`,
    );
    await expect(f.frame).toHaveText(compact("01 06 00 00 00 64 88 21"));
    await page.goto(
      `${EN}?mode=build&proto=rtu&slave=1&fc=10&addr=0&qty=2&afmt=0based&wd=00+0A+00+64`,
    );
    await expect(f.frame).toHaveText(
      compact("01 10 00 00 00 02 04 00 0A 00 64 D2 46"),
    );
  });

  test("a shared FC 17 link carries the write address and quantity", async ({
    page,
  }) => {
    await page.goto(EN);
    const f = fields(page);
    const frame = compact(
      "01 17 00 03 00 06 00 0E 00 03 06 00 FF 00 FF 00 FF 46 91",
    );
    await f.func.selectOption("17");
    await f.address.fill("3");
    await f.quantity.fill("6");
    await f.writeAddress.fill("14");
    await f.writeQuantity.fill("3");
    await f.writeData.fill("00FF00FF00FF");
    await expect(f.frame).toHaveText(frame);
    await page.locator(".mbus-share-btn").click();
    await expect(page).toHaveURL(/fc=17/);
    await page.reload();
    await expect(f.frame).toHaveText(frame);
  });
});

/** 123.456 as float32 in each order, as the byte order table documents it. */
const FLOAT_ORDERS = [
  { order: "BE", bytes: "42 F6 E9 79", write: "89 97", read: "80 0B" },
  { order: "LE", bytes: "E9 79 42 F6", write: "A6 CC", read: "AF 50" },
  { order: "MBE", bytes: "F6 42 79 E9", write: "82 2D", read: "8B B1" },
  { order: "MLE", bytes: "79 E9 F6 42", write: "FC 96", read: "F5 0A" },
];

test.describe("Modbus byte orders", () => {
  for (const url of [EN, ES]) {
    for (const { order, bytes, write, read } of FLOAT_ORDERS) {
      test(`${order} is ${bytes} in both directions on ${url}`, async ({
        page,
      }) => {
        await page.goto(url);
        const f = fields(page);
        await expect(
          page.getByRole("cell", { name: bytes, exact: true }),
        ).toBeVisible();

        await f.func.selectOption("10");
        await f.quantity.fill("2");
        await f.format.selectOption("float32");
        await f.order.selectOption(order);
        await f.decimal.fill("123.456");
        await f.convert.click();
        await expect(f.writeData).toHaveValue(bytes);
        await expect(f.frame).toHaveText(
          compact(`01 10 00 00 00 02 04 ${bytes} ${write}`),
        );

        await page.locator('[data-mode="decode"]').click();
        await f.decodeFormat.selectOption("float32");
        await f.decodeOrder.selectOption(order);
        await f.decodeInput.fill(`01 03 04 ${bytes} ${read}`);
        await f.decodeButton.click();
        await expect(f.breakdown).toContainText("CRC: ✓");
        await expect(f.values.locator("tbody tr")).toHaveText(
          `#0${bytes}123.4560`,
        );
      });
    }
  }

  // 305419896 = 0x12345678
  for (const { order, bytes } of [
    { order: "BE", bytes: "12 34 56 78" },
    { order: "LE", bytes: "56 78 12 34" },
    { order: "MBE", bytes: "34 12 78 56" },
    { order: "MLE", bytes: "78 56 34 12" },
  ]) {
    test(`uint32 0x12345678 in ${order} is ${bytes}`, async ({ page }) => {
      await page.goto(EN);
      const f = fields(page);
      await f.func.selectOption("10");
      await f.quantity.fill("2");
      await f.format.selectOption("uint32");
      await f.order.selectOption(order);
      await f.decimal.fill("305419896");
      await f.convert.click();
      await expect(f.writeData).toHaveValue(bytes);
    });
  }
});

test.describe("Modbus decoder input", () => {
  for (const url of [EN, ES]) {
    test(`the example of the guide decodes with a valid CRC on ${url}`, async ({
      page,
    }) => {
      await page.goto(url);
      const f = fields(page);
      const example = "01 03 04 00 0A 00 64 DB DA";
      await expect(page.getByText(example)).toBeVisible();
      await page.locator('[data-mode="decode"]').click();
      await f.decodeFormat.selectOption("uint16");
      await f.decodeInput.fill(example);
      await f.decodeButton.click();
      await expect(f.breakdown).toContainText("CRC: ✓");
      await expect(f.values.locator("tbody tr")).toHaveText([
        "#000 0A10",
        "#100 64100",
      ]);
    });
  }

  const WRITE_TWO = "01 10 00 00 00 02 04 00 0A 00 64 D2 46";
  for (const { name, input, frame, check } of [
    {
      name: "RTU without spaces",
      input: compact(WRITE_TWO),
      frame: WRITE_TWO,
      check: "CRC: ✓",
    },
    {
      name: "RTU write multiple, not TCP",
      input: WRITE_TWO,
      frame: WRITE_TWO,
      check: "CRC: ✓",
    },
    {
      // Bytes 2 to 5 also read as a well-formed MBAP header: only the CRC tells
      name: "RTU write coils that also looks like TCP",
      input: "01 0F 00 00 00 04 01 0B 7F 51",
      frame: "01 0F 00 00 00 04 01 0B 7F 51",
      check: "CRC: ✓",
    },
    {
      name: "RTU with a wrong CRC, not TCP",
      input: "01 10 00 00 00 02 04 00 0A 00 64 00 00",
      frame: "01 10 00 00 00 02 04 00 0A 00 64 00 00",
      check: "expected D2 46",
    },
    {
      name: "C array",
      input: "{ 0x01, 0x03, 0x00, 0x00, 0x00, 0x0A, 0xC5, 0xCD }",
      frame: "01 03 00 00 00 0A C5 CD",
      check: "CRC: ✓",
    },
    {
      name: "Python bytes",
      input: String.raw`b'\x01\x03\x00\x00\x00\x0a\xc5\xcd'`,
      frame: "01 03 00 00 00 0A C5 CD",
      check: "CRC: ✓",
    },
    {
      name: "a string of escapes",
      input: String.raw`"\x01\x03\x00\x00\x00\x0A\xC5\xCD"`,
      frame: "01 03 00 00 00 0A C5 CD",
      check: "CRC: ✓",
    },
    {
      name: "bytes with an h suffix",
      input: "01h 03h 00h 00h 00h 0Ah C5h CDh",
      frame: "01 03 00 00 00 0A C5 CD",
      check: "CRC: ✓",
    },
    {
      name: "TCP without spaces",
      input: "00010000000601030000000A",
      frame: "00 01 00 00 00 06 01 03 00 00 00 0A",
      check: "Transaction: 1",
    },
    {
      name: "the shortest TCP request (FC 07)",
      input: "00 01 00 00 00 02 01 07",
      frame: "00 01 00 00 00 02 01 07",
      check: "Transaction: 1",
    },
    {
      name: "ASCII",
      input: ":01030000000AF2",
      frame: "01 03 00 00 00 0A F2",
      check: "LRC: ✓",
    },
    {
      name: "ASCII as the bytes on the wire",
      input: "3A 30 31 30 33 30 30 30 30 30 30 30 41 46 32 0D 0A",
      frame: "01 03 00 00 00 0A F2",
      check: "LRC: ✓",
    },
  ]) {
    test(`auto-detects ${name}`, async ({ page }) => {
      await page.goto(EN);
      const f = fields(page);
      await page.locator('[data-mode="decode"]').click();
      await f.decodeProtocol.selectOption("auto");
      await f.decodeInput.fill(input);
      await f.decodeButton.click();
      await expect(f.breakdown).toContainText(check);
      await expect(f.frame).toHaveText(compact(frame));
    });
  }

  test("a leading colon reads as ASCII with the default protocol", async ({
    page,
  }) => {
    await page.goto(EN);
    const f = fields(page);
    await page.locator('[data-mode="decode"]').click();
    await f.decodeInput.fill(":01030000000AF2");
    await f.decodeButton.click();
    await expect(f.breakdown).toContainText("LRC: ✓");
  });

  test("a half byte is reported, not guessed", async ({ page }) => {
    await page.goto(EN);
    const f = fields(page);
    await page.locator('[data-mode="decode"]').click();
    await f.decodeInput.fill("01030000000AC5C");
    await f.decodeButton.click();
    await expect(f.frame).toHaveText(
      "Not valid hex: write each byte as two hex digits, for example 00 0A",
    );
  });

  for (const input of [
    // Python prints 0x64 as "d" and 0x20 as a space
    String.raw`b'\x01\x03\x02\x00dd\xb9\xaf'`,
    String.raw`b'\x01\x03\x02\x00d\xb9\xaf'`,
    String.raw`\x01\x03\x02\x00d\xb9\xaf`,
    String.raw`b'\x01\x03\x02 \x00\xa1\x84'`,
  ]) {
    test(`${input} is reported, not misread`, async ({ page }) => {
      await page.goto(EN);
      const f = fields(page);
      await page.locator('[data-mode="decode"]').click();
      await f.decodeProtocol.selectOption("auto");
      await f.decodeInput.fill(input);
      await f.decodeButton.click();
      await expect(f.frame).toHaveText(
        "Not valid hex: write each byte as two hex digits, for example 00 0A",
      );
    });
  }

  test("the response builder takes data without spaces", async ({ page }) => {
    await page.goto(EN);
    const f = fields(page);
    await page.locator('[data-mode="response"]').click();
    await f.responseData.fill("04000A0064");
    await expect(f.frame).toHaveText(compact("01 03 04 00 0A 00 64 DB DA"));
  });
});

test.describe("Modbus copy formats", () => {
  test("RTU copies", async ({ page }) => {
    await page.goto(EN);
    await expect.poll(copyAs(page, "spaces")).toBe("01 03 00 00 00 0A C5 CD");
    await expect.poll(copyAs(page, "nospaces")).toBe("01030000000AC5CD");
    await expect
      .poll(copyAs(page, "carray"))
      .toBe("{ 0x01, 0x03, 0x00, 0x00, 0x00, 0x0A, 0xC5, 0xCD }");
    await expect
      .poll(copyAs(page, "python"))
      .toBe(String.raw`b'\x01\x03\x00\x00\x00\x0a\xc5\xcd'`);
  });

  const ASCII_C =
    "{ 0x3A, 0x30, 0x31, 0x30, 0x33, 0x30, 0x30, 0x30, 0x30, 0x30, 0x30, 0x30, 0x41, 0x46, 0x32, 0x0D, 0x0A }";
  const ASCII_PYTHON = String.raw`b'\x3a\x30\x31\x30\x33\x30\x30\x30\x30\x30\x30\x30\x41\x46\x32\x0d\x0a'`;

  test("ASCII copies hold the bytes on the wire", async ({ page }) => {
    await page.goto(EN);
    const f = fields(page);
    await f.protocol.selectOption("ascii");
    await expect.poll(copyAs(page, "spaces")).toBe(":01030000000AF2");
    await expect.poll(copyAs(page, "nospaces")).toBe(":01030000000AF2");
    await expect.poll(copyAs(page, "carray")).toBe(ASCII_C);
    await expect.poll(copyAs(page, "python")).toBe(ASCII_PYTHON);

    // The decoder reads the copy back and copies the same bytes again
    await page.locator('[data-mode="decode"]').click();
    await f.decodeProtocol.selectOption("ascii");
    await f.decodeInput.fill(ASCII_C);
    await f.decodeButton.click();
    await expect(f.breakdown).toContainText("LRC: ✓");
    await expect.poll(copyAs(page, "spaces")).toBe(":01030000000AF2");
    await expect.poll(copyAs(page, "python")).toBe(ASCII_PYTHON);
  });

  test("ASCII exception response copies", async ({ page }) => {
    await page.goto(`${EN}?mode=response&rproto=ascii&rslave=1&rfc=exception`);
    // Original FC 03 and exception 01: LRC of 01 83 01 is 7B
    await expect.poll(copyAs(page, "spaces")).toBe(":0183017B");
    await expect
      .poll(copyAs(page, "carray"))
      .toBe(
        "{ 0x3A, 0x30, 0x31, 0x38, 0x33, 0x30, 0x31, 0x37, 0x42, 0x0D, 0x0A }",
      );
  });
});
