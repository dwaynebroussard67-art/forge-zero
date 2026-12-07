import type { PipelineItem } from '../src/lib/lifecycle.ts';

/**
 * Funded alerts via Resend (https://resend.com — free tier is enough).
 * If RESEND_API_KEY / ALERT_EMAIL_TO are not set, alerts are logged to the
 * console instead, so nothing breaks in local dev.
 *
 * The approve link contains the admin token — it goes to YOUR email only.
 * Keep that inbox private.
 */

export function approveUrlFor(item: PipelineItem): string {
  const base = process.env.APP_URL?.trim().replace(/\/$/, '');
  const token = process.env.AUTOPILOT_ADMIN_TOKEN?.trim() ?? '';
  const path = `/approve/${item.id}?token=${encodeURIComponent(token)}`;
  if (!base) {
    console.warn('[alert] APP_URL is not set — approve link will be relative. Set APP_URL to your public URL.');
    return path;
  }
  return `${base}${path}`;
}

function money(n: number): string {
  return `$${n.toFixed(2)}`;
}

export function fundedEmailHtml(item: PipelineItem, approveUrl: string): string {
  const checks = item.checks;
  const checksDone = checks.disclosedPreOrder && checks.verifiedSupplierStock && checks.ringFencedAccount;
  return `
    <h2>Funded: ${item.title}</h2>
    <p>Buyer money now covers the supplier order. Review and approve to place it.</p>
    <table cellpadding="6" cellspacing="0" border="1">
      <tr><td>Supplier cost (needed)</td><td>${money(item.supplierUpfrontNeeded)}</td></tr>
      <tr><td>Buyer funds collected (held)</td><td>${money(item.buyerFundsCollected)}</td></tr>
      <tr><td>Resale price</td><td>${money(item.targetPrice)}</td></tr>
      <tr><td>Expected net profit</td><td>${money(item.expectedNetProfit)}</td></tr>
      <tr><td>ROI</td><td>${item.roiPct.toFixed(1)}%</td></tr>
      <tr><td>Source</td><td>${item.sourceMarket} — ${item.sourceUrl ?? '(no link)'}</td></tr>
    </table>
    <p>Protection checks: ${checksDone ? 'all 3 done' : 'NOT all done yet — the approve page will show which are missing.'}</p>
    <p><a href="${approveUrl}">Approve supplier order</a> (opens the approval page — enter your name + supplier order ref)</p>
    <p>Money stays held until delivery is confirmed. Refund is still possible until then.</p>
  `;
}

export async function sendFundedAlert(item: PipelineItem): Promise<void> {
  const approveUrl = approveUrlFor(item);
  const to = process.env.ALERT_EMAIL_TO?.trim();
  const apiKey = process.env.RESEND_API_KEY?.trim();

  if (!to || !apiKey) {
    console.log(`[alert] FUNDED: ${item.title} — ${money(item.buyerFundsCollected)} collected. Approve: ${approveUrl}`);
    return;
  }

  const from = process.env.ALERT_EMAIL_FROM?.trim() || 'Forge Zero <onboarding@resend.dev>';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to,
        subject: `Funded: ${item.title} — approve supplier order`,
        html: fundedEmailHtml(item, approveUrl),
      }),
    });
    if (!res.ok) {
      console.error(`[alert] Resend failed: HTTP ${res.status} ${await res.text()}`);
    } else {
      console.log(`[alert] Funded email sent for ${item.title}`);
    }
  } catch (e) {
    console.error('[alert] Resend request failed:', e instanceof Error ? e.message : e);
  }
}
