const mongoose = require('mongoose');

/** One-time WhatsApp codes. Registration data waits here until the number is verified. */
const aiOtpSchema = new mongoose.Schema(
    {
        whatsapp: { type: String, required: true },
        purpose: { type: String, enum: ['REGISTER', 'LOGIN'], required: true },
        codeHash: { type: String, required: true },
        /** Registration form data for REGISTER codes. */
        payload: { type: mongoose.Schema.Types.Mixed, default: null },
        attempts: { type: Number, default: 0 },
        expiresAt: { type: Date, required: true },
        consumedAt: { type: Date, default: null },
    },
    { timestamps: true }
);

aiOtpSchema.index({ whatsapp: 1, createdAt: -1 });
// MongoDB removes old codes by itself one day after creation.
aiOtpSchema.index({ createdAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

module.exports = mongoose.model('AiOtp', aiOtpSchema);
