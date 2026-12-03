// Work types: [label, category, client rule] where client rule is 0 = none, 1 = required, 2 = optional.
const TYPES = {
  bk: ['Bookkeeping / data entry', 'delivery', 1],
  rec: ['Bank and ledger reconciliation', 'delivery', 1],
  gst: ['GST return / reconciliation', 'delivery', 1],
  tds: ['TDS', 'delivery', 1],
  itr: ['Income tax return', 'delivery', 1],
  mis: ['MIS / reports', 'delivery', 1],
  pay: ['Payroll', 'delivery', 1],
  rev: ["Review / checking others' work", 'review', 1],
  crd: ['Client calls and follow-ups', 'coord', 1],
  rwk: ['Rework / corrections', 'rework', 1],
  wai: ['Waiting for client data', 'waiting', 1],
  hlp: ['Helping a colleague', 'helping', 2],
  trn: ['Training / learning', 'internal', 0],
  mtg: ['Internal meeting', 'internal', 0],
  adm: ['Office admin', 'internal', 0],
  idl: ['No work assigned', 'idle', 0],
};

const CATS = {
  delivery: 'Client delivery', review: 'Review', coord: 'Client follow-up', helping: 'Helping colleagues',
  rework: 'Rework', waiting: 'Waiting on client', internal: 'Internal', idle: 'No work assigned',
};

// Allocated work: status choices staff pick from.
const TASK_STATUS = { not_started: 'Not started', in_process: 'In process', completed: 'Completed' };

// redAfterDays: overdue work turns orange from day 1 and red once it is more than this many days late.
const DEFAULTS = { hoursPerDay: 8, hoursPerMonth: 200, lockDays: 3, redAfterDays: 3 };

module.exports = { TYPES, CATS, DEFAULTS, TASK_STATUS };