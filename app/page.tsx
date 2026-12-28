"use client";
import { useState, useEffect, useRef } from "react";
import {
  BookOpen,
  CalendarDays,
  Code2,
  RotateCcw,
  Zap,
  Pencil,
  Check,
  CircleCheck,
  Split,
  ShieldCheck,
  X,
  Info,
  Package,
  LoaderCircle,
  Layers,
  ChevronRight,
  Clipboard,
  TriangleAlert,
} from "lucide-react";
import {
  stores,
  samples,
  simulate,
  switches,
  stressTest,
  rank,
  argumentsFor,
  type Id,
  type Input,
} from "../core/model";
import type { Comparison } from "../core/pricemend";
import { Planner } from "./planner";
import { Curve } from "./chart";

const money = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const nameOf = (id: Id) => stores.find((s) => s.id === id)!.name;
type Live = {
  data: Comparison;
  at: string;
  version: string;
  ms: number;
  checked: number;
  mode: string;
};
type Panel = "plan" | "help" | "edit" | "inspect" | "policy";
function Brand({ id }: { id: Id }) {
  if (id === "target")
    return (
      <svg className="brand" viewBox="0 0 36 36" aria-hidden="true">
        <circle fill="#d31623" cx="18" cy="18" r="16" />
        <circle fill="white" cx="18" cy="18" r="10.5" />
        <circle fill="#d31623" cx="18" cy="18" r="5.6" />
      </svg>
    );
  if (id === "walmart")
    return (
      <svg className="brand" viewBox="0 0 36 36" aria-hidden="true">
        <rect width="36" height="36" rx="10" fill="#0864ce" />
        {[0, 60, 120, 180, 240, 300].map((a) => (
          <path
            key={a}
            transform={"rotate(" + a + " 18 18)"}
            d="M16.25 6 Q18 4.6 19.75 6 L19.1 13 Q18 14 16.9 13Z"
            fill="#ffd24d"
          />
        ))}
      </svg>
    );
  return (
    <svg className="brand" viewBox="0 0 40 36" aria-hidden="true">
      <g
        fontFamily="Arial,sans-serif"
        fontWeight="1000"
        fontSize="13"
        fill="#15151e"
        letterSpacing="-.8"
        stroke="#15151e"
        strokeWidth=".7"
      >
        <text x="2" y="16">
          BEST
        </text>
        <text x="4" y="28">
          BUY
        </text>
      </g>
      <path d="M31 21h9v7h-9l-3-3.5z" fill="#ffe000" />
      <circle cx="31.5" cy="24.5" r=".8" />
    </svg>
  );
}
function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="modal">
        <div className="spread">
          <h2>{title}</h2>
          <button className="bare" onClick={close} aria-label="Close">
            <X size={21} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function Editor({
  inputs,
  save,
}: {
  inputs: Input[];
  save: (next: Input[]) => void;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        save(
          inputs.map((o) => ({
            id: o.id,
            price: Math.round(Number(f.get(o.id + "price")) * 100),
            shipping: Math.round(Number(f.get(o.id + "shipping")) * 100),
            rate: Number(f.get(o.id + "rate")),
          })),
        );
      }}
    >
      <p>
        Enter quotes for the same camera in US dollars. The restocking fee
        applies only to opened returns in this scenario.
      </p>
      {inputs.map((o) => (
        <fieldset key={o.id}>
          <legend>{nameOf(o.id)}</legend>
          <label>
            Price ($)
            <input
              name={o.id + "price"}
              type="number"
              required
              min=".01"
              max="99999.99"
              step=".01"
              defaultValue={o.price / 100}
            />
          </label>
          <label>
            Shipping ($)
            <input
              name={o.id + "shipping"}
              type="number"
              required
              min="0"
              max="99999.99"
              step=".01"
              defaultValue={o.shipping / 100}
            />
          </label>
          <label>
            Fee (%)
            <input
              name={o.id + "rate"}
              type="number"
              required
              min="0"
              max="100"
              step=".01"
              defaultValue={o.rate}
            />
          </label>
        </fieldset>
      ))}
      <button className="primary wide">
        <Check size={17} />
        Apply changes
      </button>
    </form>
  );
}
export default function Home() {
  const [inputs, setInputs] = useState(samples),
    [percent, setPercent] = useState(40),
    [opened, setOpened] = useState(true);
  const [live, setLive] = useState<Live | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [panel, setPanel] = useState<Panel | null>(null),
    [selected, select] = useState<Id>("best_buy"),
    [copied, setCopied] = useState(false);
  const [width, setWidth] = useState(0);
  const controller = useRef<AbortController | null>(null);
  function clear() {
    controller.current?.abort();
    controller.current = null;
    setBusy(false);
    setLive(null);
    setError("");
  }
  async function run() {
    clear();
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    const start = performance.now();
    const timer = setTimeout(() => abort.abort(), 21000);
    try {
      const r = await fetch("/api/compare", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ inputs, opened, percent }),
        signal: abort.signal,
      });
      const result = (await r.json()) as Live & { error?: string };
      if (controller.current !== abort) return;
      if (!r.ok || !result.data) {
        setError(result.error || "Check unavailable.");
        return;
      }
      setLive({
        ...result,
        ms: Math.round(performance.now() - start),
        checked: percent,
      });
    } catch {
      if (controller.current === abort)
        setError("Live check unavailable. The local simulator still works.");
    } finally {
      clearTimeout(timer);
      if (controller.current === abort) setBusy(false);
    }
  }
  const policy = (id: Id) =>
    live?.data.offers.find((r) => r.retailer_id === id);
  const lines = simulate(inputs, opened).map((l) => {
    const r = policy(l.id);
    return r
      ? {
          id: l.id,
          base: Math.round(r.upfront * 100),
          fee: Math.round(r.return_cost_if_returned.counted * 100),
        }
      : l;
  });
  const range = stressTest(lines, percent, width);
  const checked = live?.checked === percent;
  const ranked = rank(lines, percent)
    .map((l) =>
      checked
        ? { ...l, cost: Math.round(policy(l.id)!.expected_cost * 100) }
        : l,
    )
    .sort((a, b) => a.cost - b.cost);
  const [first, second] = ranked,
    delta = second.cost - first.cost;
  const tied = ranked.filter((r) => r.cost === first.cost);
  const changes = switches(lines);
  const state = busy
    ? "Checking Pricemend…"
    : live
      ? checked
        ? "Pricemend comparison"
        : "Projected from live check"
      : "Local simulation";
  const hero = delta
    ? nameOf(first.id)
    : tied.length === 3
      ? "Three-way tie"
      : tied.map((r) => nameOf(r.id)).join(" + ");
  const narrative = changes.length
    ? changes
        .map(
          (m) =>
            nameOf(m.to) +
            " overtakes " +
            nameOf(m.from) +
            " at " +
            (m.p * 100).toFixed(1) +
            "% return probability.",
        )
        .join(" ")
    : ranked.every((l) => l.base === first.base && l.fee === first.fee)
      ? "All three offers have identical costs."
      : nameOf(first.id) +
        " stays among the lowest-cost offers across the entire range.";
  const current = policy(selected);
  const showPolicy = (id: Id) => {
    select(id);
    setPanel("policy");
  };
  const toolArgs = argumentsFor(inputs, opened, live?.checked ?? percent);
  const close = () => {
    setPanel(null);
    setCopied(false);
  };
  return (
    <>
      <header>
        <div className="container spread">
          <div className="logo">
            <img src="/favicon.svg" width="35" height="35" alt="" />
            Switchpoint
          </div>
          <nav>
            <button
              className="bare help"
              aria-label="How it works"
              onClick={() => setPanel("help")}
            >
              <BookOpen size={17} />
              <span>How it works</span>
            </button>
            <button
              className="outline inspect"
              onClick={() => setPanel("inspect")}
            >
              <Code2 size={18} />
              MCP inspector{live && <span className="online" />}
            </button>
          </nav>
        </div>
      </header>
      <main className="container">
        <div className="intro spread">
          <div>
            <h1>Offer simulator</h1>
            <p>See when a lower price is worth the risk of a return.</p>
          </div>
          <div className="actions">
            <button
              className="bare"
              onClick={() => {
                clear();
                setInputs(samples);
                setOpened(true);
                setPercent(40);
                setWidth(0);
              }}
            >
              <RotateCcw size={16} />
              Reset
            </button>
            <button
              className="outline planButton"
              onClick={() => {
                select(first.id);
                setPanel("plan");
              }}
            >
              <CalendarDays size={17} />
              Return planner
            </button>
            <button className="primary" disabled={busy} onClick={run}>
              {busy ? (
                <LoaderCircle className="spin" size={17} />
              ) : (
                <Zap size={17} />
              )}{" "}
              {busy ? "Checking…" : "Run live check"}
            </button>
          </div>
        </div>
        {error && (
          <div role="alert" className="alert">
            <TriangleAlert size={19} />
            {error} Using local estimates.
          </div>
        )}
        <div className="layout">
          <section className="card left">
            <div className="photo">
              <img
                src="/camera.webp"
                alt="Black mirrorless camera with zoom lens"
              />
              <span>
                {inputs === samples ? "Sample offers" : "Custom offers"}
              </span>
            </div>
            <div className="controls">
              <div className="spread">
                <h2>Mirrorless camera</h2>
                <button className="edit" onClick={() => setPanel("edit")}>
                  <Pencil size={15} />
                  Edit offers
                </button>
              </div>
              <div className="offers">
                {inputs.map((o, i) => (
                  <button
                    key={o.id}
                    className="offer spread"
                    onClick={() => showPolicy(o.id)}
                  >
                    <Brand id={o.id} />
                    <span className="seller">
                      {nameOf(o.id)}
                      <small>
                        {opened && o.rate
                          ? o.rate + "% restocking fee"
                          : "No restocking fee"}
                        {o.shipping > 0
                          ? " · " + money(o.shipping) + " shipping"
                          : ""}
                      </small>
                    </span>
                    <b>{money(lines[i].base)}</b>
                    <ChevronRight size={16} color="#9394a6" />
                  </button>
                ))}
              </div>
              <h3>Condition at return</h3>
              <div className="segment">
                {[true, false].map((value) => (
                  <button
                    key={String(value)}
                    aria-pressed={opened === value}
                    onClick={() => {
                      if (value !== opened) {
                        clear();
                        setOpened(value);
                      }
                    }}
                  >
                    {value ? "Opened" : "Unopened"}
                  </button>
                ))}
              </div>
            </div>
          </section>
          <section className="card right">
            <div className="recommend spread" aria-live="polite">
              <div>
                <div className="best">
                  <CircleCheck size={17} />
                  {delta ? "Best offer" : "Equal cost"}
                </div>
                <h2>{hero}</h2>
                <p>
                  {delta ? (
                    <>
                      <strong>{money(delta)} less</strong> than{" "}
                      {nameOf(second.id)}
                    </>
                  ) : (
                    "Same cost at this probability"
                  )}
                </p>
              </div>
              <div className="total">
                <span>Expected cost</span>
                <b>{money(first.cost)}</b>
                {live && (
                  <button
                    className="checked"
                    onClick={() => setPanel("inspect")}
                  >
                    <ShieldCheck size={14} />
                    {checked ? "MCP checked" : "Local projection"}
                  </button>
                )}
              </div>
            </div>
            <div className="graph">
              <div className="spread charttop">
                <h3>
                  Expected cost{" "}
                  <button
                    className="info"
                    aria-label="Explain expected cost"
                    onClick={() => setPanel("help")}
                  >
                    <Info size={16} />
                  </button>
                </h3>
                <div className="legend">
                  {stores.map((s) => (
                    <span key={s.id}>
                      <i style={{ background: s.color }} />
                      {s.name}
                    </span>
                  ))}
                </div>
              </div>
              <Curve
                lowBound={range.low}
                highBound={range.high}
                lines={lines}
                percent={percent}
                setPercent={setPercent}
              />
              <div className="spread rangehead">
                <label htmlFor="prob">Return probability</label>
                <output htmlFor="prob">{percent}%</output>
              </div>
              <input
                id="prob"
                aria-valuetext={percent + " percent"}
                type="range"
                min="0"
                max="100"
                step="1"
                value={percent}
                onChange={(e) => setPercent(+e.target.value)}
                style={{
                  background:
                    "linear-gradient(to right,var(--purple) " +
                    percent +
                    "%,#e7e7f0 " +
                    percent +
                    "%)",
                }}
              />
              <div className="sensitivity spread">
                <span>Test a range</span>
                <div className="segment">
                  {[0, 15, 30].map((n) => (
                    <button
                      key={n}
                      title={
                        n
                          ? "Plus or minus " + n + " percentage points"
                          : "Use a single probability"
                      }
                      onClick={() => setWidth(n)}
                      aria-pressed={width === n}
                    >
                      {n ? "±" + n + " pts" : "Off"}
                    </button>
                  ))}
                </div>
              </div>
              <div className="insight">
                <Split size={18} />
                <span>
                  {width ? (
                    <>
                      <b>
                        {range.low}%–{range.high}% chance of return
                      </b>{" "}
                      {range.winners.map(nameOf).join(" and ")}
                      {range.stable
                        ? range.winners.length > 1
                          ? " tie for lowest cost across this range."
                          : " stays cheapest across this range."
                        : (range.winners.length > 1
                            ? " tie for the smallest worst-case overpayment of "
                            : " limits your worst-case overpayment to ") +
                          money(range.extra) +
                          "."}
                    </>
                  ) : (
                    <>
                      <b>
                        {changes.length ? "Switch point" : "No switch point"}
                      </b>{" "}
                      {narrative}
                    </>
                  )}
                </span>
              </div>
            </div>
          </section>
        </div>
        <div className="below spread">
          <h2>Cost breakdown</h2>
          <button className="status bare" onClick={() => setPanel("inspect")}>
            <Layers size={16} />
            {state}
          </button>
        </div>
        <section className="card breakdown">
          <div className="row headings">
            <span>Retailer</span>
            <span>Upfront</span>
            <span>Fee if returned</span>
            <span>Weighted fee</span>
            <span>Expected cost</span>
            <span />
          </div>
          {ranked.map((l) => (
            <button key={l.id} className="row" onClick={() => showPolicy(l.id)}>
              <span>
                <i
                  style={{
                    background: stores.find((s) => s.id === l.id)!.color,
                  }}
                />
                {nameOf(l.id)}
              </span>
              <span>{money(l.base)}</span>
              <span>{money(l.fee)}</span>
              <span>{money(l.cost - l.base)}</span>
              <b>{money(l.cost)}</b>
              <ChevronRight size={16} />
            </button>
          ))}
        </section>
        <footer>
          <span>
            Illustrative US prices and fee assumptions. Check the item’s terms
            before buying.
          </span>
          <a href="https://pricemend.com/mcp" target="_blank" rel="noreferrer">
            Pricemend MCP
          </a>
        </footer>
      </main>
      {panel === "plan" && (
        <Modal title="Return planner" close={close}>
          <Planner initial={selected} opened={opened} />
        </Modal>
      )}
      {panel === "edit" && (
        <Modal title="Edit offers" close={close}>
          <Editor
            inputs={inputs}
            save={(next) => {
              setInputs(next);
              clear();
              close();
            }}
          />
        </Modal>
      )}
      {panel === "help" && (
        <Modal title="How it works" close={close}>
          <h3>Compare the same camera</h3>
          <p>
            Edit the sample quotes, shipping and restocking rates. An opened
            camera may incur a fee. Unopened returns assume zero restocking
            fees.
          </p>
          <h3>Find your switch point</h3>
          <p>
            Move the slider to estimate the chance you’ll return the camera.
            Each line shows one retailer’s cost. Only crossings that change the
            cheapest option count.
          </p>
          <div className="formula">
            Expected cost = price + shipping + probability × return fee
          </div>
          <p>
            This measures the purchase price plus the risk of fees. It assumes
            an eligible return and excludes taxes, refunds, travel and time. It
            is a comparison score, not an estimate of net spending after a
            refund.
          </p>
          <h3>Test a range</h3>
          <p>
            Choose ±15 or ±30 percentage points to shade a range around your
            estimate. The headline uses your exact slider position. The range
            recommendation minimizes the most you could overpay compared with
            the cheapest offer at each probability. It only needs to compare the
            two endpoints.
          </p>
          <h3>Plan your return</h3>
          <p>
            Check a purchase against the retailer’s general rules. Change the
            planned date to see the time left without a new lookup. Download the
            deadline as a calendar file.
          </p>
          <h3>Verify with Pricemend</h3>
          <p>
            Run a live check to compare the entered offers through Pricemend’s
            free MCP and see store policy details. The tool uses your fee
            assumptions and may count additional return shipping. It does not
            fetch product listings or confirm your item’s eligibility.
          </p>
          <p>
            Moving the slider reuses those costs locally. Estimates may round
            half cents differently. Changing the offers or condition clears the
            check.
          </p>
        </Modal>
      )}
      {panel === "policy" && (
        <Modal title={nameOf(selected)} close={close}>
          <h3>
            <Package size={17} /> Scenario
          </h3>
          <p>
            {opened ? "Opened" : "Unopened"} camera ·{" "}
            {money(lines.find((l) => l.id === selected)!.base)} upfront ·{" "}
            {money(lines.find((l) => l.id === selected)!.fee)} modeled return
            cost.
          </p>
          <button className="outline" onClick={() => setPanel("plan")}>
            <CalendarDays size={16} />
            Plan this return
          </button>
          {current ? (
            <>
              <h3>
                <ShieldCheck size={18} /> Pricemend policy details
              </h3>
              <p>
                General return window ·{" "}
                {current.return_window_days != null
                  ? current.return_window_days + " days"
                  : "Unspecified"}
                <br />
                Price adjustments ·{" "}
                {current.price_protection?.offered == null
                  ? "Unknown"
                  : current.price_protection.offered
                    ? current.price_protection.days
                      ? current.price_protection.days + " days"
                      : "Offered with conditions"
                    : "Not offered"}
              </p>
              <p>
                {current.fees?.notes ||
                  current.fees?.restocking ||
                  "No general restocking note supplied."}
              </p>
              <p>
                These store-wide terms may have category, seller or holiday
                exceptions. Confirm the specific camera’s eligibility and fee.
              </p>
              {current.sources.map((url, i) => (
                <p key={i}>
                  <a href={url} target="_blank" rel="noreferrer">
                    Policy source · {new URL(url).hostname}
                  </a>
                </p>
              ))}
            </>
          ) : (
            <>
              <p>
                Run a live check to see store-wide terms and source links. The
                prices and restocking rates above are scenario inputs.
              </p>
              {error && <p role="alert">{error}</p>}
              <button className="primary" onClick={run} disabled={busy}>
                <Zap size={17} />
                {busy ? "Checking…" : "Run live check"}
              </button>
            </>
          )}
        </Modal>
      )}
      {panel === "inspect" && (
        <Modal title="MCP inspector" close={close}>
          <p>
            {state} ·{" "}
            {live
              ? live.mode === "keyed"
                ? "Server key sent"
                : "Keyless"
              : "Server-side MCP"}
          </p>
          <div className="formula">POST https://pricemend.com/mcp</div>
          <p>
            Initialize the MCP session, send the initialized notification, then
            call <code>compare_offers</code>. Only these three offers and the
            probability are sent for this comparison. MCP activity is separate
            from REST quota. The return planner shows its own eligibility call.
          </p>
          <Usage />
          <h3>{live ? "Sent arguments" : "Preview of next call"}</h3>
          <pre>
            {JSON.stringify(
              { name: "compare_offers", arguments: toolArgs },
              null,
              2,
            )}
          </pre>
          {error && <p role="alert">{error}</p>}
          {live && (
            <>
              <h3>Validated response fields</h3>
              <p>
                MCP {live.version} · {live.ms} ms ·{" "}
                {new Date(live.at).toLocaleTimeString()} · checked at{" "}
                {live.checked}%
              </p>
              {!checked && (
                <p>
                  Showing a local projection at {percent}%. The last live
                  response is below.
                </p>
              )}
              <pre>{JSON.stringify(live.data, null, 2)}</pre>
            </>
          )}
          <div className="actions">
            <button
              className="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    JSON.stringify(
                      { name: "compare_offers", arguments: toolArgs },
                      null,
                      2,
                    ),
                  );
                  setCopied(true);
                } catch {
                  window
                    .getSelection()
                    ?.selectAllChildren(document.querySelector("pre")!);
                }
              }}
            >
              {copied ? <Check size={16} /> : <Clipboard size={16} />}
              {copied ? "Copied" : "Copy call"}
            </button>
            <button className="primary" onClick={run} disabled={busy}>
              <Zap size={16} />
              {busy ? "Checking…" : "Run live check"}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

function Usage() {
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState("");
  async function load() {
    setBusy(true);
    try {
      const response = await fetch("/api/plan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "usage" }),
        signal: AbortSignal.timeout(16000),
      });
      const value = (await response.json()) as {
        error?: string;
        counts?: Record<string, number>;
      };
      const rows = Object.entries(value.counts || {}).map(
        ([label, n]) => label.replace(/[_.]/g, " ") + " · " + n,
      );
      setSummary(
        value.error ||
          rows.join("   /   ") ||
          "No usage counts returned. Check your Pricemend dashboard.",
      );
    } catch {
      setSummary("Couldn’t retrieve REST usage.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <button className="outline" disabled={busy} onClick={load}>
        {busy ? "Checking…" : "Check API usage"}
      </button>
      {summary && <p role="status">{summary}</p>}
    </div>
  );
}
