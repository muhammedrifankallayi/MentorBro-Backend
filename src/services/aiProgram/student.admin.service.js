const mongoose = require('mongoose');
const { AiAttendance, AiBatch, AiPayment, AiStudent } = require('../../models/aiProgram');
const { AppError } = require('../../utils');
const { iso, toAdminPaymentRow } = require('./mappers');
const { reservationSummary } = require('./payment.service');

/** Latest payment status per student, for the list's "Payment" column. */
async function latestPayments(studentIds) {
    const rows = await AiPayment.aggregate([
        { $match: { student: { $in: studentIds } } },
        { $sort: { createdAt: -1 } },
        {
            $group: {
                _id: '$student',
                status: { $first: '$status' },
                plan: { $first: '$plan' },
                amount: { $first: '$amount' },
                kind: { $first: { $ifNull: ['$kind', 'FULL'] } },
            },
        },
    ]);
    return new Map(rows.map((r) => [String(r._id), r]));
}

/** Approved reservation per RESERVED student → { plan, paid, balanceDue }. */
async function reservations(students) {
    const reserved = students.filter((s) => s.status === 'RESERVED' && s.batch);
    if (!reserved.length) return new Map();
    const rows = await AiPayment.find({
        student: { $in: reserved.map((s) => s._id) },
        kind: 'RESERVATION',
        status: 'APPROVED',
    })
        .sort({ createdAt: -1 })
        .lean();
    const map = new Map();
    for (const s of reserved) {
        // latest approved reservation (it carries over a batch change)
        const row = rows.find((r) => String(r.student) === String(s._id));
        map.set(String(s._id), reservationSummary(row));
    }
    return map;
}

function toRow(s, payment, reservation = null) {
    return {
        id: String(s._id),
        name: s.name,
        email: s.email,
        whatsapp: s.whatsapp,
        profession: s.profession,
        status: s.status,
        isBlocked: s.isBlocked,
        batch: s.batch ? { id: String(s.batch._id), title: s.batch.title } : null,
        payment: payment ? { status: payment.status, plan: payment.plan, amount: payment.amount, kind: payment.kind || 'FULL' } : null,
        /** Partial payment: { plan, paid, balanceDue } while status is RESERVED. */
        reservation,
        /** Number of batch changes. */
        transfers: s.transfers?.length ?? 0,
        batchRequestPending: s.batchRequest?.status === 'PENDING',
        certificateNo: s.certificateNo,
        activatedAt: iso(s.activatedAt),
        createdAt: iso(s.createdAt),
    };
}

/**
 * Students list for Super Admin.
 * access: ALL | ACTIVE (paid) | RESERVED (seat reserved, balance due) | UNDER_REVIEW (proof submitted)
 *         | PENDING (not paid anything yet) | BLOCKED
 */
async function list({ page = 1, limit = 20, search, access = 'ALL', batch }) {
    const filter = {};
    if (batch) filter.batch = batch;
    if (search) {
        const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        filter.$or = [{ name: rx }, { email: rx }, { whatsapp: rx }];
    }
    if (access === 'BLOCKED') filter.isBlocked = true;
    if (access === 'ACTIVE') filter.status = 'ACTIVE';
    if (access === 'RESERVED') filter.status = 'RESERVED';
    if (access === 'UNDER_REVIEW' || access === 'PENDING') {
        const reviewing = await AiPayment.find({ status: 'SUBMITTED' }).distinct('student');
        if (access === 'UNDER_REVIEW') {
            // includes reserved members whose balance is under review
            filter.status = { $ne: 'ACTIVE' };
            filter._id = { $in: reviewing };
        } else {
            filter.status = 'PENDING';
            filter._id = { $nin: reviewing };
        }
    }

    const [students, total] = await Promise.all([
        AiStudent.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('batch', 'title'),
        AiStudent.countDocuments(filter),
    ]);
    const [payments, reserved] = await Promise.all([latestPayments(students.map((s) => s._id)), reservations(students)]);
    return {
        data: students.map((s) => toRow(s, payments.get(String(s._id)), reserved.get(String(s._id)) ?? null)),
        page,
        limit,
        total,
        pages: Math.ceil(total / limit) || 1,
    };
}

