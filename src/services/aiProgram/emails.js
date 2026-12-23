/**
 * Transactional emails for AI Master Class members.
 * Table layout + inline styles so they render the same in Gmail, Outlook and phone mail apps.
 */
const config = require('../../config');
const { PROGRAM_NAME, PROGRAM_TAGLINE, VERIFICATION_SLA_HOURS } = require('./constants');

const NAVY = '#0b1f3a';
const GOLD = '#f5a623';
const BODY = '#475569';
const MUTED = '#94a3b8';
const LINE = '#e2e8f0';
const PAGE = '#f1f5f9';
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const inr = (paise) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const date = (d) =>
    new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

const dateTime = (d) =>
    new Date(d).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    });

/** Absolute link into the member portal, or null when AI_APP_URL is not set. */
const appLink = (path = '') => (config.aiProgram.appUrl ? `${config.aiProgram.appUrl.replace(/\/+$/, '')}${path}` : null);

/* ------------------------------------------------------------- building blocks */

const p = (html) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:${BODY}">${html}</p>`;

const button = (label, href) =>
    href
        ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px"><tr>
             <td style="border-radius:10px;background:${NAVY}">
               <a href="${esc(href)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px">${esc(label)}</a>
             </td></tr></table>`
        : '';

/** Label / value rows in a bordered card. Values are escaped unless passed as { html }. */
const detailsCard = (title, rows) => `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;border:1px solid ${LINE};border-radius:12px;border-collapse:separate">
    <tr><td style="padding:14px 20px;border-bottom:1px solid ${LINE};font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:${MUTED}">${esc(title)}</td></tr>
    ${rows
        .filter(([, v]) => v != null && v !== '')
        .map(
            ([label, value], i, all) => `
    <tr><td style="padding:12px 20px;${i < all.length - 1 ? `border-bottom:1px solid ${LINE};` : ''}">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="font-size:14px;color:${MUTED};padding-right:12px">${esc(label)}</td>
        <td align="right" style="font-size:14px;font-weight:600;color:${NAVY}">${value?.html ?? esc(value)}</td>
      </tr></table>
    </td></tr>`
        )
        .join('')}
  </table>`;

/** Coloured status banner: tone is 'success' | 'pending' | 'error' | 'info'. */
const banner = (tone, title, text) => {
    const t = {
        success: { bg: '#ecfdf5', border: '#10b981', fg: '#065f46', icon: '&#10003;' },
        pending: { bg: '#fffbeb', border: GOLD, fg: '#92400e', icon: '&#8987;' },
        error: { bg: '#fef2f2', border: '#ef4444', fg: '#991b1b', icon: '!' },
        info: { bg: '#eff6ff', border: '#3b82f6', fg: '#1e3a8a', icon: 'i' },
    }[tone];
    return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;background:${t.bg};border-left:4px solid ${t.border};border-radius:8px">
    <tr><td style="padding:16px 20px">
      <p style="margin:0 0 4px;font-size:15px;font-weight:700;color:${t.fg}">${t.icon}&nbsp; ${esc(title)}</p>
      <p style="margin:0;font-size:14px;line-height:1.6;color:${t.fg}">${text}</p>
    </td></tr>
  </table>`;
};

const steps = (title, items) => `
  <p style="margin:0 0 12px;font-size:16px;font-weight:700;color:${NAVY}">${esc(title)}</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px">
    ${items
        .map(
            (html, i) => `
    <tr>
      <td valign="top" width="36" style="padding:0 0 12px">
        <div style="width:26px;height:26px;line-height:26px;border-radius:13px;background:${NAVY};color:#ffffff;font-size:13px;font-weight:700;text-align:center">${i + 1}</div>
      </td>
      <td valign="top" style="padding:3px 0 12px;font-size:14px;line-height:1.6;color:${BODY}">${html}</td>
    </tr>`
        )
        .join('')}
  </table>`;

/** The page every email shares: header band, white card, footer. */
function layout({ preheader, eyebrow, heading, body }) {
    const year = new Date().getFullYear();
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${esc(heading)}</title>
</head>
<body style="margin:0;padding:0;background:${PAGE};font-family:${FONT};-webkit-font-smoothing:antialiased">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PAGE}">
    <tr><td align="center" style="padding:32px 16px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;font-family:${FONT}">

        <tr><td style="background:${NAVY};border-radius:16px 16px 0 0;padding:28px 36px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            <td style="font-size:22px;font-weight:800;color:#ffffff;letter-spacing:-0.3px">Mentor<span style="color:${GOLD}">Bro</span></td>
            <td align="right" style="font-size:11px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:${GOLD}">${esc(PROGRAM_NAME)}</td>
          </tr></table>
        </td></tr>
        <tr><td style="height:4px;background:${GOLD};font-size:0;line-height:0">&nbsp;</td></tr>

        <tr><td style="background:#ffffff;padding:36px 36px 12px">
          <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${GOLD}">${esc(eyebrow)}</p>
          <h1 style="margin:0 0 20px;font-size:26px;line-height:1.25;font-weight:800;color:${NAVY};letter-spacing:-0.4px">${esc(heading)}</h1>
          ${body}
        </td></tr>

        <tr><td style="background:#ffffff;border-radius:0 0 16px 16px;padding:0 36px 32px">
          <p style="margin:8px 0 0;padding-top:20px;border-top:1px solid ${LINE};font-size:14px;line-height:1.6;color:${BODY}">
            Warm regards,<br><strong style="color:${NAVY}">Team Mentor Bro</strong>
          </p>
        </td></tr>

        <tr><td align="center" style="padding:24px 24px 0;font-size:12px;line-height:1.7;color:${MUTED}">
          ${esc(PROGRAM_NAME)} &middot; ${esc(PROGRAM_TAGLINE)}<br>
          Questions? Just reply to this email or message us on WhatsApp.<br>
          &copy; ${year} MentorBro Learning LLP. All rights reserved.
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

