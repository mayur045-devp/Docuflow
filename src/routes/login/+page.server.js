import { fail, redirect } from '@sveltejs/kit';
import {
	authenticateUser,
	createSessionToken,
	SESSION_COOKIE_NAME
} from '$lib/server/security/auth.js';
import { loginLimiter } from '$lib/server/security/rate-limit.js';
import { getEnv } from '$lib/server/env.js';

export function load({ url }) {
	const env = getEnv();
	return {
		selectedAccount: url.searchParams.get('account') === 'marketing' ? 'marketing' : 'super_admin',
		accounts: { super_admin: env.SUPER_ADMIN_USERNAME, marketing: env.MARKETING_USERNAME }
	};
}

export const actions = {
	login: async ({ request, cookies, url, getClientAddress }) => {
		const ip = getClientAddress ? getClientAddress() : '127.0.0.1';
		const rate = loginLimiter.check(ip);
		if (!rate.allowed) {
			return fail(429, { message: 'Too many failed login attempts. Please try again later.' });
		}

		const data = await request.formData();
		const password = data.get('password');
		const username = data.get('username');

		if (!password || typeof password !== 'string') {
			return fail(400, { message: 'Password is required' });
		}

		const account = authenticateUser(username, password);
		if (!account) {
			return fail(400, { message: 'Invalid username or password' });
		}

		// Create signed session token
		const token = createSessionToken(account);
		cookies.set(SESSION_COOKIE_NAME, token, {
			path: '/',
			httpOnly: true,
			sameSite: 'strict',
			secure: process.env.NODE_ENV === 'production',
			maxAge: 60 * 60 * 24 * 7 // 7 days
		});

		const destination = new URL(url.searchParams.get('redirect') || '/', url.origin);
		const redirectTo =
			destination.origin === url.origin ? destination.pathname + destination.search : '/';
		throw redirect(303, redirectTo);
	},

	logout: async ({ cookies }) => {
		cookies.delete(SESSION_COOKIE_NAME, { path: '/' });
		throw redirect(303, '/login');
	},

	switchAccount: async ({ request, cookies }) => {
		const data = await request.formData();
		const account = data.get('account') === 'marketing' ? 'marketing' : 'super_admin';
		cookies.delete(SESSION_COOKIE_NAME, { path: '/' });
		throw redirect(303, `/login?account=${account}`);
	}
};
