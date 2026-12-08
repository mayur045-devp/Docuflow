import { error } from '@sveltejs/kit';
import { getEnv } from '../env.js';

export const SUPER_ADMIN = 'super_admin';
export const MARKETING = 'marketing';

export function isSuperAdmin(session) {
	return session?.role === SUPER_ADMIN;
}

export function canAccessContentType(session, uid) {
	if (isSuperAdmin(session)) return true;
	if (session?.role !== MARKETING || typeof uid !== 'string') return false;
	const allowed = getEnv()
		.MARKETING_CONTENT_TYPE_UIDS.split(',')
		.map((value) => value.trim())
		.filter(Boolean);
	return allowed.includes(uid);
}

export function requireContentTypeAccess(session, uid) {
	if (!canAccessContentType(session, uid))
		error(403, 'You do not have access to this content type.');
}

export function filterContentTypes(session, contentTypes) {
	return Object.fromEntries(
		Object.entries(contentTypes || {}).filter(([uid]) => canAccessContentType(session, uid))
	);
}

export function filterJobs(session, jobs) {
	return jobs.filter((job) => canAccessContentType(session, job.contentTypeUid));
}

export function canPublishContent(session, uid) {
	if (!session) return false;
	return canAccessContentType(session, uid);
}

export function requirePublishAccess(session, uid) {
	requireContentTypeAccess(session, uid);
	if (!canPublishContent(session, uid)) {
		error(403, 'You do not have permission to publish this content type.');
	}
}
