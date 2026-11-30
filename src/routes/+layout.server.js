import { getActiveConnection } from '$lib/server/strapi/connection.js';

export async function load({ locals }) {
	const session = locals.session ? { user: locals.session.user, role: locals.session.role } : null;
	try {
		const conn = getActiveConnection();
		return {
			strapiUrl: conn.strapiUrl,
			session
		};
	} catch {
		return {
			strapiUrl: '',
			session
		};
	}
}
