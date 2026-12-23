/**
 * Public: the website's registration form (yourmentorbro.com/register) calls this after
 * saving to Google Sheets, to send the pre-registration confirmation email.
 *
 * Anyone can call it, so it is guarded against being used to spam people:
 * - at most 5 requests per IP per hour,
 * - a hidden "website" field that people leave empty and bots fill in (silently ignored),
 * - at most one email per address per 24 hours.
 * The email is sent in the background; the reply does not wait for it.
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const config = require('../config');
const logger = require('../utils/logger');
const { sendEmail } = require('../utils/mailer');
const emails = require('../services/aiProgram/emails');

const router = express.Router();

const perIpLimit = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many requests. Please try again later.' },
});

const DAY_MS = 24 * 60 * 60 * 1000;
const EMAIL_RX = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
/** address -> time of the last email (one backend process, so memory is enough). */
const lastSent = new Map();

router.post('/', perIpLimit, (req, res) => {
    const accepted = () => res.status(202).json({ success: true });
    const { email, website } = req.body || {};

    if (website) return accepted(); // spam trap filled: pretend it worked

    const address = String(email || '').trim().toLowerCase();
    if (address.length > 254 || !EMAIL_RX.test(address)) {
        return res.status(400).json({ success: false, message: 'Enter a valid email address' });
    }
    if (!config.aiProgram.memberEmails) return accepted();

    const now = Date.now();
    for (const [key, at] of lastSent) if (now - at > DAY_MS) lastSent.delete(key);
    if (lastSent.has(address)) return accepted();
    lastSent.set(address, now);

    sendEmail({ to: address, ...emails.registrationComplete() })
        .then(() => logger.info(`[pre-registration] confirmation email sent to ${address}`))
        .catch((err) => {
            lastSent.delete(address);
            logger.error(`[pre-registration] confirmation email to ${address} failed: ${err.message}`);
        });
    return accepted();
});

module.exports = router;
