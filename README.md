# Finance Operations Toolkit — Clean MVP

**Status:** Browser-only demonstration / expert-review prototype. Not production financial software.

## Use the toolkit

Open **`index.html`** (or the GitHub Pages URL) to launch the demo. No account, OAuth, API key, payment card, backend, or Cloudflare setup is required.

## Current features

- Accounts Receivable invoice register
- Outstanding balance and receivables ageing (Current, 1–30, 31–60, 61–90, 90+ days)
- Collection follow-up status, next date, and notes
- Add/delete invoices and duplicate invoice checks
- CSV import and export
- Browser-local persistence

## Data and safety

- All records stay in this browser's local storage; there is no cloud sync or backup.
- Sample data is fictional. Do not enter confidential, customer, employee, or bank data.
- Export CSV backups before clearing browser data or changing devices.
- Currency is USD in this demo.
- This MVP is not independently security-tested or approved for regulated financial use.

## Deployment — single path

GitHub Pages is the sole deployment path for this MVP:

1. Repository Settings → Pages.
2. Set **Build and deployment → Source** to **GitHub Actions**.
3. Use the repository's Pages workflow.
4. Open the published Pages URL and verify the toolkit loads.

Do not configure Cloudflare Workers, D1, OAuth, Google credentials, Cloudflare Access, or a separate preview Pages project for this demo.

## Release checks

Before publishing a change, run:

```bash
python3 scripts/validate_mvp.py
python3 scripts/finance-candidate-sample-qa.py
python3 scripts/collections-priority-qa.py
```

Keep invoice calculations, ageing, collection priority, validation and CSV workflows intact unless a separate change explicitly requests and tests those behaviors.

## Production boundary

Production use would require a separate, designed and tested backend, authentication/authorization, tenant isolation, financial data controls, audit trail, backup/restore, security testing, and controlled pilot approval. This clean MVP intentionally does not configure those components.
