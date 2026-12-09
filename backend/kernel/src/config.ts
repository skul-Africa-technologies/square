import { z } from 'zod';

const optionalNonEmpty = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().optional()
);

// Cloudinary settings often arrive with stray whitespace or surrounding quotes.
const secretFromEnv = z.preprocess(
  (value) => {
    if (typeof value !== 'string') return value;
    let next = value.trim();
    if (
      next.length >= 2 &&
      ((next.startsWith('"') && next.endsWith('"')) || (next.startsWith("'") && next.endsWith("'")))
    ) {
      next = next.slice(1, -1).trim();
    }
    return next === '' ? undefined : next;
  },
  z.string().optional()
);

const boolFromEnv = (fallback: boolean) =>
  z.preprocess((value) => {
    if (value === undefined || value === '') return fallback;
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  }, z.boolean());

const postgresUrl = (name: string) =>
  z
    .string()
    .url()
    .refine((value) => value.startsWith('postgres://') || value.startsWith('postgresql://'), {
      message: `${name} must use the postgres or postgresql protocol`,
    });

const backendConfigSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    SERVICES: z.string().trim().min(1).default('all'),
    DATABASE_URL: postgresUrl('DATABASE_URL'),
    DIRECT_URL: postgresUrl('DIRECT_URL').optional(),
    REDIS_URL: z
      .string()
      .url()
      .refine((value) => value.startsWith('redis://') || value.startsWith('rediss://'), {
        message: 'REDIS_URL must use the redis or rediss protocol',
      })
      .default('redis://127.0.0.1:6379'),
    DB_POOL_MAX: z.coerce.number().int().min(1).max(20).default(6),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean)
      )
      .pipe(
        z
          .array(
            z.url().refine((value) => {
              try {
                const parsed = new URL(value);
                return ['http:', 'https:'].includes(parsed.protocol) && parsed.origin === value;
              } catch {
                return false;
              }
            }, 'CORS values must be exact http(s) origins')
          )
          .min(1)
      ),
    DUMMY_SERVICE_URL: z.string().url().default('http://127.0.0.1:4010'),
    JWT_ISSUER: z.string().trim().min(1).default('square'),
    JWT_AUDIENCE: z.string().trim().min(1).default('square-api'),
    JWT_PUBLIC_KEY: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z
        .string()
        .refine(
          (value) =>
            value.includes('-----BEGIN PUBLIC KEY-----') &&
            value.includes('-----END PUBLIC KEY-----'),
          {
            message: 'JWT_PUBLIC_KEY must be an SPKI PEM public key',
          }
        )
        .optional()
    ),
    JWT_PRIVATE_KEY: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z
        .string()
        .refine(
          (value) =>
            value.includes('-----BEGIN PRIVATE KEY-----') &&
            value.includes('-----END PRIVATE KEY-----'),
          {
            message: 'JWT_PRIVATE_KEY must be a PKCS#8 PEM private key',
          }
        )
        .optional()
    ),
    JWT_KEY_ID: z.string().trim().min(1).default('v1'),
    MIN_CLIENT_VERSION: z.string().regex(/^\d+\.\d+\.\d+$/).default('1.0.0'),
    LATEST_CLIENT_VERSION: z.string().regex(/^\d+\.\d+\.\d+$/).default('1.0.0'),
    SESSION_REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(400).default(400),
    AUTH_CODE_PEPPER: optionalNonEmpty,
    REFRESH_TOKEN_SECRET: optionalNonEmpty,
    AUTH_GOOGLE_ENABLED: boolFromEnv(false),
    AUTH_EMAIL_CODE_ENABLED: boolFromEnv(false),
    GOOGLE_CLIENT_ID: optionalNonEmpty,
    GOOGLE_CLIENT_SECRET: optionalNonEmpty,
    AUTH_REDIRECT_BASE: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z
        .string()
        .url()
        .refine((value) => {
          try {
            const parsed = new URL(value);
            return (
              ['https:', 'http:'].includes(parsed.protocol) &&
              parsed.origin === value &&
              (parsed.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(parsed.hostname))
            );
          } catch {
            return false;
          }
        }, 'AUTH_REDIRECT_BASE must be an exact HTTPS origin (localhost HTTP is allowed for development)')
        .optional()
    ),
    AUTH_DEV_BYPASS: boolFromEnv(false),
    COOKIE_DOMAIN: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z
        .string()
        .regex(/^\.[a-z0-9.-]+$/i, 'COOKIE_DOMAIN must be a parent domain such as .example.com')
        .optional()
    ),
    METRICS_TOKEN: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.string().min(32, 'METRICS_TOKEN must contain at least 32 characters').optional()
    ),
    DOCS_ENABLED: boolFromEnv(false),
    DOCS_USER: optionalNonEmpty,
    DOCS_PASSWORD: optionalNonEmpty,
    DOCS_TOKEN: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.string().min(32, 'DOCS_TOKEN must contain at least 32 characters').optional()
    ),
    RESEND_API_KEY: optionalNonEmpty,
    RESEND_SENDER_EMAIL: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.email().optional()
    ),
    RESEND_SENDER_NAME: z.string().trim().min(1).default('Square'),
    ASSET_BASE_URL: optionalNonEmpty,
    AUTH_TEST_MODE: boolFromEnv(false),
    DEV_EXPOSE_AUTH_CODE: boolFromEnv(false),
    CLOUDINARY_CLOUD_NAME: secretFromEnv,
    CLOUDINARY_API_KEY: secretFromEnv,
    CLOUDINARY_API_SECRET: secretFromEnv,
    CLOUDINARY_UPLOAD_FOLDER: z.string().trim().min(1).default('square'),
    SIGNUP_ENABLED: boolFromEnv(true),
    DM_ENABLED: boolFromEnv(true),
    DM_FIRST_PAGE: z.coerce.number().int().min(1).max(50).default(30),
    DM_OLDER_PAGE: z.coerce.number().int().min(1).max(50).default(20),
    DM_MAX_PAGE: z.coerce.number().int().min(1).max(50).default(50),
    EVENTS_ENABLED: boolFromEnv(false),
    NEW_FROM_SCHOOL_FILL_FROM_ALL: boolFromEnv(true),
    UPLOADS_ENABLED: boolFromEnv(true),
    ENABLE_TYPING: boolFromEnv(false),
    ENABLE_PUSH: boolFromEnv(false),
    // Internal: when false, /me/rank omits xpTotal and numeric thresholds (states only).
    RANK_EXPOSE_XP: boolFromEnv(true),
  })
  .superRefine((config, context) => {
    if (config.AUTH_TEST_MODE && config.NODE_ENV !== 'test') {
      context.addIssue({
        code: 'custom',
        path: ['AUTH_TEST_MODE'],
        message: 'AUTH_TEST_MODE is only available when NODE_ENV=test',
      });
    }

    if (config.AUTH_DEV_BYPASS && config.NODE_ENV === 'production') {
      context.addIssue({
        code: 'custom',
        path: ['AUTH_DEV_BYPASS'],
        message: 'AUTH_DEV_BYPASS must never be enabled in production',
      });
    }

    if (config.DEV_EXPOSE_AUTH_CODE && config.NODE_ENV === 'production') {
      context.addIssue({
        code: 'custom',
        path: ['DEV_EXPOSE_AUTH_CODE'],
        message: 'DEV_EXPOSE_AUTH_CODE must never be enabled in production',
      });
    }

    if (
      config.NODE_ENV !== 'test' &&
      (!config.AUTH_CODE_PEPPER || config.AUTH_CODE_PEPPER.length < 32)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['AUTH_CODE_PEPPER'],
        message: 'AUTH_CODE_PEPPER must contain at least 32 characters outside of test',
      });
    }

    const resendConfigured = Boolean(config.RESEND_API_KEY || config.RESEND_SENDER_EMAIL);
    if (resendConfigured && (!config.RESEND_API_KEY || !config.RESEND_SENDER_EMAIL)) {
      context.addIssue({
        code: 'custom',
        path: ['RESEND_API_KEY'],
        message: 'RESEND_API_KEY and RESEND_SENDER_EMAIL must be configured together',
      });
    }

    const cloudinaryValues = [
      config.CLOUDINARY_CLOUD_NAME,
      config.CLOUDINARY_API_KEY,
      config.CLOUDINARY_API_SECRET,
    ];
    if (cloudinaryValues.some(Boolean) && cloudinaryValues.some((value) => !value)) {
      context.addIssue({
        code: 'custom',
        path: ['CLOUDINARY_API_SECRET'],
        message: 'Cloudinary cloud name, API key and API secret must be configured together',
      });
    }

    if (config.NODE_ENV === 'production') {
      if (
        config.AUTH_GOOGLE_ENABLED &&
        (!config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET || !config.AUTH_REDIRECT_BASE)
      ) {
        context.addIssue({
          code: 'custom',
          path: ['GOOGLE_CLIENT_ID'],
          message:
            'Google auth requires GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and AUTH_REDIRECT_BASE',
        });
      }
      if (
        config.AUTH_GOOGLE_ENABLED &&
        config.AUTH_REDIRECT_BASE &&
        !config.CORS_ORIGINS.includes(config.AUTH_REDIRECT_BASE)
      ) {
        context.addIssue({
          code: 'custom',
          path: ['AUTH_REDIRECT_BASE'],
          message: 'AUTH_REDIRECT_BASE must be included in CORS_ORIGINS',
        });
      }
      if (
        config.AUTH_EMAIL_CODE_ENABLED &&
        (!config.RESEND_API_KEY || !config.RESEND_SENDER_EMAIL)
      ) {
        context.addIssue({
          code: 'custom',
          path: ['RESEND_API_KEY'],
          message: 'Email-code auth requires RESEND_API_KEY and RESEND_SENDER_EMAIL',
        });
      }
      if (
        config.DOCS_ENABLED &&
        !config.DOCS_TOKEN &&
        !(config.DOCS_USER && config.DOCS_PASSWORD)
      ) {
        context.addIssue({
          code: 'custom',
          path: ['DOCS_TOKEN'],
          message: 'Production docs require DOCS_TOKEN or both DOCS_USER and DOCS_PASSWORD',
        });
      }
      if (
        config.CORS_ORIGINS.some((origin) => {
          const { protocol, hostname } = new URL(origin);
          return protocol !== 'https:' || ['localhost', '127.0.0.1', '::1'].includes(hostname);
        })
      ) {
        context.addIssue({
          code: 'custom',
          path: ['CORS_ORIGINS'],
          message: 'Production CORS origins must be public HTTPS origins',
        });
      }
      if (!config.METRICS_TOKEN) {
        context.addIssue({
          code: 'custom',
          path: ['METRICS_TOKEN'],
          message: 'METRICS_TOKEN is required in production',
        });
      }
      if (!config.JWT_PUBLIC_KEY || !config.JWT_PRIVATE_KEY) {
        context.addIssue({
          code: 'custom',
          path: ['JWT_PUBLIC_KEY'],
          message: 'JWT_PUBLIC_KEY and JWT_PRIVATE_KEY are required in production',
        });
      }
      if (!config.AUTH_CODE_PEPPER || config.AUTH_CODE_PEPPER.length < 32) {
        context.addIssue({
          code: 'custom',
          path: ['AUTH_CODE_PEPPER'],
          message: 'AUTH_CODE_PEPPER must contain at least 32 characters in production',
        });
      }
      if (
        !config.REFRESH_TOKEN_SECRET ||
        Buffer.byteLength(config.REFRESH_TOKEN_SECRET, 'utf8') < 32
      ) {
        context.addIssue({
          code: 'custom',
          path: ['REFRESH_TOKEN_SECRET'],
          message: 'REFRESH_TOKEN_SECRET must contain at least 32 bytes in production',
        });
      }
      if (
        !['require', 'verify-ca', 'verify-full'].includes(
          new URL(config.DATABASE_URL).searchParams.get('sslmode') ?? ''
        )
      ) {
        context.addIssue({
          code: 'custom',
          path: ['DATABASE_URL'],
          message: 'Production DATABASE_URL must require SSL',
        });
      }
      if (
        config.DIRECT_URL &&
        !['require', 'verify-ca', 'verify-full'].includes(
          new URL(config.DIRECT_URL).searchParams.get('sslmode') ?? ''
        )
      ) {
        context.addIssue({
          code: 'custom',
          path: ['DIRECT_URL'],
          message: 'Production DIRECT_URL must require SSL',
        });
      }
      if (!config.REDIS_URL.startsWith('rediss://')) {
        context.addIssue({
          code: 'custom',
          path: ['REDIS_URL'],
          message: 'Production REDIS_URL must use TLS (rediss)',
        });
      }
    }
  });

export type BackendConfig = z.infer<typeof backendConfigSchema>;

export function parseBackendConfig(
  env: NodeJS.ProcessEnv | Record<string, string | undefined>
): BackendConfig {
  const parsed = backendConfigSchema.safeParse({
    ...env,
    AUTH_EMAIL_CODE_ENABLED:
      env.AUTH_EMAIL_CODE_ENABLED ?? (env.NODE_ENV === 'production' ? 'false' : 'true'),
  });
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid backend configuration: ${details}`);
  }
  return parsed.data;
}
