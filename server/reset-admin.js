// Emergency password reset, for when no administrator can sign in.
// Usage (from the project folder, with MONGODB_URI in .env or the environment):
//   node server/reset-admin.js <username> <new password>
// The account is reactivated, made an administrator, its open sessions are ended and the failed-login lock is
// cleared on the next server restart. Treat the password typed here as temporary and change it after signing in.
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { User } = require('./models');

(async () => {
  const [, , rawUser, password] = process.argv;
  const username = String(rawUser || '').trim().toLowerCase();
  if (!username || !password) {
    console.error('Usage: node server/reset-admin.js <username> <new password>');
    process.exit(1);
  }
  if (password.length < 8 || password.trim() !== password) {
    console.error('The password must be at least 8 characters and must not start or end with a space.');
    process.exit(1);
  }
  if (!process.env.MONGODB_URI) { console.error('MONGODB_URI is not set.'); process.exit(1); }

  await mongoose.connect(process.env.MONGODB_URI);
  const user = await User.findOne({ username });
  if (!user) {
    const names = (await User.find({ role: 'admin' }).select('username').lean()).map((u) => u.username);
    console.error(`No user "${username}". Administrators in this database: ${names.join(', ') || '(none)'}`);
    await mongoose.disconnect();
    process.exit(1);
  }
  user.passwordHash = await bcrypt.hash(password, 10);
  user.role = 'admin';
  user.active = true;
  user.mustChange = false;
  user.tokenVersion += 1;
  await user.save();
  console.log(`Password for "${username}" has been reset. They can sign in now.`);
  await mongoose.disconnect();
})().catch((e) => { console.error(e.message); process.exit(1); });
