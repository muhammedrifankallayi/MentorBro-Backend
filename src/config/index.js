module.exports = {
    // JWT Configuration
    jwt: {
        secret: process.env.JWT_SECRET,
        expiresIn: process.env.JWT_EXPIRES_IN || '365d',   // Default: 1 year
        cookieExpiresIn: parseInt(process.env.JWT_COOKIE_EXPIRES_IN) || 365, // Default: 1 year in days
    },

    // Rate Limiting Configuration
    rateLimit: {
        windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000, // 15 minutes
        max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100, // limit each IP to 100 requests per windowMs
    },

    // CORS Configuration
    cors: {
        origin: [
            'http://localhost:4200',
            "http://localhost:4201",
            "http://localhost:4202",
            'http://localhost:4201',
            'https://studentmentorbro.netlify.app',
            'https://learn.yourmentorbro.com',
            'https://work.yourmentorbro.com',
            'https://manage.yourmentorbro.com',
            "https://yourmentorbro.com",
            "https://www.yourmentorbro.com",
            "http://localhost:5173",
            "https://emm.yourmentorbro.com",
            process.env.CORS_ORIGIN,
        ].filter(Boolean),
        credentials: true,
        optionsSuccessStatus: 200,
    },

    // Pagination Defaults
    pagination: {
        defaultPage: 1,
        defaultLimit: 10,
        maxLimit: 100,
    },

    // Password Configuration
    password: {
        saltRounds: 12,
        minLength: 8,
    },

    // Cloudinary Configuration
    cloudinary: {
        cloudName: process.env.CLOUDINARY_CLOUD_NAME,
        apiKey: process.env.CLOUDINARY_API_KEY,
        apiSecret: process.env.CLOUDINARY_API_SECRET,
    },

    // Whapi Configuration
    whapi: {
        token: process.env.WHAPI_TOKEN || 'M6jRXqIyz5QWuBtAC31XmmJGKPJcUjYF',
        apiUrl: process.env.WHAPI_API_URL || 'https://gate.whapi.cloud',
        defaultNumber: process.env.WHAPI_DEFAULT_NUMBER || '120363417698652224@g.us',
    },

    // AI Master Class (yourmentorbro.com webinar program)
    aiProgram: {
        /** UPI ID that members pay to (shown as a QR code). */
        upiVpa: process.env.AI_UPI_VPA || 'mentorbro01@fbl',
        upiPayeeName: process.env.AI_UPI_PAYEE_NAME || 'MENTORBRO LEARNING LLP',
        /** Public address of the member portal, used for buttons in emails (no button when unset). */
        appUrl: process.env.AI_APP_URL || null,
        /** Set to 'false' to stop registration / payment emails (OTP emails are separate). */
        memberEmails: process.env.AI_MEMBER_EMAILS !== 'false',
        /** Sessions a student must attend to unlock the certificate. */
        certMinSessions: parseInt(process.env.AI_CERT_MIN_SESSIONS) || 8,
        /**
         * How OTP codes reach students. 'console' logs the code and returns it to
         * the app so it fills in by itself: development only, refused in production.
         */
        otpDelivery: process.env.AI_OTP_DELIVERY || 'console',
        /** Folder holding the notes PDFs. */
        notesDir: process.env.AI_NOTES_DIR || 'assets/ai-program/notes',
        /** Folder for uploads when Cloudinary is not configured (development). */
        localUploadsDir: process.env.AI_LOCAL_UPLOADS_DIR || 'uploads/ai-program',
        sessionCookie: 'mb_ai_session',
        sessionDays: 30,
    },
};
