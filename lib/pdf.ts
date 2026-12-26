import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { Entry } from "./types";
import {
  fmt,
  giftLines,
  giftsOf,
  personTotal,
  rs,
  today,
  type RangeSummary,
} from "./utils";
type RGB = ReturnType<typeof rgb>;
// The built-in PDF font only knows Latin letters. Anything else becomes "?".
const safe = (s: string) =>
  s.replace(
    /[^\x20-\x7E\u00A0-\u00FF\u2018\u2019\u201C\u201D\u2013\u2014\u2022\u20AC]/g,
    "?",
  );

export const receiptName = (e: Entry) =>
  `give-and-take_${e.type}_${e.date}_${(e.title || e.event)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}.pdf`;

const C = {
  ink: rgb(0.06, 0.09, 0.16),
  mute: rgb(0.39, 0.45, 0.55),
  rule: rgb(0.85, 0.88, 0.91),
  rose: rgb(0.882, 0.114, 0.282),
  green: rgb(0.02, 0.588, 0.412),
  brand: rgb(0.15, 0.26, 0.44),
  tile: rgb(0.965, 0.972, 0.98),
  roseTint: rgb(1, 0.945, 0.949),
  greenTint: rgb(0.925, 0.992, 0.961),
};

type Col = { x: number; w: number; align?: "left" | "right" };
type Cell = {
  col: number;
  text: string;
  bold?: boolean;
  size?: number;
  color?: RGB;
  sub?: string;
  subs?: string[];
  subSize?: number;
};
// A small page-layout helper: wrapped text, measured columns, rows that never split across pages.
async function makeDoc(
  size: [number, number],
  M: number,
  accent: RGB,
  title: string,
) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  const reg = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [W, H] = size;
  let page = pdf.addPage(size);
  let y = 0;
  let onNew: (() => void) | null = null;
  const start = () => {
    page.drawRectangle({ x: 0, y: H - 6, width: W, height: 6, color: accent });
    y = H - M - 4;
  };
  start();
  const newPage = () => {
    page = pdf.addPage(size);
    start();
    onNew?.();
  };
  const need = (h: number) => {
    if (y - h < M + 16) newPage();
  };
  const font = (b?: boolean) => (b ? bold : reg);
  const width = (s: string, size: number, b?: boolean) =>
    font(b).widthOfTextAtSize(safe(s), size);

  // Splits text into lines that fit `max`. Very long words are broken instead of running off the page.
  const wrap = (
    s: string,
    size: number,
    b: boolean | undefined,
    max: number,
  ): string[] => {
    const lines: string[] = [];
    let cur = "";
    const push = () => {
      if (cur) {
        lines.push(cur);
        cur = "";
      }
    };
    for (const w of safe(s).split(/\s+/).filter(Boolean)) {
      let word = w;
      while (font(b).widthOfTextAtSize(word, size) > max && word.length > 1) {
        let cut = word.length - 1;
        while (
          cut > 1 &&
          font(b).widthOfTextAtSize(word.slice(0, cut), size) > max
        )
          cut--;
        push();
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      const next = cur ? `${cur} ${word}` : word;
      if (cur && font(b).widthOfTextAtSize(next, size) > max) {
        push();
        cur = word;
      } else cur = next;
    }
    push();
    return lines.length ? lines : [""];
  };

  const text = (
    s: string,
    x: number,
    yy: number,
    size: number,
    b?: boolean,
    color: RGB = C.ink,
  ) => page.drawText(safe(s), { x, y: yy, size, font: font(b), color });
  const textRight = (
    s: string,
    xr: number,
    yy: number,
    size: number,
    b?: boolean,
    color: RGB = C.ink,
  ) => text(s, xr - width(s, size, b), yy, size, b, color);
  const rule = (dashed = false, at = y) =>
    page.drawLine({
      start: { x: M, y: at },
      end: { x: W - M, y: at },
      thickness: 0.8,
      color: C.rule,
      ...(dashed ? { dashArray: [3, 3] } : {}),
    });

  // One row of a table. Each cell wraps inside its column; the row is as tall as its tallest cell.
  const row = (cols: Col[], cells: Cell[], opts: { line?: boolean } = {}) => {
    const prepared = cells.map((c) => {
      const col = cols[c.col];
      const size = c.size ?? 9;
      const ss = c.subSize ?? 7.5;
      const lines = wrap(c.text, size, c.bold, col.w);
      const subLines = (c.subs ?? (c.sub ? [c.sub] : [])).flatMap((t) =>
        wrap(t, ss, false, col.w),
      );
      return {
        c,
        col,
        size,
        ss,
        lines,
        subLines,
        h: lines.length * size * 1.3 + subLines.length * ss * 1.3,
      };
    });
    const h = Math.max(...prepared.map((p) => p.h)) + 9;
    need(h);
    prepared.forEach(({ c, col, size, ss, lines, subLines }) => {
      let base = y - size;
      lines.forEach((l) => {
        if (col.align === "right")
          textRight(l, col.x + col.w, base, size, c.bold, c.color);
        else text(l, col.x, base, size, c.bold, c.color);
        base -= size * 1.3;
      });
      let sb = y - lines.length * size * 1.3 - ss * 0.73;
      subLines.forEach((l) => {
        if (col.align === "right")
          textRight(l, col.x + col.w, sb, ss, false, C.mute);
        else text(l, col.x, sb, ss, false, C.mute);
        sb -= ss * 1.3;
      });
    });
    y -= h;
    if (opts.line) rule(false, y + 4);
  };

  // Column headings. The headings are drawn again at the top of every new page.
  const head = (cols: Col[], labels: string[]) => {
    const draw = () => {
      labels.forEach((l, i) => {
        if (cols[i].align === "right")
          textRight(l, cols[i].x + cols[i].w, y - 7.5, 7.5, true, C.mute);
        else text(l, cols[i].x, y - 7.5, 7.5, true, C.mute);
      });
      y -= 13;
      rule();
      y -= 8;
    };
    need(34);
    draw();
    onNew = draw;
  };

  const tile = (
    x: number,
    w: number,
    label: string,
    value: string,
    color: RGB,
  ) => {
    page.drawRectangle({ x, y: y - 46, width: w, height: 46, color: C.tile });
    text(label, x + 10, y - 15, 7.5, true, C.mute);
    let vs = 13;
    while (width(value, vs, true) > w - 20 && vs > 8) vs -= 1;
    text(value, x + 10, y - 35, vs, true, color);
  };

  // "Page 1 of 3" at the bottom of every page (only when there is more than one page).
  const finish = async () => {
    const pages = pdf.getPages();
    if (pages.length > 1) {
      pages.forEach((p, i) => {
        const t = `Give and Take  -  Page ${i + 1} of ${pages.length}`;
        p.drawText(t, {
          x: W - M - reg.widthOfTextAtSize(t, 8),
          y: 22,
          size: 8,
          font: reg,
          color: C.mute,
        });
      });
    }
    return pdf.save();
  };

  return {
    W,
    H,
    M,
    inner: W - 2 * M,
    width,
    wrap,
    text,
    textRight,
    rule,
    row,
    head,
    tile,
    need,
    finish,
    get y() {
      return y;
    },
    set y(v: number) {
      y = v;
    },
    get page() {
      return page;
    },
    clearHeader: () => {
      onNew = null;
    },
    newPage,
    rect: (x: number, yy: number, w: number, h: number, color: RGB) =>
      page.drawRectangle({ x, y: yy, width: w, height: h, color }),
  };
}

