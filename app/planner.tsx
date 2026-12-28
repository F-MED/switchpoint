import { useState, useRef, useEffect } from "react";
import { CalendarCheck, Download, LoaderCircle } from "lucide-react";
import {
  plannerStores,
  daysBetween,
  makeEvent,
  addDays,
  type PlanId,
} from "../core/model";
import type { Policy } from "../core/pricemend";

function localDay() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
const dateLabel = (s: string) =>
  new Date(s).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
type Result = {
  data: Policy;
  version: string;
  via: "mcp" | "rest";
  mode: string;
  at: string;
  error?: string;
};
export function Planner({
  initial,
  opened,
}: {
  initial: PlanId;
  opened: boolean;
}) {
  const today = localDay();
  const [store, setStore] = useState<PlanId>(initial),
    [purchase, setPurchase] = useState(today),
    [back, setBack] = useState(addDays(today, 21));
  const [condition, setCondition] = useState(opened ? "opened" : "unopened"),
    [channel, setChannel] = useState("online");
  const [live, setLive] = useState<Result | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [via, setVia] = useState<"mcp" | "rest">("mcp");
  const task = useRef<AbortController | null>(null);
  const args = { store, purchase_date: purchase, condition, channel };
  const policy = live?.data,
    deadline = policy?.deadline;
  const buffer =
    deadline && back && back >= purchase ? daysBetween(back, deadline) : null;
  const usable =
    policy?.eligible === true &&
    policy?.applies !== false &&
    !policy?.expired &&
    deadline &&
    deadline >= today;
  const warning = !!(
    policy?.expired ||
    (deadline && deadline < today) ||
    policy?.eligible === false ||
    policy?.applies === false
  );
  const hasValidPlan = !!back && back >= purchase;
  function invalidate() {
    task.current?.abort();
    task.current = null;
    setLive(null);
    setBusy(false);
    setError("");
  }
  useEffect(
    () => () => {
      task.current?.abort();
      task.current = null;
    },
    [],
  );
  async function check() {
    invalidate();
    const controller = new AbortController();
    task.current = controller;
    const timer = setTimeout(() => controller.abort(), 21000);
    setBusy(true);
    try {
      const response = await fetch("/api/plan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...args, via }),
        signal: controller.signal,
      });
      const res = (await response.json()) as Result;
      if (task.current !== controller) return;
      if (!response.ok || !res.data)
        setError(res.error || "No verified policy available.");
      else setLive(res);
    } catch {
      if (task.current === controller)
        setError(
          "Unable to check the deadline. Connect to the internet and try again.",
        );
    } finally {
      clearTimeout(timer);
      if (task.current === controller) setBusy(false);
    }
  }
  function download() {
    if (!deadline || !usable) return;
    const url = URL.createObjectURL(
      new Blob([makeEvent(store, deadline, new Date())], {
        type: "text/calendar;charset=utf-8",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "switchpoint-" + store + ".ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div className="planner">
      <p>Will you be back from your trip in time to return your camera?</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void check();
        }}
      >
        <div className="planfields">
          <label>
            Retailer
            <select
              value={store}
              onChange={(e) => {
                invalidate();
                setStore(e.target.value as PlanId);
              }}
            >
              {plannerStores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Purchase channel
            <select
              value={channel}
              onChange={(e) => {
                invalidate();
                setChannel(e.target.value);
              }}
            >
              <option value="online">Online</option>
              <option value="in_store">In store</option>
            </select>
          </label>
          <label>
            Purchased on
            <input
              type="date"
              required
              min="2000-01-01"
              max={today}
              value={purchase}
              onChange={(e) => {
                invalidate();
                setPurchase(e.target.value);
              }}
            />
          </label>
          <label>
            Planned return date
            <input
              type="date"
              required
              min={purchase}
              value={back}
              onChange={(e) => setBack(e.target.value)}
            />
          </label>
        </div>
        <h3>Condition at return</h3>
        <div className="segment">
          {["opened", "unopened"].map((c) => (
            <button
              type="button"
              key={c}
              aria-pressed={condition === c}
              onClick={() => {
                if (condition !== c) {
                  invalidate();
                  setCondition(c);
                }
              }}
            >
              {c === "opened" ? "Opened" : "Unopened"}
            </button>
          ))}
        </div>
        <h3>Policy source</h3>
        <div className="segment">
          {(["mcp", "rest"] as const).map((v) => (
            <button
              type="button"
              key={v}
              aria-pressed={via === v}
              onClick={() => {
                if (v !== via) {
                  invalidate();
                  setVia(v);
                }
              }}
            >
              {v === "mcp" ? "MCP" : "REST API"}
            </button>
          ))}
        </div>
        <p className="source-note">
          {via === "mcp"
            ? "MCP lookups do not spend REST quota."
            : "Uses the server key and may spend one REST call."}
        </p>
        {!hasValidPlan && (
          <p role="alert">Choose a return date on or after the purchase.</p>
        )}
        <button disabled={busy || !hasValidPlan} className="wide primary">
          {busy ? (
            <LoaderCircle className="spin" size={17} />
          ) : (
            <CalendarCheck size={17} />
          )}
          {busy
            ? "Checking…"
            : via === "rest"
              ? "Check via REST API"
              : "Check deadline"}
        </button>
      </form>
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {live && policy && (
        <div aria-live="polite">
          <div
            className={
              "verdict " +
              (!usable || buffer === null || buffer < 0 ? "caution" : "")
            }
          >
            <small>
              General return deadline ·{" "}
              {live.via === "rest" ? "REST API" : "MCP"}
            </small>
            <h2>{deadline ? dateLabel(deadline) : "Unconfirmed"}</h2>
            {warning
              ? "The store reports a closed or ineligible return."
              : !usable
                ? "Check eligibility with the retailer."
                : buffer === null
                  ? "Choose a valid return date."
                  : buffer === 0
                    ? "Your planned return falls on the last day."
                    : buffer < 0
                      ? "Your plan misses the deadline by " +
                        -buffer +
                        " day" +
                        (buffer === -1 ? "" : "s") +
                        "."
                      : "Your plan leaves " +
                        buffer +
                        " day" +
                        (buffer === 1 ? "" : "s") +
                        " to spare."}
          </div>
          {usable && (
            <button className="outline wide" onClick={download}>
              <Download size={16} />
              Save deadline to calendar (.ics)
            </button>
          )}
          {policy.price_adjustment?.adjusts &&
            policy.price_adjustment.deadline && (
              <p>
                Price adjustment deadline ·{" "}
                <b>{dateLabel(policy.price_adjustment.deadline)}</b>
              </p>
            )}
          <p>
            General store rules only. Confirm camera, marketplace and holiday
            exceptions before relying on this date.
          </p>
          {(policy.receipt_rule || policy.opened_condition) && (
            <details>
              <summary>Receipt and condition rules</summary>
              <p>{policy.receipt_rule}</p>
              {condition === "opened" && <p>{policy.opened_condition}</p>}
            </details>
          )}
          {policy.source?.sources.map((url) => (
            <p key={url}>
              <a href={url} target="_blank" rel="noreferrer">
                Store policy · {new URL(url).hostname}
              </a>
            </p>
          ))}
        </div>
      )}
      <details>
        <summary>Inspect eligibility call</summary>
        <p>
          {live
            ? (live.mode === "keyed" ? "Server key sent" : "Keyless") +
              (live.via === "rest" ? " · REST " : " · MCP ") +
              live.version +
              " · " +
              new Date(live.at).toLocaleTimeString()
            : "Request preview"}{" "}
          · The planned return date stays on this device.
        </p>
        <pre>
          {JSON.stringify(
            via === "rest"
              ? { method: "GET", path: "/v1/eligibility", query: args }
              : { name: "eligibility", arguments: args },
            null,
            2,
          )}
        </pre>
        {policy && <pre>{JSON.stringify(policy, null, 2)}</pre>}
      </details>
    </div>
  );
}
