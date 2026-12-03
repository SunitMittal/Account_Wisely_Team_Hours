import React, { useEffect, useState, useCallback } from "react";
import { api, nice } from "./api.js";

export const rowClass = (lvl) =>
  ({
    red: "row-red",
    orange: "row-orange",
    today: "row-today",
    done: "row-done",
    "done-late": "row-done",
  })[lvl] || "";
export const when = (d) =>
  d
    ? new Date(d).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";
export function Legend({ redAfterDays }) {
  return (
    <div className="legendrow">
      <span className="lvl orange">Overdue 1 to {redAfterDays} days</span>
      <span className="lvl red">Overdue more than {redAfterDays} days</span>
      <span className="lvl today">Due today</span>
    </div>
  );
}

// Staff view: work allocated to me, with status and remarks I can update.
export default function MyWork({ onChanged }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [edits, setEdits] = useState({});
  const [saved, setSaved] = useState({});
  const [show, setShow] = useState("open");
  const load = useCallback(
    () =>
      api("/tasks/mine")
        .then((x) => {
          setD(x);
          setErr("");
        })
        .catch((e) => setErr(e.message)),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  if (!d)
    return (
      <div className="card">
        {err ? (
          <div className="banner err">{err}</div>
        ) : (
          <p className="note">Loading…</p>
        )}
      </div>
    );
  const cur = (t) => edits[t.id] || { status: t.status, remark: t.remark };
  const dirty = (t) =>
    edits[t.id] &&
    (edits[t.id].status !== t.status || edits[t.id].remark !== t.remark);
  const set = (t, k, v) =>
    setEdits({ ...edits, [t.id]: { ...cur(t), [k]: v } });
  const save = async (t) => {
    setErr("");
    try {
      await api(`/tasks/${t.id}/progress`, "PUT", cur(t));
      const e = { ...edits };
      delete e[t.id];
      setEdits(e);
      setSaved({ ...saved, [t.id]: true });
      setTimeout(() => setSaved((s) => ({ ...s, [t.id]: false })), 2000);
      await load();
      if (onChanged) onChanged();
    } catch (x) {
      setErr(x.message);
    }
  };
  const list = d.tasks.filter((t) =>
    show === "open" ? t.status !== "completed" : t.status === "completed",
  );
  const c = d.counts;

  return (
    <>
      <div className="tiles">
        <div className="tile">
          <b>{c.open}</b>
          <span>pieces of work pending with you</span>
        </div>
        <div className={"tile" + (c.overdue ? " orange" : "")}>
          <b>{c.overdue}</b>
          <span>past their due date</span>
        </div>
        <div className={"tile" + (c.red ? " red" : "")}>
          <b>{c.red}</b>
          <span>more than {d.redAfterDays} days overdue</span>
        </div>
        <div className="tile">
          <b>{c.today}</b>
          <span>due today</span>
        </div>
      </div>
      <div className="card">
        <div className="row between">
          <h2>Work allocated to me</h2>
          <label className="f">
            Show
            <select
              id="w-show"
              value={show}
              onChange={(e) => setShow(e.target.value)}
            >
              <option value="open">Pending work</option>
              <option value="done">Completed in the last 60 days</option>
            </select>
          </label>
        </div>
        <Legend redAfterDays={d.redAfterDays} />
        {err && (
          <div className="banner err" role="alert">
            {err}
          </div>
        )}
        <div className="scroll">
          {list.length === 0 ? (
            <p className="note">
              {show === "open"
                ? "No pending work allocated to you."
                : "Nothing completed in the last 60 days."}
            </p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Work</th>
                  <th>Client</th>
                  <th>Allocated</th>
                  <th>Due date</th>
                  <th>Delay</th>
                  <th>Status</th>
                  <th>My remarks</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((t) => {
                  const v = cur(t);
                  return (
                    <tr key={t.id} className={rowClass(t.delay.level)}>
                      <td className="task-title">
                        {t.title}
                        {t.details && (
                          <div className="task-sub">{t.details}</div>
                        )}
                      </td>
                      <td>{t.client ? t.client.name : "—"}</td>
                      <td>
                        {t.assignedOn
                          ? nice(String(t.assignedOn).slice(0, 10))
                          : ""}
                        {t.assignedBy && (
                          <div className="task-sub">by {t.assignedBy}</div>
                        )}
                      </td>
                      <td>{nice(t.dueDate)}</td>
                      <td>
                        <span className={"lvl " + t.delay.level}>
                          {t.delay.text}
                        </span>
                      </td>
                      <td>
                        <select
                          className="status"
                          id={"st-" + t.id}
                          aria-label="Status"
                          value={v.status}
                          onChange={(e) => set(t, "status", e.target.value)}
                        >
                          {Object.entries(d.statuses).map(([k, l]) => (
                            <option key={k} value={k}>
                              {l}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <textarea
                          className="remark"
                          id={"rm-" + t.id}
                          aria-label="Remarks"
                          maxLength={500}
                          placeholder="Current status, what is pending, who you are waiting on"
                          value={v.remark}
                          onChange={(e) => set(t, "remark", e.target.value)}
                        />
                        {t.remarkAt && (
                          <div className="task-sub">
                            Last updated {when(t.remarkAt)}
                          </div>
                        )}
                      </td>
                      <td>
                        {saved[t.id] ? (
                          <span className="pill good">Saved</span>
                        ) : (
                          <button
                            className="primary"
                            disabled={!dirty(t)}
                            onClick={() => save(t)}
                          >
                            Save
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <p className="note">
          Update the status and a short remark whenever something changes.
          Choosing Completed records today as the completion date.
        </p>
      </div>
    </>
  );
}
