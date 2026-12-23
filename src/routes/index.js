const express = require('express');
const studentRoutes = require('./student');
const reviewerRoutes = require('./reviewer');
const adminRoutes = require('./admin');
const batchRoutes = require('./batch');
const programRoutes = require('./program');
const programTaskRoutes = require('./programTask');
const taskReviewRoutes = require('./taskReview');
const webhookRoutes = require('./webhook/webhook.routes');
const uploadRoutes = require('./upload');
const notificationRoutes = require('./notification.routes');
const whatsappRoutes = require('./whatsapp.routes');
const issueRoutes = require('./issue');
const publicConfigRoutes = require('./publicConfig.routes');
const aiCourseReviewRoutes = require('./aiCourseReview.routes');
const employeeRoutes = require('./employee');
const aiProgramRoutes = require('./aiProgram');
const preRegistrationRoutes = require('./preRegistration.routes');

const router = express.Router();

// Health check route
router.get('/health', (req, res) => {
    res.status(200).json({
        success: true,
        message: 'API is running',
        timestamp: new Date().toISOString(),
    });
});

// Mount routes
router.use('/student', studentRoutes);
router.use('/reviewer', reviewerRoutes);
router.use('/admin', adminRoutes);
router.use('/employee', employeeRoutes);
router.use('/batch', batchRoutes);
router.use('/program', programRoutes);
router.use('/program-task', programTaskRoutes);
router.use('/task-review', taskReviewRoutes);
router.use('/webhook', webhookRoutes);
router.use('/upload', uploadRoutes);
router.use('/notification', notificationRoutes);
router.use('/whatsapp', whatsappRoutes);
router.use('/issues', issueRoutes);
router.use('/public-config', publicConfigRoutes);
router.use('/ai-course-reviews', aiCourseReviewRoutes);
router.use('/ai-program', aiProgramRoutes);
router.use('/public/pre-registration', preRegistrationRoutes);

module.exports = router;




