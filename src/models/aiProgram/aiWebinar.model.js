const mongoose = require('mongoose');

/** A free webinar, open to every registered student (paid or not). Past ones are shown as alumni proof. */
const aiWebinarSchema = new mongoose.Schema(
    {
        speakerName: { type: String, required: true, trim: true, maxlength: 80 },
        /** e.g. "Software Engineer" */
        speakerRole: { type: String, required: true, trim: true, maxlength: 80 },
        experienceYears: { type: Number, min: 0, max: 50, default: null },
        topic: { type: String, required: true, trim: true, maxlength: 160 },
        description: { type: String, trim: true, maxlength: 1000, default: '' },
        startsAt: { type: Date, required: true },
        durationMinutes: { type: Number, required: true, min: 15, max: 480, default: 60 },
        /** Zoom / Meet link; given to students only while the webinar is live. */
        meetingUrl: { type: String, trim: true, default: null },
        /** Hidden webinars are not shown to students. */
        isPublished: { type: Boolean, default: true },
    },
    { timestamps: true }
);

aiWebinarSchema.index({ isPublished: 1, startsAt: -1 });

module.exports = mongoose.model('AiWebinar', aiWebinarSchema);
