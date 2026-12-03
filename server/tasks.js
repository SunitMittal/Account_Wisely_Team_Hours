const express = require("express");
const mongoose = require("mongoose");
const { User, Client, Task } = require("./models");
const { TASK_STATUS } = require("./constants");
const { has, str, today, validDate, daysBetween, getSettings, wrap, fail } = require("./util");
const { requireUser, requireAdmin } = require("./auth");

const r = express.Router();
const isId = (v) => typeof v === "string" && mongoose.isValidObjectId(v);
const HISTORY_KEEP = 50;

// How late a piece of work is, and which colour it should carry.
function delay(t, redAfterDays, now) {
  if (t.status === "completed") {
    const late = t.completedOn ? daysBetween(t.dueDate, t.completedOn) : 0;
    return late > 0
      ? {
          level: "done-late",
          days: late,
          text: `Completed ${late} day${late === 1 ? "" : "s"} late`,
        }
      : { level: "done", days: 0, text: "Completed on time" };
  }
  const d = daysBetween(t.dueDate, now);
  if (d > redAfterDays)
    return { level: "red", days: d, text: `Overdue by ${d} days` };
  if (d > 0)
    return {
      level: "orange",
      days: d,
      text: `Overdue by ${d} day${d === 1 ? "" : "s"}`,
    };
  if (d === 0) return { level: "today", days: 0, text: "Due today" };
  return {
    level: "ok",
    days: d,
    text: `Due in ${-d} day${d === -1 ? "" : "s"}`,
  };
}

function view(t, s, now) {
  return {
    id: String(t._id),
    title: t.title,
    details: t.details,
    client: t.client ? { id: String(t.client._id), name: t.client.name } : null,
    assignedTo: t.assignedTo
      ? { id: String(t.assignedTo._id), name: t.assignedTo.name }
      : { id: "", name: "Removed user" },
    assignedBy: t.assignedBy ? t.assignedBy.name : "",
    dueDate: t.dueDate,
    status: t.status,
    remark: t.remark,
    remarkAt: t.remarkAt,
    completedOn: t.completedOn,
    assignedOn: t.createdAt,
    updatedAt: t.updatedAt,
    delay: delay(t, s.redAfterDays, now),
  };
}
const populate = (q) =>
  q
    .populate("client", "name")
    .populate("assignedTo", "name")
    .populate("assignedBy", "name");

// Open work first, most overdue at the top; then completed work, latest first.
function sortTasks(list) {
  return list.sort((a, b) => {
    const ac = a.status === "completed",
      bc = b.status === "completed";
    if (ac !== bc) return ac ? 1 : -1;
    if (!ac)
      return (
        a.dueDate.localeCompare(b.dueDate) ||
        String(a.assignedOn).localeCompare(String(b.assignedOn))
      );
    return String(b.completedOn || "").localeCompare(
      String(a.completedOn || ""),
    );
  });
}

function counts(list) {
  const c = { open: 0, overdue: 0, red: 0, today: 0 };
  for (const t of list) {
    if (t.status === "completed") continue;
    c.open++;
    if (t.delay.level === "red") {
      c.red++;
      c.overdue++;
    } else if (t.delay.level === "orange") c.overdue++;
    else if (t.delay.level === "today") c.today++;
  }
  return c;
}

async function applyUpdate(task, user, body) {
  const status =
    body.status === undefined || body.status === null || body.status === ""
      ? task.status
      : body.status;
  if (!has(TASK_STATUS, status)) fail(400, "Choose a status from the list.");
  const remark =
    body.remark === undefined ? task.remark : str(body.remark, 500);
  if (status === task.status && remark === task.remark) return false;
  if (status === "completed" && task.status !== "completed")
    task.completedOn = today();
  if (status !== "completed") task.completedOn = null;
  if (remark !== task.remark) task.remarkAt = new Date();
  task.status = status;
  task.remark = remark;
  task.history.push({ at: new Date(), by: user._id, status, remark });
  if (task.history.length > HISTORY_KEEP)
    task.history = task.history.slice(-HISTORY_KEEP);
  await task.save();
  return true;
}

