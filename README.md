# Brainford Analytics (desktop)



v1.4: the Scripts panel works with any saved dataset (uploaded, pasted, linked or database), including several at once. Datasets saved from a database query or a web link can be refreshed, and scripts, dashboards, reports and alerts can refresh them first.
v1.3: sign-in with Admin / Alpha / Gamma roles (the first launch creates the Admin), dashboard filters, drag-to-reorder and resizable cards, scatter / heatmap / map charts, saved queries, scheduled reports and alerts.
Layout: Dashboards, Charts (chart builder), Datasets, SQL Lab and Databases, plus Insights (analysis, prediction, risk, actuarial), Reports and Scripts. Datasets, charts and dashboards are saved on your computer.

Run it: install Node.js 20+, then in this folder run `npm install` and `npm start`.

Installers: push this folder to a GitHub repo. The "Build installers" workflow produces a Mac .dmg and a Windows .exe (Actions tab > artifacts). Or run `npm run dist:mac` on a Mac / `npm run dist:win` on Windows.
Installers are unsigned. Mac: right-click the app > Open the first time. Windows: More info > Run anyway. Signing needs an Apple Developer ID and a Windows code-signing certificate.

Features: CSV data, analysis, forecasts, risk and way forward, actuarial reserving and pricing, progress and historical reports, PDF and Word export, PostgreSQL queries, Python and R scripts (needs Python 3 with pandas and numpy, and/or R installed).
Passwords are never saved. Tick "Read-only" to block writes on the database session.
