/**
 * Sends member emails in the background. A mail failure never fails the
 * registration or payment request: it is only logged.
 */
const { AiBatch, AiStudent } = require('../../models/aiProgram');
const config = require('../../config');
const { logger } = require('../../utils');
const { sendEmail } = require('../../utils/mailer');
const emails = require('./emails');
const { PLANS } = require('./constants');

function send(kind, to, name, build) {
    if (!config.aiProgram.memberEmails || !to) return;
    Promise.resolve()
        .then(build)
        .then((message) => sendEmail({ to, toName: name, ...message }))
        .then(() => logger.info(`[AI program] ${kind} email sent to ${to}`))
        .catch((err) => logger.error(`[AI program] ${kind} email to ${to} failed: ${err.message}`));
}

const KIND_SUFFIX = { RESERVATION: ' (seat reservation)', BALANCE: ' (balance payment)' };
/** Plan label, plus what the payment was for when it is not a full payment. */
const planLabel = (id, kind) => (PLANS[id]?.label ?? id) + (KIND_SUFFIX[kind] || '');

/** Account created (email verified). */
function registrationComplete(student) {
    send('registration', student.email, student.name, () => emails.registrationComplete());
}

/** Payment proof submitted. */
function paymentReceived(student, payment, batch) {
    send('payment-received', student.email, student.name, () =>
        emails.paymentReceived({ name: student.name, payment, batch, planLabel: planLabel(payment.plan, payment.kind) })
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
            send(payment.kind === 'RESERVATION' ? 'reservation-confirmed' : 'payment-confirmed', student?.email, student?.name, () =>
                (payment.kind === 'RESERVATION' ? emails.reservationConfirmed : emails.paymentConfirmed)({
                    name: student.name,
                    email: student.email,
                    payment,
                    batch,
                    planLabel: planLabel(payment.plan, payment.kind),
                    balanceDue: Math.max((PLANS[payment.plan]?.price ?? 0) - payment.amount, 0),
                })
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

/** Member moved to another batch. */
function batchTransferred(student, entry, batch) {
    send('batch-transferred', student.email, student.name, () =>
        emails.batchTransferred({
            name: student.name,
            fromTitle: entry.fromTitle,
            batch,
            attendedDays: entry.attendedDays || [],
            status: student.status,
        })
    );
}

/** Member's batch-change request rejected. */
function batchRequestRejected(student, reason) {
    send('batch-request-rejected', student.email, student.name, () => emails.batchRequestRejected({ name: student.name, reason }));
}

module.exports = { registrationComplete, paymentReceived, paymentConfirmed, paymentRejected, batchTransferred, batchRequestRejected };