/* ---------- everyone: my allocated work ---------- */
r.get(
  "/tasks/mine",
  requireUser(),
  wrap(async (req, res) => {
    const s = await getSettings(),
      now = today();
    const recentDone = new Date(Date.now() - 60 * 86400000);
    const list = await populate(
      Task.find({
        assignedTo: req.user._id,
        $or: [
          { status: { $ne: "completed" } },
          { updatedAt: { $gte: recentDone } },
        ],
      }),
    ).lean();
    const tasks = sortTasks(list.map((t) => view(t, s, now)));
    res.json({
      today: now,
      redAfterDays: s.redAfterDays,
      statuses: TASK_STATUS,
      counts: counts(tasks),
      tasks,
    });
  }),
);
r.put(
  "/tasks/:id/progress",
  requireUser(),
  wrap(async (req, res) => {
    if (!isId(req.params.id)) fail(404, "Work item not found.");
    const task = await Task.findOne({
      _id: req.params.id,
      assignedTo: req.user._id,
    });
    if (!task) fail(404, "Work item not found.");
    await applyUpdate(task, req.user, req.body);
    res.json({ ok: true });
  }),
);

/* ---------- administrators ---------- */
r.get(
  "/tasks",
  requireAdmin,
  wrap(async (req, res) => {
    const s = await getSettings(),
      now = today();
    const all = await populate(Task.find()).lean();
    const tasks = sortTasks(all.map((t) => view(t, s, now)));
    const per = {};
    for (const t of tasks) {
      const k = t.assignedTo.id || t.assignedTo.name;
      const p =
        per[k] ||
        (per[k] = {
          id: t.assignedTo.id,
          name: t.assignedTo.name,
          open: 0,
          overdue: 0,
          red: 0,
          doneRecent: 0,
        });
      if (t.status === "completed") {
        if (t.completedOn && daysBetween(t.completedOn, now) <= 30)
          p.doneRecent++;
        continue;
      }
      p.open++;
      if (t.delay.level === "red") {
        p.red++;
        p.overdue++;
      } else if (t.delay.level === "orange") p.overdue++;
    }
    const doneRecent = tasks.filter(
      (t) =>
        t.status === "completed" &&
        t.completedOn &&
        daysBetween(t.completedOn, now) <= 30,
    ).length;
    const [staff, clients] = await Promise.all([
      User.find({ active: true }).select("name role").sort({ name: 1 }).lean(),
      Client.find({ active: true }).select("name").sort({ name: 1 }).lean(),
    ]);
    res.json({
      today: now,
      redAfterDays: s.redAfterDays,
      statuses: TASK_STATUS,
      counts: { ...counts(tasks), doneRecent },
      perStaff: Object.values(per).sort(
        (a, b) => b.red - a.red || b.overdue - a.overdue || b.open - a.open,
      ),
      tasks,
      staff: staff.map((u) => ({
        id: String(u._id),
        name: u.name,
        role: u.role,
      })),
      clients: clients.map((c) => ({ id: String(c._id), name: c.name })),
    });
  }),
);

async function readFields(body, { requireAssignees }) {
  const title = str(body.title, 200);
  if (!title) fail(400, "Describe the work to be done.");
  const dueDate = typeof body.dueDate === "string" ? body.dueDate : "";
  if (!validDate(dueDate)) fail(400, "Choose a due date.");
  let client = null;
  if (body.client) {
    if (!isId(body.client) || !(await Client.exists({ _id: body.client })))
      fail(400, "Choose a client from the list.");
    client = body.client;
  }
  let assignees = [];
  if (requireAssignees) {
    const ids = [
      ...new Set(
        (Array.isArray(body.assignees) ? body.assignees : []).filter(isId),
      ),
    ].slice(0, 200);
    if (!ids.length) fail(400, "Choose at least one staff member.");
    const found = await User.find({ _id: { $in: ids }, active: true })
      .select("_id")
      .lean();
    if (found.length !== ids.length)
      fail(400, "One of the chosen staff members is no longer active.");
    assignees = ids;
  }
  return {
    title,
    details: str(body.details, 1000),
    dueDate,
    client,
    assignees,
  };
}

