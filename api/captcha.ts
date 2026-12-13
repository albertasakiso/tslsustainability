import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  issueSvgMathChallenge,
  loadAntiAbuseSettings,
  resolveCaptchaRuntime,
} from './_lib/antiAbuse';
import { applyCors, sendJson } from './_lib/supabase';

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'GET, OPTIONS' })) return;

  if (req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET.' });
    return;
  }

  try {
    const { settings } = await loadAntiAbuseSettings();
    const runtime = resolveCaptchaRuntime(settings);

    if (runtime.mode === 'turnstile' && runtime.turnstileSiteKey) {
      sendJson(
        res,
        200,
        {
          ok: true,
          mode: 'turnstile',
          require_captcha: settings.require_captcha_public_forms,
          site_key: runtime.turnstileSiteKey,
          min_fill_ms: settings.min_form_fill_ms,
        },
        'no-store'
      );
      return;
    }

    const challenge = await issueSvgMathChallenge(req);
    sendJson(
      res,
      200,
      {
        ok: true,
        mode: 'svg_math',
        require_captcha: settings.require_captcha_public_forms,
        challenge_id: challenge.challenge_id,
        svg_data_uri: challenge.svg_data_uri,
        prompt: challenge.prompt,
        expires_in_seconds: challenge.expires_in_seconds,
        min_fill_ms: settings.min_form_fill_ms,
      },
      'no-store'
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to generate security challenge.';
    sendJson(res, 500, { ok: false, error: message }, 'no-store');
  }
}
