const express = require("express");
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");
const mongoose = require("mongoose");
const { User, Client, Entry, Setting } = require("./models");
const { TYPES, CATS, DEFAULTS } = require("./constants");
const {
  has,
  str,
  isObj,
  today,
  validDate,
  addDays,
  getSettings,
  tempPassword,
  validUsername,
  wrap,
  fail,
} = require("./util");
const {
  signIn,
  signOut,
  requireUser,
  requireAdmin,
  publicUser,
} = require("./auth");
const { range, buildReport } = require("./report");
const tasks = require("./tasks");

const r = express.Router();
const isId = (v) => typeof v === "string" && mongoose.isValidObjectId(v);

// OLD (your code) - commented out: `str` is already imported from ./util above, so declaring it
// again here is a duplicate declaration. The latest code does not redefine it.
// const str = (v, max) =>
//   String(v == null ? "" : v)
//     .trim()
//     .slice(0, max);

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/* ---------- sign in ---------- */
// Counts only FAILED sign-ins per internet address. The whole office shares one address,
// so successful sign-ins must never use up the allowance.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  // OLD (your code):
  // limit: 30,
  // NEW (latest code):
  limit: 100,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  // OLD (your code):
  // message: {
  //   error: "Too many sign-in attempts. Wait 15 minutes and try again.",
  // },
  // NEW (latest code):
  message: {
    error:
      "Too many failed sign-in attempts from this network. Wait 15 minutes and try again.",
  },
});

const failures = new Map(); // username -> [timestamps]; resets when the service restarts

setInterval(
  () => {
    const cut = Date.now() - 15 * 60 * 1000;
    for (const [k, v] of failures)
      if (!v.some((t) => t > cut)) failures.delete(k);
  },
  10 * 60 * 1000,
).unref();

r.post(
  "/login",
  loginLimiter,
  wrap(async (req, res) => {
    const username = str(req.body.username, 60).toLowerCase(),
      // password = String(req.body.password || "");
      password = typeof req.body.password === "string" ? req.body.password : "";

    const now = Date.now(),
      recent = (failures.get(username) || []).filter(
        (t) => now - t < 15 * 60 * 1000,
      );

    if (recent.length >= 8)
      fail(
        429,
        "Too many failed attempts. Wait 15 minutes, or ask the administrator to reset your password.",
      );

    const user = await User.findOne({ username });

    //   const hash = user
    //     ? user.passwordHash
    //     : "$2a$10$CwTycUXWue0Thq9StjUM0uJ8rGJ7b0QfXkz0cT0N6gE5oQH1m8U6a";
    //   // Exact match first; then forgive spaces picked up when copying a password (common with temporary passwords).
    //   let ok = await bcrypt.compare(password, hash);
    //   if (!ok && password.trim() !== password)
    //     ok = await bcrypt.compare(password.trim(), hash);
    //   if (!user || !user.active || !ok) {
    //     recent.push(now);
    //     failures.set(username, recent);
    //     fail(401, "Username or password is not correct.");
    //   }
    //   failures.delete(username);
    //   signIn(res, user);
    //   res.json({ user: publicUser(user) });
    // }),

    const ok = await bcrypt.compare(
      password,
      user
        ? user.passwordHash
        : "$2a$10$CwTycUXWue0Thq9StjUM0uJ8rGJ7b0QfXkz0cT0N6gE5oQH1m8U6a",
    );

    if (!user || !user.active || !ok) {
      recent.push(now);
      failures.set(username, recent);
      fail(401, "Username or password is not correct.");
    }
    failures.delete(username);
    signIn(res, user);
    res.json({ user: publicUser(user) });
  }),
);

r.post("/logout", (req, res) => {
  signOut(res);
  res.json({ ok: true });
});

r.get(
  "/me",
  requireUser({ allowMustChange: true }),
  wrap(async (req, res) => {
    const s = await getSettings();
    const work = req.user.mustChange
      ? { open: 0, overdue: 0 }
      : await tasks.myTaskBadge(req.user);

    res.json({
      user: publicUser(req.user),
      types: TYPES,
      cats: CATS,
      today: today(),
      hoursPerDay: s.hoursPerDay,
      lockDays: s.lockDays,
      work,
    });
  }),
);

