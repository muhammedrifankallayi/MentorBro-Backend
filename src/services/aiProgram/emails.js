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
/** `plain`: only the logo bar and the body (no eyebrow, heading, sign-off or footer). */
function layout({ preheader, eyebrow, heading, body, plain = false }) {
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

        <tr><td style="background:#ffffff;padding:36px 36px ${plain ? '20px' : '12px'};${plain ? 'border-radius:0 0 16px 16px;' : ''}">
          ${plain ? '' : `<p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${GOLD}">${esc(eyebrow)}</p>
          <h1 style="margin:0 0 20px;font-size:26px;line-height:1.25;font-weight:800;color:${NAVY};letter-spacing:-0.4px">${esc(heading)}</h1>`}
          ${body}
        </td></tr>
${plain ? '' : `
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
`}
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

const signOff = '\n\nWarm regards,\nTeam Mentor Bro';

/* -------------------------------------------------------------------- emails */

/** After the email is verified and the account is created. The text is the team's own wording: keep it word for word. */
const PORTAL_URL = 'https://ai.yourmentorbro.com';
const PORTAL_HOST = 'ai.yourmentorbro.com';
const REGISTRATION_SUBJECT = "You're One Step Closer to Becoming an AI Engineer! 🚀";
const REGISTRATION_TEXT = `Dear Participant,

Greetings from Mentor Bro!

Thank you for your interest in our Advanced LLM Systems & AI Agent Engineering Program.

We have successfully received your pre-registration. Our team will contact you shortly to share further details.

What Happens Next?
Our team will contact you through a call and WhatsApp to share the program details.

The upcoming batch schedule and commencement date will be announced shortly.

You will be added to the official WhatsApp group for updates and announcements.

The program will run for 10 days, with daily live classes lasting approximately 1 hour 15 minutes to 1 hour 30 minutes.

Daily class timing will be either 7:45 PM or 8:00 PM.

As the program is scheduled during the Christmas and New Year period, no sessions will be conducted on Christmas and New Year holidays. These holidays will be considered while preparing the final batch schedule.

If you miss any session, you can cover it by attending the corresponding session in the next batch.

Our team will share the confirmed batch schedule, joining instructions, and enrollment details through a call and WhatsApp.

We look forward to connecting with you!

Team Mentor Bro
${PORTAL_HOST}`;

function registrationComplete() {
    // one paragraph per block; "What Happens Next?" is a heading line
    const body = REGISTRATION_TEXT.split(/\n\s*\n/)
        .map((block) =>
            block
                .split('\n')
                .map((line) =>
                    line === 'What Happens Next?'
                        ? `<p style="margin:8px 0 12px;font-size:16px;font-weight:700;color:${NAVY}">${esc(line)}</p>`
                        : line === 'Team Mentor Bro'
                          ? `<p style="margin:0 0 4px;font-size:15px;line-height:1.65;font-weight:700;color:${NAVY}">${esc(line)}</p>`
                          : line === PORTAL_HOST
                            ? p(`<a href="${PORTAL_URL}" target="_blank" style="color:${NAVY};font-weight:700;text-decoration:underline">${esc(line)}</a>`)
                            : p(esc(line))
                )
                .join('')
        )
        .join('');

    return {
        subject: REGISTRATION_SUBJECT,
        html: layout({ preheader: '', body, plain: true }),
        text: REGISTRATION_TEXT,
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

/** Admin approved a seat reservation: seat held, balance still due before the batch starts. */
function reservationConfirmed({ name, email, payment, batch, planLabel, balanceDue }) {
    const payUrl = appLink('/payment');
    const ref = `MB-${String(payment._id).slice(-8).toUpperCase()}`;
    const deadline = batch?.startDate ? date(batch.startDate) : null;

    const body = [
        p(`Hi ${esc(name)},`),
        banner(
            'success',
            'Your seat is reserved',
            `We've verified your ${esc(inr(payment.amount))} reservation for the ${esc(PROGRAM_NAME)}. Your seat in <strong>${esc(batch?.title ?? 'the batch')}</strong> is held for you.`
        ),
        banner(
            'pending',
            `Balance due: ${esc(inr(balanceDue))}`,
            `Pay the balance${deadline ? ` before <strong>${esc(deadline)}</strong>` : ' before the batch starts'} to unlock live sessions, notes and your certificate. If it isn't paid by then, the reservation lapses and the ${esc(inr(payment.amount))} is not refunded.`
        ),
        detailsCard('Reservation receipt', [
            ['Receipt no.', ref],
            ['Billed to', `${name} (${email})`],
            ['Program', planLabel],
            ['Batch', batch?.title],
            ['UTR / Transaction ID', { html: `<span style="font-family:Consolas,Menlo,monospace">${esc(payment.utr)}</span>` }],
            ['Confirmed on', dateTime(payment.reviewedAt || new Date())],
            ['Amount paid', { html: `<span style="font-size:18px;font-weight:800">${inr(payment.amount)}</span>` }],
            ['Balance due', { html: `<span style="color:#b45309;font-weight:800">${inr(balanceDue)}</span>` }],
        ]),
        button('Pay the balance', payUrl),
    ].join('');

    const text =
        `Hi ${name},\n\nYour ${inr(payment.amount)} reservation is verified and your seat in the ${PROGRAM_NAME} (${batch?.title ?? '-'}) is held.\n\n` +
        `Receipt no.: ${ref}\nUTR: ${payment.utr}\nAmount paid: ${inr(payment.amount)}\nBalance due: ${inr(balanceDue)}\n\n` +
        `Pay the balance${deadline ? ` before ${deadline}` : ' before the batch starts'} to unlock sessions, notes and your certificate` +
        `${payUrl ? ` (${payUrl})` : ''}. If it isn't paid by then, the reservation lapses and the reservation amount is not refunded.` +
        signOff;

    return {
        subject: `Seat reserved: pay the balance to unlock the ${PROGRAM_NAME}`,
        html: layout({ preheader: `Seat reserved. Balance due: ${inr(balanceDue)}.`, eyebrow: 'Seat reserved', heading: 'Your seat is reserved', body }),
        text,
    };
}

/** An admin moved the member to another batch (directly or by approving their request). */
function batchTransferred({ name, fromTitle, batch, attendedDays, status }) {
    const dashUrl = appLink('/sessions');
    const days = attendedDays.length;
    const payLine =
        status === 'ACTIVE'
            ? 'Your payment carries over: you keep full access in the new batch.'
            : status === 'RESERVED'
              ? `Your seat reservation carries over. Pay the balance before <strong>${esc(date(batch.startDate))}</strong> to unlock the sessions.`
              : 'Complete your payment from the portal to unlock the sessions.';
    const payText =
        status === 'ACTIVE'
            ? 'Your payment carries over: you keep full access in the new batch.'
            : status === 'RESERVED'
              ? `Your seat reservation carries over. Pay the balance before ${date(batch.startDate)} to unlock the sessions.`
              : 'Complete your payment from the portal to unlock the sessions.';
    const dayList = days ? `Day ${attendedDays.join(', ')}` : '';

    const body = [
        p(`Hi ${esc(name)},`),
        banner(
            'success',
            `You've moved to ${esc(batch.title)}`,
            `${fromTitle ? `We've moved you from <strong>${esc(fromTitle)}</strong> to <strong>${esc(batch.title)}</strong>.` : `You're now in <strong>${esc(batch.title)}</strong>.`} The first session is on <strong>${esc(date(batch.startDate))}</strong>.`
        ),
        detailsCard('Your new batch', [
            ['Batch', batch.title],
            ['Starts on', date(batch.startDate)],
            ...(days ? [['Already attended', `${dayList} (${days} session${days > 1 ? 's' : ''})`]] : []),
        ]),
        steps("What's next", [
            payLine,
            days
                ? `The ${days} session${days > 1 ? 's' : ''} you attended (${esc(dayList)}) still count${days > 1 ? '' : 's'} towards your certificate. You're welcome to attend ${days > 1 ? 'them' : 'it'} again in the new batch.`
                : 'Join links appear in your portal before each session.',
            batch.whatsappGroupUrl
                ? `Join the new batch's WhatsApp group: <a href="${esc(batch.whatsappGroupUrl)}" style="color:${NAVY};font-weight:700">join the group</a>.`
                : "Join the new batch's WhatsApp group from your portal.",
        ]),
        button('See your sessions', dashUrl),
    ].join('');

    const text =
        `Hi ${name},\n\n` +
        `${fromTitle ? `We've moved you from ${fromTitle} to ${batch.title}.` : `You're now in ${batch.title}.`} The first session is on ${date(batch.startDate)}.\n\n` +
        `${payText}\n` +
        (days ? `The sessions you attended (${dayList}) still count towards your certificate.\n` : '') +
        (batch.whatsappGroupUrl ? `New WhatsApp group: ${batch.whatsappGroupUrl}\n` : '') +
        (dashUrl ? `Sessions: ${dashUrl}\n` : '') +
        signOff;

    return {
        subject: `Batch changed: you're now in ${batch.title} (${PROGRAM_NAME})`,
        html: layout({ preheader: `Your new batch starts on ${date(batch.startDate)}.`, eyebrow: 'Batch changed', heading: 'Your batch has changed', body }),
        text,
    };
}

/** An admin rejected the member's batch-change request. */
function batchRequestRejected({ name, reason }) {
    const body = [
        p(`Hi ${esc(name)},`),
        p(`We couldn't approve your request to change your batch in the <strong style="color:${NAVY}">${esc(PROGRAM_NAME)}</strong>.`),
        banner('error', 'Reason', esc(reason)),
        p("You stay in your current batch. If you'd like to talk it through, reply to this email or message us on WhatsApp."),
    ].join('');
    const text =
        `Hi ${name},\n\nWe couldn't approve your request to change your batch in the ${PROGRAM_NAME}.\n\nReason: ${reason}\n\n` +
        `You stay in your current batch. Reply to this email if you'd like to talk it through.` +
        signOff;
    return {
        subject: `About your batch change request (${PROGRAM_NAME})`,
        html: layout({ preheader: 'Your batch change request was not approved.', eyebrow: 'Batch change', heading: 'Batch change not approved', body }),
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

/**
 * Bulk reminder written by an admin in Super Admin (e.g. "seats almost full").
 * Each line is a paragraph; **text** is bold; http(s) links are clickable; {name} becomes the member's name.
 */
function reminder({ subject, message, name }) {
    const filled = message.replace(/\{name\}/gi, name || 'there');
    const inline = (line) =>
        esc(line)
            .replace(/\*\*(.+?)\*\*/g, `<strong style="color:${NAVY}">$1</strong>`)
            .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, `<a href="$1" target="_blank" style="color:${NAVY};font-weight:700;text-decoration:underline">$1</a>`);

    const body = filled
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => p(inline(line)))
        .join('');

    return {
        subject: subject.replace(/\{name\}/gi, name || 'there'),
        html: layout({ preheader: '', body, plain: true }),
        text: filled.replace(/\*\*(.+?)\*\*/g, '$1'),
    };
}

module.exports = { registrationComplete, paymentReceived, paymentConfirmed, reservationConfirmed, paymentRejected, batchTransferred, batchRequestRejected, reminder };
