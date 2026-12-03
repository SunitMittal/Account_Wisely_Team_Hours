import React, { useEffect, useState, useCallback } from "react";
import { api } from "./api.js";
import Timesheet from "./Timesheet.jsx";
import Dashboard from "./Dashboard.jsx";
import { Staff, Clients, Settings } from "./Admin.jsx";
// NEW (latest code): new pages
import MyWork from "./Work.jsx";
import Allocate from "./Allocate.jsx";

const page = () => (window.location.hash || "").replace(/^#\/?/, "");

export default function App() {
  const [me, setMe] = useState(undefined); // undefined = loading, null = signed out
  const [route, setRoute] = useState(page());
  const [loadErr, setLoadErr] = useState("");

  const load = useCallback(
    () =>
      api("/me")
        .then((d) => {
          setMe(d);
          setLoadErr("");
        })
        .catch((e) => {
          if (e.status === 401 || e.status === 403) setMe(null);
          else setLoadErr(e.message);
        }),
    [],
  );
  useEffect(() => {
    load();
    const onHash = () => setRoute(page());
    const onOut = () => setMe(null);
    window.addEventListener("hashchange", onHash);
    window.addEventListener("th-signed-out", onOut);
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("th-signed-out", onOut);
    };
  }, [load]);

  const logout = async () => {
    try {
      await api("/logout", "POST");
    } catch (e) {
      /* signed out locally either way */
    }
    window.location.hash = "";
    setMe(null);
  };

  let body,
    links = [];
  if (loadErr)
    body = (
      <div className="banner err">
        {loadErr}{" "}
        <button className="ghost" onClick={load}>
          Try again
        </button>
      </div>
    );
  else if (me === undefined) body = <p className="note">Loading…</p>;
  else if (me === null) body = <Login onDone={load} />;
  else if (me.user.mustChange) body = <Password forced onDone={load} />;
  else {
    const admin = me.user.role === "admin";
    // NEW (latest code): badge showing the number of overdue tasks
    const due =
      me.work && me.work.overdue ? (
        <span className="badge" title="Overdue work">
          {me.work.overdue}
        </span>
      ) : null;
    if (admin) links.push(["dashboard", "Dashboard"]);
    // OLD (your code):
    // links.push(['timesheet', 'My timesheet']);
    // NEW (latest code): adds the "My work" tab
    links.push(["timesheet", "My timesheet"], ["work", <>My work{due}</>]);
    // OLD (your code):
    // if (admin) links.push(['staff', 'Staff'], ['clients', 'Clients'], ['settings', 'Settings']);
    // NEW (latest code): adds the "Work allocation" tab for admins
    if (admin)
      links.push(
        ["allocate", "Work allocation"],
        ["staff", "Staff"],
        ["clients", "Clients"],
        ["settings", "Settings"],
      );
    links.push(["password", "Password"]);
    const cur = links.some((l) => l[0] === route) ? route : links[0][0];
    links = links.map((l) => [...l, l[0] === cur]);
    // OLD (your code):
    // body = cur === 'dashboard' ? <Dashboard me={me} />
    //   : cur === 'staff' ? <Staff me={me} />
    //   : cur === 'clients' ? <Clients />
    //   : cur === 'settings' ? <Settings />
    //   : cur === 'password' ? <Password onDone={() => { window.location.hash = '#/timesheet'; load(); }} />
    //   : <Timesheet me={me} />;
    // NEW (latest code): adds the 'work' and 'allocate' pages
    body =
      cur === "dashboard" ? (
        <Dashboard me={me} />
      ) : cur === "staff" ? (
        <Staff me={me} />
      ) : cur === "clients" ? (
        <Clients />
      ) : cur === "settings" ? (
        <Settings />
      ) : cur === "work" ? (
        <MyWork onChanged={load} />
      ) : cur === "allocate" ? (
        <Allocate />
      ) : cur === "password" ? (
        <Password
          onDone={() => {
            window.location.hash = "#/timesheet";
            load();
          }}
        />
      ) : (
        <Timesheet me={me} />
      );
  }

  return (
    <div className="wrap">
      <header className="top">
        <div className="brand">
          <span className="dot" />
          <h1>Account Wisely Team Hours</h1>
          {me && <small>{me.user.name}</small>}
        </div>
        {links.length > 0 && (
          <nav className="tabs" aria-label="Sections">
            {links.map(([k, label, on]) => (
              <a key={k} href={"#/" + k} className={on ? "on" : ""}>
                {label}
              </a>
            ))}
            <button className="linkbtn" onClick={logout}>
              Log out
            </button>
          </nav>
        )}
        {me && me.user.mustChange && (
          <button className="ghost" onClick={logout}>
            Log out
          </button>
        )}
      </header>
      {body}
    </div>
  );
}

function Login({ onDone }) {
  const [f, setF] = useState({ username: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api("/login", "POST", f);
      await onDone();
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="card narrow" onSubmit={submit}>
      <h2>Sign in</h2>
      {err && (
        <div className="banner err" role="alert">
          {err}
        </div>
      )}
      <label className="f">
        Username
        <input
          id="username"
          autoComplete="username"
          autoFocus
          required
          value={f.username}
          onChange={(e) => setF({ ...f, username: e.target.value })}
        />
      </label>
      <label className="f">
        Password
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          value={f.password}
          onChange={(e) => setF({ ...f, password: e.target.value })}
        />
      </label>
      <button className="primary" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
      <p className="note">
        Forgot your password? Ask the administrator to reset it.
      </p>
    </form>
  );
}

function Password({ forced, onDone }) {
  const [f, setF] = useState({ old: "", new: "", again: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    if (f.new !== f.again) {
      setErr("The two new passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await api("/password", "POST", { old: f.old, new: f.new });
      await onDone();
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  };
  const inp = (k, label, ac) => (
    <label className="f">
      {label}
      <input
        id={"pw-" + k}
        type="password"
        autoComplete={ac}
        required
        minLength={k === "old" ? 1 : 8}
        value={f[k]}
        onChange={(e) => setF({ ...f, [k]: e.target.value })}
      />
    </label>
  );
  return (
    <form className="card narrow" onSubmit={submit}>
      <h2>
        {forced ? "Set your own password to continue" : "Change password"}
      </h2>
      {err && (
        <div className="banner err" role="alert">
          {err}
        </div>
      )}
      {inp(
        "old",
        forced ? "Temporary password you were given" : "Current password",
        "current-password",
      )}
      {inp("new", "New password (8 characters or more)", "new-password")}
      {inp("again", "New password again", "new-password")}
      <button className="primary" disabled={busy}>
        Save password
      </button>
    </form>
  );
}