// r.post("/password", requireUser({ allowMustChange: true }),
//   wrap(async (req, res) => {
//     const oldPw = String(req.body.old || ""),
//       newPw = String(req.body.new || "");
//     const oldOk =
//       (await bcrypt.compare(oldPw, req.user.passwordHash)) ||
//       (oldPw.trim() !== oldPw &&
//         (await bcrypt.compare(oldPw.trim(), req.user.passwordHash)));
//     if (!oldOk) fail(400, "Your current password is not correct.");
//     if (newPw.trim() !== newPw)
//       fail(400, "The new password cannot start or end with a space.");
//     if (newPw.length < 8)
//       fail(400, "The new password must be at least 8 characters.");
//     if (newPw.length > 200) fail(400, "That password is too long.");
//     if (newPw === oldPw)
//       fail(400, "Choose a password different from the current one.");
//     req.user.passwordHash = await bcrypt.hash(newPw, 10);
//     req.user.mustChange = false;
//     req.user.tokenVersion += 1;
//     await req.user.save();
//     signIn(res, req.user);
//     res.json({ user: publicUser(req.user) });
//   }),
// );

r.post(
  "/password",
  requireUser({ allowMustChange: true }),
  wrap(async (req, res) => {
    const oldPw = typeof req.body.old === "string" ? req.body.old : "",
      newPw = typeof req.body.new === "string" ? req.body.new : "";

    if (!(await bcrypt.compare(oldPw, req.user.passwordHash)))
      fail(400, "Your current password is not correct.");

    if (newPw.length < 8)
      fail(400, "The new password must be at least 8 characters.");

    if (newPw.length > 200) fail(400, "That password is too long.");

    if (newPw === oldPw)
      fail(400, "Choose a password different from the current one.");

    req.user.passwordHash = await bcrypt.hash(newPw, 10);
    req.user.mustChange = false;
    req.user.tokenVersion += 1;
    await req.user.save();
    signIn(res, req.user);
    res.json({ user: publicUser(req.user) });
  }),
);

/* ---------- timesheet ---------- */
async function dayContext(req) {
  const s = await getSettings(),
    t = today();
  // OLD (your code):
  // let date = req.query.date || req.body.date || t;
  // NEW (latest code): safe when req.query or req.body is undefined
  let date = (req.query && req.query.date) || (req.body && req.body.date) || t;
  if (!validDate(date) || date > t) date = t;
  return { s, t, date, editable: date >= addDays(t, -s.lockDays) };
}
r.get(
  "/timesheet",
  requireUser(),
  wrap(async (req, res) => {
    const { s, t, date, editable } = await dayContext(req);
    const [lines, weekEntries, clients, people] = await Promise.all([
      Entry.find({ user: req.user._id, date })
        .sort({ createdAt: 1 })
        .populate("client", "name")
        .populate("helped", "name")
        .lean(),
      Entry.find({
        user: req.user._id,
        date: { $gte: addDays(t, -6), $lte: t },
      })
        .select("date hours")
        .lean(),
      Client.find({ active: true }).select("name").sort({ name: 1 }).lean(),
      User.find({ active: true, _id: { $ne: req.user._id } })
        .select("name")
        .sort({ name: 1 })
        .lean(),
    ]);
    const week = {};
    for (let i = 6; i >= 0; i--) week[addDays(t, -i)] = 0;
    for (const e of weekEntries) week[e.date] = (week[e.date] || 0) + e.hours;
    res.json({
      date,
      today: t,
      editable,
      lockDays: s.lockDays,
      hoursPerDay: s.hoursPerDay,
      week,
      lines: lines.map((l) => ({
        id: String(l._id),
        type: l.type,
        client: l.client ? l.client.name : "",
        helped: l.helped ? l.helped.name : "",
        hours: l.hours,
        note: l.note,
      })),
      clients: clients.map((c) => ({ id: String(c._id), name: c.name })),
      people: people.map((p) => ({ id: String(p._id), name: p.name })),
    });
  }),
);
r.post(
  "/timesheet",
  requireUser(),
  wrap(async (req, res) => {
    const { s, date, editable } = await dayContext(req);
    if (!editable)
      fail(
        400,
        `This day is locked. Entries can be changed only for today and the previous ${s.lockDays} days.`,
      );
    // OLD (your code):
    // const type = String(req.body.type || ""),
    //   T = TYPES[type];
    // if (!T) fail(400, "Choose a work type.");
    // NEW (latest code): uses has() so inherited keys like "constructor" are not accepted as a type
    const type = typeof req.body.type === "string" ? req.body.type : "";
    if (!has(TYPES, type)) fail(400, "Choose a work type.");
    const T = TYPES[type];
    let hours = Number(req.body.hours);
    if (!(hours > 0) || hours > 16)
      fail(400, "Enter hours between 0.25 and 16.");
    hours = Math.round(hours * 4) / 4;
    if (hours < 0.25) fail(400, "Enter hours between 0.25 and 16.");
    let client = null,
      helped = null;
    if (T[2] && req.body.client) {
      if (
        !isId(req.body.client) ||
        !(await Client.exists({ _id: req.body.client, active: true }))
      )
        fail(400, "Choose a client from the list.");
      client = req.body.client;
    }
    if (T[2] === 1 && !client)
      fail(400, "Choose the client this work was for.");
    if (type === "hlp") {
      if (req.body.person) {
        if (
          !isId(req.body.person) ||
          String(req.body.person) === String(req.user._id) ||
          !(await User.exists({ _id: req.body.person, active: true }))
        )
          fail(400, "Choose the colleague you helped.");
        helped = req.body.person;
      } else if (
        await User.exists({ active: true, _id: { $ne: req.user._id } })
      )
        fail(400, "Choose the colleague you helped.");
    }
    const sameDay = await Entry.find({ user: req.user._id, date })
      .select("hours")
      .lean();
    if (sameDay.reduce((a, e) => a + e.hours, 0) + hours > 24)
      fail(400, "That takes the day past 24 hours. Check the hours.");
    await Entry.create({
      user: req.user._id,
      date,
      type,
      client,
      helped,
      hours,
      note: str(req.body.note, 140),
    });
    res.status(201).json({ ok: true });
  }),
);
r.delete(
  "/timesheet/:id",
  requireUser(),
  wrap(async (req, res) => {
    if (!isId(req.params.id)) fail(404, "Entry not found.");
    const e = await Entry.findOne({ _id: req.params.id, user: req.user._id });
    if (!e) fail(404, "Entry not found.");
    const s = await getSettings();
    if (e.date < addDays(today(), -s.lockDays))
      fail(400, "This day is locked.");
    await e.deleteOne();
    res.json({ ok: true });
  }),
);

