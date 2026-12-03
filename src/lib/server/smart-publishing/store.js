import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { getEnv } from '../env.js';
import { canAccessContentType } from '../security/permissions.js';

export function problem(status, message) {
	return Object.assign(new Error(message), { status });
}

function directory() {
	const dir = path.resolve(getEnv().DATA_DIR, 'publishing-pages');
	fs.mkdirSync(dir, { recursive: true });
	return dir;
}

function filename(id) {
	if (!/^[a-f0-9-]{36}$/.test(id || '')) throw problem(400, 'Invalid page ID.');
	return path.join(directory(), `${id}.json`);
}

export function readPage(id, session) {
	if (!session) throw problem(401, 'Please sign in.');
	const file = filename(id);
	if (!fs.existsSync(file)) throw problem(404, 'Page not found.');
	const page = JSON.parse(fs.readFileSync(file, 'utf8'));
	if (!canAccessContentType(session, page.contentTypeUid))
		throw problem(403, 'You do not have access to this page.');
	return page;
}

export function writePage(page) {
	const file = filename(page.id);
	const temp = `${file}.${crypto.randomUUID()}.tmp`;
	fs.writeFileSync(temp, JSON.stringify(page));
	fs.renameSync(temp, file);
}

export function createPage(processed, session, destination) {
	const page = {
		...processed,
		id: crypto.randomUUID(),
		revision: 1,
		status: 'prepared',
		destination,
		payload: processed.mappingResult.payload,
		createdAt: new Date().toISOString(),
		updatedAt: new Date().toISOString(),
		updatedBy: session.user,
		history: [],
		mediaUploads: {},
		entry: null
	};
	writePage(page);
	return page;
}

export function listPages(session) {
	if (!session) throw problem(401, 'Please sign in.');
	return fs
		.readdirSync(directory())
		.filter((file) => file.endsWith('.json'))
		.flatMap((file) => {
			try {
				return [readPage(file.slice(0, -5), session)];
			} catch {
				return [];
			}
		})
		.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

// A filesystem lock also protects multiple Node processes sharing DATA_DIR.
export async function changePage(id, session, revision, action) {
	const file = filename(id);
	let lock;
	try {
		lock = fs.openSync(`${file}.lock`, 'wx');
	} catch (err) {
		if (err.code === 'EEXIST') throw problem(409, 'This page is being saved. Please try again.');
		throw err;
	}
	try {
		const page = readPage(id, session);
		if (revision !== page.revision)
			throw Object.assign(
				problem(409, 'This page changed in another window. Reopen it before saving.'),
				{ staleRevision: true }
			);
		const result = await action(page);
		return result;
	} finally {
		fs.closeSync(lock);
		fs.unlinkSync(`${file}.lock`);
	}
}

export function checkpoint(page, session, action) {
	page.history.unshift({
		revision: page.revision,
		payload: structuredClone(page.payload),
		at: page.updatedAt,
		by: page.updatedBy,
		action
	});
	page.history = page.history.slice(0, 30);
	page.revision++;
	page.updatedAt = new Date().toISOString();
	page.updatedBy = session.user;
}
