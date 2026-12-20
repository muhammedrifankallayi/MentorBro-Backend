const { CURRICULUM, PROGRAM_DAYS } = require('./constants');

/** India Standard Time is UTC+05:30 all year (no daylight saving). */
const IST_OFFSET_MINUTES = 330;

/** Students can open the meeting link this many minutes before the start. */
const JOIN_EARLY_MINUTES = 15;

/**
 * Daily webinar schedule for a batch: one session per day for PROGRAM_DAYS
 * consecutive days, each starting at `dailyStartTime` IST.
 * @param {Date} startDate calendar date of day 1 (only its UTC Y-M-D is used)
 * @param {string} dailyStartTime "HH:mm" in IST
 */
function planSessions(startDate, dailyStartTime, durationMinutes, days = PROGRAM_DAYS) {
    const [hours, minutes] = dailyStartTime.split(':').map(Number);
    const y = startDate.getUTCFullYear();
    const m = startDate.getUTCMonth();
    const d = startDate.getUTCDate();

    return Array.from({ length: days }, (_, i) => ({
        dayNumber: i + 1,
        title: CURRICULUM[i] || `Day ${i + 1}`,
        startsAt: new Date(Date.UTC(y, m, d + i, hours, minutes) - IST_OFFSET_MINUTES * 60000),
        durationMinutes,
    }));
}

/** 'UPCOMING' | 'LIVE' | 'COMPLETED' */
function sessionState(startsAt, durationMinutes, now = new Date()) {
    const opens = startsAt.getTime() - JOIN_EARLY_MINUTES * 60000;
    const ends = startsAt.getTime() + durationMinutes * 60000;
    if (now.getTime() < opens) return 'UPCOMING';
    if (now.getTime() <= ends) return 'LIVE';
    return 'COMPLETED';
}

module.exports = { planSessions, sessionState, JOIN_EARLY_MINUTES, IST_OFFSET_MINUTES };