/* ---------- administrators: staff ---------- */
const adminUser = (u) => ({
  id: String(u._id),
  name: u.name,
  username: u.username,
  role: u.role,
  active: u.active,
  monthlyCost: u.monthlyCost,
});
r.get(
  "/users",
  requireAdmin,
  wrap(async (req, res) => {
    res.json(
      (await User.find().sort({ active: -1, name: 1 }).lean()).map(adminUser),
    );
  }),
);
r.post(
  "/users",
  requireAdmin,
  wrap(async (req, res) => {
    const list = Array.isArray(req.body.people)
      ? req.body.people.slice(0, 200)
      : [];
    const created = [],
      errors = [];
    // OLD (your code):
    // for (const p of list) {
    // NEW (latest code): skips entries that are not objects
    for (const p of list.filter(isObj)) {
      const name = str(p.name, 120),
        username = str(p.username, 60).toLowerCase();
      if (!name) {
        errors.push(`Name is missing for "${username}".`);
        continue;
      }
      if (!validUsername(username)) {
        errors.push(
          `Username "${username}" must be 3 to 40 characters: small letters, digits, dot or underscore.`,
        );
        continue;
      }
      if (await User.exists({ username })) {
        errors.push(`Username "${username}" is already taken.`);
        continue;
      }
      const pw = tempPassword();
      await User.create({
        name,
        username,
        role: p.role === "admin" ? "admin" : "staff",
        passwordHash: await bcrypt.hash(pw, 10),
        mustChange: true,
      });
      created.push({ name, username, password: pw });
    }
    res.json({ created, errors });
  }),
);
r.put(
  "/users",
  requireAdmin,
  wrap(async (req, res) => {
    // OLD (your code):
    // const list = Array.isArray(req.body.users)
    //   ? req.body.users.slice(0, 500)
    //   : [];
    // NEW (latest code): skips entries that are not objects
    const list = Array.isArray(req.body.users)
      ? req.body.users.slice(0, 500).filter(isObj)
      : [];
    for (const p of list) {
      if (!isId(p.id)) continue;
      const u = await User.findById(p.id);
      if (!u) continue;
      const name = str(p.name, 120);
      if (name) u.name = name;
      u.monthlyCost = num(p.monthlyCost);
      if (String(u._id) !== String(req.user._id)) {
        // nobody can lock themselves out
        const active = !!p.active,
          role = p.role === "admin" ? "admin" : "staff";
        if (u.active !== active || u.role !== role) u.tokenVersion += 1;
        u.active = active;
        u.role = role;
      }
      await u.save();
    }
    res.json({ ok: true });
  }),
);
r.post(
  "/users/:id/reset",
  requireAdmin,
  wrap(async (req, res) => {
    const u = isId(req.params.id) ? await User.findById(req.params.id) : null;
    if (!u) fail(404, "Person not found.");
    // Resetting your own password silently replaces it while you stay signed in, which locks you out later.
    if (String(u._id) === String(req.user._id))
      fail(400, "To change your own password, use the Password tab.");
    const pw = tempPassword();
    u.passwordHash = await bcrypt.hash(pw, 10);
    u.mustChange = true;
    u.tokenVersion += 1;
    await u.save();
    failures.delete(u.username);
    res.json({ name: u.name, username: u.username, password: pw });
  }),
);

