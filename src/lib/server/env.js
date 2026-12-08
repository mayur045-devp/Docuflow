import fs from 'node:fs';
import { z } from 'zod';
import { redact } from './security/redact.js';
import { normalizeStrapiUrl } from './strapi/connection.js';

// Auto-load .env if not loaded (Node 20+ has process.loadEnvFile)
try {
	if (typeof process.loadEnvFile === 'function' && fs.existsSync('.env')) {
		process.loadEnvFile();
	}
} catch {
	// ignore if already loaded or in test env
}

const envSchema = z
	.object({
		STRAPI_URL: z
			.string({
				required_error:
					'STRAPI_URL is not configured. Please configure your Strapi CMS URL in .env.'
			})
			.url('STRAPI_URL must be a valid URL')
			.refine(
				(val) => !val.includes('localhost') && !val.includes('127.0.0.1'),
				'Localhost Strapi is strictly disabled. DocuFlow must connect to an external/pre-production Strapi CMS.'
			)
			.transform((val) => normalizeStrapiUrl(val)),
		STRAPI_API_TOKEN: z
			.string({
				required_error:
					'STRAPI_API_TOKEN is not configured. Please configure your Strapi API token.'
			})
			.min(1, 'STRAPI_API_TOKEN is required for Strapi CMS communication.'),
		STRAPI_VERSION: z.enum(['auto', '4', '5']).default('auto'),
		STRAPI_ADMIN_EMAIL: z.string().optional().default(''),
		STRAPI_ADMIN_PASSWORD: z.string().optional().default(''),
		STRAPI_ADMIN_URL: z.string().optional().default(''),

		AI_PROVIDER: z.enum(['gemini', 'mock']).default('mock'),
		GEMINI_API_KEY: z.string().optional().default(''),
		GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
		AI_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),

		APP_PASSWORD: z.string().min(1, 'APP_PASSWORD is required for security'),
		SUPER_ADMIN_USERNAME: z.string().trim().min(1).default('superadmin'),
		MARKETING_USERNAME: z.string().trim().min(1).default('marketing'),
		MARKETING_PASSWORD: z.string().default(''),
		MARKETING_CONTENT_TYPE_UIDS: z
			.string()
			.default(
				'api::article.article,api::blog.blog,api::casestudy.casestudy,api::titan-blog.titan-blog,api::titan-case-study.titan-case-study,api::titan-news-and-event.titan-news-and-event'
			),
		SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters long'),
		MAX_UPLOAD_MB: z.coerce.number().positive().default(100),
		DATA_DIR: z.string().default('.data'),
		JOB_TTL_DAYS: z.coerce.number().positive().default(10),
		WEBSITE_PREVIEW_URL: z.string().optional().default(''),
		WEBSITE_PREVIEW_SECRET: z.string().optional().default(''),
		WEBSITE_PREVIEW_MAP: z
			.string()
			.optional()
			.default(
				'strapi-preprod.testlifecycle.com=https://preprod.testlifecycle.com,strapi-preprod.12thwonder.com=https://preprod-app.12thwonder.com'
			)
	})
	.superRefine((data, ctx) => {
		if (data.SUPER_ADMIN_USERNAME === data.MARKETING_USERNAME) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: 'Login usernames must be different',
				path: ['MARKETING_USERNAME']
			});
		}
		if (data.MARKETING_PASSWORD && data.MARKETING_PASSWORD === data.APP_PASSWORD) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: 'Marketing must use a different password from the super admin',
				path: ['MARKETING_PASSWORD']
			});
		}
		if (data.AI_PROVIDER === 'gemini' && !data.GEMINI_API_KEY) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: 'GEMINI_API_KEY is required when AI_PROVIDER is "gemini"',
				path: ['GEMINI_API_KEY']
			});
		}
	});

let parsedEnv = null;

/**
 * Validates and retrieves application configuration.
 * Fails fast with clear actionable error messages if invalid.
 * @returns {z.infer<typeof envSchema>}
 */
export function getEnv() {
	if (parsedEnv) return parsedEnv;

	const result = envSchema.safeParse(process.env);
	if (!result.success) {
		const formattedErrors = result.error.issues
			.map((iss) => `  - ${iss.path.join('.')}: ${iss.message}`)
			.join('\n');
		const message = `[DocuFlow] Invalid environment configuration:\n${formattedErrors}\n\nPlease check your .env file or environment variables.`;
		console.error(redact(message));
		throw new Error(message);
	}

	parsedEnv = result.data;
	return parsedEnv;
}

export const env = new Proxy(
	{},
	{
		get(_target, prop) {
			return getEnv()[prop];
		}
	}
);
