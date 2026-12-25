const crypto = require('crypto');
const { AiAttendance, AiStudent } = require('../../models/aiProgram');
const { AppError } = require('../../utils');
const config = require('../../config');
const enrollment = require('./enrollment.service');
const payments = require('./payment.service');
const transfers = require('./transfer.service');
const { sessionState } = require('./schedule');
const { renderCertificatePdf } = require('./certificate.pdf');
const { toPaymentSummary, toUser, toMentor, iso } = require('./mappers');

/** Profile + access state; drives the whole home screen. */
async function me(student) {
    const current = await enrollment.getCurrent(student);
    return {
        user: toUser(student),
        access: enrollment.accessOf(current),
        batch: current
            ? {
                  id: String(current.batch._id),
                  title: current.batch.title,
                  startDate: iso(current.batch.startDate),
                  endDate: iso(current.batch.endDate),
              }
            : null,
        latestPayment: current?.latestPayment ? toPaymentSummary(current.latestPayment) : null,
        /** { plan, paid, balanceDue } while the seat is reserved and the balance is unpaid (also while the balance is under review). */
        reservation: await payments.reservationOf(current),
        /** transfer (latest batch change), batchRequest, canRequestBatchChange */
        ...(await transfers.memberInfo(student, current)),
    };
}

/** The batch's sessions; titles, teacher and learning points are visible to everyone. */
async function sessions(student) {
    const current = await enrollment.getCurrent(student);
    if (!current) return [];
    await current.batch.populate('sessions.mentor', 'fullName username');
    const unlocked = current.student.status === 'ACTIVE';

    const attended = new Set(
        (await AiAttendance.find({ student: student._id, batch: current.batch._id }).distinct('session')).map(String)
    );

    // days attended in an earlier batch before a batch change
    const carried = transfers.carriedDays(student);

    const now = new Date();
    return [...current.batch.sessions]
        .sort((a, b) => a.dayNumber - b.dayNumber)
        .map((s) => ({
            id: String(s._id),
            dayNumber: s.dayNumber,
            title: s.title,
            startsAt: iso(s.startsAt),
            durationMinutes: s.durationMinutes,
            mentor: toMentor(s.mentor)?.name ?? null,
            learningPoints: s.learningPoints || [],
            state: sessionState(s.startsAt, s.durationMinutes, now),
            unlocked,
            attended: attended.has(String(s._id)),
            /** Title of the earlier batch where this day was attended (counts for the certificate), else null. */
            attendedIn: !attended.has(String(s._id)) && carried.has(s.dayNumber) ? carried.get(s.dayNumber) : null,
            hasRecording: Boolean(s.recordingUrl),
            recordingUrl: unlocked ? s.recordingUrl : null,
            completed: Boolean(s.completedAt),
            hasNotes: Boolean(s.notesUrl),
            // notes open only for paid students, and only after the admin marks the session completed
            notesUrl: unlocked && s.completedAt ? s.notesUrl || null : null,
        }));
}

/** Records attendance and returns the meeting link while the session is live. */
async function join(student, sessionId) {
    const { batch } = await enrollment.requireActive(student);
    await batch.populate('sessions.mentor', 'googleMeetLink');
    const session = batch.sessions.id(sessionId);
    if (!session) throw new AppError('Session not found', 404);
    // the session's own link, else the teacher's Google Meet link
    const meetingUrl = session.meetingUrl || session.mentor?.googleMeetLink || null;

    const state = sessionState(session.startsAt, session.durationMinutes);
    if (state !== 'LIVE') {
        throw new AppError(
            state === 'UPCOMING'
                ? 'This session has not started yet. You can join 15 minutes before it starts.'
                : 'This session has ended. You can see it in Session History.',
            409
        );
    }
    if (!meetingUrl) {
        throw new AppError('The meeting link will be shared shortly. Please try again in a minute.', 409);
    }

    // re-joining is fine: one attendance per session
    await AiAttendance.updateOne(
        { student: student._id, session: session._id },
        { $setOnInsert: { batch: batch._id, joinedAt: new Date() } },
        { upsert: true }
    );
    return { meetingUrl };
}

async function group(student) {
    const { batch } = await enrollment.requireActive(student);
    return { whatsappGroupUrl: batch.whatsappGroupUrl };
}

/** Attendance counts by day number across batches, so days attended before a batch change still count. */
async function certificateStatus(student) {
    const { batch } = await enrollment.requireActive(student);
    const days = new Set(await transfers.attendedDaysIn(student._id, batch));
    const here = days.size;
    for (const day of transfers.carriedDays(student).keys()) days.add(day);
    const attended = days.size;
    const totalSessions = batch.sessions.length;
    const required = Math.min(config.aiProgram.certMinSessions, totalSessions);
    return {
        eligible: totalSessions > 0 && attended >= required,
        attended,
        /** Of `attended`, days that were attended in an earlier batch. */
        carriedOver: attended - here,
        required,
        totalSessions,
        certificateNo: student.certificateNo,
    };
}

/** Issues the certificate on first download, then always returns the same one. */
async function certificatePdf(student) {
    const status = await certificateStatus(student);
    if (!status.eligible) {
        throw new AppError(
            `Attend at least ${status.required} sessions to unlock your certificate (${status.attended} so far).`,
            403
        );
    }
    const { batch } = await enrollment.requireActive(student);

    if (!student.certificateNo) {
        const certificateNo = `MB-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        await AiStudent.updateOne(
            { _id: student._id, certificateNo: null },
            { certificateNo, certificateIssuedAt: new Date() }
        );
        const fresh = await AiStudent.findById(student._id).select('certificateNo certificateIssuedAt');
        student.certificateNo = fresh.certificateNo;
        student.certificateIssuedAt = fresh.certificateIssuedAt;
    }

    const pdf = await renderCertificatePdf({
        studentName: student.name,
        batchTitle: batch.title,
        startDate: batch.startDate,
        endDate: batch.endDate,
        certificateNo: student.certificateNo,
        issuedAt: student.certificateIssuedAt,
    });
    return { fileName: `MentorBro-Certificate-${student.certificateNo}.pdf`, pdf };
}

module.exports = { me, sessions, join, group, certificateStatus, certificatePdf };
