# Brainford Analytics shared server

One server, many people. They sign in from a browser or install the phone viewer. Dashboards, datasets and charts are shared. Scheduled reports, alerts and workflows run on the server, day and night.

The desktop app still works on its own and is not affected by this folder.

## What you need
- A small Linux server (1 CPU, 2 GB memory is enough to start) with Docker installed. Any VPS works.
- A domain name, such as `analytics.yourcompany.co.ke`, with an A record pointing at the server's address.
- Ports 80 and 443 open to the internet. Nothing else needs to be open.

## Set it up (about 30 minutes)
1. Copy the whole project folder to the server (not just `server/`).
2. `cd server`
3. `cp .env.example .env` and edit it: set `BF_DOMAIN`, and create `BF_SECRET_KEY` with `openssl rand -hex 32`. Keep a copy of that key somewhere safe. Without it the saved database passwords and mail password in a backup cannot be read.
4. `mkdir -p data && sudo chown 10001 data`
5. `docker compose up -d --build`
6. `docker compose logs app` and find the line `Setup code: ...`.
7. Open `https://your-domain`. Enter a username, a password, and the setup code. You are now the Admin.

The certificate is obtained and renewed automatically.

## Who can do what
- **Admin**: everything, plus users, database connections, email, backups, audit log.
- **Alpha**: create and edit datasets, charts, dashboards, queries, notebooks, workflows, alerts.
- **Gamma**: view dashboards and Insights, comment, download reports. Row filters (for example `branch=Nakuru`) are applied **on the server**: a filtered user's browser never receives the other rows. If a dataset has no column with that name, they get none of its rows.

Create users under Settings, Users. Turn on two-step sign-in for every Admin (Settings, My account). If someone loses their phone, an Admin can tick "Reset two-step sign-in" and save that user.

## Phones
Open `https://your-domain/m` on the phone, then use "Add to Home screen". It opens as an app with only the dashboards, large touch buttons and comments. It needs an internet connection; nothing is stored on the phone except the app shell.

## Connecting your databases
Under SQL, Databases (Admin only) save a connection (PostgreSQL, MySQL, SQL Server or a SQLite file you put in `data/sqlite`). Everyone else just picks it by name; they never see the host or password, and every query runs read-only. The database must be reachable from the server, so allow the server's address in the database firewall. Use a database login that only has read permission.

## Email
Settings, Email settings. Enter your mail provider's SMTP details and send a test. Then scheduled reports and workflow reports can email the file to a list of people.

## Backups
- Every night at `BF_BACKUP_TIME` the server saves a copy of users, dashboards, datasets, comments, connections, mail settings and the audit log, and keeps the newest `BF_BACKUP_KEEP`. Admins can also take one at any time, download one, or restore one (Settings, Backups). A restore takes a safety copy first, signs everyone out, and **never rolls back the audit log**.
- These copies are on the same disk as the data. A disk failure would lose both. Copy them off the server: see `backup-offsite.sh`. They contain customer data, so encrypt them first.
- **Practise a restore** on a test server before you rely on it.
- Scheduled report files saved on the server are not in the backups (they can be regenerated).

## Scheduled work
Reports, alerts and workflows run on the server. Saved report files appear under Alerts & reports and can be downloaded from there, or emailed. Open browsers never run schedules, so nothing is sent twice.

## Scripts (Python and R)
Off by default (`BF_ALLOW_SCRIPTS=0`) because a script is arbitrary code. Turn them on only for trusted editors, rebuild with `WITH_PYTHON=1`, and keep the server's container as the only thing on that machine. The script process does not receive the server's secrets, but it does have network access from inside the container.

## Update
Replace the project folder with the new one (keep `server/data` and `server/.env`), then `docker compose up -d --build`. Data is kept.

## If you are locked out
On the server: `docker compose exec app node server/reset-password.js <username> '<new password>' --no-2fa` then `docker compose restart app`.

## Good to know
- Saves are merged item by item, so two people editing different charts never overwrite each other. If two people edit the **same** chart at the same moment, the later save wins.
- Data lives in files, which suits a team of dozens and datasets of a few hundred megabytes in total. Beyond that, plan to move to a database.
- This is one server. If it is down, the site is down.
- Google sign-in for Sheets is not available here. Share the sheet as "Anyone with the link: Viewer" and load it from the link.
- Passwords are stored as salted scrypt hashes. Sign-in is rate limited and locks after repeated failures. Cookies are HttpOnly and SameSite=Strict, and all state-changing requests need a custom header, which blocks cross-site requests.
- This has automated tests but has **not been through an independent security review or run against your real mail server, databases or hosting**. Before storing regulated customer data, have it reviewed, register as a data controller or processor with the Office of the Data Protection Commissioner if you must, and choose a hosting region that fits your legal duties.