/* ---------- administrators: clients ---------- */
const adminClient = (c) => ({
  id: String(c._id),
  name: c.name,
  active: c.active,
  monthlyFee: c.monthlyFee,
  budgetHours: c.budgetHours,
});
r.get(
  "/clients",
  requireAdmin,
  wrap(async (req, res) => {
    res.json(
      (await Client.find().sort({ active: -1, name: 1 }).lean()).map(
        adminClient,
      ),
    );
  }),
);
r.post(
  "/clients",
  requireAdmin,
  wrap(async (req, res) => {
    const names = Array.isArray(req.body.names)
      ? req.body.names.slice(0, 1000)
      : [];
    const have = new Set(
      (await Client.find().select("name").lean()).map((c) =>
        c.name.toLowerCase(),
      ),
    );
    let added = 0;
    for (const raw of names) {
      // OLD (your code):
      // const name = str(raw, 120);
      // NEW (latest code): ignores values that are not strings
      const name = typeof raw === "string" ? str(raw, 120) : "";
      if (!name || have.has(name.toLowerCase())) continue;
      have.add(name.toLowerCase());
      await Client.create({ name });
      added++;
    }
    res.json({ added });
  }),
);
r.put(
  "/clients",
  requireAdmin,
  wrap(async (req, res) => {
    // OLD (your code):
    // const list = Array.isArray(req.body.clients)
    //   ? req.body.clients.slice(0, 2000)
    //   : [];
    // NEW (latest code): skips entries that are not objects
    const list = Array.isArray(req.body.clients)
      ? req.body.clients.slice(0, 2000).filter(isObj)
      : [];
    for (const p of list) {
      if (!isId(p.id)) continue;
      const set = {
        active: !!p.active,
        monthlyFee: num(p.monthlyFee),
        budgetHours: num(p.budgetHours),
      };
      const name = str(p.name, 120);
      if (name) set.name = name;
      await Client.updateOne({ _id: p.id }, { $set: set });
    }
    res.json({ ok: true });
  }),
);

/* ---------- administrators: settings, report, export ---------- */
r.get(
  "/settings",
  requireAdmin,
  wrap(async (req, res) => res.json(await getSettings())),
);
r.put(
  "/settings",
  requireAdmin,
  wrap(async (req, res) => {
    // OLD (your code):
    // const clamp = (v, lo, hi, d) => {
    //   const n = Number(v);
    //   return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
    // };
    // NEW (latest code): null / undefined / empty string fall back to the default instead of becoming 0
    const clamp = (v, lo, hi, d) => {
      if (v === null || v === undefined || v === "") return d;
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
    };
    const next = {
      hoursPerDay: clamp(req.body.hoursPerDay, 1, 16, DEFAULTS.hoursPerDay),
      hoursPerMonth: clamp(
        req.body.hoursPerMonth,
        50,
        400,
        DEFAULTS.hoursPerMonth,
      ),
      lockDays: Math.round(clamp(req.body.lockDays, 0, 60, DEFAULTS.lockDays)),
      // NEW (latest code): new setting
      redAfterDays: Math.round(
        clamp(req.body.redAfterDays, 1, 60, DEFAULTS.redAfterDays),
      ),
    };
    for (const [key, value] of Object.entries(next))
      await Setting.updateOne({ key }, { $set: { value } }, { upsert: true });
    res.json(next);
  }),
);
r.get(
  "/report",
  requireAdmin,
  wrap(async (req, res) => {
    const g = range(req.query);
    res.json({ preset: g.p, ...(await buildReport(g.from, g.to)) });
  }),
);

