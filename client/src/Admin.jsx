import React, { useEffect, useState, useCallback } from "react";
import { api } from "./api.js";

function useList(path) {
  const [rows, setRows] = useState(null);
  const [msg, setMsg] = useState(null);
  const load = useCallback(
    () =>
      api(path)
        .then(setRows)
        .catch((e) => setMsg(["err", e.message])),
    [path],
  );
  useEffect(() => {
    load();
  }, [load]);
  const edit = (id, k, v) =>
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [k]: v } : r)));
  return { rows, load, edit, msg, setMsg };
}
const Msg = ({ msg }) =>
  msg ? (
    <div className={"banner " + (msg[0] === "err" ? "err" : "")} role="status">
      {msg[1]}
    </div>
  ) : null;
const numVal = (v) => (v > 0 ? v : "");

export function Staff({ me }) {
  const { rows, load, edit, msg, setMsg } = useList("/users");
  const [one, setOne] = useState({ name: "", username: "", role: "staff" });
  const [bulk, setBulk] = useState("");
  const [creds, setCreds] = useState([]);

  const create = async (people) => {
    setMsg(null);
    try {
      const d = await api("/users", "POST", { people });
      if (d.created.length) setCreds(d.created);
      if (d.errors.length) setMsg(["err", d.errors.join(" ")]);
      await load();
      return d.errors.length === 0;
    } catch (e) {
      setMsg(["err", e.message]);
      return false;
    }
  };
  const addOne = async (e) => {
    e.preventDefault();
    if (await create([one])) setOne({ name: "", username: "", role: "staff" });
  };
  const addBulk = async (e) => {
    e.preventDefault();
    const people = [],
      bad = [];
    bulk
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .forEach((l) => {
        const p = l.split(",").map((x) => x.trim());
        if (p.length < 2) bad.push(l);
        else people.push({ name: p[0], username: p[1], role: "staff" });
      });
    if (bad.length) {
      setMsg([
        "err",
        `Could not read: ${bad.join(" | ")}. Use: Full name, username`,
      ]);
      return;
    }
    if (people.length && (await create(people))) setBulk("");
  };
  const save = async () => {
    setMsg(null);
    try {
      await api("/users", "PUT", { users: rows });
      await load();
      setMsg(["ok", "Staff details saved."]);
    } catch (e) {
      setMsg(["err", e.message]);
    }
  };
  const reset = async (id) => {
    setMsg(null);
    try {
      setCreds([await api(`/users/${id}/reset`, "POST")]);
    } catch (e) {
      setMsg(["err", e.message]);
    }
  };

  if (!rows)
    return (
      <>
        <Msg msg={msg} />
        <p className="note">Loading…</p>
      </>
    );
  return (
    <>
      <Msg msg={msg} />
      {creds.length > 0 && (
        <div className="card" style={{ borderColor: "var(--accent)" }}>
          <div className="row between">
            <h2>New login details</h2>
            <button className="ghost" onClick={() => setCreds([])}>
              I have copied these
            </button>
          </div>
          <p className="note">
            These temporary passwords are shown only once. Copy them now and
            hand them over privately. Each person is asked to set their own
            password at first sign-in.
          </p>
          <div className="scroll">
            <table className="creds">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Username</th>
                  <th>Temporary password</th>
                </tr>
              </thead>
              <tbody>
                {creds.map((c) => (
                  <tr key={c.username}>
                    <td>{c.name}</td>
                    <td>{c.username}</td>
                    <td>{c.password}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div className="two">
        <form className="card" onSubmit={addOne} autoComplete="off">
          <h2>Add one person</h2>
          <label className="f">
            Full name
            <input
              id="a-name"
              required
              maxLength={120}
              value={one.name}
              onChange={(e) => setOne({ ...one, name: e.target.value })}
            />
          </label>
          <label className="f">
            Username
            <input
              id="a-username"
              required
              pattern="[a-z0-9._]{3,40}"
              placeholder="e.g. chandni.s"
              value={one.username}
              onChange={(e) =>
                setOne({ ...one, username: e.target.value.toLowerCase() })
              }
            />
          </label>
          <label className="f">
            Access
            <select
              id="a-role"
              value={one.role}
              onChange={(e) => setOne({ ...one, role: e.target.value })}
            >
              <option value="staff">Staff (own timesheet only)</option>
              <option value="admin">Administrator (sees all reports)</option>
            </select>
          </label>
          <div>
            <button className="primary">Add and create password</button>
          </div>
        </form>
        <form className="card" onSubmit={addBulk}>
          <h2>Add many at once</h2>
          <p className="note">One person per line, as: Full name, username</p>
          <textarea
            id="a-bulk"
            value={bulk}
            onChange={(e) => setBulk(e.target.value)}
            placeholder={"Chandni Shah, chandni.s\nRohit Verma, rohit.v"}
          />
          <div>
            <button>Add all as staff</button>
          </div>
        </form>
      </div>
      <div className="card">
        <div className="row between">
          <h2>{rows.length} people</h2>
          <button className="primary" onClick={save}>
            Save changes
          </button>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Username</th>
                <th>Access</th>
                <th className="num">Monthly cost (₹)</th>
                <th>Active</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const self = r.id === me.user.id;
                return (
                  <tr key={r.id}>
                    <td>
                      <input
                        id={"n" + r.id}
                        aria-label="Name"
                        value={r.name}
                        onChange={(e) => edit(r.id, "name", e.target.value)}
                      />
                    </td>
                    <td>{r.username}</td>
                    <td>
                      <select
                        id={"r" + r.id}
                        aria-label="Access"
                        disabled={self}
                        value={r.role}
                        onChange={(e) => edit(r.id, "role", e.target.value)}
                      >
                        <option value="staff">Staff</option>
                        <option value="admin">Administrator</option>
                      </select>
                    </td>
                    <td className="num">
                      <input
                        id={"c" + r.id}
                        type="number"
                        min="0"
                        aria-label="Monthly cost"
                        value={numVal(r.monthlyCost)}
                        onChange={(e) =>
                          edit(r.id, "monthlyCost", Number(e.target.value) || 0)
                        }
                      />
                    </td>
                    <td>
                      <input
                        id={"x" + r.id}
                        type="checkbox"
                        aria-label="Active"
                        disabled={self}
                        checked={r.active}
                        onChange={(e) => edit(r.id, "active", e.target.checked)}
                      />
                    </td>
                    <td>
                      {/* OLD (your code):
                      {self ? (
                        <a className="note" href="#/password">
                          Change on Password tab
                        </a>
                      ) : (
                        <button className="ghost" onClick={() => reset(r.id)}>
                          Reset password
                        </button>
                      )}
                      */}
                      {/* NEW (latest code): plain text instead of the link to #/password */}
                      {self ? (
                        <span className="note">Use the Password tab</span>
                      ) : (
                        <button className="ghost" onClick={() => reset(r.id)}>
                          Reset password
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="note">
          Untick Active when someone leaves. They can no longer sign in, and
          their past hours stay in the reports. Monthly cost is visible only to
          administrators.
        </p>
      </div>
    </>
  );
}

export function Clients() {
  const { rows, load, edit, msg, setMsg } = useList("/clients");
  const [bulk, setBulk] = useState("");
  const add = async (e) => {
    e.preventDefault();
    setMsg(null);
    try {
      const d = await api("/clients", "POST", { names: bulk.split(/\r?\n/) });
      setBulk("");
      await load();
      setMsg(["ok", `${d.added} client${d.added === 1 ? "" : "s"} added.`]);
    } catch (x) {
      setMsg(["err", x.message]);
    }
  };
  const save = async () => {
    setMsg(null);
    try {
      await api("/clients", "PUT", { clients: rows });
      await load();
      setMsg(["ok", "Clients saved."]);
    } catch (e) {
      setMsg(["err", e.message]);
    }
  };
  if (!rows)
    return (
      <>
        <Msg msg={msg} />
        <p className="note">Loading…</p>
      </>
    );
  return (
    <>
      <Msg msg={msg} />
      <form className="card" onSubmit={add}>
        <h2>Add clients</h2>
        <p className="note">
          Paste client names, one per line. Names already on the list are
          skipped.
        </p>
        <textarea
          id="c-bulk"
          value={bulk}
          onChange={(e) => setBulk(e.target.value)}
          placeholder="One client name per line"
        />
        <div>
          <button className="primary">Add to list</button>
        </div>
      </form>
      <div className="card">
        <div className="row between">
          <h2>{rows.length} clients</h2>
          {rows.length > 0 && (
            <button className="primary" onClick={save}>
              Save changes
            </button>
          )}
        </div>
        {rows.length === 0 ? (
          <p className="note">
            No clients yet. Staff cannot log client work until you add some.
          </p>
        ) : (
          <>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Client</th>
                    <th className="num">Monthly fee (₹)</th>
                    <th className="num">Budget hours per month</th>
                    <th>Shown to staff</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <input
                          id={"n" + r.id}
                          aria-label="Client name"
                          style={{ minWidth: 240 }}
                          value={r.name}
                          onChange={(e) => edit(r.id, "name", e.target.value)}
                        />
                      </td>
                      <td className="num">
                        <input
                          id={"f" + r.id}
                          type="number"
                          min="0"
                          aria-label="Monthly fee"
                          value={numVal(r.monthlyFee)}
                          onChange={(e) =>
                            edit(
                              r.id,
                              "monthlyFee",
                              Number(e.target.value) || 0,
                            )
                          }
                        />
                      </td>
                      <td className="num">
                        <input
                          id={"b" + r.id}
                          type="number"
                          min="0"
                          step="0.5"
                          aria-label="Budget hours"
                          value={numVal(r.budgetHours)}
                          onChange={(e) =>
                            edit(
                              r.id,
                              "budgetHours",
                              Number(e.target.value) || 0,
                            )
                          }
                        />
                      </td>
                      <td>
                        <input
                          id={"x" + r.id}
                          type="checkbox"
                          aria-label="Shown to staff"
                          checked={r.active}
                          onChange={(e) =>
                            edit(r.id, "active", e.target.checked)
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="note">
              Fee and budget hours are optional and visible only to
              administrators. Untick "Shown to staff" for clients you no longer
              serve; their past hours stay in the reports.
            </p>
          </>
        )}
      </div>
    </>
  );
}

export function Settings() {
  const [s, setS] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    api("/settings")
      .then(setS)
      .catch((e) => setMsg(["err", e.message]));
  }, []);
  const save = async (e) => {
    e.preventDefault();
    setMsg(null);
    try {
      setS(await api("/settings", "PUT", s));
      setMsg(["ok", "Settings saved."]);
    } catch (x) {
      setMsg(["err", x.message]);
    }
  };
  if (!s)
    return (
      <>
        <Msg msg={msg} />
        <p className="note">Loading…</p>
      </>
    );
  const inp = (k, label, min, max, step) => (
    <label className="f">
      {label}
      <input
        id={"s-" + k}
        type="number"
        min={min}
        max={max}
        step={step}
        value={s[k]}
        onChange={(e) => setS({ ...s, [k]: e.target.value })}
      />
    </label>
  );
  return (
    <>
      <Msg msg={msg} />
      <form className="card" style={{ maxWidth: 560 }} onSubmit={save}>
        <h2>Settings</h2>
        {inp("hoursPerDay", "Expected working hours per day", 1, 16, 0.5)}
        {inp(
          "hoursPerMonth",
          "Working hours per month (used to turn monthly cost into hourly cost)",
          50,
          400,
          1,
        )}
        {inp(
          "lockDays",
          "Staff can add or change entries for today and this many previous days",
          0,
          60,
          1,
        )}
        {/* NEW (latest code): new setting, matches redAfterDays in the backend */}
        {inp(
          "redAfterDays",
          "Allocated work shows orange once overdue, and red when it is more than this many days late",
          1,
          60,
          1,
        )}
        <div>
          <button className="primary">Save settings</button>
        </div>
      </form>
    </>
  );
}
