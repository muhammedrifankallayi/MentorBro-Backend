const { AiWebinar } = require('../../models/aiProgram');
const { AppError } = require('../../utils');
const { sessionState, JOIN_EARLY_MINUTES } = require('./schedule');
const { iso } = require('./mappers');

/** 'UPCOMING' | 'LIVE' (joinable: 15 min before start until the end) | 'COMPLETED' */
const stateOf = (w, now = new Date()) => sessionState(w.startsAt, w.durationMinutes, now);

function toPortalWebinar(w, now = new Date()) {
    return {
        id: String(w._id),
        speakerName: w.speakerName,
        speakerRole: w.speakerRole,
        experienceYears: w.experienceYears,
        topic: w.topic,
        description: w.description || '',
        startsAt: iso(w.startsAt),
        durationMinutes: w.durationMinutes,
        state: stateOf(w, now),
        /** When the Join button turns on. */
        joinOpensAt: iso(new Date(w.startsAt.getTime() - JOIN_EARLY_MINUTES * 60000)),
        hasMeetingLink: Boolean(w.meetingUrl),
    };
}

function toAdminWebinar(w) {
    return { ...toPortalWebinar(w), meetingUrl: w.meetingUrl, isPublished: w.isPublished };
}

/* ---------------------------------------------------------------- admin */

async function adminList() {
    return (await AiWebinar.find().sort({ startsAt: -1 })).map(toAdminWebinar);
}

async function create(input) {
    return toAdminWebinar(await AiWebinar.create(input));
}

async function update(id, input) {
    const w = await AiWebinar.findByIdAndUpdate(id, input, { new: true, runValidators: true });
    if (!w) throw new AppError('Webinar not found', 404);
    return toAdminWebinar(w);
}

async function remove(id) {
    const w = await AiWebinar.findByIdAndDelete(id);
    if (!w) throw new AppError('Webinar not found', 404);
}

/* ---------------------------------------------------------------- students (free: no payment needed) */

/** Next webinar (live or upcoming, soonest first) + all past ones (newest first). */
async function portalList() {
    const now = new Date();
    const all = await AiWebinar.find({ isPublished: true }).sort({ startsAt: 1 });
    const upcoming = all.filter((w) => stateOf(w, now) !== 'COMPLETED');
    const past = all.filter((w) => stateOf(w, now) === 'COMPLETED').reverse();
    return {
        next: upcoming[0] ? toPortalWebinar(upcoming[0], now) : null,
        upcoming: upcoming.map((w) => toPortalWebinar(w, now)),
        past: past.map((w) => toPortalWebinar(w, now)),
    };
}

/** The meeting link, only while the webinar is open to join. */
async function join(id) {
    const w = await AiWebinar.findOne({ _id: id, isPublished: true });
    if (!w) throw new AppError('Webinar not found', 404);
    const state = stateOf(w);
    if (state === 'UPCOMING') {
        throw new AppError(`Joining opens ${JOIN_EARLY_MINUTES} minutes before the webinar starts.`, 409);
    }
    if (state === 'COMPLETED') throw new AppError('This webinar has ended.', 409);
    if (!w.meetingUrl) throw new AppError('The webinar link will be shared shortly. Please try again in a minute.', 409);
    return { meetingUrl: w.meetingUrl };
}

module.exports = { adminList, create, update, remove, portalList, join };
