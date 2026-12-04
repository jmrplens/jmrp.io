import { table } from "@utils/llms/mdx/markdown-table";
import { markdownFor } from "@utils/llms/mdx/types";

/**
 * Stacked phase bars. The bars themselves are widths, which a reader without
 * a screen cannot use, so the twin is the table they encode: one row per bar,
 * one column per phase, then the remainder (when any row has one), the total
 * and the per-row note.
 *
 * The arithmetic is the component's own: with `cumulative` each value is a
 * running total and a phase is its difference from the previous one; the
 * remainder is `total − Σ phases`, clamped at zero, and the total defaults to
 * that sum. Kept in step with `PhaseBars.astro`: if the formula there
 * changes, this changes with it.
 *
 * Numbers stay in plain ASCII rather than the page's locale formatting, as in
 * every other twin: the Spanish rendering of 2,046 is `2.046`.
 *
 * Dropped on purpose: the palette tones, the scale maximum (presentation) and
 * `ariaLabel`, which paraphrases the rows the table states outright. The
 * reference lines are kept as a sentence, since they are the yardstick the
 * bars are drawn against.
 */
const HEAD = {
  en: {
    row: "Row",
    rest: "Rest",
    total: "Total",
    note: "Note",
    markers: "Reference lines",
    at: "at",
    over: "over",
  },
  es: {
    row: "Fila",
    rest: "Resto",
    total: "Total",
    note: "Nota",
    markers: "Líneas de referencia",
    at: "en",
    over: "por encima de",
  },
} as const;

interface Segment {
  label?: string;
}

interface Row {
  label?: string;
  values?: number[];
  total?: number;
  note?: string;
}

interface Marker {
  value?: number;
  label?: string;
}

export default markdownFor({
  tag: "PhaseBars",
  toMarkdown(node, ctx) {
    const segments = ctx.expr<Segment[]>(node, "segments");
    const rows = ctx.expr<Row[]>(node, "rows");
    if (!Array.isArray(segments) || !Array.isArray(rows) || rows.length === 0)
      return ctx.body(node);

    const head = HEAD[ctx.locale];
    const unit = ctx.attr(node, "unit") ?? "";
    const cumulative = ctx.flag(node, "cumulative");
    const restLabel = ctx.attr(node, "remainderLabel") ?? head.rest;
    const markers = ctx.expr<Marker[]>(node, "markers") ?? [];
    const limit = ctx.expr<number>(node, "highlightAbove");

    const computed = rows.map((row) => {
      const values = Array.isArray(row?.values) ? row.values : [];
      const parts = segments.map((_, i) => {
        const value = values[i] ?? 0;
        const previous = cumulative && i > 0 ? (values[i - 1] ?? 0) : 0;
        return Math.max(0, value - previous);
      });
      const sum = parts.reduce((a, b) => a + b, 0);
      const total = row?.total ?? sum;
      return { row, parts, rest: Math.max(0, total - sum), total };
    });

    const hasRest = computed.some((c) => c.rest > 0);
    const hasNote = rows.some((row) => Boolean(row?.note));

    const columns = [
      ctx.attr(node, "labelHeader") ?? head.row,
      ...segments.map((s) => s?.label ?? ""),
      ...(hasRest ? [restLabel] : []),
      head.total,
      ...(hasNote ? [head.note] : []),
    ];
    const body = computed.map((c) => {
      const over =
        typeof limit === "number" && c.total > limit
          ? ` (${head.over} ${limit}${unit})`
          : "";
      return [
        c.row?.label ?? "",
        ...c.parts.map((value) => `${value}${unit}`),
        ...(hasRest ? [`${c.rest}${unit}`] : []),
        `${c.total}${unit}${over}`,
        ...(hasNote ? [c.row?.note ?? ""] : []),
      ];
    });

    const lines = markers
      .filter((m) => typeof m?.value === "number")
      .map((m) => `${m.label ?? ""} ${head.at} ${m.value}${unit}`.trim());

    const title = ctx.attr(node, "title");
    const caption = ctx.attr(node, "caption");
    return [
      title ? `**${title}**` : "",
      table(columns, body),
      lines.length > 0 ? `${head.markers}: ${lines.join("; ")}.` : "",
      caption ?? "",
    ]
      .filter(Boolean)
      .join("\n\n");
  },
});
