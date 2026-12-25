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
    /** BALANCE is decided by the server for reserved members, so only these two can be chosen. */
    kind: Joi.string().valid('FULL', 'RESERVATION').default('FULL').messages({ 'any.only': 'Choose how you want to pay' }),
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
    access: Joi.string().valid('ALL', 'ACTIVE', 'RESERVED', 'UNDER_REVIEW', 'PENDING', 'BLOCKED').default('ALL'),
});

const listPayments = Joi.object({
    ...paginated,
    status: Joi.string().valid('SUBMITTED', 'APPROVED', 'REJECTED').default('SUBMITTED'),
    kind: Joi.string().valid('FULL', 'RESERVATION', 'BALANCE').allow(''),
});

const idParam = Joi.object({ id: objectId.required() });
const fileParams = Joi.object({ id: objectId.required(), kind: Joi.string().valid('screenshot', 'collegeId').required() });
const sessionParams = Joi.object({ id: objectId.required(), sessionId: objectId.required() });

const rejectPayment = Joi.object({ reason: Joi.string().trim().min(3).max(300).required() });

const updateStudent = Joi.object({
    isBlocked: Joi.boolean(),
}).min(1);

const reasonText = Joi.string().trim().min(5).max(300).required().messages({
    'string.min': 'Please write a short reason (at least 5 characters)',
    'string.empty': 'Please write a short reason',
    'any.required': 'Please write a short reason',
});

/** Admin moves a member. force skips the seat limit and the one-change limit. */
const transferStudent = Joi.object({
    batch: objectId.required(),
    reason: reasonText,
    force: Joi.boolean().default(false),
});

/** Member asks to move to another batch. */
const batchRequest = Joi.object({ batch: objectId.required(), reason: reasonText });

const listBatchRequests = Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
    status: Joi.string().valid('PENDING', 'APPROVED', 'REJECTED').default('PENDING'),
});

const approveBatchRequest = Joi.object({ force: Joi.boolean().default(false) });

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
    /** Date and time the batch starts (ISO); joining closes then. */
    startDate: Joi.date().iso().required(),
    seatLimit: Joi.number().integer().min(1).max(10000).default(500),
    whatsappGroupUrl: nullableUrl,
    status: Joi.string().valid('DRAFT', 'OPEN').default('OPEN'),
});

const updateBatch = Joi.object({
    title: Joi.string().trim().min(3).max(120),
    startDate: Joi.date().iso(),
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

const sessionFields = {
    title: Joi.string().trim().min(2).max(120),
    startsAt: Joi.date().iso(),
    durationMinutes: Joi.number().integer().min(15).max(480),
    /** Reviewer id; null = no teacher yet. */
    mentor: objectId.allow(null, ''),
    learningPoints: Joi.array().items(Joi.string().trim().min(1).max(200)).max(20),
    meetingUrl: url.allow(null, ''),
    recordingUrl: url.allow(null, ''),
    notesUrl: url.allow(null, ''),
    /** true = mark completed (unlocks notes), false = undo */
    completed: Joi.boolean(),
};

/** empty strings clear links / teacher */
const clearEmpty = (value) => {
    for (const k of ['meetingUrl', 'recordingUrl', 'notesUrl', 'mentor']) if (value[k] === '') value[k] = null;
    return value;
};

const createSession = Joi.object({
    ...sessionFields,
    title: sessionFields.title.required(),
    startsAt: sessionFields.startsAt.required(),
    durationMinutes: sessionFields.durationMinutes.default(90),
}).custom(clearEmpty);

const updateSession = Joi.object(sessionFields).min(1).custom(clearEmpty);

const webinarFields = {
    speakerName: Joi.string().trim().min(2).max(80),
    speakerRole: Joi.string().trim().min(2).max(80),
    experienceYears: Joi.number().integer().min(0).max(50).allow(null),
    topic: Joi.string().trim().min(3).max(160),
    description: Joi.string().trim().max(1000).allow(''),
    startsAt: Joi.date().iso(),
    durationMinutes: Joi.number().integer().min(15).max(480),
    meetingUrl: url.allow(null, ''),
    isPublished: Joi.boolean(),
};
const clearMeeting = (value) => {
    if (value.meetingUrl === '') value.meetingUrl = null;
    return value;
};
const createWebinar = Joi.object({
    ...webinarFields,
    speakerName: webinarFields.speakerName.required(),
    speakerRole: webinarFields.speakerRole.required(),
    topic: webinarFields.topic.required(),
    startsAt: webinarFields.startsAt.required(),
    durationMinutes: webinarFields.durationMinutes.default(60),
}).custom(clearMeeting);
const updateWebinar = Joi.object(webinarFields).min(1).custom(clearMeeting);

/** Bulk reminder to unpaid members (Super Admin). */
const unpaidReminder = Joi.object({
    subject: Joi.string().trim().min(3).max(200).required().messages({ 'string.empty': 'Enter a subject' }),
    message: Joi.string().trim().min(10).max(10000).required().messages({ 'string.empty': 'Enter the message' }),
    batch: objectId.allow('', null).empty(null).empty(''),
    testEmail: Joi.string().trim().lowercase().email().max(254).allow('', null).empty(null).empty(''),
    dryRun: Joi.boolean().default(false),
});

module.exports = {
    createWebinar,
    updateWebinar,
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
    transferStudent,
    batchRequest,
    listBatchRequests,
    approveBatchRequest,
    updateStudent,
    createBatch,
    updateBatch,
    createSession,
    updateSession,
    unpaidReminder,
};
