const Joi = require('joi');
const { OTP_LENGTH, PLANS, PROFESSIONS } = require('../services/aiProgram/constants');

/**
 * WhatsApp number. Accepts Indian 10-digit numbers with or without +91, or any
 * international number in +<country><number> form. Output is E.164 (+919876543210).
 */
const whatsapp = Joi.string()
    .trim()
    .required()
    .custom((value, helpers) => {
        const v = value.replace(/[\s\-()]/g, '');
        if (!/^(?:(?:\+?91)?[6-9]\d{9}|\+[1-9]\d{7,14})$/.test(v)) return helpers.error('any.invalid');
        if (v.startsWith('+')) return v;
        if (v.length === 12 && v.startsWith('91')) return `+${v}`;
        return `+91${v}`;
    })
    .messages({ 'any.invalid': 'Enter a valid WhatsApp number', 'string.empty': 'Enter your WhatsApp number' });

const email = Joi.string()
    .trim()
    .lowercase()
    .email()
    .max(254)
    .required()
    .messages({ 'string.email': 'Enter a valid email', 'string.empty': 'Enter your email' });

const objectId = Joi.string().hex().length(24).messages({ 'string.hex': 'Invalid id', 'string.length': 'Invalid id' });
const url = Joi.string().trim().uri({ scheme: ['http', 'https'] }).max(500);
const nullableUrl = url.allow(null, '').empty('').default(null);

const register = Joi.object({
    name: Joi.string().trim().min(2).max(80).required().messages({ 'string.min': 'Enter your full name', 'string.empty': 'Enter your full name' }),
    email,
    whatsapp,
    profession: Joi.string().valid(...PROFESSIONS).required().messages({ 'any.only': 'Select your profession', 'any.required': 'Select your profession' }),
});

const requestOtp = Joi.object({ email });

const verifyOtp = Joi.object({
    email,
    code: Joi.string()
        .trim()
        .pattern(new RegExp(`^\\d{${OTP_LENGTH}}$`))
        .required()
        .messages({ 'string.pattern.base': `Enter the ${OTP_LENGTH}-digit code`, 'string.empty': `Enter the ${OTP_LENGTH}-digit code` }),
});

const submitPayment = Joi.object({
    plan: Joi.string().valid(...Object.keys(PLANS)).required().messages({ 'any.only': 'Choose a plan' }),
    utr: Joi.string()
        .trim()
        .uppercase()
        .pattern(/^[A-Z0-9]{6,30}$/)
        .required()
        .messages({ 'string.pattern.base': 'Enter the UTR / transaction ID from your UPI app' }),
});

const sessionId = Joi.object({ id: objectId.required() });

/* ---------------------------------------------------------------- admin */

const paginated = {
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
    search: Joi.string().trim().max(100).allow(''),
    batch: objectId.allow(''),
};

const listStudents = Joi.object({
    ...paginated,
    access: Joi.string().valid('ALL', 'ACTIVE', 'UNDER_REVIEW', 'PENDING', 'BLOCKED').default('ALL'),
});

const listPayments = Joi.object({
    ...paginated,
    status: Joi.string().valid('SUBMITTED', 'APPROVED', 'REJECTED').default('SUBMITTED'),
});

const idParam = Joi.object({ id: objectId.required() });
const fileParams = Joi.object({ id: objectId.required(), kind: Joi.string().valid('screenshot', 'collegeId').required() });
const sessionParams = Joi.object({ id: objectId.required(), sessionId: objectId.required() });

const rejectPayment = Joi.object({ reason: Joi.string().trim().min(3).max(300).required() });

const updateStudent = Joi.object({
    isBlocked: Joi.boolean(),
    batch: objectId,
}).min(1);

const batchStatus = Joi.string().valid('DRAFT', 'OPEN', 'LIVE', 'COMPLETED', 'CANCELLED');

const createBatch = Joi.object({
    title: Joi.string().trim().min(3).max(120).required(),
    slug: Joi.string()
        .trim()
        .lowercase()
        .min(3)
        .max(80)
        .pattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
        .required()
        .messages({ 'string.pattern.base': 'Slug: use lowercase letters, numbers and dashes' }),
    /** Day 1 of the program, e.g. "2027-01-01". */
    startDate: Joi.date().required(),
    /** Daily webinar start time in IST, 24h "HH:mm". */
    dailyStartTime: Joi.string()
        .pattern(/^([01]\d|2[0-3]):[0-5]\d$/)
        .required()
        .messages({ 'string.pattern.base': 'Daily start time: use HH:mm (24 hour)' }),
    sessionDurationMinutes: Joi.number().integer().min(15).max(480).default(90),
    seatLimit: Joi.number().integer().min(1).max(10000).default(500),
    whatsappGroupUrl: nullableUrl,
    status: batchStatus.default('DRAFT'),
});

const updateBatch = Joi.object({
    title: Joi.string().trim().min(3).max(120),
    seatLimit: Joi.number().integer().min(1).max(10000),
    whatsappGroupUrl: url.allow(null, ''),
    status: batchStatus,
})
    .min(1)
    .custom((value) => {
        // empty string clears the link
        if (value.whatsappGroupUrl === '') value.whatsappGroupUrl = null;
        return value;
    });

const updateSession = Joi.object({
    title: Joi.string().trim().min(2).max(120),
    meetingUrl: url.allow(null, ''),
    recordingUrl: url.allow(null, ''),
})
    .min(1)
    .custom((value) => {
        // empty string clears a link
        for (const k of ['meetingUrl', 'recordingUrl']) if (value[k] === '') value[k] = null;
        return value;
    });

module.exports = {
    register,
    requestOtp,
    verifyOtp,
    submitPayment,
    sessionId,
    listStudents,
    listPayments,
    idParam,
    fileParams,
    sessionParams,
    rejectPayment,
    updateStudent,
    createBatch,
    updateBatch,
    updateSession,
};
