const { AiBatch, AiStudent } = require('../../models/aiProgram');
const { AppError } = require('../../utils');
const { planSessions } = require('./schedule');
const { toBatchDetail, toBatchSummary, toSession } = require('./mappers');

/** Paid (ACTIVE) students per batch id. */
async function seatCounts(batchIds) {
    const rows = await AiStudent.aggregate([
        { $match: { batch: { $in: batchIds }, status: 'ACTIVE' } },
        { $group: { _id: '$batch', count: { $sum: 1 } } },
    ]);
    return new Map(rows.map((r) => [String(r._id), r.count]));
}

async function list() {
    const batches = await AiBatch.find().sort({ startDate: -1 });
    const counts = await seatCounts(batches.map((b) => b._id));
    return batches.map((b) => toBatchSummary(b, counts.get(String(b._id)) || 0));
}

async function get(id) {
    const batch = await AiBatch.findById(id);
    if (!batch) throw new AppError('Batch not found', 404);
    const counts = await seatCounts([batch._id]);
    return toBatchDetail(batch, counts.get(String(batch._id)) || 0);
}

/** Creates the batch together with its 10 daily sessions. */
async function create(input) {
    const sessions = planSessions(new Date(input.startDate), input.dailyStartTime, input.sessionDurationMinutes);
    const last = sessions[sessions.length - 1];
    try {
        const batch = await AiBatch.create({
            slug: input.slug,
            title: input.title,
            status: input.status,
            seatLimit: input.seatLimit,
            whatsappGroupUrl: input.whatsappGroupUrl || null,
            startDate: sessions[0].startsAt,
            endDate: new Date(last.startsAt.getTime() + last.durationMinutes * 60000),
            sessions,
        });
        return toBatchDetail(batch, 0);
    } catch (error) {
        if (error.code === 11000) throw new AppError(`A batch with slug "${input.slug}" already exists`, 409);
        throw error;
    }
}

async function update(id, input) {
    const batch = await AiBatch.findByIdAndUpdate(id, input, { new: true, runValidators: true });
    if (!batch) throw new AppError('Batch not found', 404);
    const counts = await seatCounts([batch._id]);
    return toBatchSummary(batch, counts.get(String(batch._id)) || 0);
}

/** Zoom/Meet link before a session, YouTube recording link after it. */
async function updateSession(batchId, sessionId, input) {
    const set = Object.fromEntries(Object.entries(input).map(([k, v]) => [`sessions.$.${k}`, v]));
    const batch = await AiBatch.findOneAndUpdate(
        { _id: batchId, 'sessions._id': sessionId },
        { $set: set },
        { new: true, runValidators: true }
    );
    if (!batch) throw new AppError('Session not found', 404);
    return toSession(batch.sessions.id(sessionId));
}

module.exports = { list, get, create, update, updateSession };
