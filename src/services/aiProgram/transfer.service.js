/**
 * Batch changes ("transfers") for members who can't continue their batch.
 *
 * - An admin moves a member from Super Admin, or approves the member's own request.
 * - Payment carries over: ACTIVE stays ACTIVE, RESERVED stays RESERVED (balance due before
 *   the new batch starts), a payment waiting for review moves to the new batch.
 * - Days attended in the old batch are kept on the transfer record and count towards the
 *   certificate (by day number), so the member only needs the remaining days.
 */
const { AiAttendance, AiBatch, AiPayment, AiStudent } = require('../../models/aiProgram');
const { AppError } = require('../../utils');
const enrollment = require('./enrollment.service');
const notify = require('./notify.service');
const { ErrorCode, MAX_TRANSFERS } = require('./constants');
const { iso } = require('./mappers');

const CLOSED = ['DRAFT', 'CANCELLED', 'COMPLETED'];
/** How long the member sees the "you've moved" notice. */
const NOTICE_MS = 14 * 24 * 60 * 60 * 1000;

async function seatsTaken(batchId) {
    return AiStudent.countDocuments({ batch: batchId, status: { $in: enrollment.SEAT_STATUSES } });
}

/** Day numbers the member attended in `batch` (batch needs `sessions`). */
async function attendedDaysIn(studentId, batch) {
    if (!batch) return [];
    const ids = new Set((await AiAttendance.find({ student: studentId, batch: batch._id }).distinct('session')).map(String));
    return batch.sessions
        .filter((s) => ids.has(String(s._id)))
        .map((s) => s.dayNumber)
        .sort((a, b) => a - b);
}

/** dayNumber → title of the earlier batch it was attended in (from all past transfers). */
function carriedDays(student) {
    const map = new Map();
    for (const t of student.transfers || []) {
        for (const day of t.attendedDays || []) if (!map.has(day)) map.set(day, t.fromTitle || 'your earlier batch');
    }
    return map;
}

/**
 * Moves a member to another batch.
 * @param {object} opts reason, adminId, force (skip the seat limit and transfer limit), requestedByMember
 */
async function transfer(studentId, targetId, { reason, adminId = null, force = false, requestedByMember = false }) {
    const student = await AiStudent.findById(studentId);
    if (!student) throw new AppError('Member not found', 404);
    const target = await AiBatch.findById(targetId);
    if (!target) throw new AppError('Batch not found', 404);

    if (String(student.batch) === String(target._id)) throw new AppError('The member is already in this batch', 400);
    if (CLOSED.includes(target.status)) throw new AppError(`Pick an open batch (this one is ${target.status.toLowerCase()}).`, 400);
    if (enrollment.hasStarted(target) && student.status !== 'ACTIVE') {
        // unpaid / reserved members would be moved straight out of a started batch again
        throw new AppError('Only fully paid members can join a batch that has already started. Pick an upcoming batch.', 400);
    }
    if (!force) {
        if (student.transfers.length >= MAX_TRANSFERS) {
            throw new AppError(
                `This member has already changed batch ${student.transfers.length} time(s). Tick "override" to move them again.`,
                409,
                ErrorCode.TRANSFER_LIMIT
            );
        }
        if ((await seatsTaken(target._id)) >= target.seatLimit) {
            throw new AppError(`${target.title} is full. Tick "override" to add the member anyway.`, 409, ErrorCode.SEATS_FULL);
        }
    }

    const from = student.batch ? await AiBatch.findById(student.batch).select('title sessions') : null;
    const attendedDays = await attendedDaysIn(student._id, from);

    // a payment waiting for review follows the member, so approving it applies to the new batch
    if (from) {
        await AiPayment.updateMany({ student: student._id, batch: from._id, status: 'SUBMITTED' }, { batch: target._id });
    }

    const entry = {
        from: from?._id ?? null,
        to: target._id,
        fromTitle: from?.title ?? null,
        toTitle: target.title,
        reason,
        attendedDays,
        requestedByMember,
        by: adminId,
        at: new Date(),
    };
    student.batch = target._id;
    student.transfers.push(entry);
    if (student.batchRequest?.status === 'PENDING') {
        student.batchRequest.status = 'APPROVED';
        student.batchRequest.reviewedAt = new Date();
        student.batchRequest.reviewedBy = adminId;
    }
    await student.save();

    notify.batchTransferred(student, entry, target);
    return entry;
}

/* ---------------------------------------------------------------- member */

/** Upcoming batches a member can ask to move to (open, not started, seats left, not their own). */
async function options(student) {
    const batches = await AiBatch.find({ status: 'OPEN', startDate: { $gt: new Date() }, _id: { $ne: student.batch } })
        .sort({ startDate: 1 })
        .select('title startDate endDate seatLimit');
    const rows = [];
    for (const b of batches) {
        const left = b.seatLimit - (await seatsTaken(b._id));
        if (left > 0) rows.push({ id: String(b._id), title: b.title, startDate: iso(b.startDate), endDate: iso(b.endDate), seatsLeft: left });
    }
    return rows;
}

