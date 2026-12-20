const mongoose = require('mongoose');

/** Recorded when a student opens a live session's meeting link. */
const aiAttendanceSchema = new mongoose.Schema(
    {
        student: { type: mongoose.Schema.Types.ObjectId, ref: 'AiStudent', required: true },
        batch: { type: mongoose.Schema.Types.ObjectId, ref: 'AiBatch', required: true },
        session: { type: mongoose.Schema.Types.ObjectId, required: true },
        joinedAt: { type: Date, default: Date.now },
    },
    { timestamps: false }
);

aiAttendanceSchema.index({ student: 1, session: 1 }, { unique: true });
aiAttendanceSchema.index({ batch: 1, student: 1 });

module.exports = mongoose.model('AiAttendance', aiAttendanceSchema);
