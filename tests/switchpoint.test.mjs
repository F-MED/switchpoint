import test from "node:test";
import assert from "node:assert/strict";
import {
  samples,
  simulate,
  switches,
  rank,
  argumentsFor,
} from "../core/model.ts";
import { decodeMessage, compare, handle } from "../core/pricemend.ts";
const opened = simulate(samples, true);
const body = { inputs: samples, opened: true, percent: 40 };
test("sample price and winner at 40%", () => {
  const [a, b] = rank(opened, 40);
  assert.equal(a.id, "walmart");
  assert.equal(b.cost - a.cost, 1394);
  assert.equal(rank(opened, 0)[0].id, "best_buy");
});
test("only the relevant crossing matters", () => {
  const cuts = switches(opened);
  assert.equal(cuts.length, 1);
  assert.equal(cuts[0].p, 4000 / 13485);
  assert.equal(rank(opened, 29)[0].id, "best_buy");
  assert.equal(rank(opened, 30)[0].id, "walmart");
});
test("unopened returns have no modeled restocking fee", () => {
  const sealed = simulate(samples, false);
  assert.deepEqual(switches(sealed), []);
  assert.equal(rank(sealed, 100)[0].cost, 89900);
  assert.equal(argumentsFor(samples, false, 30).offers[0].restocking_fee, 0);
});
test("detect multiple real switches", () => {
  const lines = [
    { id: "best_buy", base: 100, fee: 100 },
    { id: "walmart", base: 110, fee: 50 },
    { id: "target", base: 150, fee: 0 },
  ];
  assert.deepEqual(
    switches(lines).map((m) => m.p),
    [0.2, 0.8],
  );
  assert.equal(rank(lines, 20)[0].cost, rank(lines, 20)[1].cost);
});
test("parallel ties never create a switch", () => {
  assert.deepEqual(
    switches(opened.map((l) => ({ ...l, fee: 0, base: 100 }))),
    [],
  );
});
test("shipping increases upfront cost without inflating the percentage fee", () => {
  const [l] = simulate([{ ...samples[0], shipping: 2500 }], true);
  assert.equal(l.base, 92400);
  assert.equal(l.fee, 13485);
});
test("JSON and SSE decode, unrelated frames skipped", () => {
  const s = JSON.stringify({ id: 2, result: { ok: true } });
  assert.deepEqual(decodeMessage(s, 2), { ok: true });
  assert.deepEqual(
    decodeMessage(
      'data: {"id":4}\r\n\r\nevent: message\r\ndata: ' + s + "\r\n",
      2,
    ),
    { ok: true },
  );
  assert.throws(() => decodeMessage(s, 1));
});
test("reject arbitrary merchants and malformed inputs before calling MCP", async () => {
  let calls = 0;
  const forbidden = async () => {
    calls++;
    throw Error("unexpected");
  };
  for (const invalid of [
    { ...body, percent: 101 },
    { ...body, inputs: [samples[0], samples[0], samples[2]] },
    { ...body, percent: -1 },
  ]) {
    await assert.rejects(compare(invalid, forbidden), /Invalid inputs/);
  }
  assert.equal(calls, 0);
});
test("return an actionable rate-limit error", async () => {
  await assert.rejects(
    compare(body, async () => new Response("", { status: 429 })),
    /Limit reached/,
  );
});
test("no redirect following", async () => {
  await assert.rejects(
    compare(body, async (_url, options) => {
      assert.equal(options.redirect, "manual");
      return new Response(null, { status: 302 });
    }),
    /unavailable/,
  );
});
test("reject invalid JSON locally", async () => {
  const r = await handle(
    new Request("http://localhost/api/compare", {
      method: "POST",
      body: "{",
      headers: { "content-type": "application/json" },
    }),
  );
  assert.equal(r.status, 400);
});
function mock(bad = false) {
  const calls = [];
  return {
    calls,
    send: async (url, options) => {
      const { id, method, params } = JSON.parse(options.body);
      calls.push(method);
      if (method === "initialize")
        return Response.json(
          {
            id,
            result: {
              capabilities: { tools: {} },
              protocolVersion: "2025-03-26",
            },
          },
          { headers: { "mcp-session-id": "session" } },
        );
      assert.equal(options.headers["Mcp-Session-Id"], "session");
      if (method === "notifications/initialized")
        return new Response(null, { status: 202 });
      assert.equal(params.name, "compare_offers");
      assert.equal(params.arguments.return_probability, 0.4);
      const offers = rank(opened, 40).map((l) => ({
        retailer_id: l.id,
        upfront: l.base / 100,
        known: true,
        currency: "USD",
        expected_cost: l.cost / 100,
        return_cost_if_returned: { counted: l.fee / 100 },
      }));
      if (bad) offers[0].expected_cost = 0;
      const text = JSON.stringify({ offers, return_probability: 0.4 });
      return new Response(
        "data: " +
          JSON.stringify({
            id,
            result: { content: [{ type: "text", text }] },
          }) +
          "\n\n",
      );
    },
  };
}
test("session is propagated and validation accepts a complete result", async () => {
  const service = mock();
  const r = await compare(body, service.send);
  assert.deepEqual(service.calls, [
    "initialize",
    "notifications/initialized",
    "tools/call",
  ]);
  assert.equal(r.data.offers.length, 3);
});
test("reject inconsistent totals", async () => {
  await assert.rejects(compare(body, mock(true).send), /Inconsistent/);
});