async function detail(id) {
    const student = await AiStudent.findById(id)
        .populate('batch', 'title startDate endDate sessions')
        .populate('transfers.by', 'username')
        .populate('batchRequest.batch', 'title startDate')
        .populate('batchRequest.reviewedBy', 'username');
    if (!student) throw new AppError('Student not found', 404);

    const [payments, attendance] = await Promise.all([
        AiPayment.find({ student: student._id }).sort({ createdAt: -1 }).populate('batch', 'title').populate('reviewedBy', 'username'),
        AiAttendance.find({ student: student._id }).sort({ joinedAt: 1 }),
    ]);
    const sessionsById = new Map((student.batch?.sessions || []).map((s) => [String(s._id), s]));
    const latest = payments[0];
    const reserved = await reservations([student]);

    return {
        ...toRow(
            student,
            latest && { status: latest.status, plan: latest.plan, amount: latest.amount, kind: latest.kind },
            reserved.get(String(student._id)) ?? null
        ),
        payments: payments.map((p) => toAdminPaymentRow({ ...p.toObject(), student })),
        attendance: attendance.map((a) => {
            const s = sessionsById.get(String(a.session));
            return { sessionId: String(a.session), dayNumber: s?.dayNumber ?? null, title: s?.title ?? null, joinedAt: iso(a.joinedAt) };
        }),
        totalSessions: student.batch?.sessions?.length ?? 0,
        /** Days attended in earlier batches (count towards the certificate). */
        carriedDays: [...new Set((student.transfers || []).flatMap((t) => t.attendedDays || []))].sort((a, b) => a - b),
        transferHistory: [...(student.transfers || [])].reverse().map((t) => ({
            id: String(t._id),
            fromTitle: t.fromTitle,
            toTitle: t.toTitle,
            reason: t.reason,
            attendedDays: t.attendedDays || [],
            requestedByMember: t.requestedByMember,
            by: t.by?.username ?? null,
            at: iso(t.at),
        })),
        batchRequest: student.batchRequest
            ? {
                  batch: student.batchRequest.batch
                      ? { id: String(student.batchRequest.batch._id), title: student.batchRequest.batch.title, startDate: iso(student.batchRequest.batch.startDate) }
                      : null,
                  reason: student.batchRequest.reason,
                  status: student.batchRequest.status,
                  rejectionReason: student.batchRequest.rejectionReason,
                  createdAt: iso(student.batchRequest.createdAt),
                  reviewedAt: iso(student.batchRequest.reviewedAt),
                  reviewedBy: student.batchRequest.reviewedBy?.username ?? null,
              }
            : null,
    };
}

/** Block / unblock. Batch changes go through transfer.service (history, payment, attendance). */
async function update(id, { isBlocked }) {
    const student = await AiStudent.findById(id);
    if (!student) throw new AppError('Student not found', 404);

    if (typeof isBlocked === 'boolean') {
        student.isBlocked = isBlocked;
        // blocking also ends their open sessions
        if (isBlocked) student.tokenVersion += 1;
    }
    await student.save();
    return detail(id);
}

/** Numbers for the AI Program dashboard cards. */
async function overview() {
    const [totalStudents, activeStudents, reservedStudents, underReview, blocked, openBatches, revenue, batchRequests] = await Promise.all([
        AiStudent.countDocuments(),
        AiStudent.countDocuments({ status: 'ACTIVE' }),
        AiStudent.countDocuments({ status: 'RESERVED' }),
        AiPayment.countDocuments({ status: 'SUBMITTED' }),
        AiStudent.countDocuments({ isBlocked: true }),
        AiBatch.countDocuments({ status: { $in: ['OPEN', 'LIVE'] } }),
        AiPayment.aggregate([{ $match: { status: 'APPROVED' } }, { $group: { _id: null, total: { $sum: '$amount' } } }]),
        AiStudent.countDocuments({ 'batchRequest.status': 'PENDING' }),
    ]);
    return {
        totalStudents,
        activeStudents,
        /** Seat reserved, balance still due. */
        reservedStudents,
        /** Not paid anything yet. */
        pendingPayment: totalStudents - activeStudents - reservedStudents,
        paymentsToVerify: underReview,
        blocked,
        openBatches,
        /** Member batch-change requests waiting for an admin. */
        batchRequests,
        /** Paise. */
        revenue: revenue[0]?.total || 0,
    };
}

module.exports = { list, detail, update, overview, isObjectId: (v) => mongoose.isValidObjectId(v) };
