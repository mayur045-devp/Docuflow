import { listJobs } from '$lib/server/jobs/store.js';
import { filterJobs } from '$lib/server/security/permissions.js';
import { getEnv } from '$lib/server/env.js';

export async function load({ locals }) {
	const jobs = filterJobs(locals.session, listJobs());
	return {
		jobs,
		retentionDays: getEnv().JOB_TTL_DAYS
	};
}
