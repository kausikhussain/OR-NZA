import { createPlatformHandler } from '../server/server.mjs';

let handlerPromise = null;

/**
 * Vercel Serverless Function entrypoint routing /api/*, /uploads/*, robots.txt, and sitemap.xml.
 */
export default async function handler(req, res) {
  if (!handlerPromise) {
    handlerPromise = createPlatformHandler({ serveStatic: false }).then((app) => app.handler);
  }
  const dispatch = await handlerPromise;
  return dispatch(req, res);
}
