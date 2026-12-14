# Google Ads Budget Pacing Alerts

A Google Ads script that checks month-to-date spend against your monthly budget and emails you when the account, or any campaign you choose, is pacing over or under plan.

Built by [Casey Ordoña](https://caseyordona.com), Google Ads strategist with 15 years in paid search.

## Why

Daily budgets in Google Ads don't guarantee a monthly number. Google can spend up to 2x a daily budget on a given day, and paused or limited campaigns quietly fall behind. By the time someone checks, the month is half gone. This script catches both problems early.

## What it does

* Counts spend through **yesterday** (complete days only), so partial days never trigger false alarms
* Compares actual spend with expected spend for this point in the month
* Flags **OVERSPENDING** or **UNDERSPENDING** based on thresholds you set
* Projects end-of-month spend at the current rate
* Suggests the daily budget needed to land on target
* Optional per-campaign budgets and Google Sheet logging

## The math

| Metric | Formula |
|---|---|
| Expected MTD | monthly budget x (days elapsed / days in month) |
| Pace | actual MTD / expected MTD |
| Projected month | actual MTD / days elapsed x days in month |
| Suggested daily | (monthly budget - actual MTD) / days left |

## Setup

1. In Google Ads go to **Tools > Bulk actions > Scripts** and click **+**
2. Paste `budget-pacing-alerts.js`
3. Edit the `CONFIG` block:

```js
MONTHLY_BUDGET: 3000,
OVERSPEND_THRESHOLD: 1.10,   // alert above 110% of plan
UNDERSPEND_THRESHOLD: 0.85,  // alert below 85% of plan
EMAILS: ['you@example.com'],
CAMPAIGN_BUDGETS: { 'Search | Brand': 500 },
```

4. Click **Authorize**, then **Preview** and check the logs
5. Schedule it **Daily**, early morning in the account time zone

## Example alert

> **[Budget pacing] Demo Clinic: 1 over, 1 under**
>
> | Scope | Status | Spent MTD | Pace | Projected month |
> |---|---|---|---|---|
> | Account total | ON TRACK | 1,420.00 | 102% | 3,050.00 |
> | Search, Non-brand | OVERSPENDING | 1,010.00 | 121% | 2,170.00 |
> | Search, Brand | UNDERSPENDING | 160.00 | 69% | 345.00 |

*(Sample numbers for illustration only.)*

## Roadmap

* MCC version to check every client account in one run
* Budget source from a Google Sheet so account managers can update budgets without touching code
* Slack alerts

## License

MIT
