const { AppError, catchAsync } = require('../utils');
const config = require('../config');
const { studentFromToken } = require('../services/aiProgram/auth.service');
const { ErrorCode } = require('../services/aiProgram/constants');

/** Reads one cookie from the raw header (the app has no cookie-parser). */
function readCookie(header, name) {
    if (!header) return undefined;
    for (const part of header.split(';')) {
        const eq = part.indexOf('=');
        if (eq !== -1 && part.slice(0, eq).trim() === name) return decodeURIComponent(part.slice(eq + 1).trim());
    }
    return undefined;
}

const sessionToken = (req) => readCookie(req.headers.cookie, config.aiProgram.sessionCookie);

/**
 * AI Master Class students: session JWT in an httpOnly cookie set by
 * /ai-program/auth/verify. Puts the student document on req.aiStudent.
 */
const protectAiStudent = catchAsync(async (req, res, next) => {
    const token = sessionToken(req);
    const student = token ? await studentFromToken(token) : null;
    if (!student) {
        // expired / logged out / unknown token: drop the cookie so the app shows the login page
        if (token) clearSessionCookie(res);
        return next(new AppError('Please log in to continue.', 401, 'AI_SESSION_REQUIRED'));
    }
    if (student.isBlocked) {
        clearSessionCookie(res);
        return next(new AppError('Your account has been blocked. Please contact support.', 403, ErrorCode.ACCOUNT_BLOCKED));
    }
    req.aiStudent = student;
    next();
});

function setSessionCookie(res, token, expiresAt) {
    res.cookie(config.aiProgram.sessionCookie, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        expires: expiresAt,
    });
}

function clearSessionCookie(res) {
    res.clearCookie(config.aiProgram.sessionCookie, { path: '/' });
}

module.exports = { protectAiStudent, sessionToken, setSessionCookie, clearSessionCookie };
