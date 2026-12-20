/** Shapes sent to the web app and the Super Admin app. */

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
        amount: p.amount,
        utr: p.utr,
        status: p.status,
        rejectionReason: p.rejectionReason,
        submittedAt: iso(p.createdAt),
        reviewedAt: iso(p.reviewedAt),
    };
}

function toSession(s) {
    return {
        id: String(s._id),
        dayNumber: s.dayNumber,
        title: s.title,
        startsAt: iso(s.startsAt),
        durationMinutes: s.durationMinutes,
        meetingUrl: s.meetingUrl,
        recordingUrl: s.recordingUrl,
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

module.exports = { iso, toUser, toPaymentSummary, toSession, toBatchSummary, toBatchDetail, toAdminPaymentRow };
