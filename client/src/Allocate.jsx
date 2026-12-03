import React, { useEffect, useState, useCallback } from "react";
import { api, nice, addDays } from "./api.js";
import { rowClass, when, Legend } from "./Work.jsx";

const blank = (today) => ({
  title: "",
  details: "",
  client: "",
  dueDate: addDays(today, 7),
  assignees: [],
});

// Administrator view: allocate work, follow it up, edit or remove it.
export default function Allocate() {
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState(null);
  const [f, setF] = useState(null);
  const [staffFilter, setStaffFilter] = useState("");
  const [view, setView] = useState({
    staff: "",
    status: "open",
    overdueOnly: false,
    q: "",
  });
  const [editing, setEditing] = useState(null);
  const [confirmDel, setConfirmDel] = useState("");

  const load = useCallback(
    () =>
      api("/tasks")
        .then((x) => {
          setD(x);
          setF((cur) => cur || blank(x.today));
        })
        .catch((e) => setMsg(["err", e.message])),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);
  if (!d || !f)
    return msg ? (
      <div className="banner err">{msg[1]}</div>
    ) : (
      <p className="note">Loading…</p>
    );

  const toggle = (id) =>
    setF({
      ...f,
      assignees: f.assignees.includes(id)
        ? f.assignees.filter((x) => x !== id)
        : [...f.assignees, id],
    });
  const assign = async (e) => {
    e.preventDefault();
    setMsg(null);
    try {
      const out = await api("/tasks", "POST", f);
      setMsg([
        "ok",
        `Work allocated to ${out.created} ${out.created === 1 ? "person" : "people"}.`,
      ]);
      setF({ ...blank(d.today), dueDate: f.dueDate });
      await load();
    } catch (x) {
      setMsg(["err", x.message]);
    }
  };
  const saveEdit = async () => {
    setMsg(null);
    try {
      await api("/tasks/" + editing.id, "PUT", editing);
      setEditing(null);
      await load();
      setMsg(["ok", "Work item updated."]);
    } catch (x) {
      setMsg(["err", x.message]);
    }
  };
  const del = async (id) => {
    if (confirmDel !== id) {
      setConfirmDel(id);
      return;
    }
    setMsg(null);
    setConfirmDel("");
    try {
      await api("/tasks/" + id, "DELETE");
      await load();
      setMsg(["ok", "Work item deleted."]);
    } catch (x) {
      setMsg(["err", x.message]);
    }
  };

  const q = view.q.trim().toLowerCase();
  const list = d.tasks.filter(
    (t) =>
      (!view.staff || t.assignedTo.id === view.staff) &&
      (view.status === "all" ||
        (view.status === "open"
          ? t.status !== "completed"
          : t.status === view.status)) &&
      (!view.overdueOnly ||
        t.delay.level === "red" ||
        t.delay.level === "orange") &&
      (!q ||
        (
          t.title +
          " " +
          (t.details || "") +
          " " +
          (t.client ? t.client.name : "") +
          " " +
          t.remark
        )
          .toLowerCase()
          .includes(q)),
  );
  const shownStaff = d.staff.filter(
    (s) =>
      !staffFilter || s.name.toLowerCase().includes(staffFilter.toLowerCase()),
  );
  const c = d.counts;
  const ed = (k) => (e) => setEditing({ ...editing, [k]: e.target.value });

  return (
    <>
      {msg && (
        <div
          className={"banner " + (msg[0] === "err" ? "err" : "")}
          role="status"
        >
          {msg[1]}
        </div>
      )}
      <div className="tiles">
        <div className="tile">
          <b>{c.open}</b>
          <span>pieces of work pending</span>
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
          <b>{c.doneRecent}</b>
          <span>completed in the last 30 days</span>
        </div>
      </div>

      <form className="card" onSubmit={assign} autoComplete="off">
        <h2>Allocate work</h2>
        <div className="assigngrid">
          <label className="f">
            Work to be done
            <input
              id="t-title"
              required
              maxLength={200}
              placeholder="e.g. File GSTR-3B for October"
              value={f.title}
              onChange={(e) => setF({ ...f, title: e.target.value })}
            />
          </label>
          <label className="f">
            Client (optional)
            <select
              id="t-client"
              value={f.client}
              onChange={(e) => setF({ ...f, client: e.target.value })}
            >
              <option value="">No specific client</option>
              {d.clients.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <label className="f">
            Due date
            <input
              id="t-due"
              type="date"
              required
              value={f.dueDate}
              onChange={(e) => setF({ ...f, dueDate: e.target.value })}
            />
          </label>
        </div>
        <label className="f">
          Instructions (optional)
          <textarea
            id="t-details"
            maxLength={1000}
            style={{ minHeight: 60 }}
            placeholder="Anything the person needs to know"
            value={f.details}
            onChange={(e) => setF({ ...f, details: e.target.value })}
          />
        </label>
        <div className="row between">
          <span className="note">
            Allocate to ({f.assignees.length} selected). Choosing several people
            gives each of them their own copy to update.
          </span>
          <input
            id="t-staff-filter"
            placeholder="Find a name"
            value={staffFilter}
            onChange={(e) => setStaffFilter(e.target.value)}
            aria-label="Find a staff member"
          />
        </div>
        <div className="pick">
          {shownStaff.map((s) => (
            <label key={s.id}>
              <input
                type="checkbox"
                checked={f.assignees.includes(s.id)}
                onChange={() => toggle(s.id)}
              />
              {s.name}
            </label>
          ))}
          {shownStaff.length === 0 && (
            <span className="note">No matching staff.</span>
          )}
        </div>
        <div>
          <button className="primary">Allocate</button>
        </div>
      </form>

      <div className="two">
        <div className="card">
          <h2>Pending by staff member</h2>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Staff</th>
                  <th className="num">Pending</th>
                  <th className="num">Overdue</th>
                  <th className="num">Over {d.redAfterDays} days</th>
                  <th className="num">Done, 30 days</th>
                </tr>
              </thead>
              <tbody>
                {d.perStaff.map((p) => (
                  <tr
                    key={p.id || p.name}
                    className={
                      p.red ? "row-red" : p.overdue ? "row-orange" : ""
                    }
                  >
                    <td>
                      <button
                        className="ghost"
                        style={{ padding: 0, border: 0 }}
                        onClick={() =>
                          setView({ ...view, staff: p.id, status: "open" })
                        }
                      >
                        {p.name}
                      </button>
                    </td>
                    <td className="num">{p.open}</td>
                    <td className="num">{p.overdue}</td>
                    <td className="num">{p.red}</td>
                    <td className="num">{p.doneRecent}</td>
                  </tr>
                ))}
                {d.perStaff.length === 0 && (
                  <tr>
                    <td colSpan={5} className="note">
                      No work allocated yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="note">
            Click a name to see only that person's work below.
          </p>
        </div>
        <div className="card">
          <h2>How the colours work</h2>
          <Legend redAfterDays={d.redAfterDays} />
          <p className="note">
            Pending work turns orange the day after its due date and red once it
            is more than {d.redAfterDays} days late. Change this number in
            Settings. Staff see the same colours on their My work tab.
          </p>
          <div>
            <a className="btn" href="/api/export?what=tasks">
              Download all allocated work for Excel
            </a>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="row between">
          <h2>All allocated work ({list.length})</h2>
          <div className="row">
            <label className="f">
              Staff
              <select
                id="v-staff"
                value={view.staff}
                onChange={(e) => setView({ ...view, staff: e.target.value })}
              >
                <option value="">Everyone</option>
                {d.staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="f">
              Status
              <select
                id="v-status"
                value={view.status}
                onChange={(e) => setView({ ...view, status: e.target.value })}
              >
                <option value="open">Pending (not completed)</option>
                <option value="not_started">Not started</option>
                <option value="in_process">In process</option>
                <option value="completed">Completed</option>
                <option value="all">All</option>
              </select>
            </label>
            <label className="f">
              Search
              <input
                id="v-q"
                placeholder="Work, client or remark"
                value={view.q}
                onChange={(e) => setView({ ...view, q: e.target.value })}
              />
            </label>
            <label
              className="f"
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingBottom: 8,
              }}
            >
              <input
                id="v-overdue"
                type="checkbox"
                checked={view.overdueOnly}
                onChange={(e) =>
                  setView({ ...view, overdueOnly: e.target.checked })
                }
              />
              Overdue only
            </label>
          </div>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Work</th>
                <th>Staff</th>
                <th>Client</th>
                <th>Due date</th>
                <th>Delay</th>
                <th>Status</th>
                <th>Staff remarks</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((t) =>
                editing && editing.id === t.id ? (
                  <tr key={t.id} className="editrow">
                    <td colSpan={8}>
                      <div className="assigngrid">
                        <label className="f">
                          Work
                          <input
                            id="e-title"
                            value={editing.title}
                            maxLength={200}
                            onChange={ed("title")}
                          />
                        </label>
                        <label className="f">
                          Client
                          <select
                            id="e-client"
                            value={editing.client}
                            onChange={ed("client")}
                          >
                            <option value="">No specific client</option>
                            {d.clients.map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="f">
                          Due date
                          <input
                            id="e-due"
                            type="date"
                            value={editing.dueDate}
                            onChange={ed("dueDate")}
                          />
                        </label>
                        <label className="f">
                          Allocated to
                          <select
                            id="e-staff"
                            value={editing.assignedTo}
                            onChange={ed("assignedTo")}
                          >
                            {d.staff.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="f">
                          Status
                          <select
                            id="e-status"
                            value={editing.status}
                            onChange={ed("status")}
                          >
                            {Object.entries(d.statuses).map(([k, l]) => (
                              <option key={k} value={k}>
                                {l}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <label className="f" style={{ marginTop: 10 }}>
                        Instructions
                        <textarea
                          id="e-details"
                          style={{ minHeight: 50 }}
                          maxLength={1000}
                          value={editing.details}
                          onChange={ed("details")}
                        />
                      </label>
                      <div className="row" style={{ marginTop: 10 }}>
                        <button className="primary" onClick={saveEdit}>
                          Save changes
                        </button>
                        <button onClick={() => setEditing(null)}>Cancel</button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  <tr key={t.id} className={rowClass(t.delay.level)}>
                    <td className="task-title">
                      {t.title}
                      {t.details && <div className="task-sub">{t.details}</div>}
                      <div className="task-sub">
                        Allocated{" "}
                        {t.assignedOn
                          ? nice(String(t.assignedOn).slice(0, 10))
                          : ""}
                        {t.assignedBy ? " by " + t.assignedBy : ""}
                      </div>
                    </td>
                    <td>{t.assignedTo.name}</td>
                    <td>{t.client ? t.client.name : "—"}</td>
                    <td>{nice(t.dueDate)}</td>
                    <td>
                      <span className={"lvl " + t.delay.level}>
                        {t.delay.text}
                      </span>
                    </td>
                    <td>
                      {d.statuses[t.status]}
                      {t.completedOn && (
                        <div className="task-sub">on {nice(t.completedOn)}</div>
                      )}
                    </td>
                    <td className="wrapc" style={{ maxWidth: 320 }}>
                      {t.remark || <span className="note">No remark yet</span>}
                      {t.remarkAt && (
                        <div className="task-sub">{when(t.remarkAt)}</div>
                      )}
                    </td>
                    <td>
                      <div
                        className="row"
                        style={{ flexWrap: "nowrap", gap: 6 }}
                      >
                        <button
                          className="ghost"
                          onClick={() => {
                            setConfirmDel("");
                            setEditing({
                              id: t.id,
                              title: t.title,
                              details: t.details || "",
                              client: t.client ? t.client.id : "",
                              dueDate: t.dueDate,
                              assignedTo: t.assignedTo.id,
                              status: t.status,
                            });
                          }}
                        >
                          Edit
                        </button>
                        <button
                          className="ghost"
                          style={
                            confirmDel === t.id
                              ? {
                                  color: "var(--bad)",
                                  borderColor: "var(--bad)",
                                }
                              : null
                          }
                          onClick={() => del(t.id)}
                        >
                          {confirmDel === t.id ? "Confirm delete" : "Delete"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ),
              )}
              {list.length === 0 && (
                <tr>
                  <td colSpan={8} className="note">
                    No work matches these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