const signOff = '\n\nWarm regards,\nTeam Mentor Bro';

/* -------------------------------------------------------------------- emails */

/** After the email is verified and the account is created. */
function registrationComplete({ name, email, batch, plan }) {
    const payUrl = appLink('/payment');
    const batchRows = batch
        ? [
              ['Batch', batch.title],
              ['Starts on', date(batch.startDate)],
          ]
        : [['Batch', 'We will email you when the next batch opens']];

    const body = [
        p(`Hi ${esc(name)},`),
        p(
            `Welcome to the <strong style="color:${NAVY}">${esc(PROGRAM_NAME)}</strong>! Your account is ready. Over 10 live sessions you'll go from how LLMs work to building RAG apps, MCP servers and multi-agent systems.`
        ),
        detailsCard('Your registration', [['Name', name], ['Email', email], ...batchRows]),
        batch
            ? banner(
                  'pending',
                  'One step left: confirm your seat',
                  `Pay <strong>${inr(plan.price)}</strong>${plan.mrp > plan.price ? ` <span style="text-decoration:line-through;opacity:.7">${inr(plan.mrp)}</span>` : ''} by UPI to <strong>${esc(config.aiProgram.upiVpa)}</strong> and upload the screenshot in the portal. Seats are limited.`
              )
            : '',
        batch
            ? steps('How to complete your enrolment', [
                  'Open the <strong>Payment</strong> page in your member portal.',
                  `Scan the QR or pay to <strong>${esc(config.aiProgram.upiVpa)}</strong> (${esc(config.aiProgram.upiPayeeName)}) from any UPI app.`,
                  'Enter the 12-digit UTR and upload the payment screenshot.',
                  `We verify it within ${VERIFICATION_SLA_HOURS} hours and unlock your sessions.`,
              ])
            : '',
        batch ? button('Complete payment', payUrl) : '',
    ].join('');

    const text =
        `Hi ${name},\n\nWelcome to the ${PROGRAM_NAME}! Your account is ready.\n\n` +
        (batch
            ? `Batch: ${batch.title}\nStarts on: ${date(batch.startDate)}\n\n` +
              `One step left: pay ${inr(plan.price)} by UPI to ${config.aiProgram.upiVpa} (${config.aiProgram.upiPayeeName}), ` +
              `then enter the UTR and upload the screenshot on the Payment page${payUrl ? ` (${payUrl})` : ''}. ` +
              `We verify it within ${VERIFICATION_SLA_HOURS} hours.`
            : 'No batch is open right now. We will email you when the next batch opens.') +
        signOff;

    return {
        subject: `Welcome to the ${PROGRAM_NAME}, ${name}!`,
        html: layout({ preheader: 'Your account is ready. Complete your payment to confirm your seat.', eyebrow: 'Registration complete', heading: `Welcome aboard, ${name}!`, body }),
        text,
    };
}

/** Member submitted UTR + screenshot; waiting for an admin. */
function paymentReceived({ name, payment, batch, planLabel }) {
    const body = [
        p(`Hi ${esc(name)},`),
        p(`Thank you! We've received your payment details for the <strong style="color:${NAVY}">${esc(PROGRAM_NAME)}</strong>.`),
        banner('pending', 'Verification in progress', `Our team will check it within <strong>${VERIFICATION_SLA_HOURS} hours</strong>. You'll get another email as soon as it's confirmed.`),
        detailsCard('Payment details', [
            ['Program', planLabel],
            ['Batch', batch?.title],
            ['Amount', inr(payment.amount)],
            ['UTR / Transaction ID', { html: `<span style="font-family:Consolas,Menlo,monospace">${esc(payment.utr)}</span>` }],
            ['Submitted on', dateTime(payment.createdAt)],
            ['Status', { html: `<span style="color:#b45309">Under verification</span>` }],
        ]),
        p('Please keep your payment screenshot until it is confirmed. If anything looks wrong, reply to this email.'),
    ].join('');

    const text =
        `Hi ${name},\n\nWe've received your payment details for the ${PROGRAM_NAME}.\n\n` +
        `Amount: ${inr(payment.amount)}\nUTR: ${payment.utr}\nBatch: ${batch?.title ?? '-'}\nSubmitted on: ${dateTime(payment.createdAt)}\n\n` +
        `We'll verify it within ${VERIFICATION_SLA_HOURS} hours and email you once it's confirmed.` +
        signOff;

    return {
        subject: `Payment received: under verification (${PROGRAM_NAME})`,
        html: layout({ preheader: `We'll verify your payment within ${VERIFICATION_SLA_HOURS} hours.`, eyebrow: 'Payment received', heading: "We've got your payment", body }),
        text,
    };
}

