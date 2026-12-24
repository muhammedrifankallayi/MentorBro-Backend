/**
 * Bulk reminder email to members who have not paid yet, sent from Super Admin.
 *
 * "Not paid" = same as the Students list's "Not paid" filter: account still PENDING
 * and no payment waiting for verification. Blocked members are left out.
 * Each member gets their own email (no shared To/Bcc list), one about every second,
 * in the background, so Gmail SMTP is not flooded. One send runs at a time.
 */
const { AiPayment, AiStudent } = require('../../models/aiProgram');
const { AppError, logger } = require('../../utils');
const { sendEmail } = require('../../utils/mailer');
const emails = require('./emails');

const GAP_MS = 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The send in progress or the last one finished (one backend process, so memory is enough). */
let job = null;

async function unpaidMembers(batch) {
    const reviewing = await AiPayment.find({ status: 'SUBMITTED' }).distinct('student');
    const filter = { status: 'PENDING', isBlocked: false, _id: { $nin: reviewing } };
    if (batch) filter.batch = batch;
    return AiStudent.find(filter).select('name email').sort({ createdAt: 1 }).lean();
}

function status() {
    return job && { ...job, failedEmails: job.failedEmails.slice(0, 50) };
}

async function run(members, subject, message) {
    for (const m of members) {
        try {
            await sendEmail({ to: m.email, toName: m.name, ...emails.reminder({ subject, message, name: m.name }) });
            job.sent += 1;
        } catch (err) {
            job.failed += 1;
            job.failedEmails.push(m.email);
            logger.error(`[AI program] reminder to ${m.email} failed: ${err.message}`);
        }
        await sleep(GAP_MS);
    }
    job.running = false;
    job.finishedAt = new Date().toISOString();
    logger.info(`[AI program] reminder finished: ${job.sent} sent, ${job.failed} failed of ${job.total}`);
}

/**
 * dryRun: only count the recipients.
 * testEmail: send one copy to that address now (waits for it, so errors show).
 * Otherwise start sending to every unpaid member and return at once.
 */
async function sendUnpaid({ subject, message, batch, testEmail, dryRun }) {
    if (testEmail) {
        await sendEmail({ to: testEmail, ...emails.reminder({ subject, message, name: 'Member' }) });
        return { test: true, to: testEmail };
    }

    const members = await unpaidMembers(batch);
    if (dryRun) return { recipients: members.length, job: status() };

    if (job?.running) throw new AppError(`A reminder is already being sent (${job.sent + job.failed} of ${job.total} done)`, 409);
    if (!members.length) throw new AppError('No unpaid members to email', 400);

    job = { running: true, subject, total: members.length, sent: 0, failed: 0, failedEmails: [], startedAt: new Date().toISOString(), finishedAt: null };
    logger.info(`[AI program] reminder "${subject}" started for ${members.length} members`);
    run(members, subject, message).catch((err) => {
        job.running = false;
        logger.error(`[AI program] reminder stopped: ${err.message}`);
    });
    return { recipients: members.length, job: status() };
}

module.exports = { sendUnpaid, status };
