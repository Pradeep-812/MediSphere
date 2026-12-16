const multer = require('multer');
const config = require('../config');
const ApiError = require('../utils/ApiError');

const IMAGE_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const DOC_MIME_TYPES = [...IMAGE_MIME_TYPES, 'application/pdf'];

function makeUploader(allowedMimes) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
      if (!allowedMimes.includes(file.mimetype)) {
        return cb(
          ApiError.badRequest(
            'UNSUPPORTED_FILE_TYPE',
            `Allowed types: ${allowedMimes.join(', ')}`
          )
        );
      }
      return cb(null, true);
    },
  });
}

const imageUploader = makeUploader(IMAGE_MIME_TYPES);
const docUploader = makeUploader(DOC_MIME_TYPES);

function singleImage(field = 'file') {
  return imageUploader.single(field);
}

function singleDoc(field = 'file') {
  return docUploader.single(field);
}

function handleMulterError(err, req, res, next) {
  if (!err) return next();
  if (err instanceof ApiError) return next(err);
  if (err.code === 'LIMIT_FILE_SIZE') {
    return next(ApiError.payloadTooLarge(`Maximum file size is ${config.maxUploadMb}MB`));
  }
  return next(ApiError.badRequest('UPLOAD_INVALID', err.message));
}

module.exports = { singleImage, singleDoc, handleMulterError };
