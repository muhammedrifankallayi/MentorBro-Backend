const { AiBatch, AiPayment, AiStudent } = require('../../models/aiProgram');
const { AppError } = require('../../utils');
const { ErrorCode } = require('./constants');

/** Earliest OPEN batch that hasn't ended and still has seats, or null. */
async function findNextOpenBatch() {
    const candidates = await AiBatch.find({ status: 'OPEN', endDate: { $gt: new Date() } })
        .sort({ startDate: 1 })
        .select('_id seatLimit');
    for (const batch of candidates) {
        const taken = await AiStudent.countDocuments({ batch: batch._id, status: 'ACTIVE' });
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
 * The student's current batch + latest payment for it. Students who registered
 * while no batch was open, or whose unpaid batch has ended, are moved to the
 * next open batch.
 * @returns {Promise<{student, batch, latestPayment} | null>} null when no batch is available
 */
async function getCurrent(student) {
    let batch = student.batch ? await AiBatch.findById(student.batch) : null;
    let latestPayment = batch
        ? await AiPayment.findOne({ student: student._id, batch: batch._id }).sort({ createdAt: -1 })
        : null;

    const unpaidAndOver =
        batch && student.status === 'PENDING' && batch.endDate <= new Date() && latestPayment?.status !== 'SUBMITTED';

    if (!batch || unpaidAndOver) {
        const nextId = await assignToNextBatch(student._id);
        if (!nextId) return null;
        student.batch = nextId;
        student.status = 'PENDING';
        student.activatedAt = null;
        batch = await AiBatch.findById(nextId);
        latestPayment = await AiPayment.findOne({ student: student._id, batch: nextId }).sort({ createdAt: -1 });
    }
    return { student, batch, latestPayment };
}

/** 'NO_BATCH' | 'PAYMENT_REQUIRED' | 'UNDER_REVIEW' | 'ACTIVE' */
function accessOf(current) {
    if (!current) return 'NO_BATCH';
    if (current.student.status === 'ACTIVE') return 'ACTIVE';
    if (current.latestPayment?.status === 'SUBMITTED') return 'UNDER_REVIEW';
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

module.exports = { findNextOpenBatch, assignToNextBatch, getCurrent, accessOf, requireActive };
