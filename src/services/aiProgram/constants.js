/** AI Master Class constants. Keep in sync with packages/shared/src/constants.ts in the web app. */

const PROGRAM_DAYS = 10;
const PROGRAM_NAME = 'AI Master Class';
const PROGRAM_TAGLINE = 'Advanced LLM Systems & AI Agent Engineering';

/** Default day titles; admins can rename sessions per batch. */
const CURRICULUM = [
    'How LLMs Work',
    'AI Integration',
    'RAG Architecture',
    'RAG Applications',
    'AI-Powered Dev',
    'Autonomous Agents',
    'MCP Server & Client',
    'CrewAI',
    'LangGraph Multi-Agent',
    'Future of AI Engineering',
];

const PROFESSIONS = ['Student', 'Working Professional', 'Freelancer', 'Job Seeker', 'Other'];

/** Amounts in paise. */
const PLANS = {
    PROFESSIONAL: { id: 'PROFESSIONAL', label: 'Working Professional', mrp: 400000, price: 149900, requiresCollegeId: false },
    /** The one plan on sale (id kept as STUDENT for existing payments). */
    STUDENT: { id: 'STUDENT', label: 'AI Master Class', mrp: 400000, price: 109900, requiresCollegeId: false },
};
/** Plans students can buy now. PROFESSIONAL stays in PLANS so older payments still show correctly. */
const OFFERED_PLANS = ['STUDENT'];

/** Paise. Paying this holds a seat in the batch; the rest of the plan price is due before the batch starts. */
const RESERVATION_AMOUNT = 19900;
/** FULL = whole price at once; RESERVATION = seat-hold amount; BALANCE = the rest after a reservation. */
const PAYMENT_KINDS = ['FULL', 'RESERVATION', 'BALANCE'];

/** Batch changes allowed per member without an admin override. */
const MAX_TRANSFERS = 1;

const VERIFICATION_SLA_HOURS = 6;
const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
const UPLOAD_MIME_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];
const OTP_LENGTH = 6;

/** Error codes the web app understands (sent as `errorCode`). */
const ErrorCode = {
    PAYMENT_REQUIRED: 'PAYMENT_REQUIRED',
    ALREADY_REGISTERED: 'ALREADY_REGISTERED',
    OTP_INVALID: 'OTP_INVALID',
    OTP_RATE_LIMITED: 'OTP_RATE_LIMITED',
    NOT_REGISTERED: 'NOT_REGISTERED',
    NO_BATCH: 'NO_BATCH',
    PAYMENT_ALREADY_SUBMITTED: 'PAYMENT_ALREADY_SUBMITTED',
    UTR_ALREADY_USED: 'UTR_ALREADY_USED',
    ACCOUNT_BLOCKED: 'ACCOUNT_BLOCKED',
    /** Batch change: target batch is full / member already changed batch (admin may override). */
    SEATS_FULL: 'SEATS_FULL',
    TRANSFER_LIMIT: 'TRANSFER_LIMIT',
};

module.exports = {
    PROGRAM_DAYS,
    PROGRAM_NAME,
    PROGRAM_TAGLINE,
    CURRICULUM,
    PROFESSIONS,
    PLANS,
    OFFERED_PLANS,
    RESERVATION_AMOUNT,
    PAYMENT_KINDS,
    MAX_TRANSFERS,
    VERIFICATION_SLA_HOURS,
    UPLOAD_MAX_BYTES,
    UPLOAD_MIME_TYPES,
    OTP_LENGTH,
    ErrorCode,
};
