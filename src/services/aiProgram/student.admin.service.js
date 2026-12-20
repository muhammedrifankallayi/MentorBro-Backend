const mongoose = require('mongoose');
const { AiAttendance, AiBatch, AiPayment, AiStudent } = require('../../models/aiProgram');
const { AppError } = require('../../utils');
const { iso, toAdminPaymentRow } = require('./mappers');

/** Latest payment status per student, for the list's "Payment" column. */
async function latestPayments(studentIds) {
    const rows = await AiPayment.aggregate([
        { $match: { student: { $in: studentIds } } },
        { $sort: { createdAt: -1 } },
        { $group: { _id: '$student', status: { $first: '$status' }, plan: { $first: '$plan' }, amount: { $first: '$amount' } } },
    ]);
    return new Map(rows.map((r) => [String(r._id), r]));
}

function toRow(s, payment) {
    return {
        id: String(s._id),
        name: s.name,
        email: s.email,
        whatsapp: s.whatsapp,
        profession: s.profession,
        status: s.status,
        isBlocked: s.isBlocked,
        batch: s.batch ? { id: String(s.batch._id), title: s.batch.title } : null,
        payment: payment ? { status: payment.status, plan: payment.plan, amount: payment.amount } : null,
        certificateNo: s.certificateNo,
        activatedAt: iso(s.activatedAt),
        createdAt: iso(s.createdAt),
    };
}

/**
 * Students list for Super Admin.
 * access: ALL | ACTIVE (paid) | UNDER_REVIEW (proof submitted) | PENDING (not paid yet) | BLOCKED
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
    if (access === 'UNDER_REVIEW' || access === 'PENDING') {
        filter.status = 'PENDING';
        const reviewing = await AiPayment.find({ status: 'SUBMITTED' }).distinct('student');
        filter._id = access === 'UNDER_REVIEW' ? { $in: reviewing } : { $nin: reviewing };
    }

    const [students, total] = await Promise.all([
        AiStudent.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('batch', 'title'),
        AiStudent.countDocuments(filter),
    ]);
    const payments = await latestPayments(students.map((s) => s._id));
    return {
        data: students.map((s) => toRow(s, payments.get(String(s._id)))),
        page,
        limit,
        total,
        pages: Math.ceil(total / limit) || 1,
    };
}

async function detail(id) {
    const student = await AiStudent.findById(id).populate('batch', 'title startDate endDate sessions');
    if (!student) throw new AppError('Student not found', 404);

    const [payments, attendance] = await Promise.all([
        AiPayment.find({ student: student._id }).sort({ createdAt: -1 }).populate('batch', 'title').populate('reviewedBy', 'username'),
        AiAttendance.find({ student: student._id }).sort({ joinedAt: 1 }),
    ]);
    const sessionsById = new Map((student.batch?.sessions || []).map((s) => [String(s._id), s]));
    const latest = payments[0];

    return {
        ...toRow(student, latest && { status: latest.status, plan: latest.plan, amount: latest.amount }),
        payments: payments.map((p) => toAdminPaymentRow({ ...p.toObject(), student })),
        attendance: attendance.map((a) => {
            const s = sessionsById.get(String(a.session));
            return { sessionId: String(a.session), dayNumber: s?.dayNumber ?? null, title: s?.title ?? null, joinedAt: iso(a.joinedAt) };
        }),
        totalSessions: student.batch?.sessions?.length ?? 0,
    };
}

/** Block / unblock, or move the student to another batch. */
async function update(id, { isBlocked, batch }) {
    const student = await AiStudent.findById(id);
    if (!student) throw new AppError('Student not found', 404);

    if (typeof isBlocked === 'boolean') {
        student.isBlocked = isBlocked;
        // blocking also ends their open sessions
        if (isBlocked) student.tokenVersion += 1;
    }
    if (batch && String(batch) !== String(student.batch)) {
        if (!(await AiBatch.exists({ _id: batch }))) throw new AppError('Batch not found', 404);
        // paid students keep their access in the new batch
        student.batch = batch;
    }
    await student.save();
    return detail(id);
}

/** Numbers for the AI Program dashboard cards. */
async function overview() {
    const [totalStudents, activeStudents, underReview, blocked, openBatches, revenue] = await Promise.all([
        AiStudent.countDocuments(),
        AiStudent.countDocuments({ status: 'ACTIVE' }),
        AiPayment.countDocuments({ status: 'SUBMITTED' }),
        AiStudent.countDocuments({ isBlocked: true }),
        AiBatch.countDocuments({ status: { $in: ['OPEN', 'LIVE'] } }),
        AiPayment.aggregate([{ $match: { status: 'APPROVED' } }, { $group: { _id: null, total: { $sum: '$amount' } } }]),
    ]);
    return {
        totalStudents,
        activeStudents,
        pendingPayment: totalStudents - activeStudents,
        paymentsToVerify: underReview,
        blocked,
        openBatches,
        /** Paise. */
        revenue: revenue[0]?.total || 0,
    };
}

module.exports = { list, detail, update, overview, isObjectId: (v) => mongoose.isValidObjectId(v) };