/** Why the member can't ask for a change right now, or null when they can. */
function requestBlocker(student, access) {
    if (!student.batch) return 'You are not in a batch yet.';
    if (access !== 'ACTIVE' && access !== 'RESERVED') return 'You can ask for a batch change after your payment is verified.';
    if (student.batchRequest?.status === 'PENDING') return 'Your batch change request is already waiting for review.';
    if (student.transfers.length >= MAX_TRANSFERS) return 'You have already changed batch once. Please contact support on WhatsApp.';
    return null;
}

async function request(student, { batch, reason }) {
    const current = await enrollment.getCurrent(student);
    const blocker = requestBlocker(student, enrollment.accessOf(current));
    if (blocker) throw new AppError(blocker, 409);
    if (!(await options(student)).some((o) => o.id === String(batch))) {
        throw new AppError('This batch is not available any more. Please pick another one.', 400);
    }
    student.batchRequest = { batch, fromBatch: student.batch, reason, status: 'PENDING', createdAt: new Date() };
    await student.save();
}

async function cancelRequest(student) {
    if (student.batchRequest?.status !== 'PENDING') throw new AppError('There is no pending request to cancel', 409);
    student.batchRequest.status = 'CANCELLED';
    student.batchRequest.reviewedAt = new Date();
    await student.save();
}

/** Transfer + request info for /me. `current` comes from enrollment.getCurrent. */
async function memberInfo(student, current) {
    const last = student.transfers?.[student.transfers.length - 1];
    let batchRequest = null;
    if (student.batchRequest && student.batchRequest.status !== 'CANCELLED') {
        const b = await AiBatch.findById(student.batchRequest.batch).select('title startDate');
        batchRequest = {
            batch: b ? { id: String(b._id), title: b.title, startDate: iso(b.startDate) } : null,
            reason: student.batchRequest.reason,
            status: student.batchRequest.status,
            rejectionReason: student.batchRequest.rejectionReason,
            createdAt: iso(student.batchRequest.createdAt),
        };
    }
    return {
        /** The latest batch change: for two weeks, while the member is still in the batch they moved to. */
        transfer:
            last && current && String(last.to) === String(current.batch._id) && Date.now() - new Date(last.at).getTime() < NOTICE_MS
                ? { fromTitle: last.fromTitle, toTitle: last.toTitle, at: iso(last.at), attendedDays: last.attendedDays }
                : null,
        batchRequest,
        canRequestBatchChange: !requestBlocker(student, enrollment.accessOf(current)),
    };
}

/* ---------------------------------------------------------------- admin */

async function listRequests({ status = 'PENDING', page = 1, limit = 20 }) {
    const filter = { 'batchRequest.status': status };
    const [students, total] = await Promise.all([
        AiStudent.find(filter)
            .sort({ 'batchRequest.createdAt': status === 'PENDING' ? 1 : -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .populate('batch', 'title startDate sessions')
            .populate('batchRequest.batch', 'title startDate seatLimit status')
            .populate('batchRequest.fromBatch', 'title')
            .populate('batchRequest.reviewedBy', 'username'),
        AiStudent.countDocuments(filter),
    ]);

    const data = [];
    for (const s of students) {
        const r = s.batchRequest;
        const target = r.batch;
        data.push({
            student: { id: String(s._id), name: s.name, email: s.email, whatsapp: s.whatsapp, status: s.status },
            from: r.fromBatch ? { id: String(r.fromBatch._id), title: r.fromBatch.title } : null,
            to: target
                ? {
                      id: String(target._id),
                      title: target.title,
                      startDate: iso(target.startDate),
                      status: target.status,
                      seatsLeft: target.seatLimit - (await seatsTaken(target._id)),
                  }
                : null,
            attendedDays: s.batch ? await attendedDaysIn(s._id, s.batch) : [],
            transfers: s.transfers.length,
            reason: r.reason,
            status: r.status,
            rejectionReason: r.rejectionReason,
            createdAt: iso(r.createdAt),
            reviewedAt: iso(r.reviewedAt),
            reviewedBy: r.reviewedBy?.username ?? null,
        });
    }
    return { data, page, limit, total, pages: Math.ceil(total / limit) || 1 };
}

async function approveRequest(studentId, adminId, { force = false } = {}) {
    const student = await AiStudent.findById(studentId).select('batchRequest');
    if (!student) throw new AppError('Member not found', 404);
    if (student.batchRequest?.status !== 'PENDING') throw new AppError('This request was already handled', 409);
    return transfer(studentId, student.batchRequest.batch, {
        reason: student.batchRequest.reason,
        adminId,
        force,
        requestedByMember: true,
    });
}

async function rejectRequest(studentId, adminId, reason) {
    const student = await AiStudent.findOneAndUpdate(
        { _id: studentId, 'batchRequest.status': 'PENDING' },
        {
            'batchRequest.status': 'REJECTED',
            'batchRequest.rejectionReason': reason,
            'batchRequest.reviewedAt': new Date(),
            'batchRequest.reviewedBy': adminId,
        },
        { new: true }
    );
    if (!student) throw new AppError('Request not found or already handled', 409);
    notify.batchRequestRejected(student, reason);
}

module.exports = {
    transfer,
    carriedDays,
    attendedDaysIn,
    options,
    request,
    cancelRequest,
    memberInfo,
    listRequests,
    approveRequest,
    rejectRequest,
};
