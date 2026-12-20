const jwt = require('jsonwebtoken');
const { AiStudent } = require('../../models/aiProgram');
const { AppError } = require('../../utils');
const config = require('../../config');
const otp = require('./otp.service');
const enrollment = require('./enrollment.service');
const { ErrorCode } = require('./constants');

const TOKEN_ROLE = 'ai_student';

const alreadyRegistered = () =>
    new AppError('An account with this WhatsApp number or email already exists. Please log in.', 409, ErrorCode.ALREADY_REGISTERED);

/**
 * Step 1 of registration. The account is created only after the WhatsApp
 * number is verified, so nobody can block a number they don't own.
 */
async function startRegistration(data) {
    const existing = await AiStudent.exists({ $or: [{ whatsapp: data.whatsapp }, { email: data.email }] });
    if (existing) throw alreadyRegistered();
    return otp.issue(data.whatsapp, 'REGISTER', data);
}

async function startLogin(whatsapp) {
    const student = await AiStudent.exists({ whatsapp });
    if (!student) {
        throw new AppError('No account found for this number. Please create an account.', 404, ErrorCode.NOT_REGISTERED);
    }
    return otp.issue(whatsapp, 'LOGIN');
}

/** Step 2 for both flows: verify the code and return a session token. */
async function verify(whatsapp, code) {
    const used = await otp.consume(whatsapp, code);

    let student;
    if (used.purpose === 'REGISTER') {
        const { name, email, profession } = used.payload || {};
        try {
            student = await AiStudent.create({ name, email, whatsapp, profession });
        } catch (error) {
            if (error.code === 11000) throw alreadyRegistered();
            throw error;
        }
        await enrollment.assignToNextBatch(student._id);
    } else {
        student = await AiStudent.findOne({ whatsapp });
        if (!student) throw new AppError('No account found for this number.', 404, ErrorCode.NOT_REGISTERED);
    }
    if (student.isBlocked) throw new AppError('Your account has been blocked. Please contact support.', 403, ErrorCode.ACCOUNT_BLOCKED);

    const days = config.aiProgram.sessionDays;
    const token = jwt.sign({ id: String(student._id), role: TOKEN_ROLE, v: student.tokenVersion }, config.jwt.secret, {
        expiresIn: `${days}d`,
    });
    return { token, expiresAt: new Date(Date.now() + days * 86400000) };
}

/** Ends every session of this student (tokens carry the version). */
async function logout(studentId) {
    await AiStudent.updateOne({ _id: studentId }, { $inc: { tokenVersion: 1 } });
}

/** Resolves a session token to the student, or null. */
async function studentFromToken(token) {
    let decoded;
    try {
        decoded = jwt.verify(token, config.jwt.secret);
    } catch {
        return null;
    }
    if (decoded.role !== TOKEN_ROLE) return null;
    const student = await AiStudent.findById(decoded.id);
    if (!student || student.tokenVersion !== decoded.v) return null;
    return student;
}

module.exports = { startRegistration, startLogin, verify, logout, studentFromToken, TOKEN_ROLE };
