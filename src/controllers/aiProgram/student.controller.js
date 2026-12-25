const fs = require('fs');
const multer = require('multer');
const { AppError, ApiResponse, catchAsync } = require('../../utils');
const authService = require('../../services/aiProgram/auth.service');
const paymentService = require('../../services/aiProgram/payment.service');
const portalService = require('../../services/aiProgram/portal.service');
const notesService = require('../../services/aiProgram/notes.service');
const enrollment = require('../../services/aiProgram/enrollment.service');
const webinarService = require('../../services/aiProgram/webinar.service');
const transferService = require('../../services/aiProgram/transfer.service');
const { UPLOAD_MAX_BYTES, UPLOAD_MIME_TYPES } = require('../../services/aiProgram/constants');
const { setSessionCookie, clearSessionCookie } = require('../../middleware/aiStudentAuth.middleware');

/* ---------------------------------------------------------------- auth */

/** Registration form → sends OTP. */
const register = catchAsync(async (req, res) => {
    ApiResponse.success(res, await authService.startRegistration(req.body), 'Code sent');
});

/** Login with email → sends OTP. */
const requestOtp = catchAsync(async (req, res) => {
    ApiResponse.success(res, await authService.startLogin(req.body.email), 'Code sent');
});

/** Verifies the OTP (registration or login) and sets the session cookie. */
const verify = catchAsync(async (req, res) => {
    const { token, expiresAt } = await authService.verify(req.body.email, req.body.code);
    setSessionCookie(res, token, expiresAt);
    ApiResponse.success(res, { ok: true }, 'Logged in');
});

const logout = catchAsync(async (req, res) => {
    await authService.logout(req.aiStudent._id);
    clearSessionCookie(res);
    ApiResponse.success(res, { ok: true }, 'Logged out');
});

/* ---------------------------------------------------------------- portal */

const me = catchAsync(async (req, res) => ApiResponse.success(res, await portalService.me(req.aiStudent)));
const sessions = catchAsync(async (req, res) => ApiResponse.success(res, await portalService.sessions(req.aiStudent)));
const join = catchAsync(async (req, res) => ApiResponse.success(res, await portalService.join(req.aiStudent, req.params.id)));
const group = catchAsync(async (req, res) => ApiResponse.success(res, await portalService.group(req.aiStudent)));
const certificate = catchAsync(async (req, res) =>
    ApiResponse.success(res, await portalService.certificateStatus(req.aiStudent))
);

const certificateDownload = catchAsync(async (req, res) => {
    const { fileName, pdf } = await portalService.certificatePdf(req.aiStudent);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(pdf);
});

const notes = catchAsync(async (req, res) => {
    await enrollment.requireActive(req.aiStudent);
    ApiResponse.success(res, await notesService.list());
});

const noteFile = catchAsync(async (req, res) => {
    const { batch } = await enrollment.requireActive(req.aiStudent);
    const filePath = await notesService.resolveFile(req.params.fileName);
    // a day's PDF opens only once that day's session is marked completed
    const { dayNumber } = notesService.parseNoteFileName(req.params.fileName);
    if (dayNumber && !batch.sessions.some((s) => s.dayNumber === dayNumber && s.completedAt)) {
        throw new AppError('These notes unlock after the session is completed.', 403);
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(req.params.fileName)}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    fs.createReadStream(filePath).pipe(res);
});

/* ---------------------------------------------------------------- payments */

const checkout = catchAsync(async (req, res) => ApiResponse.success(res, await paymentService.checkout(req.aiStudent)));

/** multipart/form-data: screenshot (file) and collegeId (file, student plan only), kept in memory. */
const paymentUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: UPLOAD_MAX_BYTES, files: 2, fields: 10 },
    fileFilter: (req, file, cb) =>
        UPLOAD_MIME_TYPES.includes(file.mimetype)
            ? cb(null, true)
            : cb(new AppError('Only JPG, PNG or PDF files are allowed', 400), false),
}).fields([
    { name: 'screenshot', maxCount: 1 },
    { name: 'collegeId', maxCount: 1 },
]);

/** Runs multer and turns its errors (e.g. too large) into friendly 400s. */
const uploadPaymentFiles = (req, res, next) =>
    paymentUpload(req, res, (err) => {
        if (!err) return next();
        if (err instanceof multer.MulterError) {
            const message = err.code === 'LIMIT_FILE_SIZE' ? 'Each file must be 5 MB or smaller' : err.message;
            return next(new AppError(message, 400));
        }
        next(err);
    });

const submitPayment = catchAsync(async (req, res) => {
    ApiResponse.created(res, await paymentService.submit(req.aiStudent, req.body, req.files || {}), 'Payment submitted');
});

const webinars = catchAsync(async (req, res) => ApiResponse.success(res, await webinarService.portalList()));
const joinWebinar = catchAsync(async (req, res) => ApiResponse.success(res, await webinarService.join(req.params.id)));

const batchOptions = catchAsync(async (req, res) => ApiResponse.success(res, await transferService.options(req.aiStudent)));
const requestBatchChange = catchAsync(async (req, res) => {
    await transferService.request(req.aiStudent, req.body);
    ApiResponse.created(res, await portalService.me(req.aiStudent), 'Request sent. We will get back to you soon.');
});
const cancelBatchRequest = catchAsync(async (req, res) => {
    await transferService.cancelRequest(req.aiStudent);
    ApiResponse.success(res, await portalService.me(req.aiStudent), 'Request cancelled');
});

module.exports = {
    batchOptions,
    requestBatchChange,
    cancelBatchRequest,
    webinars,
    joinWebinar,
    register,
    requestOtp,
    verify,
    logout,
    me,
    sessions,
    join,
    group,
    certificate,
    certificateDownload,
    notes,
    noteFile,
    checkout,
    uploadPaymentFiles,
    submitPayment,
};
