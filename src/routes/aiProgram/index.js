const express = require('express');
const validate = require('../../middleware/validate.middleware');
const { protect, restrictTo } = require('../../middleware/auth.middleware');
const { protectAiStudent } = require('../../middleware/aiStudentAuth.middleware');
const v = require('../../validations/aiProgram.validation');
const student = require('../../controllers/aiProgram/student.controller');
const admin = require('../../controllers/aiProgram/admin.controller');

/**
 * AI Master Class (yourmentorbro.com webinar program): /api/v1/ai-program
 *  - student app (Next.js): OTP login, httpOnly cookie session
 *  - Super Admin app: /admin/* with the normal admin Bearer token
 */
const router = express.Router();

/* ---------------------------------------------------------------- public */

router.post('/auth/register', validate(v.register), student.register);
router.post('/auth/otp', validate(v.requestOtp), student.requestOtp);
router.post('/auth/verify', validate(v.verifyOtp), student.verify);
// signed, expiring link to a locally stored payment proof (development only)
router.get('/files/:token', admin.servePaymentFile);

/* ---------------------------------------------------------------- Super Admin */

const adminRouter = express.Router();
adminRouter.use(protect, restrictTo('admin'));

adminRouter.get('/overview', admin.overview);

adminRouter.get('/students', validate(v.listStudents, 'query'), admin.listStudents);
adminRouter.get('/students/:id', validate(v.idParam, 'params'), admin.getStudent);
adminRouter.patch('/students/:id', validate(v.idParam, 'params'), validate(v.updateStudent), admin.updateStudent);
adminRouter.post('/students/:id/transfer', validate(v.idParam, 'params'), validate(v.transferStudent), admin.transferStudent);

adminRouter.get('/batch-requests', validate(v.listBatchRequests, 'query'), admin.listBatchRequests);
adminRouter.post('/batch-requests/:id/approve', validate(v.idParam, 'params'), validate(v.approveBatchRequest), admin.approveBatchRequest);
adminRouter.post('/batch-requests/:id/reject', validate(v.idParam, 'params'), validate(v.rejectPayment), admin.rejectBatchRequest);

adminRouter.post('/reminders/unpaid', validate(v.unpaidReminder), admin.sendUnpaidReminder);
adminRouter.get('/reminders/unpaid/status', admin.unpaidReminderStatus);

adminRouter.get('/payments', validate(v.listPayments, 'query'), admin.listPayments);
adminRouter.post('/payments/:id/approve', validate(v.idParam, 'params'), admin.approvePayment);
adminRouter.post('/payments/:id/reject', validate(v.idParam, 'params'), validate(v.rejectPayment), admin.rejectPayment);
adminRouter.get('/payments/:id/files/:kind', validate(v.fileParams, 'params'), admin.paymentFileLink);

adminRouter.get('/batches', admin.listBatches);
adminRouter.post('/batches', validate(v.createBatch), admin.createBatch);
adminRouter.get('/batches/:id', validate(v.idParam, 'params'), admin.getBatch);
adminRouter.patch('/batches/:id', validate(v.idParam, 'params'), validate(v.updateBatch), admin.updateBatch);
adminRouter.post('/batches/:id/start', validate(v.idParam, 'params'), admin.startBatch);
adminRouter.post('/batches/:id/sessions', validate(v.idParam, 'params'), validate(v.createSession), admin.addSession);
adminRouter.patch(
    '/batches/:id/sessions/:sessionId',
    validate(v.sessionParams, 'params'),
    validate(v.updateSession),
    admin.updateSession
);
adminRouter.delete('/batches/:id/sessions/:sessionId', validate(v.sessionParams, 'params'), admin.removeSession);
adminRouter.get('/teachers', admin.listTeachers);

adminRouter.get('/webinars', admin.listWebinars);
adminRouter.post('/webinars', validate(v.createWebinar), admin.createWebinar);
adminRouter.patch('/webinars/:id', validate(v.idParam, 'params'), validate(v.updateWebinar), admin.updateWebinar);
adminRouter.delete('/webinars/:id', validate(v.idParam, 'params'), admin.deleteWebinar);

router.use('/admin', adminRouter);

/* ---------------------------------------------------------------- student (logged in) */

router.use(protectAiStudent);

router.post('/auth/logout', student.logout);
router.get('/me', student.me);

router.get('/payments/checkout', student.checkout);
router.post('/payments', student.uploadPaymentFiles, validate(v.submitPayment), student.submitPayment);

router.get('/portal/sessions', student.sessions);
// batch change: upcoming batches to pick from, ask for a change, cancel the request
router.get('/portal/batch-options', student.batchOptions);
router.post('/portal/batch-request', validate(v.batchRequest), student.requestBatchChange);
router.delete('/portal/batch-request', student.cancelBatchRequest);
router.post('/portal/sessions/:id/join', validate(v.sessionId, 'params'), student.join);
router.get('/portal/notes', student.notes);
router.get('/portal/notes/:fileName', student.noteFile);
router.get('/portal/group', student.group);
router.get('/portal/certificate', student.certificate);
router.get('/portal/certificate/download', student.certificateDownload);
// free webinars: every logged-in student, paid or not
router.get('/portal/webinars', student.webinars);
router.post('/portal/webinars/:id/join', validate(v.sessionId, 'params'), student.joinWebinar);

module.exports = router;
