import React, { useEffect, useState } from "react";
import { api, f1, inr, pct, nice } from "./api.js";

const PRESETS = [
  ["month", "This month"],
  ["last", "Last month"],
  ["week", "Last 7 days"],
  ["30", "Last 30 days"],
  ["custom", "Custom dates"],
];
const dash = "—";

export default function Dashboard({ me }) {
  const [q, setQ] = useState({ p: "month", from: "", to: "" });
  const [draft, setDraft] = useState({ from: "", to: "" });
  const [R, setR] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    const qs = new URLSearchParams(q).toString();
    api("/report?" + qs)
      .then((x) => {
        setR(x);
        setDraft({ from: x.from, to: x.to });
        setErr("");
      })
      .catch((e) => setErr(e.message));
  }, [q]);

  if (err) return <div className="banner err">{err}</div>;
  if (!R) return <p className="note">Loading…</p>;
  const qs = `p=custom&from=${R.from}&to=${R.to}`;
  const cats = Object.entries(me.cats);
  const show = () =>
    draft.from &&
    draft.to &&
    draft.from <= draft.to &&
    setQ({ p: "custom", ...draft });

  return (
    <>
      <div className="card">
        <div className="row between">
          <h2>Where the team's time went</h2>
          <div className="row">
            <label className="f">
              Period
              <select
                id="d-preset"
                value={R.preset}
                onChange={(e) =>
                  e.target.value === "custom"
                    ? show()
                    : setQ({ p: e.target.value, from: "", to: "" })
                }
              >
                {PRESETS.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="f">
              From
              <input
                id="d-from"
                type="date"
                value={draft.from}
                onChange={(e) => setDraft({ ...draft, from: e.target.value })}
              />
            </label>
            <label className="f">
              To
              <input
                id="d-to"
                type="date"
                value={draft.to}
                onChange={(e) => setDraft({ ...draft, to: e.target.value })}
              />
            </label>
            <button onClick={show}>Show</button>
          </div>
        </div>
        {R.total <= 0 ? (
          <p className="note">
            No hours have been logged between {nice(R.from)} and {nice(R.to)}.
          </p>
        ) : (
          <div
            className="stack"
            role="img"
            aria-label="Share of hours by category"
          >
            {cats.map(
              ([k, l]) =>
                R.cats[k] > 0 && (
                  <i
                    key={k}
                    title={`${l} ${f1(R.cats[k])} h`}
                    style={{
                      width: (R.cats[k] / R.total) * 100 + "%",
                      background: `var(--c-${k})`,
                    }}
                  />
                ),
            )}
          </div>
        )}
        <div className="legend">
          {cats.map(([k, l]) => (
            <div key={k}>
              <i style={{ background: `var(--c-${k})` }} />
              {l}
              <span>
                {f1(R.cats[k])} h · {pct(R.cats[k], R.total)}%
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="tiles">
        <div className="tile">
          <b>{f1(R.total)}</b>
          <span>hours logged by {R.people} people</span>
        </div>
        <div className="tile">
          <b>{pct(R.prod, R.total)}%</b>
          <span>spent on client delivery and review</span>
        </div>
        <div className="tile">
          <b>{f1(R.leak)}</b>
          <span>
            hours on helping, rework, waiting and no work (
            {pct(R.leak, R.total)}%)
          </span>
        </div>
        <div className="tile">
          <b>{R.missing.length}</b>
          <span>staff with no timesheet for {nice(R.end)}</span>
        </div>
      </div>

      <div className="card">
        <div className="row between">
          <h2>By staff member</h2>
          <a className="btn ghost" href={`/api/export?what=staff&${qs}`}>
            Download for Excel
          </a>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Staff</th>
                <th className="num">Days</th>
                <th className="num">Hours</th>
                <th className="num">Avg/day</th>
                <th>Delivery + review</th>
                <th className="num">Follow-up</th>
                <th className="num">Helping</th>
                <th className="num">Help received</th>
                <th className="num">Waiting</th>
                <th className="num">Rework</th>
                <th className="num">No work</th>
                <th className="num">Clients</th>
                <th className="num">Cost</th>
                <th className="num">Fee share</th>
                <th>Read</th>
              </tr>
            </thead>
            <tbody>
              {R.staff.map((r, i) => {
                const pp = pct(r.prod, r.h);
                return (
                  <tr key={i}>
                    <td>{r.name}</td>
                    <td className="num">{r.days}</td>
                    <td className="num">{f1(r.h)}</td>
                    <td className="num">{f1(r.avg)}</td>
                    <td>
                      <span className="mini">
                        <i style={{ width: pp + "%" }} />
                      </span>
                      {pp}%
                    </td>
                    <td className="num">{f1(r.coord)}</td>
                    <td className="num">{f1(r.helping)}</td>
                    <td className="num">{f1(r.recv)}</td>
                    <td className="num">{f1(r.waiting)}</td>
                    <td className="num">{f1(r.rework)}</td>
                    <td className="num">{f1(r.idle)}</td>
                    <td className="num">{r.clients}</td>
                    <td className="num">
                      {r.cost == null ? dash : inr(r.cost)}
                    </td>
                    <td className="num">
                      {r.share == null ? dash : inr(r.share)}
                    </td>
                    <td>
                      {r.flags.map((f) => (
                        <span
                          key={f[1]}
                          className={"pill " + f[0]}
                          style={{ marginRight: 4 }}
                        >
                          {f[1]}
                        </span>
                      ))}
                    </td>
                  </tr>
                );
              })}
              {R.staff.length === 0 && (
                <tr>
                  <td colSpan={15} className="note">
                    No hours logged in this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="note">
          Fee share splits each client's fee across the people who worked on it,
          in proportion to their hours. Cost and fee are scaled to the {R.span}{" "}
          days shown, and stay blank until monthly fees and staff cost are
          filled in. Read a senior's helping hours together with the juniors'
          "help received" before judging anyone.
        </p>
      </div>

      <div className="card">
        <div className="row between">
          <h2>By client</h2>
          <a className="btn ghost" href={`/api/export?what=clients&${qs}`}>
            Download for Excel
          </a>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Client</th>
                <th className="num">Hours</th>
                <th className="num">People</th>
                <th>Main work</th>
                <th className="num">Follow-up, waiting, rework</th>
                <th className="num">Budget hours</th>
                <th>Against budget</th>
                <th className="num">Fee</th>
                <th className="num">Cost of hours</th>
                <th className="num">Margin</th>
              </tr>
            </thead>
            <tbody>
              {R.clients.map((r, i) => (
                <tr key={i}>
                  <td>{r.name}</td>
                  <td className="num">{f1(r.h)}</td>
                  <td className="num">{r.people}</td>
                  <td>{r.top}</td>
                  <td className="num">{f1(r.drag)}</td>
                  <td className="num">
                    {r.budget == null ? dash : f1(r.budget)}
                  </td>
                  <td>
                    {r.budget == null ? (
                      <span className="pill mute">No budget set</span>
                    ) : r.h > r.budget * 1.1 ? (
                      <span className="pill bad">
                        Over by {f1(r.h - r.budget)} h
                      </span>
                    ) : r.h > r.budget * 0.9 ? (
                      <span className="pill warn">Near limit</span>
                    ) : (
                      <span className="pill good">Within budget</span>
                    )}
                  </td>
                  <td className="num">{r.fee == null ? dash : inr(r.fee)}</td>
                  <td className="num">
                    {r.cost == null
                      ? dash
                      : inr(r.cost) + (r.partial ? "*" : "")}
                  </td>
                  <td className="num">
                    {r.margin == null ? (
                      dash
                    ) : (
                      <span
                        className={"pill " + (r.margin < 0 ? "bad" : "good")}
                      >
                        {inr(r.margin)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {R.clients.length === 0 && (
                <tr>
                  <td colSpan={10} className="note">
                    No client hours logged in this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="note">
          Cost of hours is each person's hours on the client multiplied by their
          hourly cost (monthly cost divided by {R.hoursPerMonth} hours). An
          asterisk means some people on that client have no cost entered yet.
        </p>
      </div>

      <div className="two">
        <div className="card">
          <h2>Who is helping whom</h2>
          <div className="list">
            {R.help.map((x, i) => (
              <div key={i}>
                {x[0]} helped {x[1]}
                <span>{f1(x[2])} h</span>
              </div>
            ))}
            {R.help.length === 0 && (
              <p className="note">No helping time logged in this period.</p>
            )}
          </div>
        </div>
        <div className="card">
          <h2>No timesheet for {nice(R.end)}</h2>
          <div className="list">
            {R.missing.map((n, i) => (
              <div key={i}>
                {n}
                <span>0 h</span>
              </div>
            ))}
            {R.missing.length === 0 && (
              <p className="note">
                Every active staff member has logged time for this day.
              </p>
            )}
          </div>
        </div>
      </div>
      <div className="card">
        <div className="row between">
          <h2>Every entry in this period</h2>
          <a className="btn" href={`/api/export?what=entries&${qs}`}>
            Download all entries for Excel
          </a>
        </div>
        <p className="note">
          One row per timesheet line, with date, staff, work type, client, hours
          and note. Use it for your own pivots.
        </p>
      </div>
    </>
  );
}
