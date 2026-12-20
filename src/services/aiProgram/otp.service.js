const crypto = require('crypto');
const { AiOtp } = require('../../models/aiProgram');
const { AppError, logger } = require('../../utils');
const config = require('../../config');
const whapi = require('../../utils/whapi');
const { ErrorCode, OTP_LENGTH } = require('./constants');

const OTP_TTL_SECONDS = 5 * 60;
const MAX_ATTEMPTS = 5;
const MAX_SENDS_PER_WINDOW = 3;
const SEND_WINDOW_MS = 10 * 60 * 1000;

const hash = (whatsapp, code) =>
    crypto.createHmac('sha256', config.jwt.secret).update(`ai-otp:${whatsapp}:${code}`).digest('hex');

/**
 * Delivers the code (AI_OTP_DELIVERY):
 * - 'whatsapp': sent by Whapi (utils/whapi.js); use this in production.
 * - 'console': logged and returned to the app (auto-fill); development only.
 */
async function deliver(whatsapp, code) {
    const mode = config.aiProgram.otpDelivery;
    if (mode === 'whatsapp') {
        const to = `${whatsapp.replace(/\D/g, '')}@s.whatsapp.net`; // E.164 -> Whapi chat id
        const body =
            `*${code}* is your Mentor Bro AI Master Class login code.\n\n` +
            `It expires in ${OTP_TTL_SECONDS / 60} minutes. Do not share it with anyone.`;
        try {
            await whapi.sendTextMessage(to, body);
        } catch (err) {
            logger.error(`[AI program] OTP WhatsApp send failed for ${whatsapp}: ${err.message}`);
            throw new AppError('Could not send the code on WhatsApp. Please check the number and try again.', 502);
        }
        return { exposesCode: false };
    }
    if (mode === 'console') {
        if (process.env.NODE_ENV === 'production') {
            // never hand out codes in production: anyone could log in as anyone
            throw new AppError('Login codes cannot be sent right now. Please contact support.', 503);
        }
        logger.info(`[AI program] OTP for ${whatsapp}: ${code}`);
        return { exposesCode: true };
    }
    throw new AppError(`Unknown AI_OTP_DELIVERY "${mode}"`, 500);
}

async function issue(whatsapp, purpose, payload = null) {
    const recent = await AiOtp.countDocuments({
        whatsapp,
        createdAt: { $gt: new Date(Date.now() - SEND_WINDOW_MS) },
    });
    if (recent >= MAX_SENDS_PER_WINDOW) {
        throw new AppError('Too many codes requested. Please try again in 10 minutes.', 429, ErrorCode.OTP_RATE_LIMITED);
    }

    const code = crypto.randomInt(0, 10 ** OTP_LENGTH).toString().padStart(OTP_LENGTH, '0');

    // only the newest code is valid
    await AiOtp.updateMany({ whatsapp, consumedAt: null }, { consumedAt: new Date() });
    await AiOtp.create({
        whatsapp,
        purpose,
        payload,
        codeHash: hash(whatsapp, code),
        expiresAt: new Date(Date.now() + OTP_TTL_SECONDS * 1000),
    });

    const { exposesCode } = await deliver(whatsapp, code);
    return { whatsapp, expiresInSeconds: OTP_TTL_SECONDS, ...(exposesCode ? { devCode: code } : {}) };
}

/** Returns the consumed OTP document, or throws OTP_INVALID. */
async function consume(whatsapp, code) {
    const invalid = (message) => new AppError(message, 400, ErrorCode.OTP_INVALID);

    const otp = await AiOtp.findOne({ whatsapp, consumedAt: null, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
    if (!otp || otp.attempts >= MAX_ATTEMPTS) {
        throw invalid('This code has expired. Please request a new one.');
    }

    const expected = Buffer.from(otp.codeHash, 'hex');
    const actual = Buffer.from(hash(whatsapp, code), 'hex');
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
