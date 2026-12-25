const mongoose = require('mongoose');

/** One batch change (by an admin, or a member's request approved by an admin). */
const transferSchema = new mongoose.Schema(
    {
        from: { type: mongoose.Schema.Types.ObjectId, ref: 'AiBatch', default: null },
        to: { type: mongoose.Schema.Types.ObjectId, ref: 'AiBatch', required: true },
        /** Batch titles at the time of the move, so history reads well even if a batch is renamed. */
        fromTitle: { type: String, default: null },
        toTitle: { type: String, required: true },
        reason: { type: String, required: true, trim: true, maxlength: 300 },
        /** Day numbers attended in the old batch: they count towards the certificate. */
        attendedDays: { type: [Number], default: [] },
        /** True when the member asked for it (and an admin approved). */
        requestedByMember: { type: Boolean, default: false },
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
        at: { type: Date, default: Date.now },
    },
    { _id: true }
);

/** A member's request to move to another batch; an admin approves or rejects it. */
const batchRequestSchema = new mongoose.Schema(
    {
        batch: { type: mongoose.Schema.Types.ObjectId, ref: 'AiBatch', required: true },
        /** The batch they were in when they asked. */
        fromBatch: { type: mongoose.Schema.Types.ObjectId, ref: 'AiBatch', default: null },
        reason: { type: String, required: true, trim: true, maxlength: 300 },
        status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'], default: 'PENDING' },
        rejectionReason: { type: String, default: null },
        createdAt: { type: Date, default: Date.now },
        reviewedAt: { type: Date, default: null },
        reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    },
    { _id: false }
);

/**
 * A student of the AI Master Class (yourmentorbro.com webinar program).
 * Separate from the mentorship `Student` model: no password, logs in with an
 * email OTP, and belongs to one 10-day AiBatch at a time.
 */
const aiStudentSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true, maxlength: 80 },
        /** Verified by OTP; used to log in. Unique when set (older accounts may have none). */
        email: { type: String, lowercase: true, trim: true },
        /** E.164, e.g. +919876543210. Contact number for class updates (not verified). */
        whatsapp: { type: String, required: true, unique: true, trim: true },
        profession: { type: String, required: true, trim: true },

        /** Current batch. Unpaid students are moved to the next batch when theirs ends. */
        batch: { type: mongoose.Schema.Types.ObjectId, ref: 'AiBatch', default: null },
        /**
         * PENDING until an admin approves a payment for the current batch.
         * RESERVED: seat-hold amount approved, balance still due (paid features stay locked).
         * ACTIVE: fully paid.
         */
        status: { type: String, enum: ['PENDING', 'RESERVED', 'ACTIVE'], default: 'PENDING' },
        activatedAt: { type: Date, default: null },

        /** Batch changes, oldest first. */
        transfers: { type: [transferSchema], default: [] },
        /** Latest batch-change request (null when the member never asked). */
        batchRequest: { type: batchRequestSchema, default: null },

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
aiStudentSchema.index({ 'batchRequest.status': 1, 'batchRequest.createdAt': 1 });

aiStudentSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });

module.exports = mongoose.model('AiStudent', aiStudentSchema);
