const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { cloudinary } = require('../../config/cloudinary');
const config = require('../../config');
const { AppError, logger } = require('../../utils');

/**
 * Private storage for payment screenshots and college IDs.
 * Production: Cloudinary `authenticated` assets (only signed, expiring links can
 * open them). Development without Cloudinary keys: a local folder.
 */

const LINK_TTL_SECONDS = 10 * 60;
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };

const cloudinaryReady = () => {
    const { cloud_name, api_key, api_secret } = cloudinary.config();
    return Boolean(cloud_name && api_key && api_secret);
};

const localRoot = () => path.resolve(config.aiProgram.localUploadsDir);

/** The declared MIME type comes from the browser; check the bytes really match. */
function assertRealFileType(file, label) {
    const b = file.buffer;
    const ok =
        (file.mimetype === 'image/jpeg' && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) ||
        (file.mimetype === 'image/png' && b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) ||
        (file.mimetype === 'application/pdf' && b.subarray(0, 4).toString('latin1') === '%PDF');
    if (!ok) throw new AppError(`${label} is not a valid JPG, PNG or PDF file`, 400);
}

/** Saves the file and returns what to store on the payment. */
async function save(file, folder) {
    const format = EXT[file.mimetype];
    if (cloudinaryReady()) {
        const result = await new Promise((resolve, reject) => {
            const stream = cloudinary.uploader.upload_stream(
                {
                    folder: `mentorbro/ai-program/${folder}`,
                    type: 'authenticated',
                    // Cloudinary treats PDFs as images too, so one resource type covers all uploads.
                    resource_type: 'image',
                },
                (error, response) => (error || !response ? reject(error || new Error('Upload failed')) : resolve(response))
            );
            stream.end(file.buffer);
        });
        return { provider: 'cloudinary', key: result.public_id, format: result.format || format, mimetype: file.mimetype };
    }

    const key = `${folder}/${crypto.randomUUID()}.${format}`;
    const target = path.join(localRoot(), key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, file.buffer);
    logger.warn(`[AI program] Cloudinary not configured: saved upload locally at ${target}`);
    return { provider: 'local', key, format, mimetype: file.mimetype };
}

/** A short-lived signed Cloudinary link, or null for local files. */
function signedUrl(stored) {
    if (stored.provider !== 'cloudinary') return null;
    return cloudinary.utils.private_download_url(stored.key, stored.format, {
        resource_type: 'image',
        type: 'authenticated',
        expires_at: Math.floor(Date.now() / 1000) + LINK_TTL_SECONDS,
    });
}

/** Absolute path of a local upload, refusing anything outside the uploads folder. */
function localPath(stored) {
    const root = localRoot();
    const full = path.resolve(root, stored.key);
    if (!full.startsWith(root + path.sep)) throw new AppError('File not found', 404);
    return full;
}

module.exports = { assertRealFileType, save, signedUrl, localPath, LINK_TTL_SECONDS };
