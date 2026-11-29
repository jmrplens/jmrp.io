import { sharedDecimals } from "@utils/decimals";
import { table } from "@utils/llms/mdx/markdown-table";
import { markdownFor } from "@utils/llms/mdx/types";

/**
 * Before/after metric bars. The props carry only `before` and `after`; the
 * delta, the percentage and (crucially) *whether the change is an
 * improvement* are computed by the component and shown as a colored arrow.
 * Color and arrows are exactly the part a reader without a screen loses, so
 * this module recomputes all three and spells the verdict out as a word.
 *
 * The arithmetic is the component's own: `diff = after − before`,
 * `pct = diff / before` (zero when `before` is 0), and
 * `lowerIsBetter` (default `true`) decides which sign counts as better.
 * Kept in step with `DeltaCompare.astro`: if the formula there changes, this
 * changes with it.
 *
 * Column headers reuse the component's own screen-reader table wording
 * (`deltaCompare.srMetric` and friends), copied here rather than imported
 * because these modules keep their visible strings local.
 *
 * Numbers stay in plain ASCII rather than the page's locale formatting: the
 * Spanish rendering of 1,365 is `1.365`, which reads as "one" to a parser.
 * They do take the component's decimal places (its `decimals` prop, else
 * those of the most precise value in the rows), so `1.5` prints as `1.50`
 * beside `0.83` on both surfaces, and a difference of two decimals never
 * leaks floating-point noise such as `-0.5890000000000001`.
 *
 * Dropped on purpose: the bar widths (a per-row rescaling of the same two
 * numbers) and `ariaLabel`, which paraphrases in prose the very rows the
 * table now states outright.
 */
const HEAD = {
  en: {
    metric: "Metric",
    before: "Before",
    after: "After",
    change: "Change",
    good: "better",
    bad: "worse",
    same: "unchanged",
  },
  es: {
    metric: "Métrica",
    before: "Antes",
    after: "Después",
    change: "Cambio",
    good: "mejor",
    bad: "peor",
    same: "sin cambio",
  },
} as const;

interface Row {
  label?: string;
  before?: number;
  after?: number;
  lowerIsBetter?: boolean;
}

/**
 * Signed number with an explicit `+`, matching the component's badge.
 *
 * @param value - The number to print.
 * @param places - Decimal places.
 * @returns The number with its sign, in plain ASCII.
 */
const signed = (value: number, places: number): string => {
  const fixed = value.toFixed(places);
  // `toFixed` keeps the sign of a value that rounds to zero ("-0.0").
  if (Number(fixed) === 0) return (0).toFixed(places);
  return value > 0 ? `+${fixed}` : fixed;
};

export default markdownFor({
  tag: "DeltaCompare",
  toMarkdown(node, ctx) {
    const rows = ctx.expr<Row[]>(node, "rows");
    if (!Array.isArray(rows) || rows.length === 0) return ctx.body(node);

    const head = HEAD[ctx.locale];
    const unit = ctx.attr(node, "unit") ?? "";
    const places =
      ctx.expr<number>(node, "decimals") ??
      sharedDecimals(
        rows.flatMap((row) => [row?.before ?? 0, row?.after ?? 0]),
      );

    const body = rows.map((row) => {
      const before = row?.before ?? 0;
      const after = row?.after ?? 0;
      const diff = after - before;
      const percent = before === 0 ? 0 : (diff / before) * 100;
      const lowerIsBetter = row?.lowerIsBetter ?? true;
      const better = lowerIsBetter ? diff < 0 : diff > 0;
      let verdict: string = head.same;
      if (diff !== 0) verdict = better ? head.good : head.bad;
      const rounded = Math.round(percent * 10) / 10;
      return [
        row?.label,
        `${before.toFixed(places)}${unit}`,
        `${after.toFixed(places)}${unit}`,
        `${signed(diff, places)}${unit} (${signed(rounded, 1).replace(/\.0$/u, "")}%), ${verdict}`,
      ];
    });

    const title = ctx.attr(node, "title");
    const caption = ctx.attr(node, "caption");
    return [
      title ? `**${title}**` : "",
      table([head.metric, head.before, head.after, head.change], body),
      caption ?? "",
    ]
      .filter(Boolean)
      .join("\n\n");
  },
});
