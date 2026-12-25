const { AiAttendance, AiBatch, AiStudent } = require('../../models/aiProgram');
const Reviewer = require('../../models/reviewer.model');
const { AppError } = require('../../utils');
const { toBatchDetail, toBatchSummary, toSession, toTeacher } = require('./mappers');

const MENTOR_FIELDS = 'fullName username email googleMeetLink';

/**
 * OPEN batches whose start time has passed are LIVE: nobody new can join them.
 * Called before anything reads batch status, so no cron job is needed.
 */
async function promoteStarted(now = new Date()) {
    await AiBatch.updateMany({ status: 'OPEN', startDate: { $lte: now } }, [
        { $set: { status: 'LIVE', startedAt: { $ifNull: ['$startedAt', '$startDate'] } } },
    ]);
}

/** Seats taken per batch id: paid (ACTIVE) plus reserved students. */
async function seatCounts(batchIds) {
    const rows = await AiStudent.aggregate([
        { $match: { batch: { $in: batchIds }, status: { $in: ['ACTIVE', 'RESERVED'] } } },
        { $group: { _id: '$batch', count: { $sum: 1 } } },
    ]);
    return new Map(rows.map((r) => [String(r._id), r.count]));
}

async function findBatch(id) {
    const batch = await AiBatch.findById(id).populate('sessions.mentor', MENTOR_FIELDS);
    if (!batch) throw new AppError('Batch not found', 404);
    return batch;
}

async function detail(batch) {
    const counts = await seatCounts([batch._id]);
    return toBatchDetail(batch, counts.get(String(batch._id)) || 0);
}

/** dayNumber follows start time; endDate = end of the last session (or startDate). */
function normaliseSessions(batch) {
    batch.sessions.sort((a, b) => a.startsAt - b.startsAt);
    batch.sessions.forEach((s, i) => {
        s.dayNumber = i + 1;
    });
    const ends = batch.sessions.map((s) => s.startsAt.getTime() + s.durationMinutes * 60000);
    batch.endDate = new Date(Math.max(batch.startDate.getTime(), ...ends));
}

async function assertMentor(mentorId) {
    if (!mentorId) return;
    if (!(await Reviewer.exists({ _id: mentorId }))) throw new AppError('Teacher not found', 404);
}

async function list() {
    await promoteStarted();
    const batches = await AiBatch.find().sort({ startDate: -1 });
    const counts = await seatCounts(batches.map((b) => b._id));
    return batches.map((b) => toBatchSummary(b, counts.get(String(b._id)) || 0));
}

async function get(id) {
    await promoteStarted();
    return detail(await findBatch(id));
}

/** Creates an empty batch; the admin adds sessions afterwards. */
async function create(input) {
    if (input.status === 'OPEN' && new Date(input.startDate) <= new Date()) {
        throw new AppError('The start date must be in the future for an OPEN batch.', 400);
    }
    try {
        const batch = await AiBatch.create({
            slug: input.slug,
            title: input.title,
            status: input.status,
            seatLimit: input.seatLimit,
            whatsappGroupUrl: input.whatsappGroupUrl || null,
            startDate: input.startDate,
            endDate: input.startDate,
            sessions: [],
        });
        return toBatchDetail(batch, 0);
    } catch (error) {
        if (error.code === 11000) throw new AppError(`A batch with slug "${input.slug}" already exists`, 409);
        throw error;
    }
}

async function update(id, input) {
    const batch = await findBatch(id);
    if (input.startDate !== undefined) {
        if (batch.startedAt || ['LIVE', 'COMPLETED', 'CANCELLED'].includes(batch.status)) {
            throw new AppError('This batch has already started; its start date cannot change.', 409);
        }
        batch.startDate = input.startDate;
    }
    for (const k of ['title', 'seatLimit', 'whatsappGroupUrl', 'status']) {
        if (input[k] !== undefined) batch[k] = input[k];
    }
    if (batch.status === 'OPEN' && batch.startDate <= new Date()) {
        throw new AppError('Set a future start date to keep this batch OPEN, or press Start to begin it now.', 400);
    }
    if (batch.status === 'LIVE' && !batch.startedAt) batch.startedAt = new Date();
    normaliseSessions(batch);
    await batch.save();
    return detail(batch);
}

/**
 * "Start now": the batch goes LIVE immediately and stops taking new students.
 * Unpaid students in it are moved to the next open batch when they next open the app.
 */
async function start(id) {
    await promoteStarted();
    const batch = await findBatch(id);
    if (!['DRAFT', 'OPEN'].includes(batch.status)) {
        throw new AppError(`This batch is already ${batch.status.toLowerCase()}.`, 409);
    }
    const now = new Date();
    batch.status = 'LIVE';
    batch.startedAt = now;
    if (batch.startDate > now) batch.startDate = now;
    normaliseSessions(batch);
    await batch.save();
    return detail(batch);
}

async function addSession(batchId, input) {
    await assertMentor(input.mentor);
    const batch = await findBatch(batchId);
    batch.sessions.push({
        dayNumber: batch.sessions.length + 1,
        title: input.title,
        startsAt: input.startsAt,
        durationMinutes: input.durationMinutes,
        mentor: input.mentor || null,
        learningPoints: input.learningPoints || [],
        meetingUrl: input.meetingUrl || null,
        recordingUrl: input.recordingUrl || null,
        notesUrl: input.notesUrl || null,
        completedAt: input.completed ? new Date() : null,
    });
    normaliseSessions(batch);
    await batch.save();
    await batch.populate('sessions.mentor', MENTOR_FIELDS);
    return detail(batch);
}

async function updateSession(batchId, sessionId, input) {
    if (input.mentor !== undefined) await assertMentor(input.mentor);
    const batch = await findBatch(batchId);
    const session = batch.sessions.id(sessionId);
    if (!session) throw new AppError('Session not found', 404);
    for (const k of ['title', 'startsAt', 'durationMinutes', 'mentor', 'learningPoints', 'meetingUrl', 'recordingUrl', 'notesUrl']) {
        if (input[k] !== undefined) session[k] = input[k];
    }
    if (input.completed !== undefined) session.completedAt = input.completed ? session.completedAt || new Date() : null;
    normaliseSessions(batch);
    await batch.save();
    await batch.populate('sessions.mentor', MENTOR_FIELDS);
    return toSession(batch.sessions.id(sessionId));
}

async function removeSession(batchId, sessionId) {
    const batch = await findBatch(batchId);
    const session = batch.sessions.id(sessionId);
    if (!session) throw new AppError('Session not found', 404);
    if (await AiAttendance.exists({ session: session._id })) {
        throw new AppError('Students have already joined this session, so it cannot be deleted.', 409);
    }
    session.deleteOne();
    normaliseSessions(batch);
    await batch.save();
    return detail(batch);
}

/** Reviewers that can be picked as a session's teacher. */
async function teachers() {
    const rows = await Reviewer.find({ isActive: { $ne: false } })
        .select(MENTOR_FIELDS)
        .sort({ fullName: 1, username: 1 });
    return rows.map(toTeacher);
}

module.exports = { promoteStarted, list, get, create, update, start, addSession, updateSession, removeSession, teachers };
