# Brainford Analytics (desktop)






v2.0: a shared server and phone viewer live in the server/ folder (see server/README-SERVER.md). The same interface runs in a browser with real sign-in (two-step codes, lockout), server-side roles and row filters, live editing between people, nightly backups, and a scheduler that runs reports, alerts and workflows on the server. The desktop app is unchanged.
v1.6: BF and Cape Cod reserving, mortality tables, model monitor (Gini, KS, PSI), IFRS 17 groups, anomaly detection and automatic insights, pivot tables and histograms, saved metrics, plain-language chart questions, dashboard comments, version history, email delivery of reports (SMTP, needs nodemailer), workflows, notebook cells.
v1.5: Prepare (joins, cleaning steps, M-Pesa and bank statement importers, data quality checks), Finance (PAR, IFRS 9 ECL with scenarios, cohort view, roll rates), data lineage, a tamper-evident audit log (Admin) and per-user row filters for Gamma users.
v1.4: the Scripts panel works with any saved dataset (uploaded, pasted, linked or database), including several at once. Datasets saved from a database query or a web link can be refreshed, and scripts, dashboards, reports and alerts can refresh them first.
v1.3: sign-in with Admin / Alpha / Gamma roles (the first launch creates the Admin), dashboard filters, drag-to-reorder and resizable cards, scatter / heatmap / map charts, saved queries, scheduled reports and alerts.
Layout: Dashboards, Charts (chart builder), Datasets, SQL Lab and Databases, plus Insights (analysis, prediction, risk, actuarial), Reports and Scripts. Datasets, charts and dashboards are saved on your computer.

Run it: install Node.js 20+, then in this folder run `npm install` and `npm start`.

Installers: push this folder to a GitHub repo. The "Build installers" workflow produces a Mac .dmg and a Windows .exe (Actions tab > artifacts). Or run `npm run dist:mac` on a Mac / `npm run dist:win` on Windows.
Installers are unsigned. Mac: right-click the app > Open the first time. Windows: More info > Run anyway. Signing needs an Apple Developer ID and a Windows code-signing certificate.

Features: CSV data, analysis, forecasts, risk and way forward, actuarial reserving and pricing, progress and historical reports, PDF and Word export, PostgreSQL queries, Python and R scripts (needs Python 3 with pandas and numpy, and/or R installed).
Passwords are never saved. Tick "Read-only" to block writes on the database session.
