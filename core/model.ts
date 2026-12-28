export const stores = [
  { id: "best_buy", name: "Best Buy", color: "#7151ec" },
  { id: "walmart", name: "Walmart", color: "#009c91" },
  { id: "target", name: "Target", color: "#f17a44" },
] as const;
export type Id = (typeof stores)[number]["id"];
export type Input = { id: Id; price: number; shipping: number; rate: number };
export type Line = { id: Id; base: number; fee: number };
export const samples: Input[] = [
  { id: "best_buy", price: 89900, shipping: 0, rate: 15 },
  { id: "walmart", price: 93900, shipping: 0, rate: 0 },
  { id: "target", price: 95900, shipping: 0, rate: 0 },
];
// All monetary values are cents until the MCP boundary. Rate is a percent.
export function feeFor(input: Input, opened: boolean) {
  return opened
    ? Math.round((input.price * Math.round(input.rate * 100)) / 10000)
    : 0;
}
export function simulate(inputs: Input[], opened: boolean): Line[] {
  return inputs.map((o) => ({
    id: o.id,
    base: o.price + o.shipping,
    fee: feeFor(o, opened),
  }));
}
export function argumentsFor(
  inputs: Input[],
  opened: boolean,
  percent: number,
) {
  return {
    offers: inputs.map((o) => ({
      retailer_id: o.id,
      price: o.price / 100,
      shipping: o.shipping / 100,
      currency: "USD",
      restocking_fee: feeFor(o, opened) / 100,
    })),
    return_probability: percent / 100,
  };
}
export function rank(lines: Line[], percent: number) {
  return lines
    .map((line) => ({
      ...line,
      cost: line.base + Math.round((line.fee * percent) / 100),
    }))
    .sort((a, b) => a.cost - b.cost || a.base - b.base);
}
// Only keep intersections where the minimum actually changes. Extra crossings
// above the lower envelope would tell the shopper to switch to a losing offer.
export function switches(lines: Line[]) {
  const cuts = new Set([0, 1]);
  for (const a of lines)
    for (const b of lines) {
      if (a.fee === b.fee) continue;
      const p = (b.base - a.base) / (a.fee - b.fee);
      if (p > 0 && p < 1) cuts.add(p);
    }
  const bounds = [...cuts].sort((a, b) => a - b);
  const changes: { p: number; from: Id; to: Id; cost: number }[] = [];
  let previous: Line | undefined;
  for (let i = 0; i < bounds.length - 1; i++) {
    const p = bounds[i],
      mid = (p + bounds[i + 1]) / 2;
    const best = lines.reduce((a, b) =>
      a.base + mid * a.fee <= b.base + mid * b.fee ? a : b,
    );
    if (previous && previous.id !== best.id)
      changes.push({
        p,
        from: previous.id,
        to: best.id,
        cost: best.base + p * best.fee,
      });
    previous = best;
  }
  return changes;
}

export const plannerStores = [
  ...stores,
  { id: "amazon", name: "Amazon" },
  { id: "b_h_photo_video_us", name: "B&H Photo Video" },
] as const;
export type PlanId = (typeof plannerStores)[number]["id"];

// Regret is the largest difference between this offer and any competitor.
// Each difference is affine, so endpoints suffice even with several crossings.
export function stressTest(lines: Line[], center: number, width: number) {
  const low = Math.max(0, center - width),
    high = Math.min(100, center + width);
  const endpoint = (l: Line, p: number) => l.base * 100 + l.fee * p;
  const regret = (l: Line, p: number) =>
    endpoint(l, p) - Math.min(...lines.map((b) => endpoint(b, p)));
  const outcomes = lines
    .map((l) => ({
      id: l.id,
      worst: Math.max(regret(l, low), regret(l, high)),
    }))
    .sort((a, b) => a.worst - b.worst);
  const winners = outcomes
    .filter((o) => o.worst === outcomes[0].worst)
    .map((o) => o.id);
  return {
    low,
    high,
    winners,
    stable: outcomes[0].worst === 0,
    extra: Math.round(outcomes[0].worst / 100),
  };
}

export function daysBetween(from: string, to: string) {
  return (Date.parse(to) - Date.parse(from)) / 86400000;
}
export function addDays(date: string, n: number) {
  return new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
}
export function makeEvent(id: PlanId, deadline: string, now: Date) {
  const name = plannerStores.find((s) => s.id === id)!.name;
  const stamp = now.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const compact = (s: string) => s.replaceAll("-", "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Switchpoint//Camera returns//EN",
    "BEGIN:VEVENT",
    "UID:" + id + "-" + deadline + "@switchpoint.local",
    "DTSTAMP:" + stamp,
    "DTSTART;VALUE=DATE:" + compact(deadline),
    "DTEND;VALUE=DATE:" + compact(addDays(deadline, 1)),
    "SUMMARY:Review " + name + " return deadline",
    "DESCRIPTION:Confirm item eligibility and seller terms before returning.",
    "BEGIN:VALARM",
    "TRIGGER:-P2D",
    "ACTION:DISPLAY",
    "DESCRIPTION:Review camera return deadline",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
