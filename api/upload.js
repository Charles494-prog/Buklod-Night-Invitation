// Issues a short-lived token so the browser can upload the wedding photo straight to Vercel Blob.
// Limits are enforced by Vercel: images only, at most 10 MB (keep in sync with rsvp.js).
import { handleUpload } from '@vercel/blob/client';
import { send, readJson } from '../lib/db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const body = await readJson(req);
    const json = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        if (!/^wedding-photos\/[\w.-]+$/.test(pathname)) throw new Error('Invalid file name');
        return {
          allowedContentTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
          maximumSizeInBytes: 10 * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async () => {},
    });
    return send(res, 200, json);
  } catch (e) {
    return send(res, 400, { error: e.message || 'Upload refused' });
  }
}
