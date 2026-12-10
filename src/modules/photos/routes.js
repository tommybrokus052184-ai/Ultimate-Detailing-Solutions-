const path = require('node:path');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const multer = require('multer');
const sharp = require('sharp');
const express = require('express');
const db = require('../../db');
const { requireAuth } = require('../../middleware/auth');
const { jobAccess } = require('../jobs/access');
const { acceptedSignatures, isAcceptedImage } = require('./signatures');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 }
});
const PHASES = new Set(['before', 'during', 'after']);
const storageRoot = path.resolve(process.env.PHOTO_STORAGE_ROOT || 'private/photos');

function receiveOnePhoto(req, res, next) {
  upload.single('photo')(req, res, (error) => {
    if (!error) return next();
    const status = error instanceof multer.MulterError
      ? (error.code === 'LIMIT_FILE_SIZE' ? 413 : 400)
      : 400;
    return res.status(status).json({ error: status === 413 ? 'Photo exceeds the 8 MB limit.' : 'Invalid photo upload.' });
  });
}

router.post('/jobs/:jobId/photos', requireAuth, receiveOnePhoto, async (req, res, next) => {
  let storageName;
  let storedPath;
  try {
    if (!req.file || !isAcceptedImage(req.file.buffer)) {
      return res.status(415).json({ error: 'Only valid JPEG, PNG, or WebP images are accepted.' });
    }
    if (!PHASES.has(req.body.phase)) {
      return res.status(400).json({ error: 'phase must be before, during, or after.' });
    }
    const allowed = await jobAccess(req.session.user, req.params.jobId, true);
    if (!allowed) return res.status(403).end();

    let output;
    try {
      const image = sharp(req.file.buffer, { limitInputPixels: 36_000_000, failOn: 'error' });
      const metadata = await image.metadata();
      if (!metadata.width || !metadata.height) {
        return res.status(415).json({ error: 'Image could not be decoded.' });
      }
      output = await image.rotate()
        .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 88, mozjpeg: true })
        .toBuffer({ resolveWithObject: true });
    } catch {
      return res.status(415).json({ error: 'Image could not be decoded or exceeds the pixel limit.' });
    }

    storageName = `${crypto.randomUUID()}.jpg`;
    const sha256 = crypto.createHash('sha256').update(output.data).digest('hex');
    await fs.mkdir(storageRoot, { recursive: true, mode: 0o700 });
    storedPath = path.join(storageRoot, storageName);
    await fs.writeFile(storedPath, output.data, { flag: 'wx', mode: 0o600 });

    const { rows } = await db.query(
      `INSERT INTO job_photos
         (job_id, phase, storage_name, content_type, byte_size, width, height, sha256, caption, uploaded_by)
       VALUES ($1, $2, $3, 'image/jpeg', $4, $5, $6, $7, $8, $9)
       RETURNING id, job_id, phase, content_type, byte_size, width, height, sha256, caption, uploaded_by, created_at`,
      [req.params.jobId, req.body.phase, storageName, output.data.length, output.info.width, output.info.height,
        sha256, typeof req.body.caption === 'string' ? req.body.caption.slice(0, 1000) : null, req.session.user.id]
    );
    return res.status(201).json(rows[0]);
  } catch (error) {
    if (storedPath) await fs.unlink(storedPath).catch(() => {});
    return next(error);
  }
});

router.get('/:photoId', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      'SELECT * FROM job_photos WHERE id = $1 AND deleted_at IS NULL',
      [req.params.photoId]
    );
    const photo = rows[0];
    if (!photo) return res.status(404).end();
    if (!(await jobAccess(req.session.user, photo.job_id, false))) return res.status(403).end();
    if (!/^[0-9a-f-]{36}\.jpg$/.test(photo.storage_name)) return res.status(404).end();

    res.set({
      'Content-Type': 'image/jpeg',
      'Content-Length': String(photo.byte_size),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    return res.sendFile(path.join(storageRoot, photo.storage_name), (error) => {
      if (error && !res.headersSent) next(error);
      else if (error) res.destroy(error);
    });
  } catch (error) {
    return next(error);
  }
});

router.delete('/:photoId', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      'SELECT id, job_id FROM job_photos WHERE id = $1 AND deleted_at IS NULL',
      [req.params.photoId]
    );
    const photo = rows[0];
    if (!photo) return res.status(404).end();
    if (!(await jobAccess(req.session.user, photo.job_id, true))) return res.status(403).end();
    await db.query('UPDATE job_photos SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL', [photo.id]);
    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
module.exports.acceptedSignatures = acceptedSignatures;