// Width of a money column: wide enough for the biggest amount and for the heading.
const moneyW = (
  d: { width: (s: string, size: number, b?: boolean) => number },
  values: string[],
  heading: string,
  size = 9,
) =>
  Math.ceil(
    Math.max(
      d.width(heading, 7.5, true),
      ...values.map((v) => d.width(v, size, true)),
    ),
  ) + 14;

// ---------------------------------------------------------------------------
// One receipt for the whole event, with every person listed.
export async function buildReceipt(e: Entry): Promise<Uint8Array> {
  const given = e.type === "given";
  const accent = given ? C.rose : C.green;
  const d = await makeDoc(
    [420, 595],
    34,
    accent,
    `Give and Take receipt ${e.id.slice(-6)}`,
  );
  const { M, W, inner } = d;

  d.text("Give and Take", M, d.y - 16, 17, true);
  d.textRight("RECEIPT", W - M, d.y - 12, 8, true, C.mute);
  d.y -= 36;
  const label = given ? "GIVEN" : "RECEIVED";
  d.rect(
    M,
    d.y - 17,
    d.width(label, 8.5, true) + 20,
    19,
    given ? C.roseTint : C.greenTint,
  );
  d.text(label, M + 10, d.y - 11, 8.5, true, accent);
  d.textRight(`No. ${e.id.slice(-6)}`, W - M, d.y - 11, 8.5, false, C.mute);
  d.y -= 30;
  d.rule(true);
  d.y -= 12;

  const dc: Col[] = [
    { x: M, w: 100 },
    { x: M + 112, w: inner - 112, align: "right" },
  ];
  const line = (a: string, b: string) =>
    d.row(dc, [
      { col: 0, text: a, size: 10, color: C.mute },
      { col: 1, text: b, size: 10, bold: true },
    ]);
  line("Event type", e.event);
  if (e.title) line("Event name", e.title);
  line("Date", fmt(e.date));
  d.y -= 4;
  d.rule(true);
  d.y -= 12;

  const n = e.people.length;
  d.need(40);
  d.text(
    `${given ? "GIVEN TO" : "RECEIVED FROM"} (${n} ${n === 1 ? "PERSON" : "PEOPLE"})`,
    M,
    d.y - 8,
    8,
    true,
    C.mute,
  );
  d.y -= 20;
  const amounts = e.people.map((p) =>
    personTotal(p) ? rs(personTotal(p)) : "Gift",
  );
  const aw =
    Math.ceil(Math.max(...amounts.map((a) => d.width(a, 10, true)))) + 4;
  const pc: Col[] = [
    { x: M, w: inner - aw - 14 },
    { x: W - M - aw, w: aw, align: "right" },
  ];
  e.people.forEach((p, i) => {
    const subs = [
      p.forWho ? `for ${p.forWho}` : "",
      ...(giftsOf(p).length
        ? [
            ...(p.amount > 0 ? [`Cash: ${rs(p.amount)}`] : []),
            ...giftLines(p).map((l) => `•  ${l}`),
          ]
        : []),
    ].filter(Boolean);
    d.row(
      pc,
      [
        { col: 0, text: p.name, size: 10.5, bold: true, subs, subSize: 8.5 },
        { col: 1, text: amounts[i], size: 10.5, bold: true },
      ],
      { line: i < n - 1 },
    );
  });

  if (e.item || e.event === "Loan") d.y -= 6;
  if (e.item) line("Item", e.item);
  if (e.event === "Loan")
    line("Loan status", e.paid ? "Paid back" : "Not paid back yet");
  if (e.note) {
    d.y -= 4;
    d.row(
      [{ x: M, w: inner }],
      [{ col: 0, text: `Note: ${e.note}`, size: 9, color: C.mute }],
    );
  }

  d.y -= 6;
  d.need(46);
  d.rule();
  d.y -= 14;
  const total = e.people.reduce((s, p) => s + personTotal(p), 0);
  d.text("Total", M, d.y - 14, 11, true, C.mute);
  d.textRight(total ? rs(total) : "Gift", W - M, d.y - 16, 22, true);
  d.y -= 36;
  d.text("Prepared with Give and Take", M, 22, 8, false, C.mute);
  return d.finish();
}

