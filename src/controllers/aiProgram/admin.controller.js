const fs = require('fs');
const jwt = require('jsonwebtoken');
const config = require('../../config');
const { AppError, ApiResponse, catchAsync } = require('../../utils');
const paymentService = require('../../services/aiProgram/payment.service');
const transferService = require('../../services/aiProgram/transfer.service');
const batchService = require('../../services/aiProgram/batch.service');
const studentService = require('../../services/aiProgram/student.admin.service');
const storage = require('../../services/aiProgram/storage');
const webinarService = require('../../services/aiProgram/webinar.service');
const reminderService = require('../../services/aiProgram/reminder.service');

/* ---------------------------------------------------------------- overview & students */

const overview = catchAsync(async (req, res) => ApiResponse.success(res, await studentService.overview()));

const listStudents = catchAsync(async (req, res) => {
    const { data, ...pagination } = await studentService.list(req.query);
    ApiResponse.list(res, data, pagination);
});

const getStudent = catchAsync(async (req, res) => ApiResponse.success(res, await studentService.detail(req.params.id)));

const updateStudent = catchAsync(async (req, res) =>
    ApiResponse.success(res, await studentService.update(req.params.id, req.body), 'Student updated')
);

/* ---------------------------------------------------------------- payments */

const listPayments = catchAsync(async (req, res) => {
    const { data, ...pagination } = await paymentService.adminList(req.query);
    ApiResponse.list(res, data, pagination);
});

const approvePayment = catchAsync(async (req, res) => {
    const payment = await paymentService.approve(req.params.id, req.user._id);
    ApiResponse.success(
        res,
        { ok: true },
        payment.kind === 'RESERVATION' ? 'Seat reservation approved. The balance is still pending.' : 'Payment approved. The member now has full access.'
    );
});

const rejectPayment = catchAsync(async (req, res) => {
    await paymentService.reject(req.params.id, req.user._id, req.body.reason);
    ApiResponse.success(res, { ok: true }, 'Payment rejected');
});

/* ---------------------------------------------------------------- batch changes */

const transferStudent = catchAsync(async (req, res) => {
    const { batch, reason, force } = req.body;
    const entry = await transferService.transfer(req.params.id, batch, { reason, force, adminId: req.user._id });
    ApiResponse.success(res, await studentService.detail(req.params.id), `Moved to ${entry.toTitle}`);
});

const listBatchRequests = catchAsync(async (req, res) => {
    const { data, ...pagination } = await transferService.listRequests(req.query);
    ApiResponse.list(res, data, pagination);
});

const approveBatchRequest = catchAsync(async (req, res) => {
    const entry = await transferService.approveRequest(req.params.id, req.user._id, req.body);
    ApiResponse.success(res, { ok: true }, `Request approved. The member is now in ${entry.toTitle}.`);
});

const rejectBatchRequest = catchAsync(async (req, res) => {
    await transferService.rejectRequest(req.params.id, req.user._id, req.body.reason);
    ApiResponse.success(res, { ok: true }, 'Request rejected');
});

/** Short-lived token for opening a locally stored file (development without Cloudinary). */
const FILE_TOKEN_SECONDS = 5 * 60;

/**
 * Returns a link the admin can open in a new tab: a signed Cloudinary URL
 * (10 minutes) or, in development, a signed local link (5 minutes).
 */
const paymentFileLink = catchAsync(async (req, res) => {
    const { id, kind } = req.params;
    const stored = await paymentService.storedFile(id, kind);

    let url = storage.signedUrl(stored);
    if (!url) {
        const token = jwt.sign({ purpose: 'ai-payment-file', id, kind }, config.jwt.secret, { expiresIn: FILE_TOKEN_SECONDS });
        const origin = `${req.get('x-forwarded-proto') || req.protocol}://${req.get('host')}`;
        url = `${origin}/api/v1/ai-program/files/${token}`;
    }
    ApiResponse.success(res, { url, mimetype: stored.mimetype });
});

