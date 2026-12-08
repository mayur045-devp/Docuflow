import { strapiFetch } from '../client.js';
import { getActiveStrapiAdminUrl } from '../connection.js';

export const v4Adapter = {
	version: '4',

	/**
	 * Creates an entry in Strapi 4. Draft entries have `publishedAt: null`.
	 * For single types, Strapi uses PUT /api/{endpoint}.
	 * @param {string} endpoint Plural or singular endpoint name e.g. "service-pages" or "mayur"
	 * @param {any} data
	 * @param {{ draft?: boolean, isSingleType?: boolean }} [options]
	 */
	async create(endpoint, data, { draft = true, isSingleType = false } = {}) {
		const payload = {
			...data,
			...(draft ? { publishedAt: null } : { publishedAt: new Date().toISOString() })
		};

		const res = await strapiFetch(`/api/${endpoint}`, {
			method: isSingleType ? 'PUT' : 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ data: payload })
		});

		return this.normalizeEntry(res);
	},

	/**
	 * Updates an existing entry in Strapi 4.
	 * For collection types, updates by numeric ID.
	 * For single types, updates via PUT /api/{endpoint}.
	 * @param {string} endpoint
	 * @param {number|string} id Numeric id
	 * @param {any} data
	 * @param {{ draft?: boolean, isSingleType?: boolean }} [options]
	 */
	async update(endpoint, id, data, { draft = true, isSingleType = false } = {}) {
		const payload = {
			...data,
			...(draft ? { publishedAt: null } : {})
		};
		const url = isSingleType ? `/api/${endpoint}` : `/api/${endpoint}/${id}`;

		const res = await strapiFetch(url, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ data: payload })
		});

		return this.normalizeEntry(res);
	},

	/**
	 * Fetches a single type entry in Strapi 4.
	 * @param {string} endpoint
	 */
	async getSingle(endpoint) {
		try {
			const res = await strapiFetch(`/api/${endpoint}?publicationState=preview`);
			if (res?.data) {
				return this.normalizeEntry(res);
			}
			return null;
		} catch {
			return null;
		}
	},

	/**
	 * Finds an entry by a field value using Strapi 4 filter syntax.
	 * @param {string} endpoint
	 * @param {string} field
	 * @param {string|number} value
	 */
	async findByField(endpoint, field, value) {
		const query = new URLSearchParams();
		query.set(`filters[${field}][$eq]`, String(value));
		query.set('publicationState', 'preview'); // includes drafts in v4
		query.set('pagination[pageSize]', '1');

		const res = await strapiFetch(`/api/${endpoint}?${query.toString()}`);
		const items = res?.data;
		if (Array.isArray(items) && items.length > 0) {
			return this.normalizeEntry(items[0]);
		}
		return null;
	},

	/**
	 * Lists entries.
	 * @param {string} endpoint
	 * @param {string} [queryString='']
	 */
	async list(endpoint, queryString = '') {
		const res = await strapiFetch(`/api/${endpoint}${queryString ? '?' + queryString : ''}`);
		return (res?.data || []).map((item) => this.normalizeEntry(item));
	},

	/**
	 * Lists entries with pagination, sorting, search, and draft/published filtering (Strapi 4).
	 * @param {string} endpoint
	 * @param {object} [options]
	 */
	async listPaginated(
		endpoint,
		{
			page = 1,
			pageSize = 15,
			sort = 'updatedAt:desc',
			search = '',
			searchFields = [],
			status = 'all',
			draftAndPublish = true,
			populate = []
		} = {}
	) {
		const params = new URLSearchParams();
		params.set('pagination[page]', String(page));
		params.set('pagination[pageSize]', String(pageSize));
		if (sort) params.set('sort[0]', sort);

		if (draftAndPublish) {
			if (status === 'published') {
				params.set('publicationState', 'live');
			} else {
				params.set('publicationState', 'preview');
				if (status === 'draft') {
					params.set('filters[publishedAt][$null]', 'true');
				}
			}
		}

		if (search && search.trim() && searchFields.length > 0) {
			const q = search.trim();
			searchFields.forEach((field, idx) => {
				params.set(`filters[$or][${idx}][${field}][$containsi]`, q);
			});
		}

		if (Array.isArray(populate) && populate.length > 0) {
			populate.forEach((p, idx) => params.set(`populate[${idx}]`, p));
		} else if (populate && typeof populate === 'object' && !Array.isArray(populate)) {
			for (const [k, v] of Object.entries(populate)) {
				params.set(k, String(v));
			}
		}

		const res = await strapiFetch(`/api/${endpoint}?${params.toString()}`);
		const entries = (res?.data || []).map((item) => this.normalizeEntry(item));
		const metaPagination = res?.meta?.pagination || {
			page,
			pageSize,
			pageCount: entries.length > 0 ? 1 : 0,
			total: entries.length
		};
		return { entries, pagination: metaPagination };
	},

	/**
	 * Fetches a single entry by ID (or single type) with deep population (Strapi 4).
	 * @param {string} endpoint
	 * @param {string|number|null} id
	 * @param {object} [options]
	 */
	async getOne(
		endpoint,
		id = null,
		{ isSingleType = false, status = 'draft', draftAndPublish = true, populate = [] } = {}
	) {
		const params = new URLSearchParams();
		if (draftAndPublish) {
			params.set('publicationState', status === 'published' ? 'live' : 'preview');
		}
		if (Array.isArray(populate) && populate.length > 0) {
			populate.forEach((p, idx) => params.set(`populate[${idx}]`, p));
		} else if (populate && typeof populate === 'object' && !Array.isArray(populate) && Object.keys(populate).length > 0) {
			for (const [k, v] of Object.entries(populate)) {
				params.set(k, String(v));
			}
		} else {
			params.set('populate', 'deep');
		}

		const path = isSingleType ? `/api/${endpoint}` : `/api/${endpoint}/${id}`;
		const qs = params.toString();
		try {
			const res = await strapiFetch(`${path}${qs ? `?${qs}` : ''}`);
			if (!res?.data) return null;
			return this.normalizeEntry(res);
		} catch (err) {
			if (err && /** @type {any} */ (err).status === 404) return null;
			throw err;
		}
	},

	/**
	 * Explicitly publishes an entry in Strapi 4 by setting publishedAt timestamp.
	 * @param {string} endpoint
	 * @param {number|string} [id]
	 * @param {{ isSingleType?: boolean }} [options]
	 */
	async publish(endpoint, id, { isSingleType = false } = {}) {
		const url = isSingleType ? `/api/${endpoint}` : `/api/${endpoint}/${id}`;
		const res = await strapiFetch(url, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				data: { publishedAt: new Date().toISOString() }
			})
		});
		return this.normalizeEntry(res);
	},

	/**
	 * Normalizes a Strapi 4 entry ({ id, attributes }) into standard { id, documentId, attributes }.
	 * @param {any} response
	 */
	normalizeEntry(response) {
		const raw = response?.data ? response.data : response;
		if (!raw) return null;

		return {
			id: raw.id,
			documentId: null,
			attributes: raw.attributes ? { ...raw.attributes } : { ...raw }
		};
	},

	/**
	 * Generates a direct URL to the entry in Strapi Admin UI.
	 * @param {any} entry
	 * @param {string} singularName
	 * @param {'collectionType'|'singleType'} [kind='collectionType']
	 * @param {string} [uid='']
	 */
	adminLink(entry, singularName, kind = 'collectionType', uid = '') {
		const base = getActiveStrapiAdminUrl();
		const typeUid = uid || `api::${singularName}.${singularName}`;
		if (kind === 'singleType') {
			return `${base}/content-manager/singleType/${typeUid}`;
		}
		const id = entry?.id;
		return `${base}/content-manager/collectionType/${typeUid}/${id}`;
	},

	/**
	 * Formats a relation connect object for Strapi 4.
	 * @param {any} relation
	 */
	formatRelation(relation) {
		if (!relation) return null;
		if (Array.isArray(relation)) {
			if (relation.length === 0) return { set: [] };
			return {
				set: relation.map((item) => (typeof item === 'object' && item !== null ? item.id : item))
			};
		}
		if (typeof relation === 'object' && ('set' in relation || 'connect' in relation || 'disconnect' in relation)) {
			return relation;
		}
		const id = typeof relation === 'object' ? relation.id : relation;
		return { connect: [id] };
	}
};
