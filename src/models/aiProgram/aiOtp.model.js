const mongoose = require('mongoose');

/** One-time email codes. Registration data waits here until the email is verified. */
const aiOtpSchema = new mongoose.Schema(
    {
        email: { type: String, required: true, lowercase: true, trim: true },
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

aiOtpSchema.index({ email: 1, createdAt: -1 });
// MongoDB removes old codes by itself one day after creation.
aiOtpSchema.index({ createdAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

module.exports = mongoose.model('AiOtp', aiOtpSchema);
