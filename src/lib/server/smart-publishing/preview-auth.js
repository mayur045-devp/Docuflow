import crypto from 'node:crypto';

export function signPreview(id, origin, expires) {
	const secret = process.env.DOCUFLOW_WEBSITE_PREVIEW_SECRET;
	if (!secret || secret.length < 32) return '';
	return crypto.createHmac('sha256', secret).update(`${id}\n${origin}\n${expires}`).digest('hex');
}

export function validPreview(id, params) {
	const expires = Number(params.get('expires')),
		origin = params.get('siteOrigin');
	if (
		!Number.isInteger(expires) ||
		expires < Date.now() ||
		expires > Date.now() + 15 * 60 * 1000 ||
		!origin
	)
		return false;
	const expected = signPreview(id, origin, expires),
		actual = params.get('signature') || '';
	return (
		Boolean(expected) &&
		/^[a-f0-9]{64}$/.test(actual) &&
		crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(actual))
	);
}
