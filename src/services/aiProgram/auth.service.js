const jwt = require('jsonwebtoken');
const { AiStudent } = require('../../models/aiProgram');
const { AppError } = require('../../utils');
const config = require('../../config');
const otp = require('./otp.service');
const enrollment = require('./enrollment.service');
const notify = require('./notify.service');
const { ErrorCode } = require('./constants');

const TOKEN_ROLE = 'ai_student';

const alreadyRegistered = () =>
    new AppError('An account with this email or WhatsApp number already exists. Please log in.', 409, ErrorCode.ALREADY_REGISTERED);

/**
 * Step 1 of registration. The account is created only after the email is
 * verified, so nobody can block an address they don't own.
 */
async function startRegistration(data) {
    const existing = await AiStudent.exists({ $or: [{ email: data.email }, { whatsapp: data.whatsapp }] });
    if (existing) throw alreadyRegistered();
    return otp.issue(data.email, 'REGISTER', data, data.name);
}

async function startLogin(email) {
    const student = await AiStudent.findOne({ email }).select('name').lean();
    if (!student) {
        throw new AppError('No account found for this email. Please create an account.', 404, ErrorCode.NOT_REGISTERED);
    }
    return otp.issue(email, 'LOGIN', null, student.name);
}

/** Step 2 for both flows: verify the code and return a session token. */
async function verify(email, code) {
    const used = await otp.consume(email, code);

    let student;
    if (used.purpose === 'REGISTER') {
        const { name, whatsapp, profession } = used.payload || {};
        try {
            student = await AiStudent.create({ name, email, whatsapp, profession });
        } catch (error) {
            if (error.code === 11000) throw alreadyRegistered();
            throw error;
        }
        student.batch = await enrollment.assignToNextBatch(student._id);
        notify.registrationComplete(student);
    } else {
        student = await AiStudent.findOne({ email });
        if (!student) throw new AppError('No account found for this email.', 404, ErrorCode.NOT_REGISTERED);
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
