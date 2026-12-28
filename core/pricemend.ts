import { z } from "zod";
import { argumentsFor, stores } from "./model.ts";
export const endpoint = "https://pricemend.com/mcp";
const cents = z.number().int().min(0).max(9999999);
const input = z.object({
  inputs: z
    .array(
      z.object({
        id: z.enum(["best_buy", "walmart", "target"]),
        price: cents.min(1),
        shipping: cents,
        rate: z.number().min(0).max(100),
      }),
    )
    .length(3)
    .refine((arr) => arr.every((v, i) => v.id === stores[i].id)),
  opened: z.boolean(),
  percent: z.number().int().min(0).max(100),
});
const amount = z.number().min(0).finite();
const comparison = z.object({
  return_probability: z.number(),
  offers: z
    .array(
      z.object({
        retailer_id: z.enum(["best_buy", "walmart", "target"]),
        known: z.literal(true),
        upfront: amount,
        currency: z.literal("USD"),
        expected_cost: amount,
        return_cost_if_returned: z.object({ counted: amount }),
        return_window_days: z.number().nullish(),
        fees: z
          .object({
            notes: z.string().nullish(),
            restocking: z.string().nullish(),
          })
          .nullish(),
        price_protection: z
          .object({
            offered: z.boolean().nullish(),
            days: z.number().nullish(),
          })
          .nullish(),
        sources: z.array(z.string().url().startsWith("https://")).default([]),
      }),
    )
    .length(3),
});
export type Comparison = z.infer<typeof comparison>;
export function decodeMessage(body: string, id: number) {
  const trimmed = body.trim();
  const frames = trimmed.startsWith("{")
    ? [trimmed]
    : trimmed
        .split(/\r?\n\r?\n/)
        .map((part) =>
          part
            .split(/\r?\n/)
            .filter((l) => l.startsWith("data:"))
            .map((l) => l.slice(5).trimStart())
            .join("\n"),
        )
        .filter(Boolean);
  for (const frame of frames) {
    const message = JSON.parse(frame);
    if (message.id !== id) continue;
    if (message.error || !message.result) throw Error("MCP request rejected");
    return message.result;
  }
  throw Error("Missing MCP response");
}
async function invoke(
  name: "compare_offers" | "eligibility",
  args: object,
  transport: typeof fetch,
  key: string,
) {
  const signal = AbortSignal.timeout(16000);
  let session: string | null = null,
    version = "2025-03-26";
  async function rpc(method: string, params: object, id?: number) {
    const res = await transport(endpoint, {
      method: "POST",
      signal,
      redirect: "manual",
      headers: {
        ...(key ? { Authorization: "Bearer " + key } : {}),
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(session ? { "Mcp-Session-Id": session } : {}),
        ...(method === "initialize" ? {} : { "MCP-Protocol-Version": version }),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    });
    if ([401, 402, 403].includes(res.status)) throw Error("Key required");
    if (!res.ok)
      throw Error(
        res.status === 429 ? "Limit reached" : "MCP unavailable " + res.status,
      );
    session = res.headers.get("Mcp-Session-Id") || session;
    if (id === undefined) {
      await res.body?.cancel();
      return;
    }
    return decodeMessage(await res.text(), id);
  }
  const init = await rpc(
    "initialize",
    {
      protocolVersion: version,
      capabilities: {},
      clientInfo: { name: "switchpoint", version: "1.2.0" },
    },
    1,
  );
  if (
    !init.capabilities?.tools ||
    !["2025-03-26", "2025-06-18", "2025-11-25"].includes(init.protocolVersion)
  )
    throw Error("Unsupported MCP server");
  version = init.protocolVersion;
  await rpc("notifications/initialized", {});
  const result = await rpc("tools/call", { name, arguments: args }, 2);
  const text = result.content?.find(
    (c: { type: string }) => c.type === "text",
  )?.text;
  if (result.isError)
    throw Error(
      /limit|quota|429/i.test(text)
        ? "Limit reached"
        : /needs a key|without a key|requires a key|invalid key/i.test(text)
          ? "Key required"
          : "Unsupported",
    );

  const payload =
    result.structuredContent?.offers || result.structuredContent?.store
      ? result.structuredContent
      : JSON.parse(text);
  return {
    payload,
    version,
    mode: key ? "keyed" : "keyless",
    at: new Date().toISOString(),
  };
}
export async function compare(
  body: unknown,
  transport: typeof fetch = fetch,
  key = "",
) {
  const valid = input.safeParse(body);
  if (!valid.success) throw Error("Invalid inputs");
  const { inputs, opened, percent } = valid.data;
  const args = argumentsFor(inputs, opened, percent);
  const { payload, ...meta } = await invoke(
    "compare_offers",
    args,
    transport,
    key,
  );
  const data = comparison.parse(payload);
  if (data.return_probability !== args.return_probability)
    throw Error("Unexpected probability");
  for (const sent of args.offers) {
    const row = data.offers.find((r) => r.retailer_id === sent.retailer_id);
    if (
      !row ||
      Math.abs(row.upfront - sent.price - sent.shipping) > 0.005 ||
      Math.abs(
        row.expected_cost -
          row.upfront -
          row.return_cost_if_returned.counted * data.return_probability,
      ) > 0.00501
    )
      throw Error("Inconsistent result");
  }
  return { data, ...meta };
}

const iso = z.string().date();
const planInput = z.object({
  store: z.enum([
    "best_buy",
    "walmart",
    "target",
    "amazon",
    "b_h_photo_video_us",
  ]),
  purchase_date: iso.refine(
    (date) =>
      date <= new Date().toISOString().slice(0, 10) && date >= "2000-01-01",
  ),
  condition: z.enum(["opened", "unopened"]),
  channel: z.enum(["online", "in_store"]),
});
const policy = z.object({
  store: z.string(),
  purchased: iso,
  eligible: z.boolean().nullish(),
  expired: z.boolean().nullish(),
  applies: z.boolean().nullish(),
  deadline: iso.nullish(),
  receipt_rule: z.string().nullish(),
  opened_condition: z.string().nullish(),
  price_adjustment: z
    .object({
      adjusts: z.boolean().nullish(),
      deadline: iso.nullish(),
      matching_rules: z.string().nullish(),
    })
    .nullish(),
  source: z
    .object({
      sources: z.array(z.string().url().startsWith("https://")).default([]),
      reviewed: z.string().nullish(),
    })
    .nullish(),
});
export type Policy = z.infer<typeof policy>;

async function rest(path: string, transport: typeof fetch, key: string) {
  if (!key) throw Error("No server key");
  const response = await transport("https://pricemend.com/v1/" + path, {
    method: "GET",
    redirect: "manual",
    signal: AbortSignal.timeout(14000),
    headers: {
      Authorization: "Bearer " + key,
      Accept: "application/json",
      "Cache-Control": "no-cache",
    },
  });
  if (response.status === 429) throw Error("Limit reached");
  if ([401, 402, 403].includes(response.status)) throw Error("Key required");
  if (!response.ok) throw Error("REST request failed");
  return response.json() as Promise<unknown>;
}

// Never forward credentials, account metadata or arbitrary provider responses.
export async function usage(transport: typeof fetch, key: string) {
  const payload = await rest("usage", transport, key);
  const counts: Record<string, number> = {};
  function pick(value: unknown, prefix: string, depth: number) {
    if (
      depth > 3 ||
      !value ||
      typeof value !== "object" ||
      Array.isArray(value)
    )
      return;
    for (const [field, entry] of Object.entries(value)) {
      if (
        !/^[A-Za-z_]{1,50}$/.test(field) ||
        /email|secret|key|token|account|user|identifier|_id|prefix/i.test(field)
      )
        continue;
      const name = prefix + field;
      if (
        typeof entry === "number" &&
        /used|quota|count|limit|calls|remaining|requests|usage|today|month|mcp/i.test(
          name,
        )
      )
        counts[name] = entry;
      else pick(entry, name + ".", depth + 1);
    }
  }
  pick(payload, "", 0);
  return { counts, at: new Date().toISOString() };
}
export async function plan(
  body: unknown,
  transport: typeof fetch = fetch,
  key = "",
) {
  const input = planInput.safeParse(body);
  if (!input.success) throw Error("Invalid inputs");
  const useRest = z.object({ via: z.literal("rest") }).safeParse(body).success;
  const { payload, ...meta } = useRest
    ? {
        payload: await rest(
          "eligibility?" + new URLSearchParams(input.data),
          transport,
          key,
        ),
        mode: "keyed",
        version: "v1",
        at: new Date().toISOString(),
      }
    : await invoke("eligibility", input.data, transport, key);
  const data = policy.parse(payload);
  if (
    data.purchased !== input.data.purchase_date ||
    data.store !== input.data.store
  )
    throw Error("Inconsistent result");
  return { data, ...meta, via: useRest ? "rest" : "mcp" };
}
export async function handle(request: Request, key = "") {
  const planning = new URL(request.url).pathname === "/api/plan";
  const secret = key.trim();
  const reply = (value: unknown, status = 200) =>
    Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
  if (
    request.method !== "POST" ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return reply({ error: "Send JSON via POST." }, 400);
  const raw = await request.text();
  if (raw.length > 2048) return reply({ error: "Request too large." }, 413);
  try {
    const body = JSON.parse(raw);
    if (planning && body?.action === "usage")
      return reply(await usage(fetch, secret));
    return reply(await (planning ? plan : compare)(body, fetch, secret));
  } catch (e) {
    if (
      e instanceof SyntaxError ||
      (e instanceof Error && e.message === "Invalid inputs")
    )
      return reply({ error: "Check the inputs and try again." }, 400);
    if (e instanceof Error && e.message === "No server key")
      return reply(
        {
          error:
            "Set PRICEMEND_API_KEY on the server to use REST. MCP supports sample retailers without a key.",
        },
        400,
      );
    if (e instanceof Error && e.message === "Key required")
      return reply(
        {
          error:
            "This retailer requires an active Pricemend key. Check the server key or select a sample store.",
        },
        403,
      );
    if (e instanceof Error && e.message === "Unsupported")
      return reply(
        {
          error:
            "Pricemend could not confirm these terms. Try another store or date.",
        },
        422,
      );
    if (e instanceof Error && e.message === "Limit reached")
      return reply(
        { error: "Pricemend’s free limit was reached. Try again later." },
        429,
      );
    return reply(
      {
        error: "Couldn’t verify this request with Pricemend. Try again later.",
      },
      502,
    );
  }
}
