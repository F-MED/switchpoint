// Opt-in integration test. Sends one sample comparison to Pricemend.
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
const port = 24177;
const server = spawn(process.execPath, ["dist/server.mjs"], {
  env: { ...process.env, PORT: String(port) },
  stdio: ["ignore", "pipe", "inherit"],
});
try {
  const timeout = AbortSignal.timeout(30000);
  await once(server.stdout, "data", { signal: timeout });
  const origin = "http://127.0.0.1:" + port;
  for (const file of [
    "/",
    "/client.js",
    "/styles.css",
    "/camera.webp",
    "/inter.woff2",
  ]) {
    const response = await fetch(origin + file, { signal: timeout });
    assert.equal(response.status, 200);
    assert.ok((await response.arrayBuffer()).byteLength > 100);
  }
  const inputs = [
    { id: "best_buy", price: 89900, shipping: 0, rate: 15 },
    { id: "walmart", price: 93900, shipping: 0, rate: 0 },
    { id: "target", price: 95900, shipping: 0, rate: 0 },
  ];
  const result = await fetch(origin + "/api/compare", {
    method: "POST",
    headers: { "Content-Type": "application/json", origin },
    body: JSON.stringify({ inputs, opened: true, percent: 40 }),
    signal: timeout,
  });
  const value = await result.json();
  assert.equal(result.status, 200, value.error);
  assert.equal(value.data.offers.length, 3);
  assert.equal(value.data.return_probability, 0.4);
  console.log(
    "Local assets and live MCP comparison passed",
    value.version,
    value.at,
  );
  console.table(
    value.data.offers.map(({ retailer_id, upfront, expected_cost }) => ({
      retailer_id,
      upfront,
      expected_cost,
    })),
  );
} finally {
  server.kill();
}
