const { AiPayment, AiStudent } = require('../../models/aiProgram');
const { AppError } = require('../../utils');
const config = require('../../config');
const enrollment = require('./enrollment.service');
const notify = require('./notify.service');
const storage = require('./storage');
const { ErrorCode, PLANS, OFFERED_PLANS, RESERVATION_AMOUNT, VERIFICATION_SLA_HOURS } = require('./constants');
const { toAdminPaymentRow, toPaymentSummary } = require('./mappers');

const noBatch = () =>
    new AppError('No batch is open right now. We will notify you when the next batch opens.', 409, ErrorCode.NO_BATCH);
const utrUsed = () => new AppError('This UTR / transaction ID has already been submitted.', 409, ErrorCode.UTR_ALREADY_USED);

/**
 * The member's latest approved seat-reservation payment, or null. Not tied to the current batch:
 * a reservation carries over when an admin changes the member's batch. Only used while the
 * member is RESERVED (a lapsed reservation resets them to PENDING).
 */
function findReservation(studentId) {
    return AiPayment.findOne({ student: studentId, kind: 'RESERVATION', status: 'APPROVED' }).sort({ createdAt: -1 });
}

/** { plan, paid, balanceDue } for a reservation (paise). The balance is the plan price minus what was paid. */
function reservationSummary(reservation) {
    const planId = reservation?.plan && PLANS[reservation.plan] ? reservation.plan : OFFERED_PLANS[0];
    const paid = reservation?.amount ?? RESERVATION_AMOUNT;
    return { plan: planId, paid, balanceDue: Math.max(PLANS[planId].price - paid, 0) };
}

/** Reservation summary for a RESERVED student in their current batch, else null. */
async function reservationOf(current) {
    if (!current || current.student.status !== 'RESERVED') return null;
    return reservationSummary(await findReservation(current.student._id));
}

async function checkout(student) {
    const current = await enrollment.getCurrent(student);
    if (!current) throw noBatch();
    return {
        plans: OFFERED_PLANS.map((id) => PLANS[id]),
        upi: { vpa: config.aiProgram.upiVpa, payeeName: config.aiProgram.upiPayeeName },
        batchTitle: current.batch.title,
        verificationSlaHours: VERIFICATION_SLA_HOURS,
        /** Seat-hold amount on offer (paise). */
        reservationAmount: RESERVATION_AMOUNT,
        /** Set when the seat is reserved and the balance is what's left to pay. */
        reservation: await reservationOf(current),
    };
}

/**
 * Student submits UPI proof: plan, kind, utr, screenshot (and a college ID only if a plan requires one).
 * kind FULL pays the whole price, RESERVATION pays the seat-hold amount. A RESERVED student's
 * payment is always the BALANCE, whatever kind was sent.
 */
async function submit(student, { plan: planId, utr, kind = 'FULL' }, files) {
    const current = await enrollment.getCurrent(student);
    if (!current) throw noBatch();

    const access = enrollment.accessOf(current);
    if (access !== 'PAYMENT_REQUIRED' && access !== 'RESERVED') {
        throw new AppError(
            access === 'ACTIVE' ? 'Your payment is already verified.' : 'Your payment is already under verification.',
            409,
            ErrorCode.PAYMENT_ALREADY_SUBMITTED
        );
    }

    let plan;
    let amount;
    if (access === 'RESERVED') {
        const reservation = await reservationOf(current);
        kind = 'BALANCE';
        plan = PLANS[reservation.plan];
        amount = reservation.balanceDue;
        if (amount <= 0) throw new AppError('Nothing is left to pay. Please contact support.', 409);
    } else {
        if (!OFFERED_PLANS.includes(planId)) throw new AppError('This plan is no longer available. Please refresh the page and pay again.', 400);
        if (kind !== 'FULL' && kind !== 'RESERVATION') throw new AppError('Choose how you want to pay', 400);
        plan = PLANS[planId];
        amount = kind === 'RESERVATION' ? RESERVATION_AMOUNT : plan.price;
    }

    const screenshot = files.screenshot?.[0];
    const collegeId = files.collegeId?.[0];
    if (!screenshot) throw new AppError('Upload the payment screenshot', 400);
    storage.assertRealFileType(screenshot, 'Payment screenshot');
    const needsCollegeId = plan.requiresCollegeId && kind !== 'BALANCE';
    if (needsCollegeId) {
        if (!collegeId) throw new AppError('Upload your college ID', 400);
        storage.assertRealFileType(collegeId, 'College ID');
    }

    if (await AiPayment.exists({ utr })) throw utrUsed();

    const folder = `payments/${student._id}`;
    const savedScreenshot = await storage.save(screenshot, folder);
    const savedCollegeId = needsCollegeId && collegeId ? await storage.save(collegeId, folder) : null;

    try {
        const payment = await AiPayment.create({
            student: student._id,
            batch: current.batch._id,
            plan: plan.id,
            kind,
            amount,
            utr,
            screenshot: savedScreenshot,
            collegeId: savedCollegeId,
        });
        notify.paymentReceived(student, payment, current.batch);
        return toPaymentSummary(payment);
    } catch (error) {
        if (error.code === 11000) throw utrUsed();
        throw error;
    }
}

