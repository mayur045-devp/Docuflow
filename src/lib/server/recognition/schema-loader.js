/**
 * schema-loader.js
 *
 * Resolves authorized Strapi schemas for Smart Publishing across 12thWonder and
 * TestLifecycle. Prefers live Strapi schema discovery; falls back cleanly to
 * verified local cms/ schemas and clearly-labeled test-only fixture schemas
 * when live Strapi is unreachable.
 *
 * @module recognition/schema-loader
 */

import fs from 'node:fs';
import path from 'node:path';
import { resolveAvailableSchemas } from '../schema/resolve.js';
import { loadSchemasFromFiles } from '../schema/loader-files.js';
import { normalizeContentType } from '../schema/normalize.js';
import { filterContentTypes } from '../security/permissions.js';
import { resolveRecognitionProfile } from './profiles.js';

const WEBSITE_CONTENT_TYPE_UIDS = {
	'12thWonder': new Set(['api::blog.blog', 'api::article.article', 'api::casestudy.casestudy']),
	TestLifecycle: new Set([
		'api::titan-blog.titan-blog',
		'api::titan-case-study.titan-case-study',
		'api::titan-news-and-event.titan-news-and-event'
	])
};

/**
 * Loads verified local cms/ schemas and clearly-labeled test-only fixture schemas.
 */
function loadLocalAndTestSchemas() {
	const cms = loadSchemasFromFiles(path.resolve('cms'));
	const baseFixtures = loadSchemasFromFiles(path.resolve('fixtures/schemas'));
	const mergedComponents = { ...cms.components, ...baseFixtures.components };

	/** @type {Record<string, any>} */
	const schemas = {};
	/** @type {Record<string, 'verified_local_cms' | 'test_only_fixture'>} */
	const origins = {};

	for (const [uid, def] of Object.entries(cms.contentTypes || {})) {
		schemas[uid] = def;
		origins[uid] = 'verified_local_cms';
	}

	const testOnlyDir = path.resolve('fixtures/schemas/test-only/content-types');
	if (fs.existsSync(testOnlyDir)) {
		for (const folder of fs.readdirSync(testOnlyDir)) {
			const sp = path.join(testOnlyDir, folder, 'schema.json');
			if (fs.existsSync(sp)) {
				const raw = JSON.parse(fs.readFileSync(sp, 'utf8'));
				const singular = raw.info?.singularName || folder;
				const uid = `api::${singular}.${singular}`;
				raw.uid = uid;
				schemas[uid] = normalizeContentType(raw, mergedComponents);
				origins[uid] = 'test_only_fixture';
			}
		}
	}

	return { schemas, origins };
}

const SCHEMA_CACHE_TTL_MS = 60_000;
/** @type {{ expiresAt: number, allSchemas: Record<string, any>, origins: Record<string, 'live_strapi' | 'verified_local_cms' | 'test_only_fixture'>, source: string, schemaWarning: string } | null} */
let cachedSchemaResolution = null;

/**
 * Returns authorized content types for Smart Publishing, optionally filtered by website.
 *
 * @param {{ user?: string, role?: string } | null} session
 * @param {object} [options]
 * @param {string} [options.website]
 * @param {boolean} [options.forceRefresh=false]
 */
export async function loadSmartPublishingSchemas(session, { website = '', forceRefresh = false } = {}) {
	/** @type {Record<string, any>} */
	let allSchemas;
	/** @type {Record<string, 'live_strapi' | 'verified_local_cms' | 'test_only_fixture'>} */
	let origins = {};
	let source = 'live_strapi';
	let schemaWarning = '';

	if (!forceRefresh && cachedSchemaResolution && cachedSchemaResolution.expiresAt > Date.now()) {
		({ allSchemas, origins, source, schemaWarning } = cachedSchemaResolution);
	} else {
		try {
			const live = await resolveAvailableSchemas({ forceRefresh });
			allSchemas = live.contentTypes || {};
			for (const uid of Object.keys(allSchemas)) {
				origins[uid] = 'live_strapi';
			}
		} catch (err) {
			source = 'local_and_test_fixtures';
			schemaWarning = `Live Strapi schema discovery is currently unavailable (${err instanceof Error ? err.message : String(err)}). Using verified local CMS schemas and clearly labeled test-only fixture schemas; live Strapi compatibility has not been verified.`;
			const local = loadLocalAndTestSchemas();
			allSchemas = local.schemas;
			origins = local.origins;
		}
		cachedSchemaResolution = {
			expiresAt: Date.now() + SCHEMA_CACHE_TTL_MS,
			allSchemas,
			origins,
			source,
			schemaWarning
		};
	}

	const authorized = filterContentTypes(session, allSchemas);

	// Filter by selected website if specified
	const allowedForSite = website ? WEBSITE_CONTENT_TYPE_UIDS[website] : null;
	/** @type {any[]} */
	const items = [];

	for (const [uid, schema] of Object.entries(authorized)) {
		if (allowedForSite && !allowedForSite.has(uid)) {
			// If live Strapi has additional future content types not in static site sets,
			// include them only when no website filter or when website matches prefix
			const isKnownOtherSite = Object.entries(WEBSITE_CONTENT_TYPE_UIDS).some(
				([site, set]) => site !== website && set.has(uid)
			);
			if (isKnownOtherSite) continue;
		}

		const inferredSite =
			website ||
			(WEBSITE_CONTENT_TYPE_UIDS.TestLifecycle.has(uid) ? 'TestLifecycle' : '12thWonder');
		const profile = resolveRecognitionProfile(uid, inferredSite, schema);
		const origin = origins[uid] || 'test_only_fixture';

		items.push({
			uid,
			displayName: schema.displayName || uid,
			website: inferredSite,
			schemaOrigin: origin,
			isTestOnlySchema: origin === 'test_only_fixture',
			profileId: profile.id,
			tocEnabled: Boolean(profile.tocEnabled),
			faqEnabled: Boolean(profile.faqEnabled),
			schema
		});
	}

	return {
		source,
		schemaWarning,
		contentTypes: items
	};
}