/** Serves a local upload for a valid file token (no login header: opened in a new tab). */
const servePaymentFile = catchAsync(async (req, res, next) => {
    let decoded;
    try {
        decoded = jwt.verify(req.params.token, config.jwt.secret);
    } catch {
        return next(new AppError('This link has expired. Open the file again from Super Admin.', 401));
    }
    if (decoded.purpose !== 'ai-payment-file') return next(new AppError('File not found', 404));

    const stored = await paymentService.storedFile(decoded.id, decoded.kind);
    if (stored.provider !== 'local') return next(new AppError('File not found', 404));
    res.setHeader('Content-Type', stored.mimetype);
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cache-Control', 'private, no-store');
    fs.createReadStream(storage.localPath(stored))
        .on('error', () => next(new AppError('File not found', 404)))
        .pipe(res);
});

/* ---------------------------------------------------------------- batches */

const listBatches = catchAsync(async (req, res) => ApiResponse.success(res, await batchService.list()));
const getBatch = catchAsync(async (req, res) => ApiResponse.success(res, await batchService.get(req.params.id)));
const createBatch = catchAsync(async (req, res) =>
    ApiResponse.created(res, await batchService.create(req.body), 'Batch created. Add its sessions next.')
);
const updateBatch = catchAsync(async (req, res) =>
    ApiResponse.success(res, await batchService.update(req.params.id, req.body), 'Batch updated')
);
const startBatch = catchAsync(async (req, res) =>
    ApiResponse.success(res, await batchService.start(req.params.id), 'Batch started')
);
const addSession = catchAsync(async (req, res) =>
    ApiResponse.created(res, await batchService.addSession(req.params.id, req.body), 'Session added')
);
const removeSession = catchAsync(async (req, res) =>
    ApiResponse.success(res, await batchService.removeSession(req.params.id, req.params.sessionId), 'Session deleted')
);
const listTeachers = catchAsync(async (req, res) => ApiResponse.success(res, await batchService.teachers()));
const updateSession = catchAsync(async (req, res) =>
    ApiResponse.success(res, await batchService.updateSession(req.params.id, req.params.sessionId, req.body), 'Session updated')
);

/* ---------------------------------------------------------------- free webinars */

const listWebinars = catchAsync(async (req, res) => ApiResponse.success(res, await webinarService.adminList()));
const createWebinar = catchAsync(async (req, res) =>
    ApiResponse.created(res, await webinarService.create(req.body), 'Webinar added')
);
const updateWebinar = catchAsync(async (req, res) =>
    ApiResponse.success(res, await webinarService.update(req.params.id, req.body), 'Webinar saved')
);
const deleteWebinar = catchAsync(async (req, res) => {
    await webinarService.remove(req.params.id);
    ApiResponse.success(res, null, 'Webinar deleted');
});

/* ---------------------------------------------------------------- reminder email to unpaid members */

const sendUnpaidReminder = catchAsync(async (req, res) => {
    const result = await reminderService.sendUnpaid(req.body);
    const message = result.test ? `Test email sent to ${result.to}` : req.body.dryRun ? 'Recipients counted' : `Sending to ${result.recipients} members`;
    ApiResponse.success(res, result, message, result.test || req.body.dryRun ? 200 : 202);
});

const unpaidReminderStatus = catchAsync(async (req, res) => ApiResponse.success(res, reminderService.status()));

module.exports = {
    transferStudent,
    listBatchRequests,
    approveBatchRequest,
    rejectBatchRequest,
    sendUnpaidReminder,
    unpaidReminderStatus,
    listWebinars,
    createWebinar,
    updateWebinar,
    deleteWebinar,
    overview,
    listStudents,
    getStudent,
    updateStudent,
    listPayments,
    approvePayment,
    rejectPayment,
    paymentFileLink,
    servePaymentFile,
    listBatches,
    getBatch,
    createBatch,
    updateBatch,
    startBatch,
    addSession,
    updateSession,
    removeSession,
    listTeachers,
};
