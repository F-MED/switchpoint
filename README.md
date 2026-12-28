# Switchpoint

**How likely would you have to be to return a camera before the cheapest offer stops being the best deal?**

Switchpoint compares three US camera offers, finds the probability where the cheapest option changes, and checks whether a shopper's planned return fits the store's policy. The simulator runs locally. Live checks go through a small Node server that supports Pricemend's remote MCP and REST API.

## Try it

Use Node.js 24, or at least 22.18. From the project root run the following commands.

```sh
npm ci
npm run build
npm start
```

Open [127.0.0.1:4177](http://127.0.0.1:4177). No key is required for the local model or the three sample MCP offers.

1. Start with the $899 offer and a possible 15% restocking fee. Its competitor costs $939 and has no modeled fee.
2. Move the return slider from 10% to 40%. The $40 saving disappears at roughly 29.7%, where the expected fee reaches $40.
3. Choose **±15 pts** at 40%. The shaded interval asks which offer minimizes the worst overpayment if the estimate is wrong.
4. Choose **Unopened** to remove the assumed fee. Try a different price or shipping charge in **Edit offers**.
5. In **Return planner**, choose a store, condition, purchase date and channel. Check the deadline, change only the planned return date, and export an eligible deadline as an iCalendar file.

## Live data

| Action | Integration | What leaves the device |
| --- | --- | --- |
| Run live check | MCP `compare_offers` | Three retailer IDs, prices, shipping, restocking costs, currency and probability |
| Check deadline | MCP `eligibility` by default | Retailer ID, purchase date, condition and channel |
| Check via REST API | GET `/v1/eligibility` | The same four eligibility inputs |
| Check API usage | GET `/v1/usage` | Server authentication only |

The planned return date stays in the browser. The model never sends receipts, order numbers or other personal details. Live lookups run only when requested. MCP calls and REST usage are tracked separately by [Pricemend](https://pricemend.com/mcp). An MCP result from a sample store does not establish that a key is valid.

### Optional server credential

Provide your own `PRICEMEND_API_KEY` to the server for REST and additional retailer coverage. REST calls may count against your [plan](https://pricemend.com/docs). The project contains an empty example file. After building, choose one method.

- On Windows, run `./start-with-key.ps1` from PowerShell for a masked prompt.
- Alternatively, copy `.env.example` to a local `.env`, set the value privately, then run `node --env-file=.env dist/server.mjs`.

Keep the key out of client code, command history, logs and commits. Restart after changing it. The local HTTP server listens only on loopback. Before hosting it for other users, add access control and per-user rate limits. Keep account usage private.

## Implementation

- **React and TypeScript** render an interactive SVG chart and the return planner. Inputs and live results stay in memory.
- **Decision model** uses cents for monetary values. Each cost line has an intercept equal to price plus shipping and a slope equal to the fee if returned. Only crossings that change the minimum are marked. The difference between two lines is affine, so testing both endpoints of an uncertainty interval suffices to compute maximum regret for each offer.
- **Server adapter** negotiates a Streamable HTTP MCP session, handles JSON and event streams, and validates response fields with Zod. Direct REST is opt-in and rejects missing credentials. The inspector separates projected costs from live results.
- **Failure handling** cancels obsolete requests, bounds request time, rejects inconsistent totals and keeps local simulation available during outages.

The prices and conditional fees are examples. The score adds expected return costs to the upfront price. It does not model refunds, taxes, travel or time. General store deadlines can have category, seller, membership and holiday exceptions. Verify the actual listing before acting.

## Tests

```sh
npm run check
npm test
npm run build
node smoke.mjs
```

The unit tests run offline. The optional smoke test runs the bundled server, checks static assets and makes one live MCP comparison. Third-party notices are in `licenses/` and `public/Inter-LICENSE.txt`.