const cell = (v) => {
  // quote for CSV and stop spreadsheet formulas hidden in text
  let s = v == null ? "" : String(v);
  if (typeof v === "string" && /^[=+\-@]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const n2 = (v) => (v == null ? "" : Math.round(v * 100) / 100);
r.get(
  "/export",
  requireAdmin,
  wrap(async (req, res) => {
    // OLD (your code):
    // const g = range(req.query),
    //   what = ["staff", "clients"].includes(req.query.what)
    //     ? req.query.what
    //     : "entries";
    // NEW (latest code): "tasks" added as an export option
    const g = range(req.query),
      what = ["staff", "clients", "tasks"].includes(req.query.what)
        ? req.query.what
        : "entries";
    let rows;
    // NEW (latest code): tasks export branch
    if (what === "tasks") {
      rows = await tasks.taskRowsForExport();
      // OLD (your code):
      // if (what === "entries") {
      // NEW (latest code): now part of the if / else-if chain
    } else if (what === "entries") {
      const es = await Entry.find({ date: { $gte: g.from, $lte: g.to } })
        .sort({ date: 1, createdAt: 1 })
        .populate("user", "name username")
        .populate("client", "name")
        .populate("helped", "name")
        .lean();
      rows = [
        [
          "Date",
          "Staff",
          "Username",
          "Work type",
          "Category",
          "Client",
          "Helped",
          "Hours",
          "Note",
        ],
      ];
      for (const e of es) {
        // OLD (your code):
        // const T = TYPES[e.type] || [e.type, "internal"];
        // NEW (latest code): uses has() for a safe lookup
        const T = has(TYPES, e.type) ? TYPES[e.type] : [e.type, "internal"];
        rows.push([
          e.date,
          e.user ? e.user.name : "Removed user",
          e.user ? e.user.username : "",
          T[0],
          CATS[T[1]] || "",
          e.client ? e.client.name : "",
          e.helped ? e.helped.name : "",
          e.hours,
          e.note || "",
        ]);
      }
    } else {
      const R = await buildReport(g.from, g.to);
      if (what === "staff") {
        rows = [
          [
            "Staff",
            "Days logged",
            "Hours",
            "Avg per day",
            "Delivery + review hours",
            "Follow-up",
            "Helping",
            "Help received",
            "Waiting",
            "Rework",
            "No work",
            "Clients",
            "Cost for period",
            "Fee share for period",
            "Read",
          ],
        ];
        for (const x of R.staff)
          rows.push([
            x.name,
            x.days,
            n2(x.h),
            n2(x.avg),
            n2(x.prod),
            n2(x.coord),
            n2(x.helping),
            n2(x.recv),
            n2(x.waiting),
            n2(x.rework),
            n2(x.idle),
            x.clients,
            n2(x.cost),
            n2(x.share),
            x.flags.map((f) => f[1]).join("; "),
          ]);
      } else {
        rows = [
          [
            "Client",
            "Hours",
            "People",
            "Main work",
            "Follow-up + waiting + rework",
            "Budget hours for period",
            "Fee for period",
            "Cost of hours",
            "Margin",
          ],
        ];
        for (const x of R.clients)
          rows.push([
            x.name,
            n2(x.h),
            x.people,
            x.top,
            n2(x.drag),
            n2(x.budget),
            n2(x.fee),
            n2(x.cost),
            n2(x.margin),
          ]);
      }
    }
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    // OLD (your code):
    // res.setHeader(
    //   "Content-Disposition",
    //   `attachment; filename="team-hours-${what}-${g.from}-to-${g.to}.csv"`,
    // );
    // NEW (latest code): separate filename for the tasks export
    const fname =
      what === "tasks"
        ? `team-hours-allocated-work-${today()}.csv`
        : `team-hours-${what}-${g.from}-to-${g.to}.csv`;
    res.setHeader("Content-Disposition", `attachment; filename="${fname}"`);
    res.send("﻿" + rows.map((row) => row.map(cell).join(",")).join("\r\n"));
  }),
);

// NEW (latest code): mounts the task routes
r.use(tasks.router);

module.exports = r;
