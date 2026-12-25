import crypto from 'node:crypto';
import net from 'node:net';

export interface S3ConnectionConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface S3UploadResult {
  ok: boolean;
  status: number;
  etag: string | null;
  objectUrl: string;
  latencyMs: number;
  error?: string;
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function encodeRfc3986PathSegment(segment: string): string {
  return encodeURIComponent(segment).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function encodeCanonicalPath(pathname: string): string {
  return pathname
    .split('/')
    .map((seg) => encodeRfc3986PathSegment(seg))
    .join('/');
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !lower ||
    lower === 'localhost' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === 'metadata.google.internal'
  ) {
    return true;
  }
  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true; // Cloud metadata / link-local
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  } else if (ipVersion === 6) {
    if (lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) {
      return true;
    }
  }
  return false;
}

export function validateS3EndpointUrl(rawEndpoint: string): { ok: true; url: URL } | { ok: false; error: string } {
  const trimmed = (rawEndpoint || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'S3 / R2 endpoint URL is required.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid S3 / R2 endpoint URL format.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'S3 / R2 endpoint must use HTTPS.' };
  }
  if (isPrivateOrBlockedHost(parsed.hostname)) {
    return { ok: false, error: 'S3 / R2 endpoint host is not permitted.' };
  }
  return { ok: true, url: parsed };
}

function buildSigV4Request(params: {
  method: 'PUT' | 'HEAD';
  endpointUrl: URL;
  region: string;
  bucket: string;
  objectKey?: string;
  accessKeyId: string;
  secretAccessKey: string;
  body?: Buffer;
  contentType?: string;
  extraHeaders?: Record<string, string>;
}): { targetUrl: string; headers: Record<string, string> } {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const service = 's3';
  const region = (params.region || 'auto').trim() || 'auto';

  const cleanBucket = params.bucket.trim().replace(/^\/+|\/+$/g, '');
  const cleanKey = (params.objectKey || '').trim().replace(/^\/+/, '');
  const basePath = params.endpointUrl.pathname.replace(/\/+$/, '');
  const rawPath = cleanKey
    ? `${basePath}/${cleanBucket}/${cleanKey}`
    : `${basePath}/${cleanBucket}`;
  const canonicalUri = encodeCanonicalPath(rawPath.startsWith('/') ? rawPath : `/${rawPath}`);
  const payloadHash = sha256Hex(params.body ?? Buffer.alloc(0));

  const headersToSign: Record<string, string> = {
    host: params.endpointUrl.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (params.contentType) {
    headersToSign['content-type'] = params.contentType;
  }
  if (params.extraHeaders) {
    for (const [k, v] of Object.entries(params.extraHeaders)) {
      headersToSign[k.toLowerCase()] = v.trim();
    }
  }

  const sortedHeaderKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedHeaderKeys
    .map((k) => `${k}:${headersToSign[k].replace(/\s+/g, ' ').trim()}\n`)
    .join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    params.method,
    canonicalUri,
    '', // canonical query string
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const outHeaders: Record<string, string> = {
    ...headersToSign,
    Authorization: authorization,
  };
  delete outHeaders.host;

  return {
    targetUrl: `${params.endpointUrl.origin}${canonicalUri}`,
    headers: outHeaders,
  };
}

/**
 * Checks connectivity & credentials against an AWS S3 or Cloudflare R2 bucket via SigV4 HEAD.
 */
export async function s3HeadBucket(config: S3ConnectionConfig): Promise<{
  ok: boolean;
  status: number;
  latencyMs: number;
  message: string;
}> {
  const epCheck = validateS3EndpointUrl(config.endpoint);
  if (!epCheck.ok) {
    return { ok: false, status: 400, latencyMs: 0, message: epCheck.error };
  }
  if (!config.bucket.trim() || !config.accessKeyId.trim() || !config.secretAccessKey.trim()) {
    return {
      ok: false,
      status: 400,
      latencyMs: 0,
      message: 'Bucket name, Access Key ID, and Secret Access Key are required.',
    };
  }

  const started = Date.now();
  try {
    const signed = buildSigV4Request({
      method: 'HEAD',
      endpointUrl: epCheck.url,
      region: config.region,
      bucket: config.bucket,
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    });

    const resp = await fetch(signed.targetUrl, {
      method: 'HEAD',
      headers: signed.headers,
      signal: AbortSignal.timeout(10_000),
    });
    const latencyMs = Date.now() - started;

    if (resp.ok) {
      return {
        ok: true,
        status: resp.status,
        latencyMs,
        message: `Connected to bucket "${config.bucket}" (HTTP ${resp.status}, ${latencyMs}ms).`,
      };
    }

    return {
      ok: false,
      status: resp.status,
      latencyMs,
      message: `Bucket check failed with HTTP ${resp.status}. Confirm bucket name, region, and SigV4 credentials.`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      latencyMs: Date.now() - started,
      message: err instanceof Error ? err.message : 'Unable to reach S3 / R2 endpoint.',
    };
  }
}

/**
 * Uploads an object (such as an AES-256-GCM `.tslbackup.enc` archive) to AWS S3 or
 * Cloudflare R2 using pure `node:crypto` AWS SigV4 PUT.
 */
export async function s3PutObject(
  config: S3ConnectionConfig & {
    key: string;
    body: Buffer | string;
    contentType?: string;
    metadata?: Record<string, string>;
  }
): Promise<S3UploadResult> {
  const epCheck = validateS3EndpointUrl(config.endpoint);
  if (!epCheck.ok) {
    return {
      ok: false,
      status: 400,
      etag: null,
      objectUrl: '',
      latencyMs: 0,
      error: epCheck.error,
    };
  }

  const bodyBuf = Buffer.isBuffer(config.body) ? config.body : Buffer.from(config.body, 'utf8');
  const extraHeaders: Record<string, string> = {};
  if (config.metadata) {
    for (const [k, v] of Object.entries(config.metadata)) {
      const safeKey = k.toLowerCase().replace(/[^a-z0-9_-]/g, '');
      if (safeKey && v) extraHeaders[`x-amz-meta-${safeKey}`] = v.replace(/[\r\n]+/g, ' ').slice(0, 200);
    }
  }

  const started = Date.now();
  try {
    const signed = buildSigV4Request({
      method: 'PUT',
      endpointUrl: epCheck.url,
      region: config.region,
      bucket: config.bucket,
      objectKey: config.key,
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      body: bodyBuf,
      contentType: config.contentType || 'application/octet-stream',
      extraHeaders,
    });

    const resp = await fetch(signed.targetUrl, {
      method: 'PUT',
      headers: {
        ...signed.headers,
        'content-length': String(bodyBuf.byteLength),
      },
      body: new Uint8Array(bodyBuf),
      signal: AbortSignal.timeout(20_000),
    });

    const latencyMs = Date.now() - started;
    const etag = resp.headers.get('etag');

    if (resp.ok) {
      return {
        ok: true,
        status: resp.status,
        etag,
        objectUrl: signed.targetUrl,
        latencyMs,
      };
    }

    const errText = (await resp.text().catch(() => '')).slice(0, 300);
    return {
      ok: false,
      status: resp.status,
      etag: null,
      objectUrl: signed.targetUrl,
      latencyMs,
      error: `S3/R2 PUT failed (HTTP ${resp.status})${errText ? `: ${errText}` : ''}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      etag: null,
      objectUrl: '',
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : 'S3/R2 upload network error.',
    };
  }
}
