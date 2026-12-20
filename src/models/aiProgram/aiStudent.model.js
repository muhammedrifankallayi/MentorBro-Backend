const mongoose = require('mongoose');

/**
 * A student of the AI Master Class (yourmentorbro.com webinar program).
 * Separate from the mentorship `Student` model: no password, logs in with a
 * WhatsApp OTP, and belongs to one 10-day AiBatch at a time.
 */
const aiStudentSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true, maxlength: 80 },
        // optional: registration asks only for the WhatsApp number (no unique index, so many can be empty)
        email: { type: String, lowercase: true, trim: true },
        /** E.164, e.g. +919876543210. Used for OTP login. */
        whatsapp: { type: String, required: true, unique: true, trim: true },
        profession: { type: String, required: true, trim: true },

        /** Current batch. Unpaid students are moved to the next batch when theirs ends. */
        batch: { type: mongoose.Schema.Types.ObjectId, ref: 'AiBatch', default: null },
        /** PENDING until an admin approves the payment for the current batch. */
        status: { type: String, enum: ['PENDING', 'ACTIVE'], default: 'PENDING' },
        activatedAt: { type: Date, default: null },

        certificateNo: { type: String, default: null },
        certificateIssuedAt: { type: Date, default: null },

        isBlocked: { type: Boolean, default: false },
        /** Bumped on logout; tokens carrying an older version stop working. */
        tokenVersion: { type: Number, default: 0 },
    },
    { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

aiStudentSchema.index({ batch: 1, status: 1 });
aiStudentSchema.index({ certificateNo: 1 }, { unique: true, partialFilterExpression: { certificateNo: { $type: 'string' } } });
aiStudentSchema.index({ createdAt: -1 });

module.exports = mongoose.model('AiStudent', aiStudentSchema);
