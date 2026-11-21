# Finance Operations Toolkit — MVP Demo

**Status:** Public demo / controlled pilot prototype. Not production accounting or banking software.

## Current scope
- Accounts receivable invoice register
- Receivables ageing buckets (Current, 1–30, 31–60, 61–90, 90+ days)
- Collection follow-up status, next follow-up date and notes
- Add/delete invoice records; duplicate invoice ID and paid-over-amount validation
- CSV export
- Browser-local persistence using localStorage

## Important limitations
- No login, server-side database, tenant isolation, server audit log, backup, encryption assurance, accounting/tax validation, reconciliation, or production financial controls.
- Data is stored only in the browser/device used and may be lost if browser storage is cleared.
- Sample data is fictional. Do not enter real, confidential, customer, employee, or banking data.
- Currency is fixed to USD for this demo.
- This prototype is not independently security-tested or approved for regulated institutional use.

## Run
Open `index.html` in a modern browser. No build step or server is required.

## Deploy
A GitHub Actions workflow in `.github/workflows/pages.yml` deploys the static demo to GitHub Pages. Configure repository **Settings → Pages → Build and deployment → Source: GitHub Actions** if required, then run the workflow.

## Planned production gates
Authentication and tenant isolation; server-side persistence and RLS; posting/reversal/recovery rules; reconciliation; audit trail; backup/restore; automated test suite; security review; mobile/browser testing; controlled pilot sign-off.
