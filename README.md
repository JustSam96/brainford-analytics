# Brainford Analytics (desktop)

Layout: Dashboards, Charts (chart builder), Datasets, SQL Lab and Databases, plus Insights (analysis, prediction, risk, actuarial), Reports and Scripts. Datasets, charts and dashboards are saved on your computer.

Run it: install Node.js 20+, then in this folder run `npm install` and `npm start`.

Installers: push this folder to a GitHub repo. The "Build installers" workflow produces a Mac .dmg and a Windows .exe (Actions tab > artifacts). Or run `npm run dist:mac` on a Mac / `npm run dist:win` on Windows.
Installers are unsigned. Mac: right-click the app > Open the first time. Windows: More info > Run anyway. Signing needs an Apple Developer ID and a Windows code-signing certificate.

Features: CSV data, analysis, forecasts, risk and way forward, actuarial reserving and pricing, progress and historical reports, PDF and Word export, PostgreSQL queries, Python and R scripts (needs Python 3 with pandas and numpy, and/or R installed).
Passwords are never saved. Tick "Read-only" to block writes on the database session.
