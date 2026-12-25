const mongoose = require('mongoose');
const { PAYMENT_KINDS } = require('../../services/aiProgram/constants');

/** Where an uploaded proof lives (Cloudinary private asset or local disk in development). */
const storedFileSchema = new mongoose.Schema(
    {
        provider: { type: String, enum: ['cloudinary', 'local'], required: true },
        key: { type: String, required: true },
        format: { type: String, required: true },
        mimetype: { type: String, required: true },
    },
    { _id: false }
);

/** A manual UPI payment proof, reviewed by an admin in the Super Admin app. */
const aiPaymentSchema = new mongoose.Schema(
    {
        student: { type: mongoose.Schema.Types.ObjectId, ref: 'AiStudent', required: true },
        batch: { type: mongoose.Schema.Types.ObjectId, ref: 'AiBatch', required: true },
        plan: { type: String, enum: ['PROFESSIONAL', 'STUDENT'], required: true },
        /** FULL (whole price), RESERVATION (seat hold) or BALANCE (the rest after a reservation). Older payments are FULL. */
        kind: { type: String, enum: PAYMENT_KINDS, default: 'FULL' },
        /** Paise. */
        amount: { type: Number, required: true },
        currency: { type: String, default: 'INR' },
        /** UPI reference / transaction ID typed by the student. */
        utr: { type: String, required: true, unique: true, uppercase: true, trim: true },
        screenshot: { type: storedFileSchema, required: true },
        collegeId: { type: storedFileSchema, default: null },
        status: { type: String, enum: ['SUBMITTED', 'APPROVED', 'REJECTED'], default: 'SUBMITTED' },
        rejectionReason: { type: String, default: null },
        reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
        reviewedAt: { type: Date, default: null },
    },
    { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

aiPaymentSchema.index({ status: 1, createdAt: 1 });
aiPaymentSchema.index({ student: 1, createdAt: -1 });

module.exports = mongoose.model('AiPayment', aiPaymentSchema);
