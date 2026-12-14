/**
 * Google Ads Budget Pacing Alerts
 * ---------------------------------
 * Checks month-to-date spend against a monthly budget and emails you when an
 * account (and optionally individual campaigns) is pacing over or under plan.
 *
 * Author:  Casey Ordoña (https://caseyordona.com)
 * License: MIT
 *
 * How pacing is measured
 *   Spend is counted through YESTERDAY (complete days only), so a partial
 *   "today" never triggers false underspend alerts.
 *
 *   expected spend = monthly budget x (days elapsed / days in month)
 *   pace           = actual spend / expected spend
 *   projected      = actual spend / days elapsed x days in month
 *
 * Setup
 *   1. Google Ads > Tools > Bulk actions > Scripts > + New script
 *   2. Paste this file, edit CONFIG below, Authorize, Preview
 *   3. Schedule it Daily (early morning account time works best)
 */

const CONFIG = {
  // Monthly budget for the whole account, in the account's currency.
  MONTHLY_BUDGET: 3000,

  // Alert when pace is above this ratio of plan (1.10 = 10% ahead of plan).
  OVERSPEND_THRESHOLD: 1.10,

  // Alert when pace is below this ratio of plan (0.85 = 15% behind plan).
  UNDERSPEND_THRESHOLD: 0.85,

  // Who gets the alert email.
  EMAILS: ['you@example.com'],

  // Optional: monthly budgets per campaign, using exact campaign names.
  // Leave empty {} to check the account total only.
  CAMPAIGN_BUDGETS: {
    // 'Search | Brand': 500,
    // 'Search | Non-brand': 1800,
  },

  // true = send an email every run, even when everything is on track.
  SEND_WHEN_ON_TRACK: false,

  // Optional: Google Sheet URL to log every run (leave '' to skip).
  LOG_SHEET_URL: '',
};

function main() {
  const account = AdsApp.currentAccount();
  const tz = account.getTimeZone();
  const currency = account.getCurrencyCode();

  const todayStr = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const [year, month, day] = todayStr.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const daysElapsed = day - 1;

  if (daysElapsed < 1) {
    Logger.log('First day of the month: no complete days to pace yet.');
    return;
  }

  const start = `${year}-${pad(month)}-01`;
  const end = `${year}-${pad(month)}-${pad(daysElapsed)}`;
  const period = { daysElapsed, daysInMonth, start, end };

  const results = [];

  // Account total
  const accountSpend = sumCost(
    `SELECT metrics.cost_micros FROM customer
     WHERE segments.date BETWEEN '${start}' AND '${end}'`
  );
  results.push(evaluate('Account total', CONFIG.MONTHLY_BUDGET, accountSpend, period));

  // Campaign level (optional)
  const campaignNames = Object.keys(CONFIG.CAMPAIGN_BUDGETS);
  if (campaignNames.length) {
    const spendByCampaign = {};
    const rows = AdsApp.search(
      `SELECT campaign.name, metrics.cost_micros FROM campaign
       WHERE segments.date BETWEEN '${start}' AND '${end}'`
    );
    while (rows.hasNext()) {
      const row = rows.next();
      const name = row.campaign.name;
      spendByCampaign[name] = (spendByCampaign[name] || 0) + Number(row.metrics.costMicros) / 1e6;
    }
    campaignNames.forEach((name) => {
      if (!(name in spendByCampaign)) {
        Logger.log(`Note: no spend found for "${name}" this month (check the exact name).`);
      }
      results.push(evaluate(name, CONFIG.CAMPAIGN_BUDGETS[name], spendByCampaign[name] || 0, period));
    });
  }

  results.forEach((r) =>
    Logger.log(`${r.name}: ${r.status} | spent ${fmt(r.spent, currency)} | pace ${pct(r.pace)} | projected ${fmt(r.projected, currency)}`)
  );

  const flagged = results.filter((r) => r.status !== 'ON TRACK');
  if (flagged.length || CONFIG.SEND_WHEN_ON_TRACK) {
    sendEmail(account.getName(), account.getCustomerId(), results, flagged, period, currency);
  }

  if (CONFIG.LOG_SHEET_URL) logToSheet(todayStr, account.getName(), results);
}

