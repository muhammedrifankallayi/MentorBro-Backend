const mongoose = require('mongoose');

/** One live class inside a batch. Created by the admin; dayNumber follows startsAt order. */
const aiSessionSchema = new mongoose.Schema({
    dayNumber: { type: Number, required: true, min: 1 },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    startsAt: { type: Date, required: true },
    durationMinutes: { type: Number, required: true, min: 15 },
    /** Teacher of this session (a Reviewer). */
    mentor: { type: mongoose.Schema.ObjectId, ref: 'Reviewer', default: null },
    /** What students learn in this session, shown as bullet points. */
    learningPoints: {
        type: [{ type: String, trim: true, maxlength: 200 }],
        default: [],
    },
    /** Zoom / Google Meet link. */
    meetingUrl: { type: String, default: null, trim: true },
    /** Unlisted YouTube link, added after the session. */
    recordingUrl: { type: String, default: null, trim: true },
    /** Google Drive (or any) link to this session's notes. */
    notesUrl: { type: String, default: null, trim: true },
    /** Set when the admin marks the session completed; notes unlock for paid students only then. */
    completedAt: { type: Date, default: null },
});

/**
 * One AI Master Class cohort.
 * New students join only an OPEN batch whose startDate is still in the future.
 * Once it starts (admin presses Start, or startDate passes) it becomes LIVE and is closed to new students.
 */
const aiBatchSchema = new mongoose.Schema(
    {
        slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
        title: { type: String, required: true, trim: true, maxlength: 120 },
        status: {
            type: String,
            enum: ['DRAFT', 'OPEN', 'LIVE', 'COMPLETED', 'CANCELLED'],
            default: 'DRAFT',
        },
        /** When the batch starts; joining closes at this moment. */
        startDate: { type: Date, required: true },
        /** End of the last session (startDate while there are no sessions). Kept in sync by the batch service. */
        endDate: { type: Date, required: true },
        /** When it actually went LIVE (Start button or startDate reached). */
        startedAt: { type: Date, default: null },
        seatLimit: { type: Number, required: true, min: 1 },
        whatsappGroupUrl: { type: String, default: null, trim: true },
        sessions: { type: [aiSessionSchema], default: [] },
    },
    { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

aiBatchSchema.index({ status: 1, startDate: 1 });

module.exports = mongoose.model('AiBatch', aiBatchSchema);