// ---------------------------------------------------------------------------
export type StatementRow = {
  date: string;
  event: string;
  title: string;
  type: "given" | "received";
  amount: number;
  forWho: string;
  detail: string;
  paid: boolean;
};

// A statement for one person: everything given and received, with totals. Made on demand, never saved.
export async function buildStatement(
  name: string,
  all: StatementRow[],
  asOf: string = today(),
): Promise<Uint8Array> {
  const gifts = all
    .filter((r) => r.event !== "Loan" && r.date <= asOf)
    .sort((a, b) => a.date.localeCompare(b.date));
  const loans = all
    .filter((r) => r.event === "Loan" && r.date <= asOf)
    .sort((a, b) => a.date.localeCompare(b.date));
  const sum = (l: StatementRow[], t: "given" | "received") =>
    l.filter((r) => r.type === t).reduce((s, r) => s + r.amount, 0);
  const gave = sum(gifts, "given"),
    got = sum(gifts, "received");
  const lent = sum(
      loans.filter((r) => !r.paid),
      "given",
    ),
    borrowed = sum(
      loans.filter((r) => !r.paid),
      "received",
    );

  const d = await makeDoc([595, 842], 40, C.brand, `Statement for ${name}`);
  const { M, W, inner } = d;
  d.text("Give and Take", M, d.y - 14, 15, true, C.brand);
  d.textRight("STATEMENT", W - M, d.y - 10, 8, true, C.mute);
  d.y -= 32;
  d.wrap(name, 21, true, inner)
    .slice(0, 2)
    .forEach((l) => {
      d.text(l, M, d.y - 21, 21, true);
      d.y -= 26;
    });
  d.text(`Prepared on ${fmt(asOf)}`, M, d.y - 9, 9, false, C.mute);
  d.y -= 28;

  const tw = (inner - 24) / 3;
  const diff = got - gave;
  d.tile(M, tw, "YOU GAVE", rs(gave), C.rose);
  d.tile(M + tw + 12, tw, "YOU RECEIVED", rs(got), C.green);
  d.tile(
    M + 2 * (tw + 12),
    tw,
    diff === 0
      ? "BALANCE"
      : diff > 0
        ? "THEY GAVE MORE BY"
        : "YOU GAVE MORE BY",
    diff === 0 ? "Even" : rs(Math.abs(diff)),
    C.ink,
  );
  d.y -= 46 + 26;

  const table = (
    rows: StatementRow[],
    labels: [string, string, string, string],
    describe: (r: StatementRow) => { text: string; sub?: string },
  ) => {
    const money = (r: StatementRow) => (r.amount ? rs(r.amount) : "Gift");
    const gw = moneyW(
      d,
      rows.filter((r) => r.type === "given").map(money),
      labels[2],
    );
    const rw = moneyW(
      d,
      rows.filter((r) => r.type === "received").map(money),
      labels[3],
    );
    const cols: Col[] = [
      { x: M, w: 72 },
      { x: M + 84, w: inner - 84 - gw - rw - 10 },
      { x: W - M - rw - gw, w: gw, align: "right" },
      { x: W - M - rw, w: rw, align: "right" },
    ];
    d.head(cols, [...labels]);
    rows.forEach((r) => {
      const x = describe(r);
      const cells: Cell[] = [
        { col: 0, text: fmt(r.date) },
        { col: 1, text: x.text, sub: x.sub },
      ];
      cells.push(
        r.type === "given"
          ? { col: 2, text: money(r), bold: true, color: C.rose }
          : { col: 3, text: money(r), bold: true, color: C.green },
      );
      d.row(cols, cells, { line: true });
    });
    return cols;
  };

  if (!gifts.length) {
    d.text("No gifts yet.", M, d.y - 10, 10, false, C.mute);
    d.y -= 24;
  } else {
    const cols = table(
      gifts,
      ["DATE", "EVENT", "YOU GAVE", "YOU RECEIVED"],
      (r) => ({
        text: r.title || r.event,
        sub:
          [r.forWho ? `for ${r.forWho}` : "", r.detail]
            .filter(Boolean)
            .join("  -  ") || undefined,
      }),
    );
    d.row(cols, [
      { col: 1, text: "Total", bold: true, size: 10 },
      { col: 2, text: rs(gave), bold: true, size: 10, color: C.rose },
      { col: 3, text: rs(got), bold: true, size: 10, color: C.green },
    ]);
  }
  d.clearHeader();

  if (loans.length) {
    d.y -= 14;
    d.need(80);
    d.text(
      "LOANS (NOT COUNTED IN THE TOTALS ABOVE)",
      M,
      d.y - 8,
      8,
      true,
      C.mute,
    );
    d.y -= 22;
    table(loans, ["DATE", "DETAILS", "YOU LENT", "YOU BORROWED"], (r) => ({
      text: `${r.title || "Loan"} (${r.paid ? "paid back" : "not paid back"})`,
    }));
    d.clearHeader();
    d.y -= 6;
    d.row(
      [{ x: M, w: inner }],
      [
        {
          col: 0,
          text: `Open loans: you lent ${rs(lent)}, you borrowed ${rs(borrowed)}`,
          bold: true,
          size: 9.5,
        },
      ],
    );
  }
  return d.finish();
}

