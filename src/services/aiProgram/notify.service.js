/**
 * Sends member emails in the background. A mail failure never fails the
 * registration or payment request: it is only logged.
 */
const { AiBatch, AiStudent } = require('../../models/aiProgram');
const config = require('../../config');
const { logger } = require('../../utils');
const { sendEmail } = require('../../utils/mailer');
const emails = require('./emails');
const { PLANS, OFFERED_PLANS } = require('./constants');

function send(kind, to, name, build) {
    if (!config.aiProgram.memberEmails || !to) return;
    Promise.resolve()
        .then(build)
        .then((message) => sendEmail({ to, toName: name, ...message }))
        .then(() => logger.info(`[AI program] ${kind} email sent to ${to}`))
        .catch((err) => logger.error(`[AI program] ${kind} email to ${to} failed: ${err.message}`));
}

const planLabel = (id) => PLANS[id]?.label ?? id;

/** Account created (email verified). */
function registrationComplete(student) {
    send('registration', student.email, student.name, async () => {
        const batch = student.batch ? await AiBatch.findById(student.batch).select('title startDate').lean() : null;
        return emails.registrationComplete({ name: student.name, email: student.email, batch, plan: PLANS[OFFERED_PLANS[0]] });
    });
}

/** Payment proof submitted. */
function paymentReceived(student, payment, batch) {
    send('payment-received', student.email, student.name, () =>
        emails.paymentReceived({ name: student.name, payment, batch, planLabel: planLabel(payment.plan) })
    );
}

async function loadFor(payment) {
    const [student, batch] = await Promise.all([
        AiStudent.findById(payment.student).select('name email').lean(),
        AiBatch.findById(payment.batch).select('title startDate whatsappGroupUrl').lean(),
    ]);
    return { student, batch };
}

/** Payment approved by an admin. */
function paymentConfirmed(payment) {
    loadFor(payment)
        .then(({ student, batch }) =>
            send('payment-confirmed', student?.email, student?.name, () =>
                emails.paymentConfirmed({ name: student.name, email: student.email, payment, batch, planLabel: planLabel(payment.plan) })
            )
        )
        .catch((err) => logger.error(`[AI program] payment-confirmed email failed: ${err.message}`));
}

/** Payment rejected by an admin. */
function paymentRejected(payment) {
    loadFor(payment)
        .then(({ student }) =>
            send('payment-rejected', student?.email, student?.name, () =>
                emails.paymentRejected({ name: student.name, payment, reason: payment.rejectionReason })
            )
        )
        .catch((err) => logger.error(`[AI program] payment-rejected email failed: ${err.message}`));
}

module.exports = { registrationComplete, paymentReceived, paymentConfirmed, paymentRejected };
