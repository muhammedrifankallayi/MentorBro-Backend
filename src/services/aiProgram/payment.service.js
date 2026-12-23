const { AiPayment, AiStudent } = require('../../models/aiProgram');
const { AppError } = require('../../utils');
const config = require('../../config');
const enrollment = require('./enrollment.service');
const notify = require('./notify.service');
const storage = require('./storage');
const { ErrorCode, PLANS, OFFERED_PLANS, VERIFICATION_SLA_HOURS } = require('./constants');
const { toAdminPaymentRow, toPaymentSummary } = require('./mappers');

const noBatch = () =>
    new AppError('No batch is open right now. We will notify you when the next batch opens.', 409, ErrorCode.NO_BATCH);
const utrUsed = () => new AppError('This UTR / transaction ID has already been submitted.', 409, ErrorCode.UTR_ALREADY_USED);

async function checkout(student) {
    const current = await enrollment.getCurrent(student);
    if (!current) throw noBatch();
    return {
        plans: OFFERED_PLANS.map((id) => PLANS[id]),
        upi: { vpa: config.aiProgram.upiVpa, payeeName: config.aiProgram.upiPayeeName },
        batchTitle: current.batch.title,
        verificationSlaHours: VERIFICATION_SLA_HOURS,
    };
}

/** Student submits UPI proof: plan, utr, screenshot (and a college ID only if a plan requires one). */
async function submit(student, { plan: planId, utr }, files) {
    const current = await enrollment.getCurrent(student);
    if (!current) throw noBatch();

    const access = enrollment.accessOf(current);
    if (access !== 'PAYMENT_REQUIRED') {
        throw new AppError(
            access === 'ACTIVE' ? 'Your payment is already verified.' : 'Your payment is already under verification.',
            409,
            ErrorCode.PAYMENT_ALREADY_SUBMITTED
        );
    }

    if (!OFFERED_PLANS.includes(planId)) throw new AppError('This plan is no longer available. Please refresh the page and pay again.', 400);
    const plan = PLANS[planId];
    const screenshot = files.screenshot?.[0];
    const collegeId = files.collegeId?.[0];
    if (!screenshot) throw new AppError('Upload the payment screenshot', 400);
    storage.assertRealFileType(screenshot, 'Payment screenshot');
    if (plan.requiresCollegeId) {
        if (!collegeId) throw new AppError('Upload your college ID', 400);
        storage.assertRealFileType(collegeId, 'College ID');
    }

    if (await AiPayment.exists({ utr })) throw utrUsed();

    const folder = `payments/${student._id}`;
    const savedScreenshot = await storage.save(screenshot, folder);
    const savedCollegeId = plan.requiresCollegeId && collegeId ? await storage.save(collegeId, folder) : null;

    try {
        const payment = await AiPayment.create({
            student: student._id,
            batch: current.batch._id,
            plan: plan.id,
            amount: plan.price,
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

async function adminList({ status = 'SUBMITTED', page = 1, limit = 20, search, batch }) {
    const filter = { status };
    if (batch) filter.batch = batch;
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

/** Approves the payment and gives the student full access. */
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
    await AiStudent.updateOne(
        { _id: payment.student },
        { batch: payment.batch, status: 'ACTIVE', activatedAt: new Date() }
    );
    notify.paymentConfirmed(payment);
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

module.exports = { checkout, submit, adminList, approve, reject, storedFile };
