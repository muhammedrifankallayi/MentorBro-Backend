const { AiBatch, AiPayment, AiStudent } = require('../../models/aiProgram');
const { AppError } = require('../../utils');
const { ErrorCode } = require('./constants');

/** Students holding a seat: fully paid or reserved. */
const SEAT_STATUSES = ['ACTIVE', 'RESERVED'];

/** A batch is closed to new students once it is LIVE/over or its start time has passed. */
function hasStarted(batch, now = new Date()) {
    return batch.status !== 'OPEN' && batch.status !== 'DRAFT' ? true : batch.startDate <= now;
}

/** Earliest OPEN batch that has not started yet and still has seats, or null. */
async function findNextOpenBatch() {
    const now = new Date();
    const candidates = await AiBatch.find({ status: 'OPEN', startDate: { $gt: now } })
        .sort({ startDate: 1 })
        .select('_id seatLimit');
    for (const batch of candidates) {
        const taken = await AiStudent.countDocuments({ batch: batch._id, status: { $in: SEAT_STATUSES } });
        if (taken < batch.seatLimit) return batch;
    }
    return null;
}

/** Puts the student in the next open batch (as PENDING). Returns the batch id or null. */
async function assignToNextBatch(studentId) {
    const batch = await findNextOpenBatch();
    if (!batch) return null;
    await AiStudent.updateOne({ _id: studentId }, { batch: batch._id, status: 'PENDING', activatedAt: null });
    return batch._id;
}

/**
 * The student's current batch + latest payment for it.
 * Students who registered while no batch was open, or who had not paid when their
 * batch started, are moved to the next open batch (one that has not started yet).
 * A student whose payment is waiting for review keeps their batch: the admin decides.
 * A RESERVED student who has not paid the balance when the batch starts loses the
 * reservation: they move to the next batch as PENDING (the seat-hold amount is forfeited).
 * @returns {Promise<{student, batch, latestPayment} | null>} null when no batch is available
 */
async function getCurrent(student) {
    let batch = student.batch ? await AiBatch.findById(student.batch) : null;
    let latestPayment = batch
        ? await AiPayment.findOne({ student: student._id, batch: batch._id }).sort({ createdAt: -1 })
        : null;

    const unpaidAndStarted =
        batch && student.status !== 'ACTIVE' && latestPayment?.status !== 'SUBMITTED' && hasStarted(batch);

    if (!batch || unpaidAndStarted) {
        const nextId = await assignToNextBatch(student._id);
        if (!nextId) {
            // nothing open: leave the started batch so the student isn't shown its sessions
            if (batch) {
                await AiStudent.updateOne({ _id: student._id }, { batch: null, status: 'PENDING', activatedAt: null });
                student.batch = null;
                student.status = 'PENDING';
            }
            return null;
        }
        student.batch = nextId;
        student.status = 'PENDING';
        student.activatedAt = null;
        batch = await AiBatch.findById(nextId);
        latestPayment = await AiPayment.findOne({ student: student._id, batch: nextId }).sort({ createdAt: -1 });
    }
    return { student, batch, latestPayment };
}

/**
 * 'NO_BATCH' | 'PAYMENT_REQUIRED' | 'UNDER_REVIEW' | 'RESERVED' | 'ACTIVE'
 * UNDER_REVIEW covers any submitted payment (full, reservation or balance: see latestPayment.kind).
 * RESERVED = seat held, balance due.
 */
function accessOf(current) {
    if (!current) return 'NO_BATCH';
    if (current.student.status === 'ACTIVE') return 'ACTIVE';
    if (current.latestPayment?.status === 'SUBMITTED') return 'UNDER_REVIEW';
    if (current.student.status === 'RESERVED') return 'RESERVED';
    return 'PAYMENT_REQUIRED';
}

/** Guards paid features (sessions, notes, group, history, certificate). */
async function requireActive(student) {
    const current = await getCurrent(student);
    if (!current || current.student.status !== 'ACTIVE') {
        throw new AppError('Complete the program payment to access this feature.', 403, ErrorCode.PAYMENT_REQUIRED);
    }
    return current;
}

module.exports = { SEAT_STATUSES, hasStarted, findNextOpenBatch, assignToNextBatch, getCurrent, accessOf, requireActive };
