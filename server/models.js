const mongoose = require("mongoose");
const { Schema } = mongoose;

const User = mongoose.model( "User", new Schema(
    {
      username: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
      },
      name: { type: String, required: true, trim: true, maxlength: 120 },
      passwordHash: { type: String, required: true },
      role: { type: String, enum: ["admin", "staff"], default: "staff" },
      active: { type: Boolean, default: true },
      mustChange: { type: Boolean, default: true },
      monthlyCost: { type: Number, default: 0, min: 0 },
      tokenVersion: { type: Number, default: 0 },
    },
    { timestamps: true },
  ),
);

const Client = mongoose.model( "Client", new Schema(
    {
      name: { type: String, required: true, trim: true, maxlength: 120 },
      active: { type: Boolean, default: true },
      monthlyFee: { type: Number, default: 0, min: 0 },
      budgetHours: { type: Number, default: 0, min: 0 },
    },
    { timestamps: true },
  ),
);

const entrySchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    type: { type: String, required: true },
    client: { type: Schema.Types.ObjectId, ref: "Client", default: null },
    helped: { type: Schema.Types.ObjectId, ref: "User", default: null },
    hours: { type: Number, required: true, min: 0.25, max: 16 },
    note: { type: String, default: "", maxlength: 140 },
  },
  { timestamps: true },
);
entrySchema.index({ date: 1 });
entrySchema.index({ user: 1, date: 1 });
const Entry = mongoose.model("Entry", entrySchema);

const Setting = mongoose.model( "Setting", new Schema(
  {
    key: { type: String, required: true, unique: true },
    value: { type: Number, required: true },
  }),
);

// Work allocated by an administrator to one staff member. Added in version 1.1;
// it lives in its own collection, so earlier data is not touched.
const taskSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    details: { type: String, default: '', maxlength: 1000 },
    client: { type: Schema.Types.ObjectId, ref: 'Client', default: null },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    assignedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    dueDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    status: { type: String, enum: ['not_started', 'in_process', 'completed'], default: 'not_started' },
    remark: { type: String, default: '', maxlength: 500 },
    remarkAt: { type: Date, default: null },
    completedOn: { type: String, default: null },
    history: [
      { _id: false, at: Date,
        by: { type: Schema.Types.ObjectId, ref: 'User' },
        status: String,
        remark: String,
        note: String
      }
    ],
  },
  { timestamps: true }
);

taskSchema.index({ assignedTo: 1, status: 1 });
taskSchema.index({ dueDate: 1 });
const Task = mongoose.model('Task', taskSchema);

module.exports = { User, Client, Entry, Setting, Task };
