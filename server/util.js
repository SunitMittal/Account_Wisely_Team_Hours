const crypto = require('crypto');
const { Setting } = require('./models');
const { DEFAULTS } = require('./constants');

const TZ = process.env.APP_TZ || 'Asia/Kolkata';
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

// Dates are handled as YYYY-MM-DD text in the office time zone, whatever the server's clock zone is.
const today = () => fmt.format(new Date());

const validDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;

const addDays = (s, n) => {
  const d = new Date(s + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
};

const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

async function getSettings() {
  const out = { ...DEFAULTS };
  for (const s of await Setting.find().lean())
    if (s.key in out)
      out[s.key] = s.value;

  return out;
}

function tempPassword() {
  const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 10; i++)
    s += a[crypto.randomInt(a.length)];

  return s;
}

const validUsername = (u) => /^[a-z0-9._]{3,40}$/.test(u);

// True only for a key the object really has, never for built-in names like "constructor".
const has = (obj, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key);

// Text from a request: only strings and numbers count, trimmed and cut to max length.
const str = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const fail = (status, message) => {
  throw new HttpError(status, message)
};

module.exports = { has, str, isObj, today, validDate, addDays, daysBetween, getSettings, tempPassword, validUsername, wrap, fail, HttpError };