/* ---------------------------------------------------------------- admin */

async function adminList({ status = 'SUBMITTED', page = 1, limit = 20, search, batch, kind }) {
    const filter = { status };
    if (batch) filter.batch = batch;
    // older payments have no kind stored: they are FULL
    if (kind) filter.kind = kind === 'FULL' ? { $in: ['FULL', null] } : kind;
    if (search) {
        const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        const ids = await AiStudent.find({ $or: [{ name: rx }, { email: rx }, { whatsapp: rx }] }).distinct('_id');
        filter.$or = [{ utr: rx }, { student: { $in: ids } }];
    }

    const [rows, total] = await Promise.all([
        AiPayment.find(filter)
            // review queue: oldest first; history: newest first
            .sort({ createdAt: status === 'SUBMITTED' ? 1 : -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .populate('student', 'name email whatsapp profession')
            .populate('batch', 'title')
            .populate('reviewedBy', 'username'),
        AiPayment.countDocuments(filter),
    ]);
    return { data: rows.map(toAdminPaymentRow), page, limit, total, pages: Math.ceil(total / limit) || 1 };
}

/**
 * Approves the payment. A RESERVATION holds the seat (student RESERVED, paid features stay locked);
 * FULL or BALANCE gives the student full access.
 */
async function approve(paymentId, adminId) {
    const payment = await AiPayment.findOneAndUpdate(
        { _id: paymentId, status: 'SUBMITTED' },
        { status: 'APPROVED', reviewedBy: adminId, reviewedAt: new Date() },
        { new: true }
    );
    if (!payment) {
        const exists = await AiPayment.exists({ _id: paymentId });
        throw exists ? new AppError('This payment was already reviewed', 409) : new AppError('Payment not found', 404);
    }
    if (payment.kind === 'RESERVATION') {
        // never downgrade someone who is already fully paid
        await AiStudent.updateOne(
            { _id: payment.student, status: { $ne: 'ACTIVE' } },
            { batch: payment.batch, status: 'RESERVED', activatedAt: null }
        );
    } else {
        await AiStudent.updateOne(
            { _id: payment.student },
            { batch: payment.batch, status: 'ACTIVE', activatedAt: new Date() }
        );
    }
    notify.paymentConfirmed(payment);
    return payment;
}

async function reject(paymentId, adminId, reason) {
    const payment = await AiPayment.findOneAndUpdate(
        { _id: paymentId, status: 'SUBMITTED' },
        { status: 'REJECTED', rejectionReason: reason, reviewedBy: adminId, reviewedAt: new Date() },
        { new: true }
    );
    if (!payment) throw new AppError('Payment not found or already reviewed', 409);
    notify.paymentRejected(payment);
}

/** The stored proof for `kind` ('screenshot' | 'collegeId'), or 404. */
async function storedFile(paymentId, kind) {
    const payment = await AiPayment.findById(paymentId).select('screenshot collegeId');
    const stored = payment?.[kind];
    if (!stored) throw new AppError('File not found', 404);
    return stored;
}

module.exports = { checkout, submit, adminList, approve, reject, storedFile, findReservation, reservationSummary, reservationOf };