/** Admin approved the payment: the seat is confirmed and the portal unlocked. */
function paymentConfirmed({ name, email, payment, batch, planLabel }) {
    const dashUrl = appLink('/home');
    const ref = `MB-${String(payment._id).slice(-8).toUpperCase()}`;

    const next = [
        batch?.startDate ? `Your first live session is on <strong>${esc(date(batch.startDate))}</strong>. Join links appear in your portal before each session.` : 'Join links appear in your portal before each session.',
        batch?.whatsappGroupUrl
            ? `Join the batch WhatsApp group for updates: <a href="${esc(batch.whatsappGroupUrl)}" style="color:${NAVY};font-weight:700">join the group</a>.`
            : 'Join the batch WhatsApp group from your portal for updates.',
        `Attend at least ${config.aiProgram.certMinSessions} sessions to unlock your certificate.`,
    ];

    const body = [
        p(`Hi ${esc(name)},`),
        banner('success', 'Payment confirmed: your seat is reserved', `You're officially enrolled in the ${esc(PROGRAM_NAME)}. All live sessions and notes are now unlocked in your portal.`),
        detailsCard('Payment receipt', [
            ['Receipt no.', ref],
            ['Billed to', `${name} (${email})`],
            ['Program', planLabel],
            ['Batch', batch?.title],
            ['UTR / Transaction ID', { html: `<span style="font-family:Consolas,Menlo,monospace">${esc(payment.utr)}</span>` }],
            ['Paid to', `${config.aiProgram.upiPayeeName}`],
            ['Confirmed on', dateTime(payment.reviewedAt || new Date())],
            ['Amount paid', { html: `<span style="font-size:18px;font-weight:800">${inr(payment.amount)}</span>` }],
        ]),
        steps("What's next", next),
        button('Go to your dashboard', dashUrl),
    ].join('');

    const text = (
        `Hi ${name},\n\nYour payment is confirmed and your seat in the ${PROGRAM_NAME} is reserved.\n\n` +
        `Receipt no.: ${ref}\nProgram: ${planLabel}\nBatch: ${batch?.title ?? '-'}\nUTR: ${payment.utr}\nAmount paid: ${inr(payment.amount)}\n` +
        `Confirmed on: ${dateTime(payment.reviewedAt || new Date())}\n\n` +
        (batch?.startDate ? `Your first live session is on ${date(batch.startDate)}.\n` : '') +
        (batch?.whatsappGroupUrl ? `WhatsApp group: ${batch.whatsappGroupUrl}\n` : '') +
        (dashUrl ? `Dashboard: ${dashUrl}\n` : '')
    ).trimEnd() + signOff;

    return {
        subject: `Payment confirmed: welcome to the ${PROGRAM_NAME}!`,
        html: layout({ preheader: 'Your seat is reserved. Sessions are now unlocked.', eyebrow: 'Enrolment confirmed', heading: "You're in! 🎉", body }),
        text,
    };
}

/** Admin rejected the payment proof; the member can submit again. */
function paymentRejected({ name, payment, reason }) {
    const payUrl = appLink('/payment');
    const body = [
        p(`Hi ${esc(name)},`),
        p(`We couldn't verify the payment you submitted for the <strong style="color:${NAVY}">${esc(PROGRAM_NAME)}</strong>.`),
        banner('error', 'Reason', esc(reason || 'The payment details could not be matched.')),
        detailsCard('Submitted details', [
            ['Amount', inr(payment.amount)],
            ['UTR / Transaction ID', { html: `<span style="font-family:Consolas,Menlo,monospace">${esc(payment.utr)}</span>` }],
            ['Submitted on', dateTime(payment.createdAt)],
        ]),
        p('Please check the UTR and screenshot and submit them again from the Payment page. If money was debited from your account, reply to this email and we will sort it out.'),
        button('Submit payment again', payUrl),
    ].join('');

    const text =
        `Hi ${name},\n\nWe couldn't verify the payment you submitted for the ${PROGRAM_NAME}.\n\n` +
        `Reason: ${reason || 'The payment details could not be matched.'}\nUTR: ${payment.utr}\nAmount: ${inr(payment.amount)}\n\n` +
        `Please submit it again from the Payment page${payUrl ? ` (${payUrl})` : ''}. If money was debited, reply to this email.` +
        signOff;

    return {
        subject: `Action needed: we couldn't verify your payment (${PROGRAM_NAME})`,
        html: layout({ preheader: 'Please check your payment details and submit again.', eyebrow: 'Payment not verified', heading: 'Your payment needs attention', body }),
        text,
    };
}

module.exports = { registrationComplete, paymentReceived, paymentConfirmed, paymentRejected };