// ---------------------------------------------------------------------------
// One statement for everyone between two dates: a summary table, then (optionally) the details for each person.
export async function buildRangeStatement(
  from: string,
  to: string,
  s: RangeSummary,
  details: boolean,
  preparedOn: string,
): Promise<Uint8Array> {
  const d = await makeDoc(
    [595, 842],
    40,
    C.brand,
    `Statement ${from} to ${to}`,
  );
  const { M, W, inner } = d;
  d.text("Give and Take", M, d.y - 14, 15, true, C.brand);
  d.textRight("STATEMENT", W - M, d.y - 10, 8, true, C.mute);
  d.y -= 32;
  d.wrap(`${fmt(from)} to ${fmt(to)}`, 20, true, inner)
    .slice(0, 2)
    .forEach((l) => {
      d.text(l, M, d.y - 20, 20, true);
      d.y -= 25;
    });
  d.text(
    `Prepared on ${fmt(preparedOn)}. Loans and upcoming events are not included.`,
    M,
    d.y - 9,
    9,
    false,
    C.mute,
  );
  d.y -= 28;

  const diff = s.r - s.g;
  const tw = (inner - 24) / 3;
  d.tile(M, tw, "YOU GAVE", rs(s.g), C.rose);
  d.tile(M + tw + 12, tw, "YOU RECEIVED", rs(s.r), C.green);
  d.tile(
    M + 2 * (tw + 12),
    tw,
    diff === 0 ? "BALANCE" : diff > 0 ? "RECEIVED MORE BY" : "GAVE MORE BY",
    diff === 0 ? "Even" : rs(Math.abs(diff)),
    C.ink,
  );
  d.y -= 46 + 14;
  d.text(
    `${s.people.length} ${s.people.length === 1 ? "person" : "people"}  -  ${s.events} ${s.events === 1 ? "event" : "events"}`,
    M,
    d.y - 9,
    9,
    false,
    C.mute,
  );
  d.y -= 28;

  // Summary: one row for each person. Each money column is as wide as its biggest value.
  const gw = moneyW(
    d,
    [...s.people.map((p) => (p.g ? rs(p.g) : "-")), rs(s.g)],
    "YOU GAVE",
    9.5,
  );
  const rw = moneyW(
    d,
    [...s.people.map((p) => (p.r ? rs(p.r) : "-")), rs(s.r)],
    "YOU RECEIVED",
    9.5,
  );
  const bw = Math.max(
    moneyW(
      d,
      s.people.map((p) => rs(Math.abs(p.r - p.g))),
      "BALANCE",
      9,
    ),
    Math.ceil(d.width("they gave more", 7.5)) + 14,
  );
  const sc: Col[] = [
    { x: M, w: inner - gw - rw - bw - 14 },
    { x: W - M - bw - rw - gw, w: gw, align: "right" },
    { x: W - M - bw - rw, w: rw, align: "right" },
    { x: W - M - bw, w: bw, align: "right" },
  ];
  d.head(sc, ["PERSON", "YOU GAVE", "YOU RECEIVED", "BALANCE"]);
  if (!s.people.length)
    d.row(
      [{ x: M, w: inner }],
      [{ col: 0, text: "No gifts in this period.", size: 10, color: C.mute }],
    );
  s.people.forEach((p) => {
    const b = p.r - p.g;
    d.row(
      sc,
      [
        { col: 0, text: p.name, size: 9.5 },
        {
          col: 1,
          text: p.g ? rs(p.g) : "-",
          size: 9.5,
          color: p.g ? C.rose : C.mute,
        },
        {
          col: 2,
          text: p.r ? rs(p.r) : "-",
          size: 9.5,
          color: p.r ? C.green : C.mute,
        },
        b === 0
          ? { col: 3, text: "Even", size: 9, color: C.mute }
          : {
              col: 3,
              text: rs(Math.abs(b)),
              size: 9,
              bold: true,
              color: b > 0 ? C.green : C.rose,
              sub: b > 0 ? "they gave more" : "you gave more",
            },
      ],
      { line: true },
    );
  });
  d.row(sc, [
    { col: 0, text: "Total", bold: true, size: 10 },
    { col: 1, text: rs(s.g), bold: true, size: 10, color: C.rose },
    { col: 2, text: rs(s.r), bold: true, size: 10, color: C.green },
  ]);
  d.clearHeader();

  if (details && s.people.length) {
    d.newPage(); // the details start on a fresh page
    d.text("DETAILS FOR EACH PERSON", M, d.y - 8, 9, true, C.mute);
    d.y -= 26;
    const all = s.people.flatMap((p) => p.rows);
    const money = (x: { amount: number }) => (x.amount ? rs(x.amount) : "Gift");
    const dgw = moneyW(
      d,
      all.filter((x) => x.type === "given").map(money),
      "YOU GAVE",
    );
    const drw = moneyW(
      d,
      all.filter((x) => x.type === "received").map(money),
      "YOU RECEIVED",
    );
    const dc: Col[] = [
      { x: M, w: 72 },
      { x: M + 84, w: inner - 84 - dgw - drw - 10 },
      { x: W - M - drw - dgw, w: dgw, align: "right" },
      { x: W - M - drw, w: drw, align: "right" },
    ];
    d.head(dc, ["DATE", "EVENT", "YOU GAVE", "YOU RECEIVED"]);
    s.people.forEach((p) => {
      d.need(90);
      d.row(
        [{ x: M, w: inner }],
        [
          {
            col: 0,
            text: p.name,
            bold: true,
            size: 11.5,
            sub: `Gave ${rs(p.g)}  -  Received ${rs(p.r)}`,
          },
        ],
      );
      d.rule();
      d.y -= 6;
      [...p.rows]
        .sort((a, b) => a.date.localeCompare(b.date))
        .forEach((x) => {
          const cells: Cell[] = [
            { col: 0, text: fmt(x.date) },
            {
              col: 1,
              text: x.title || x.event,
              sub:
                [x.forWho ? `for ${x.forWho}` : "", x.detail]
                  .filter(Boolean)
                  .join("  -  ") || undefined,
            },
          ];
          cells.push(
            x.type === "given"
              ? { col: 2, text: money(x), bold: true, color: C.rose }
              : { col: 3, text: money(x), bold: true, color: C.green },
          );
          d.row(dc, cells, { line: true });
        });
      d.y -= 16;
    });
  }
  return d.finish();
}
