import { Router } from 'express';
import multer from 'multer';
import { MAX_FILE_SIZE } from '../utils/fileProcessor.js';

const DOCUMENT_EXT = /\.(pdf|txt)$/i;
const IMAGE_EXT = /\.(png|jpe?g|webp)$/i;

// Files stay in memory (max 10 MB each) and are never written to disk.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE, files: 2, fields: 10, fieldSize: 64 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.fieldname === 'document' && DOCUMENT_EXT.test(file.originalname)) return cb(null, true);
    if (file.fieldname === 'image' && IMAGE_EXT.test(file.originalname)) return cb(null, true);
    const error = new Error(
      file.fieldname === 'image'
        ? 'Unsupported image type. Upload a PNG, JPG or WEBP image.'
        : 'Unsupported document type. Upload a PDF or TXT file.',
    );
    error.code = 'UNSUPPORTED_FILE';
    return cb(error);
  },
}).fields([
  { name: 'document', maxCount: 1 },
  { name: 'image', maxCount: 1 },
]);

function uploadErrorMessage(error) {
  if (error.code === 'LIMIT_FILE_SIZE') return { status: 413, error: 'File is too large (max 10 MB).' };
  if (error.code === 'LIMIT_FIELD_VALUE') return { status: 413, error: 'Message is too long.' };
  if (error.code === 'LIMIT_UNEXPECTED_FILE' || error.code === 'LIMIT_FILE_COUNT') {
    return { status: 400, error: 'Upload at most one document and one image.' };
  }
  if (error.code === 'UNSUPPORTED_FILE') return { status: 400, error: error.message };
  return { status: 400, error: 'Invalid upload.' };
}

export function createChatRouter({ handleChat, resetChat, chatLimiter }) {
  const router = Router();

  router.post(
    '/',
    chatLimiter,
    (req, res, next) => {
      upload(req, res, (error) => {
        if (!error) return next();
        const { status, error: message } = uploadErrorMessage(error);
        return res.status(status).json({ error: message });
      });
    },
    handleChat,
  );

  router.post('/reset', resetChat);

  return router;
}