function evaluate(name, budget, spent, p) {
  const expected = budget * (p.daysElapsed / p.daysInMonth);
  const pace = expected > 0 ? spent / expected : 0;
  const projected = (spent / p.daysElapsed) * p.daysInMonth;
  const daysLeft = p.daysInMonth - p.daysElapsed; // includes today
  const suggestedDaily = Math.max(0, (budget - spent) / daysLeft);

  let status = 'ON TRACK';
  if (pace > CONFIG.OVERSPEND_THRESHOLD) status = 'OVERSPENDING';
  else if (pace < CONFIG.UNDERSPEND_THRESHOLD) status = 'UNDERSPENDING';

  return { name, budget, spent, expected, pace, projected, suggestedDaily, status };
}

function sumCost(query) {
  let total = 0;
  const rows = AdsApp.search(query);
  while (rows.hasNext()) total += Number(rows.next().metrics.costMicros) / 1e6;
  return total;
}

function sendEmail(accountName, customerId, results, flagged, p, currency) {
  const over = flagged.filter((r) => r.status === 'OVERSPENDING').length;
  const under = flagged.filter((r) => r.status === 'UNDERSPENDING').length;
  const subject = flagged.length
    ? `[Budget pacing] ${accountName}: ${over} over, ${under} under`
    : `[Budget pacing] ${accountName}: all on track`;

  const color = { OVERSPENDING: '#c0392b', UNDERSPENDING: '#d68910', 'ON TRACK': '#1e8449' };
  const rowsHtml = results.map((r) => `
    <tr>
      <td>${r.name}</td>
      <td style="color:${color[r.status]};font-weight:bold">${r.status}</td>
      <td align="right">${fmt(r.budget, currency)}</td>
      <td align="right">${fmt(r.spent, currency)}</td>
      <td align="right">${fmt(r.expected, currency)}</td>
      <td align="right">${pct(r.pace)}</td>
      <td align="right">${fmt(r.projected, currency)}</td>
      <td align="right">${fmt(r.suggestedDaily, currency)}</td>
    </tr>`).join('');

  const html = `
    <p><b>${accountName}</b> (${customerId})<br>
    Spend through ${p.end}: day ${p.daysElapsed} of ${p.daysInMonth}.<br>
    Thresholds: over ${pct(CONFIG.OVERSPEND_THRESHOLD)}, under ${pct(CONFIG.UNDERSPEND_THRESHOLD)} of plan.</p>
    <table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-family:Arial;font-size:13px">
      <tr style="background:#f2f2f2">
        <th>Scope</th><th>Status</th><th>Monthly budget</th><th>Spent MTD</th>
        <th>Expected MTD</th><th>Pace</th><th>Projected month</th><th>Daily budget to land on target</th>
      </tr>${rowsHtml}
    </table>
    <p style="color:#777;font-size:12px">Sent by Budget Pacing Alerts script.</p>`;

  MailApp.sendEmail({ to: CONFIG.EMAILS.join(','), subject, htmlBody: html });
}

function logToSheet(dateStr, accountName, results) {
  const sheet = SpreadsheetApp.openByUrl(CONFIG.LOG_SHEET_URL).getSheets()[0];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['Date', 'Account', 'Scope', 'Status', 'Budget', 'Spent MTD', 'Expected MTD', 'Pace', 'Projected', 'Suggested daily']);
  }
  results.forEach((r) => sheet.appendRow([
    dateStr, accountName, r.name, r.status, round(r.budget), round(r.spent),
    round(r.expected), round(r.pace), round(r.projected), round(r.suggestedDaily),
  ]));
}

function pad(n) { return String(n).padStart(2, '0'); }
function round(n) { return Math.round(n * 100) / 100; }
function pct(n) { return `${Math.round(n * 100)}%`; }
function fmt(n, currency) {
  return `${currency} ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
