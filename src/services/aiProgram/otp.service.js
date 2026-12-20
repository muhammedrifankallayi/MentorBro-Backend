const crypto = require('crypto');
const { AiOtp } = require('../../models/aiProgram');
const { AppError, logger } = require('../../utils');
const config = require('../../config');
const { sendEmail } = require('../../utils/mailer');
const { ErrorCode, OTP_LENGTH, PROGRAM_NAME } = require('./constants');

const OTP_TTL_SECONDS = 5 * 60;
const MAX_ATTEMPTS = 5;
const MAX_SENDS_PER_WINDOW = 3;
const SEND_WINDOW_MS = 10 * 60 * 1000;

const hash = (email, code) =>
    crypto.createHmac('sha256', config.jwt.secret).update(`ai-otp:${email}:${code}`).digest('hex');

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function otpEmail(code, name) {
    const minutes = OTP_TTL_SECONDS / 60;
    const hello = name ? `Hi ${escapeHtml(name)},` : 'Hi,';
    const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#0b1f3a">
      <p style="margin:0 0 4px;font-size:12px;font-weight:bold;letter-spacing:2px;color:#f5a623;text-transform:uppercase">Mentor Bro · ${PROGRAM_NAME}</p>
      <h2 style="margin:0 0 16px;font-size:22px">Your verification code</h2>
      <p style="margin:0 0 16px;line-height:1.6;color:#475569">${hello} use this code to continue:</p>
      <p style="margin:0 0 16px;padding:16px;background:#f1f5f9;border-radius:12px;text-align:center;font-size:32px;font-weight:bold;letter-spacing:10px">${code}</p>
      <p style="margin:0 0 4px;line-height:1.6;color:#475569">It expires in ${minutes} minutes. Do not share it with anyone.</p>
      <p style="margin:24px 0 0;font-size:12px;color:#94a3b8">If you didn't request this, you can ignore this email.</p>
    </div>`;
    const text = `${hello}\n\nYour Mentor Bro ${PROGRAM_NAME} code is ${code}.\nIt expires in ${minutes} minutes. Do not share it with anyone.`;
    return { subject: `${code} is your Mentor Bro verification code`, html, text };
}

/**
 * Delivers the code (AI_OTP_DELIVERY):
 * - 'email': sent with the backend mailer (utils/mailer.js); use this in production.
 * - 'console': logged and returned to the app (auto-fill); development only.
 */
async function deliver(email, code, name) {
    const mode = config.aiProgram.otpDelivery;
    if (mode === 'email') {
        try {
            await sendEmail({ to: email, toName: name, ...otpEmail(code, name) });
        } catch (err) {
            logger.error(`[AI program] OTP email failed for ${email}: ${err.message}`);
            throw new AppError('Could not send the code to your email. Please check the address and try again.', 502);
        }
        return { exposesCode: false };
    }
    if (mode === 'console') {
        if (process.env.NODE_ENV === 'production') {
            // never hand out codes in production: anyone could log in as anyone
            throw new AppError('Login codes cannot be sent right now. Please contact support.', 503);
        }
        logger.info(`[AI program] OTP for ${email}: ${code}`);
        return { exposesCode: true };
    }
    throw new AppError(`Unknown AI_OTP_DELIVERY "${mode}"`, 500);
}

/** Creates a code for this email and sends it. `name` is only used in the greeting. */
async function issue(email, purpose, payload = null, name = null) {
    const recent = await AiOtp.countDocuments({
        email,
        createdAt: { $gt: new Date(Date.now() - SEND_WINDOW_MS) },
    });
    if (recent >= MAX_SENDS_PER_WINDOW) {
        throw new AppError('Too many codes requested. Please try again in 10 minutes.', 429, ErrorCode.OTP_RATE_LIMITED);
    }

    const code = crypto.randomInt(0, 10 ** OTP_LENGTH).toString().padStart(OTP_LENGTH, '0');

    // only the newest code is valid
    await AiOtp.updateMany({ email, consumedAt: null }, { consumedAt: new Date() });
    await AiOtp.create({
        email,
        purpose,
        payload,
        codeHash: hash(email, code),
        expiresAt: new Date(Date.now() + OTP_TTL_SECONDS * 1000),
    });

    const { exposesCode } = await deliver(email, code, name);
    return { email, expiresInSeconds: OTP_TTL_SECONDS, ...(exposesCode ? { devCode: code } : {}) };
}

/** Returns the consumed OTP document, or throws OTP_INVALID. */
async function consume(email, code) {
    const invalid = (message) => new AppError(message, 400, ErrorCode.OTP_INVALID);

    const otp = await AiOtp.findOne({ email, consumedAt: null, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
    if (!otp || otp.attempts >= MAX_ATTEMPTS) {
        throw invalid('This code has expired. Please request a new one.');
    }

    const expected = Buffer.from(otp.codeHash, 'hex');
    const actual = Buffer.from(hash(email, code), 'hex');
    if (!crypto.timingSafeEqual(expected, actual)) {
        await AiOtp.updateOne({ _id: otp._id }, { $inc: { attempts: 1 } });
        throw invalid('Incorrect code. Please check and try again.');
    }

    // conditional update so the same code can't be used twice in parallel
    const { modifiedCount } = await AiOtp.updateOne({ _id: otp._id, consumedAt: null }, { consumedAt: new Date() });
    if (modifiedCount === 0) throw invalid('This code was already used.');
    return otp;
}

module.exports = { issue, consume, OTP_TTL_SECONDS };