import { stressTest, makeEvent, daysBetween } from "../core/model.ts";
import { plan } from "../core/pricemend.ts";

test("uncertain estimates can favor a store that never wins at the endpoints", () => {
  const lines = [
    { id: "best_buy", base: 100, fee: 100 },
    { id: "walmart", base: 115, fee: 50 },
    { id: "target", base: 150, fee: 0 },
  ];
  const range = stressTest(lines, 50, 50);
  assert.deepEqual(range.winners, ["walmart"]);
  assert.equal(range.extra, 15);
});
test("probability bounds clamp at 0 and 100", () => {
  assert.equal(stressTest(opened, 5, 30).low, 0);
  assert.equal(stressTest(opened, 95, 30).high, 100);
  assert.equal(stressTest(opened, 60, 15).stable, true);
  assert.equal(stressTest(opened, 40, 15).extra, 629);
});
test("dates use calendar days across DST and leap years", () => {
  assert.equal(daysBetween("2024-02-28", "2024-03-01"), 2);
  assert.equal(daysBetween("2026-03-07", "2026-03-09"), 2);
  assert.equal(daysBetween("2026-06-15", "2026-06-10"), -5);
});
test("calendar file is a one-day event with advance reminder", () => {
  const event = makeEvent("amazon", "2026-12-31", new Date("2026-12-28"));
  assert.match(event, /DTEND;VALUE=DATE:20270101\r\n/);
  assert.match(event, /TRIGGER:-P2D/);
});
test("private key goes in MCP headers, never the request body or app response", async () => {
  const service = mock(),
    key = "fake-test-token";
  let count = 0;
  const result = await compare(
    body,
    async (url, opts) => {
      assert.equal(opts.headers.Authorization, "Bearer " + key);
      assert.ok(!opts.body.includes(key));
      count++;
      return service.send(url, opts);
    },
    key,
  );
  assert.equal(count, 3);
  assert.equal(result.mode, "keyed");
  assert.ok(!JSON.stringify(result).includes(key));
});
const query = {
  store: "amazon",
  purchase_date: "2025-04-12",
  channel: "online",
  condition: "opened",
};
test("planner rejects unsupported dates, channel and stores locally", async () => {
  for (const alt of [
    { store: "bogus" },
    { purchase_date: "2025-02-29" },
    { purchase_date: "2999-01-01" },
    { channel: "test" },
  ])
    await assert.rejects(
      plan({ ...query, ...alt }, async () => {
        throw Error("unexpected");
      }),
      /Invalid inputs/,
    );
});
test("eligibility omits the trip date, checks echoed inputs and filters untrusted fields", async () => {
  let wrong = false;
  const send = async (url, opts) => {
    const { id, method, params } = JSON.parse(opts.body);
    if (method === "initialize")
      return Response.json({
        id,
        result: { capabilities: { tools: {} }, protocolVersion: "2025-03-26" },
      });
    if (!id) return new Response(null, { status: 202 });
    assert.equal(params.name, "eligibility");
    assert.deepEqual(params.arguments, query);
    return Response.json({
      id,
      result: {
        structuredContent: {
          store: wrong ? "target" : "amazon",
          purchased: query.purchase_date,
          deadline: "2025-05-12",
          private_field: "ignored",
        },
      },
    });
  };
  const r = await plan({ ...query, planned: "2025-06-01" }, send);
  assert.ok(!("private_field" in r.data));
  wrong = true;
  await assert.rejects(plan(query, send), /Inconsistent/);
});
import { usage } from "../core/pricemend.ts";
test("REST opt-in sends a scoped, authenticated request without the trip date", async () => {
  const result = await plan(
    { ...query, via: "rest", trip: "2025-04-29" },
    async (url, init) => {
      const dest = new URL(url);
      assert.equal(dest.origin, "https://pricemend.com");
      assert.equal(dest.pathname, "/v1/eligibility");
      assert.equal(init.headers.Authorization, "Bearer test-only");
      assert.equal(init.redirect, "manual");
      assert.deepEqual(Object.fromEntries(dest.searchParams), query);
      return Response.json({
        store: query.store,
        purchased: query.purchase_date,
        deadline: "2025-05-12",
        untrusted: "discard",
      });
    },
    "test-only",
  );
  assert.equal(result.via, "rest");
  assert.ok(!JSON.stringify(result).includes("test-only"));
  assert.ok(!("untrusted" in result.data));
});
test("REST never silently falls back to MCP or a keyless request", async () => {
  await assert.rejects(
    plan({ ...query, via: "rest" }, async () => {
      throw Error("unexpected network call");
    }),
    /No server key/,
  );
  await assert.rejects(
    plan(
      { ...query, via: "rest" },
      async () => new Response(null, { status: 401 }),
      "test-only",
    ),
    /Key required/,
  );
});
test("the usage endpoint returns counters without sensitive metadata", async () => {
  const response = await usage(
    async () =>
      Response.json({
        api_key: "discard",
        account_id: 999,
        monthly_calls: 3,
        usage: { today: 2 },
        email: "discard",
      }),
    "test-only",
  );
  assert.deepEqual(response.counts, { monthly_calls: 3, "usage.today": 2 });
});
