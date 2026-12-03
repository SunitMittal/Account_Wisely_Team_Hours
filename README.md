# Account Wisely Team Hours

Staff timesheets and utilisation reports. Node.js, Express, MongoDB and React. No outside services.

- Staff sign in and log hours by work type and client. They see only their own timesheet.
- Administrators manage staff and clients and see the reports, with Excel (CSV) downloads.

## How it is put together

| Part | Where | Notes |
|---|---|---|
| Server and API | `server/` | Express, Mongoose. Login uses an httpOnly cookie. |
| Screens | `client/` | React, built with Vite into `client/dist`. |
| Database | MongoDB | Collections: users, clients, entries, settings. |

The Express server also serves the built React screens, so the whole tool is **one Render web service on one address**.
This is deliberate. Putting the screens on Vercel and the API on Render would place the login cookie on a different
site from the pages, which browsers increasingly block. One address avoids that and needs no CORS setup.

## Deploy on Render (about 30 minutes)

1. Put this folder in a new **private** GitHub repository.
2. MongoDB Atlas: reuse the existing cluster with a new database name such as `teamhours`, and create a database user
   for it. Under Network Access, make sure Render is allowed to connect.
3. Render > New > Web Service > connect the repository.
   - Runtime: Node
   - Build command: `npm install && npm run build`
   - Start command: `npm start`
   - Health check path: `/healthz`
4. Render > Environment: add the variables listed in `.env.example`
   (`MONGODB_URI`, `JWT_SECRET`, `ADMIN_NAME`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `NODE_ENV=production`).
5. Deploy. The log should show `First administrator "..." created` and `Team Hours is running`.
6. Custom address: in Render > Settings > Custom Domains add `team.accountwisely.com`. In GoDaddy DNS add a
   **CNAME** record with name `team` pointing to the `...onrender.com` address Render shows. Render issues the SSL
   certificate itself once the record is live.
7. Sign in at the new address, then **remove `ADMIN_PASSWORD` from Render's environment**.

Use an always-on Render instance. Instances that sleep when idle make the first sign-in of the morning slow.

## First-time setup by the owner

1. **Clients**: paste the client names, one per line.
2. **Staff**: paste `Full name, username` lines. A temporary password is shown once for each person. Each person
   must set their own password at first sign-in.
3. **Settings**: hours per day, hours per month, and how many past days staff may edit.
4. Monthly fee, budget hours and staff cost are optional. Margin columns stay blank until they are filled.

## Run on a developer's machine

```
cp .env.example .env      # fill in MONGODB_URI and JWT_SECRET, set NODE_ENV=development
npm install
npm run dev:server        # API on http://localhost:4000
npm run dev:client        # screens on http://localhost:5173
```

## Things a developer should know

- Dates are stored as `YYYY-MM-DD` text in the office time zone (`APP_TZ`, default Asia/Kolkata).
- Work types and categories live in `server/constants.js`. Add or rename them there.
- Every change request must carry the header `X-Requested-With: teamhours`; with the SameSite cookie this blocks
  cross-site requests.
- Deactivating a user, changing their access or resetting their password ends their open sessions immediately.
- Locked out of every administrator account? Run `node server/reset-admin.js <username> <new password>` from the
  project folder (or Render > Shell). Changing `ADMIN_PASSWORD` does nothing once the first administrator exists.
- The failed-login counter is held in memory, so it assumes a single server instance.
- Tested against a MongoDB-compatible test database. Run it once against a test database on Atlas before staff use it.
- Back up the `teamhours` database with Atlas backups or a scheduled `mongodump`.
