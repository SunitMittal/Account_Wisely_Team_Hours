const { User, Client, Entry } = require("./models");
const { TYPES, CATS } = require("./constants");
const { has, today, validDate, addDays, daysBetween, getSettings } = require("./util");

function range(q) {
  const t = today();
  const first = (s) => s.slice(0, 8) + "01";
  if (q.p === "last") {
    const end = addDays(first(t), -1);
    return { p: "last", from: first(end), to: end };
  }
  if (q.p === "week")
    return { p: "week", from: addDays(t, -6), to: t };

  if (q.p === "30")
     return { p: "30", from: addDays(t, -29), to: t };
  if (q.p === "custom" && validDate(q.from) && validDate(q.to) && q.from <= q.to)
    return { p: "custom", from: q.from, to: q.to };

  return { p: "month", from: first(t), to: t };
}

async function buildReport(from, to) {
  const s = await getSettings();
  const [users, clients, entries] = await Promise.all([
    User.find().select("name username role active monthlyCost").lean(),
    Client.find().select("name monthlyFee budgetHours").lean(),
    Entry.find({ date: { $gte: from, $lte: to } }).select("user date type client helped hours").lean(),
  ]);

  const U = Object.fromEntries(users.map((u) => [String(u._id), u]));
  const C = Object.fromEntries(clients.map((c) => [String(c._id), c]));
  const end = to > today() ? today() : to;
  const span = Math.max(1, daysBetween(from, end) + 1);
  const factor = span / 30.44;

  const st = {}, cl = {}, help = {}, recv = {}, onEnd = {};
  const cats = Object.fromEntries(Object.keys(CATS).map((k) => [k, 0]));
  let total = 0;

  for (const e of entries) {
    const h = Number(e.hours) || 0;
    if (h <= 0)
      continue;

    const uid = String(e.user), cat = (has(TYPES, e.type) ? TYPES[e.type] : TYPES.adm)[1];
    const a = st[uid] || (st[uid] = { h: 0, cat: {}, days: new Set(), cl: {} });
    a.h += h;
    a.cat[cat] = (a.cat[cat] || 0) + h;
    a.days.add(e.date);
    total += h;
    cats[cat] += h;

    if (e.date === end)
      onEnd[uid] = true;

    if (e.client) {
      const c = String(e.client);
      a.cl[c] = (a.cl[c] || 0) + h;
      const x = cl[c] || (cl[c] = { h: 0, type: {}, staff: {}, cat: {} });
      x.h += h;
      x.type[e.type] = (x.type[e.type] || 0) + h;
      x.staff[uid] = (x.staff[uid] || 0) + h;
      x.cat[cat] = (x.cat[cat] || 0) + h;
    }

    if (e.type === "hlp" && e.helped) {
      const p = String(e.helped),
        k = uid + ">" + p;
      help[k] = (help[k] || 0) + h;
      recv[p] = (recv[p] || 0) + h;
    }
  }

  const uname = (id) => (U[id] ? U[id].name : "Removed user");
  const fee = (c) => C[c] && C[c].monthlyFee > 0 ? C[c].monthlyFee * factor : null;
  const rate = (u) => U[u] && U[u].monthlyCost > 0 ? U[u].monthlyCost / s.hoursPerMonth : null;

  const staff = Object.entries(st).map(([uid, a]) => {
      const g = (k) => a.cat[k] || 0, d = a.days.size,
        prod = g("delivery") + g("review");
      let share = 0, anyFee = false;
      for (const [c, hh] of Object.entries(a.cl)) {
        const f = fee(c);
        if (f !== null && cl[c].h > 0) {
          share += (f * hh) / cl[c].h;
          anyFee = true;
        }
      }

      const rec = recv[uid] || 0, flags = [];
      if (g("helping") / a.h >= 0.3)
        flags.push(["warn", "Mostly helping"]);

      if (prod / a.h < 0.5)
        flags.push(["warn", "Low client delivery"]);

      if (g("idle") / a.h >= 0.15)
        flags.push(["bad", "Idle time"]);

      if (rec / a.h >= 0.2)
        flags.push(["mute", "Leans on help"]);

      if (d && a.h / d < 0.75 * s.hoursPerDay)
        flags.push(["mute", "Under-logged"]);

      if (!flags.length)
        flags.push(["good", "On track"]);

      const mc = U[uid] ? U[uid].monthlyCost : 0;
      return {
        name: uname(uid),
        days: d,
        h: a.h,
        avg: a.h / Math.max(1, d),
        prod,
        coord: g("coord"),
        helping: g("helping"),
        recv: rec,
        waiting: g("waiting"),
        rework: g("rework"),
        idle: g("idle"),
        clients: Object.keys(a.cl).length,
        cost: mc > 0 ? mc * factor : null,
        share: anyFee ? share : null,
        flags,
      };
    }).sort((a, b) => b.h - a.h);

  const clientRows = Object.entries(cl).map(([c, x]) => {
      let cost = 0, known = 0;
      const n = Object.keys(x.staff).length;
      for (const [uid, hh] of Object.entries(x.staff)) {
        const r = rate(uid);
        if (r !== null) {
          cost += r * hh;
          known++;
        }
      }

      const top = Object.keys(x.type).sort((a, b) => x.type[b] - x.type[a])[0];
      const b = C[c] && C[c].budgetHours > 0 ? C[c].budgetHours * factor : null, f = fee(c);
      return {
        name: C[c] ? C[c].name : "Removed client",
        h: x.h,
        people: n,
        top: has(TYPES, top) ? TYPES[top][0] : "",
        drag: (x.cat.coord || 0) + (x.cat.waiting || 0) + (x.cat.rework || 0),
        budget: b,
        fee: f,
        cost: known ? cost : null,
        partial: known > 0 && known < n,
        margin: f !== null && known ? f - cost : null,
      };
    }).sort((a, b) => b.h - a.h);

  const helps = Object.entries(help).map(([k, h]) => {
      const [a, b] = k.split(">");
      return [uname(a), uname(b), h];
    }).sort((a, b) => b[2] - a[2]).slice(0, 12);

  const missing = users.filter((u) => u.active && u.role === "staff" && !onEnd[String(u._id)]).map((u) => u.name).sort();

  return {
    from,
    to,
    end,
    span,
    hoursPerMonth: s.hoursPerMonth,
    total,
    cats,
    people: Object.keys(st).length,
    staff,
    clients: clientRows,
    help: helps,
    missing,
    prod: cats.delivery + cats.review,
    leak: cats.helping + cats.rework + cats.waiting + cats.idle,
  };
}

module.exports = { range, buildReport };
