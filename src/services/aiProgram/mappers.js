/** Shapes sent to the web app and the Super Admin app. */

const { PLANS } = require('./constants');

const iso = (d) => (d ? new Date(d).toISOString() : null);

function toUser(student) {
    return {
        id: String(student._id),
        name: student.name,
        email: student.email ?? null,
        whatsapp: student.whatsapp,
        profession: student.profession,
        role: 'STUDENT',
    };
}

function toPaymentSummary(p) {
    return {
        id: String(p._id),
        plan: p.plan,
        /** FULL | RESERVATION | BALANCE (older payments are FULL). */
        kind: p.kind || 'FULL',
        amount: p.amount,
        /** Full plan price, so a reservation can show what is still due. */
        planPrice: PLANS[p.plan]?.price ?? null,
        utr: p.utr,
        status: p.status,
        rejectionReason: p.rejectionReason,
        submittedAt: iso(p.createdAt),
        reviewedAt: iso(p.reviewedAt),
    };
}

/** Reviewer shown as a session's teacher. */
function toTeacher(r) {
    return {
        id: String(r._id),
        name: r.fullName || r.username,
        username: r.username,
        email: r.email ?? null,
        meetLink: r.googleMeetLink || null,
    };
}

/** `mentor` populated → { id, name }; not populated (or teacher deleted) → id only / null. */
function toMentor(m) {
    if (!m) return null;
    if (m._id && (m.fullName !== undefined || m.username !== undefined)) {
        return { id: String(m._id), name: m.fullName || m.username, meetLink: m.googleMeetLink || null };
    }
    return { id: String(m), name: null, meetLink: null };
}

function toSession(s) {
    return {
        id: String(s._id),
        dayNumber: s.dayNumber,
        title: s.title,
        startsAt: iso(s.startsAt),
        durationMinutes: s.durationMinutes,
        mentor: toMentor(s.mentor),
        learningPoints: s.learningPoints || [],
        meetingUrl: s.meetingUrl,
        recordingUrl: s.recordingUrl,
        notesUrl: s.notesUrl || null,
        completed: Boolean(s.completedAt),
        completedAt: iso(s.completedAt),
    };
}

function toBatchSummary(b, seatsTaken = 0) {
    return {
        id: String(b._id),
        slug: b.slug,
        title: b.title,
        status: b.status,
        startDate: iso(b.startDate),
        endDate: iso(b.endDate),
        startedAt: iso(b.startedAt),
        /** True while new students are put in this batch. */
        acceptingStudents: b.status === 'OPEN' && new Date(b.startDate) > new Date(),
        seatLimit: b.seatLimit,
        seatsTaken,
        whatsappGroupUrl: b.whatsappGroupUrl,
        sessionCount: b.sessions ? b.sessions.length : 0,
    };
}

function toBatchDetail(b, seatsTaken = 0) {
    return {
        ...toBatchSummary(b, seatsTaken),
        sessions: [...b.sessions].sort((x, y) => x.dayNumber - y.dayNumber).map(toSession),
    };
}

/** Payment row for the admin queue (student + batch populated). */
function toAdminPaymentRow(p) {
    const s = p.student || {};
    const b = p.batch || {};
    return {
        ...toPaymentSummary(p),
        student: { id: String(s._id || ''), name: s.name, email: s.email, whatsapp: s.whatsapp, profession: s.profession },
        batch: { id: String(b._id || ''), title: b.title },
        hasCollegeId: Boolean(p.collegeId),
        reviewedBy: p.reviewedBy && p.reviewedBy.username ? p.reviewedBy.username : null,
    };
}

module.exports = { iso, toUser, toPaymentSummary, toTeacher, toMentor, toSession, toBatchSummary, toBatchDetail, toAdminPaymentRow };
