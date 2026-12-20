const mongoose = require('mongoose');

/** One live webinar day inside a batch (day 1..10). */
const aiSessionSchema = new mongoose.Schema({
    dayNumber: { type: Number, required: true, min: 1 },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    startsAt: { type: Date, required: true },
    durationMinutes: { type: Number, required: true, min: 15 },
    /** Zoom / Google Meet link. */
    meetingUrl: { type: String, default: null, trim: true },
    /** Unlisted YouTube link, added after the session. */
    recordingUrl: { type: String, default: null, trim: true },
});

/** One 10-day AI Master Class cohort. Two start each month. */
const aiBatchSchema = new mongoose.Schema(
    {
        slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
        title: { type: String, required: true, trim: true, maxlength: 120 },
        status: {
            type: String,
            enum: ['DRAFT', 'OPEN', 'LIVE', 'COMPLETED', 'CANCELLED'],
            default: 'DRAFT',
        },
        startDate: { type: Date, required: true },
        endDate: { type: Date, required: true },
        seatLimit: { type: Number, required: true, min: 1 },
        whatsappGroupUrl: { type: String, default: null, trim: true },
        sessions: { type: [aiSessionSchema], default: [] },
    },
    { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

aiBatchSchema.index({ status: 1, startDate: 1 });

module.exports = mongoose.model('AiBatch', aiBatchSchema);
