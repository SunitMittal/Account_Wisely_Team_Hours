import React, { useEffect, useState, useCallback } from 'react';
import { api, f1, nice, addDays } from './api.js';

const blank = { type: 'bk', client: '', person: '', hours: '', note: '' };

export default function Timesheet({ me }) {
  const [date, setDate] = useState(me.today);
  const [d, setD] = useState(null);
  const [f, setF] = useState(blank);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);

  const load = useCallback((day) => api('/timesheet?date=' + day).then((x) => { setD(x); setErr(''); }).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(date); }, [date, load]);

  const T = me.types[f.type];
  const add = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api('/timesheet', 'POST', { ...f, date }); setF({ ...blank, type: f.type }); await load(date); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const remove = async (id) => { setErr(''); try { await api('/timesheet/' + id, 'DELETE'); await load(date); } catch (x) { setErr(x.message); } };

  if (!d) return <div className="card">{err ? <div className="banner err">{err}</div> : <p className="note">Loading…</p>}</div>;
  const total = d.lines.reduce((a, l) => a + l.hours, 0);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="card">
      <div className="row between">
        <h2>What did you work on?</h2>
        <div className="row">
          <button className="ghost" onClick={() => setDate(addDays(date, -1))}>Previous day</button>
          <label className="f">Date<input id="ts-date" type="date" value={date} max={d.today} onChange={(e) => e.target.value && e.target.value <= d.today && setDate(e.target.value)} /></label>
          {date < d.today && <button className="ghost" onClick={() => setDate(addDays(date, 1))}>Next day</button>}
        </div>
      </div>
      <div className="week">
        {Object.entries(d.week).map(([day, h]) => (
          <button key={day} className={(day === date ? 'on ' : '') + (h < d.hoursPerDay ? 'low' : '')} onClick={() => setDate(day)}><span>{nice(day)}</span><b>{f1(h)} h</b></button>
        ))}
      </div>
      {err && <div className="banner err" role="alert">{err}</div>}
      {d.editable ? (
        <form className="addgrid" onSubmit={add} autoComplete="off">
          <label className="f full">Work type
            <select id="f-type" value={f.type} onChange={set('type')}>{Object.entries(me.types).map(([k, t]) => <option key={k} value={k}>{t[0]}</option>)}</select></label>
          {T[2] > 0 && (
            <label className="f full">{T[2] === 2 ? 'Client (if it was for one)' : 'Client'}
              <select id="f-client" value={f.client} onChange={set('client')}><option value="">Choose a client</option>{d.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          )}
          <label className="f">Hours<input id="f-hours" type="number" min="0.25" max="16" step="0.25" placeholder="1.5" required value={f.hours} onChange={set('hours')} /></label>
          <label className="f full">Note (optional)<input id="f-note" maxLength={140} placeholder="e.g. October purchase entries" value={f.note} onChange={set('note')} /></label>
          <button className="primary" disabled={busy}>Add</button>
          {f.type === 'hlp' && (
            <label className="f wide">Who did you help?
              <select id="f-person" value={f.person} onChange={set('person')}><option value="">Choose a colleague</option>{d.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          )}
        </form>
      ) : (
        <div className="banner info">This day is locked. Entries can be changed only for today and the previous {d.lockDays} days. Ask the administrator if something needs correcting.</div>
      )}
      <div className="scroll">
        {d.lines.length === 0 ? <p className="note">Nothing logged for {nice(date)} yet.</p> : (
          <table><thead><tr><th>Work type</th><th>Client</th><th>Note</th><th className="num">Hours</th><th /></tr></thead>
            <tbody>{d.lines.map((l) => (
              <tr key={l.id}><td>{(me.types[l.type] || [l.type])[0]}</td><td>{l.client || '—'}</td>
                <td className="wrapc">{[l.helped && 'Helped ' + l.helped, l.note].filter(Boolean).join(' · ') || '—'}</td>
                <td className="num">{f1(l.hours)}</td>
                <td>{d.editable && <button className="ghost" onClick={() => remove(l.id)}>Remove</button>}</td></tr>
            ))}</tbody></table>
        )}
      </div>
      <div>
        <p className="note">{f1(total)} of {f1(d.hoursPerDay)} hours logged for {nice(date)}</p>
        <div className="meter"><i style={{ width: Math.min(100, (total / d.hoursPerDay) * 100) + '%' }} /></div>
      </div>
      <p className="note">Log everything, including time spent helping a colleague, waiting for client data or with no work assigned. Those lines are how the firm fixes workload.</p>
    </div>
  );
}