r.post(
  "/tasks",
  requireAdmin,
  wrap(async (req, res) => {
    const f = await readFields(req.body, { requireAssignees: true });
    const docs = f.assignees.map((uid) => ({
      title: f.title,
      details: f.details,
      dueDate: f.dueDate,
      client: f.client,
      assignedTo: uid,
      assignedBy: req.user._id,
      history: [
        {
          at: new Date(),
          by: req.user._id,
          status: "not_started",
          note: "Allocated",
        },
      ],
    }));
    await Task.insertMany(docs);
    res.status(201).json({ created: docs.length });
  }),
);

r.put(
  "/tasks/:id",
  requireAdmin,
  wrap(async (req, res) => {
    if (!isId(req.params.id)) fail(404, "Work item not found.");
    const task = await Task.findById(req.params.id);
    if (!task) fail(404, "Work item not found.");
    const f = await readFields(req.body, { requireAssignees: false });
    const notes = [];
    if (
      req.body.assignedTo &&
      String(req.body.assignedTo) !== String(task.assignedTo)
    ) {
      if (typeof req.body.assignedTo !== "string")
        fail(400, "Choose an active staff member.");
      if (
        !isId(req.body.assignedTo) ||
        !(await User.exists({ _id: req.body.assignedTo, active: true }))
      )
        fail(400, "Choose an active staff member.");
      task.assignedTo = req.body.assignedTo;
      notes.push("Reassigned");
    }
    if (f.dueDate !== task.dueDate)
      notes.push(`Due date changed from ${task.dueDate} to ${f.dueDate}`);
    task.title = f.title;
    task.details = f.details;
    task.dueDate = f.dueDate;
    task.client = f.client;
    if (notes.length)
      task.history.push({
        at: new Date(),
        by: req.user._id,
        status: task.status,
        note: notes.join("; "),
      });
    if (req.body.status !== undefined && req.body.status !== task.status) {
      if (!has(TASK_STATUS, req.body.status))
        fail(400, "Choose a status from the list.");
      await applyUpdate(task, req.user, { status: req.body.status });
    } else await task.save();
    res.json({ ok: true });
  }),
);

r.delete(
  "/tasks/:id",
  requireAdmin,
  wrap(async (req, res) => {
    if (!isId(req.params.id)) fail(404, "Work item not found.");
    const out = await Task.deleteOne({ _id: req.params.id });
    if (!out.deletedCount) fail(404, "Work item not found.");
    res.json({ ok: true });
  }),
);

// Small figures for the navigation badge.
async function myTaskBadge(user) {
  const s = await getSettings(),
    now = today();
  const open = await Task.find({
    assignedTo: user._id,
    status: { $ne: "completed" },
  })
    .select("dueDate status")
    .lean();
  let overdue = 0;
  for (const t of open) if (daysBetween(t.dueDate, now) > 0) overdue++;
  return { open: open.length, overdue, redAfterDays: s.redAfterDays };
}

async function taskRowsForExport() {
  const s = await getSettings(),
    now = today();
  const all = await populate(Task.find()).lean();
  const rows = [
    [
      "Task",
      "Details",
      "Client",
      "Staff",
      "Allocated by",
      "Allocated on",
      "Due date",
      "Status",
      "Delay",
      "Days late",
      "Completed on",
      "Staff remark",
      "Remark updated",
    ],
  ];
  for (const t of sortTasks(all.map((x) => view(x, s, now)))) {
    rows.push([
      t.title,
      t.details,
      t.client ? t.client.name : "",
      t.assignedTo.name,
      t.assignedBy,
      t.assignedOn ? new Date(t.assignedOn).toISOString().slice(0, 10) : "",
      t.dueDate,
      TASK_STATUS[t.status],
      t.delay.text,
      t.delay.days > 0 ? t.delay.days : 0,
      t.completedOn || "",
      t.remark,
      t.remarkAt
        ? new Date(t.remarkAt).toISOString().slice(0, 16).replace("T", " ")
        : "",
    ]);
  }
  return rows;
}

module.exports = { router: r, myTaskBadge, taskRowsForExport };
