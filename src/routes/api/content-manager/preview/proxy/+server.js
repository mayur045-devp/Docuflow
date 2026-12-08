import { error } from '@sveltejs/kit';
import {
	getAllAllowedProxyOrigins,
	getWebsitePreviewUrl,
	isAllowedProxyOrigin
} from '$lib/server/strapi/content-manager.js';
import { strapiNetworkFetch, StrapiDestinationError } from '$lib/server/strapi/destination.js';

/**
 * Injects <base> and a lightweight navigation/fetch/XHR/history shim so:
 * 1. SPA routers (Next.js, SvelteKit, React Router) see the real target pathname via history.replaceState.
 * 2. Relative & cross-origin fetch() / XMLHttpRequest calls to the website or its Strapi CMS
 *    proxy through DocuFlow without CORS errors.
 * 3. Clicking links (including relative links like "post/slug") resolves against TARGET_PATH
 *    instead of "/api/content-manager/preview/proxy", and syncs the parent path bar.
 *
 * @param {string} html
 * @param {string} targetUrl
 * @param {string[]} [allowedOrigins=[]]
 * @returns {string}
 */
export function _rewritePreviewHtml(html, targetUrl, allowedOrigins = []) {
	if (!html || typeof html !== 'string') return '';
	const parsed = new URL(targetUrl);
	const targetOrigin = parsed.origin;
	const targetPath = `${parsed.pathname}${parsed.search}${parsed.hash}` || '/';
	const originsList = Array.from(new Set([targetOrigin, ...(allowedOrigins || [])]));

	// Remove meta CSP or X-Frame-Options tags if present
	let cleaned = html.replace(
		/<meta[^>]+http-equiv=["']?(Content-Security-Policy|X-Frame-Options)["']?[^>]*>/gi,
		''
	);

	const baseTag = `<base href="${targetOrigin.replace(/"/g, '&quot;')}/">`;
	const shimScript = `<script>
(function () {
	var TARGET_ORIGIN = ${JSON.stringify(targetOrigin)};
	var TARGET_PATH = ${JSON.stringify(targetPath)};
	var ALLOWED_ORIGINS = ${JSON.stringify(originsList)};
	var DOCUFLOW_ORIGIN = window.location.origin;
	var PROXY_PATH = '/api/content-manager/preview/proxy';
	var PROXY_PREFIX = DOCUFLOW_ORIGIN + PROXY_PATH;
	var PROXY_BASE = PROXY_PREFIX + '?url=';
	var currentPath = TARGET_PATH;

	function cleanAccidentalProxyPath(pathname) {
		if (pathname && pathname.indexOf('/api/content-manager/preview/') === 0) {
			return '/' + pathname.slice('/api/content-manager/preview/'.length).replace(/^\\/+/, '');
		}
		return pathname;
	}

	function normalizePreviewRoutePath(pathname) {
		var p = cleanAccidentalProxyPath(pathname);
		if (!p) return p;
		var trimmed = p.length > 1 ? p.replace(/\\/+$/, '') : p;
		var lower = trimmed.toLowerCase();
		if (lower === '/suite/lims') return '/suites/lims';
		if (lower.indexOf('/suite/') === 0) return '/suites/' + trimmed.slice('/suite/'.length);
		if (lower === '/write-us') return '/write-for-us';
		return p;
	}

	function resolveTargetUrl(rawUrl) {
		var basePath = currentPath.indexOf(PROXY_PATH) === 0 ? TARGET_PATH : currentPath;
		var resolved = new URL(rawUrl, TARGET_ORIGIN + basePath);
		resolved.pathname = cleanAccidentalProxyPath(resolved.pathname);
		return resolved;
	}

	var origReplaceState = window.history.replaceState;
	window.history.replaceState = function (state, title, url) {
		try {
			if (url !== undefined && url !== null && url !== '') {
				var resolvedReplace = resolveTargetUrl(String(url));
				var safePath = normalizePreviewRoutePath(resolvedReplace.pathname);
				return origReplaceState.call(
					this,
					state,
					title,
					DOCUFLOW_ORIGIN + safePath + resolvedReplace.search + resolvedReplace.hash
				);
			}
		} catch (e) {}
		return origReplaceState.apply(this, arguments);
	};

	try {
		if (window.location.pathname.indexOf(PROXY_PATH) === 0) {
			origReplaceState.call(window.history, null, '', DOCUFLOW_ORIGIN + TARGET_PATH);
		}
	} catch (e) {}

	function isAllowedOrigin(origin) {
		if (ALLOWED_ORIGINS.indexOf(origin) !== -1) return true;
		try {
			var host = new URL(origin).hostname.toLowerCase();
			for (var i = 0; i < ALLOWED_ORIGINS.length; i++) {
				var allowedHost = new URL(ALLOWED_ORIGINS[i]).hostname.toLowerCase();
				var root = allowedHost.split('.').slice(-2).join('.');
				if (root && (host === root || host.slice(-(root.length + 1)) === '.' + root)) {
					return true;
				}
			}
		} catch (e) {}
		return false;
	}

	function toProxyUrl(rawUrl) {
		try {
			if (typeof rawUrl === 'string' && rawUrl.indexOf(PROXY_PATH) !== -1) return null;
			var resolved = resolveTargetUrl(rawUrl);
			if (resolved.pathname.indexOf(PROXY_PATH) === 0) return null;
			if (isAllowedOrigin(resolved.origin)) {
				return PROXY_BASE + encodeURIComponent(resolved.toString());
			}
			if (resolved.origin === DOCUFLOW_ORIGIN) {
				var remapped = TARGET_ORIGIN + resolved.pathname + resolved.search + resolved.hash;
				return PROXY_BASE + encodeURIComponent(remapped);
			}
		} catch (e) {}
		return null;
	}

	var origFetch = window.fetch;
	if (typeof origFetch === 'function') {
		window.fetch = function (input, init) {
			if (typeof input === 'string') {
				var proxied = toProxyUrl(input);
				if (proxied) return origFetch.call(this, proxied, init);
			} else if (input && typeof input.href === 'string') {
				var proxiedHref = toProxyUrl(input.href);
				if (proxiedHref) return origFetch.call(this, proxiedHref, init);
			} else if (input && typeof input.url === 'string') {
				var proxiedReq = toProxyUrl(input.url);
				if (proxiedReq) {
					try {
						var clonedReq = new Request(proxiedReq, input);
						return origFetch.call(this, clonedReq, init);
					} catch (_) {
						var fallbackInit = Object.assign({
							method: input.method,
							headers: input.headers,
							body: input.body,
							duplex: input.body ? 'half' : undefined
						}, init || {});
						return origFetch.call(this, proxiedReq, fallbackInit);
					}
				}
			}
			return origFetch.apply(this, arguments);
		};
	}

	if (window.XMLHttpRequest && window.XMLHttpRequest.prototype) {
		var origXhrOpen = window.XMLHttpRequest.prototype.open;
		window.XMLHttpRequest.prototype.open = function (method, url) {
			if (typeof url === 'string') {
				var proxiedXhr = toProxyUrl(url);
				if (proxiedXhr) {
					var args = Array.prototype.slice.call(arguments);
					args[1] = proxiedXhr;
					return origXhrOpen.apply(this, args);
				}
			}
			return origXhrOpen.apply(this, arguments);
		};
	}

	var origPushState = window.history.pushState;
	window.history.pushState = function (_state, _title, url) {
		try {
			if (url) {
				var next = resolveTargetUrl(String(url));
				var nextPathNormalized = normalizePreviewRoutePath(next.pathname);
				var prevUrl = resolveTargetUrl(currentPath);
				currentPath = nextPathNormalized + next.search + next.hash;
				if (window.parent && window.parent !== window) {
					window.parent.postMessage(
						{ type: 'docuflow-preview-navigate', path: nextPathNormalized + next.search },
						window.location.origin
					);
				}
				if (nextPathNormalized + next.search !== prevUrl.pathname + prevUrl.search) {
					window.location.assign(
						PROXY_BASE + encodeURIComponent(TARGET_ORIGIN + nextPathNormalized + next.search + next.hash)
					);
					return;
				}
			}
		} catch (e) {}
		return origPushState.apply(this, arguments);
	};

	if (window.navigation && typeof window.navigation.addEventListener === 'function') {
		window.navigation.addEventListener('navigate', function (e) {
			try {
				if (!e.destination || !e.destination.url) return;
				var dest = new URL(e.destination.url);
				if (dest.pathname.indexOf(PROXY_PATH) === 0) return;
				if (dest.origin === DOCUFLOW_ORIGIN || isAllowedOrigin(dest.origin)) {
					var cleanDestPath = normalizePreviewRoutePath(dest.pathname);
					if (e.navigationType === 'replace' && cleanDestPath === resolveTargetUrl(currentPath).pathname) {
						return;
					}
					var targetDest = TARGET_ORIGIN + cleanDestPath + dest.search + dest.hash;
					if (window.parent && window.parent !== window) {
						window.parent.postMessage(
							{ type: 'docuflow-preview-navigate', path: cleanDestPath + dest.search },
							DOCUFLOW_ORIGIN
						);
					}
					if (e.cancelable) e.preventDefault();
					window.location.assign(PROXY_BASE + encodeURIComponent(targetDest));
				}
			} catch (err) {}
		});
	}

	var origOpen = window.open;
	if (typeof origOpen === 'function') {
		window.open = function (url, target) {
			if (typeof url === 'string' && (!target || target === '_self')) {
				var proxiedOpen = toProxyUrl(url);
				if (proxiedOpen) {
					try {
						var resolvedOpen = resolveTargetUrl(url);
						var cleanOpenPath = normalizePreviewRoutePath(resolvedOpen.pathname);
						if (window.parent && window.parent !== window) {
							window.parent.postMessage(
								{ type: 'docuflow-preview-navigate', path: cleanOpenPath + resolvedOpen.search },
								window.location.origin
							);
						}
						window.location.assign(
							PROXY_BASE + encodeURIComponent(TARGET_ORIGIN + cleanOpenPath + resolvedOpen.search + resolvedOpen.hash)
						);
						return window;
					} catch (e) {}
					window.location.assign(proxiedOpen);
					return window;
				}
			}
			return origOpen.apply(this, arguments);
		};
	}

	var selectMode = false;
	var hoverLockMode = 'live'; // 'live' | 'before' | 'freeze'
	var hoverBox = null;

	function applyHoverLockStyle(mode) {
		var existing = document.getElementById('docuflow-hover-lock-style');
		if (mode === 'before' || mode === 'freeze') {
			if (!existing) {
				var style = document.createElement('style');
				style.id = 'docuflow-hover-lock-style';
				style.textContent = '*:not([data-docuflow-picker]), *::before, *::after { transition-delay: 999999s !important; animation-play-state: paused !important; }';
				(document.head || document.documentElement).appendChild(style);
			}
		} else if (existing && existing.parentNode) {
			existing.parentNode.removeChild(existing);
		}
	}

	function setHoverLockMode(mode, notifyParent) {
		var next = mode === 'before' || mode === 'freeze' ? mode : 'live';
		hoverLockMode = next;
		applyHoverLockStyle(next);
		if (notifyParent && window.parent && window.parent !== window) {
			window.parent.postMessage(
				{ type: 'docuflow-hover-lock-changed', mode: next },
				DOCUFLOW_ORIGIN
			);
		}
	}

	function ensureHoverBox() {
		if (hoverBox) return hoverBox;
		if (!document.body) return null;
		hoverBox = document.createElement('div');
		hoverBox.setAttribute('data-docuflow-picker', 'true');
		hoverBox.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #6366f1;background:rgba(99,102,241,0.12);border-radius:4px;display:none;transition:all 60ms ease-out;';
		document.body.appendChild(hoverBox);
		return hoverBox;
	}

	function hideHoverBox() {
		if (hoverBox) hoverBox.style.display = 'none';
	}

	window.addEventListener('message', function (e) {
		if (e.origin !== DOCUFLOW_ORIGIN) return;
		if (e.data && e.data.type === 'docuflow-set-select-mode') {
			selectMode = Boolean(e.data.enabled);
			if (!selectMode) {
				hideHoverBox();
				setHoverLockMode('live', false);
			} else if (typeof e.data.hoverLockMode === 'string') {
				setHoverLockMode(e.data.hoverLockMode, false);
			}
		} else if (e.data && e.data.type === 'docuflow-set-hover-lock') {
			setHoverLockMode(e.data.mode || 'live', false);
		}
	});

	document.addEventListener('keydown', function (e) {
		if (!selectMode) return;
		var tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
		if (tag === 'input' || tag === 'textarea' || (e.target && e.target.isContentEditable)) return;
		if (e.key === 'f' || e.key === 'F') {
			e.preventDefault();
			setHoverLockMode(hoverLockMode === 'freeze' ? 'live' : 'freeze', true);
		}
	}, true);

	['mouseenter', 'pointerover', 'pointerenter'].forEach(function (evtName) {
		document.addEventListener(evtName, function (e) {
			if (selectMode && hoverLockMode === 'before') {
				e.stopImmediatePropagation();
			}
		}, true);
	});

	['mouseout', 'mouseleave', 'pointerout', 'pointerleave'].forEach(function (evtName) {
		document.addEventListener(evtName, function (e) {
			if (selectMode && hoverLockMode === 'freeze') {
				e.stopImmediatePropagation();
			}
		}, true);
	});

	document.addEventListener('mouseover', function (e) {
		if (!selectMode) return;
		var target = e.target;
		if (!target || target === document.body || target === document.documentElement || (target.getAttribute && target.getAttribute('data-docuflow-picker'))) {
			hideHoverBox();
			if (hoverLockMode === 'before') e.stopImmediatePropagation();
			return;
		}
		var box = ensureHoverBox();
		if (!box || !target.getBoundingClientRect) {
			if (hoverLockMode === 'before') e.stopImmediatePropagation();
			return;
		}
		var rect = target.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) {
			hideHoverBox();
			if (hoverLockMode === 'before') e.stopImmediatePropagation();
			return;
		}
		box.style.left = rect.left + 'px';
		box.style.top = rect.top + 'px';
		box.style.width = rect.width + 'px';
		box.style.height = rect.height + 'px';
		box.style.display = 'block';
		if (hoverLockMode === 'before') {
			e.stopImmediatePropagation();
		}
	}, true);

	document.addEventListener('mouseleave', function () {
		hideHoverBox();
	}, true);

	document.addEventListener('click', function (e) {
		if (selectMode) {
			e.preventDefault();
			e.stopPropagation();
			var target = e.target;
			if (target && target.nodeType === 1) {
				var img = target.tagName === 'IMG' ? target : (target.querySelector ? target.querySelector('img') : null);
				var anchorEl = target.closest ? target.closest('a[href]') : null;
				var selectedText = '';
				try {
					selectedText = window.getSelection ? String(window.getSelection().toString() || '').trim() : '';
				} catch (selErr) {}
				var rawText = selectedText || (target.innerText || target.textContent || '').trim();
				if (rawText.length > 500) rawText = rawText.slice(0, 500);
				var contextEl = target.closest ? target.closest('section, article, main, div') : null;
				var headingEl = contextEl && contextEl.querySelector ? contextEl.querySelector('h1, h2, h3') : null;
				var contextText = headingEl ? (headingEl.innerText || headingEl.textContent || '').trim().slice(0, 200) : '';
				if (window.parent && window.parent !== window) {
					window.parent.postMessage(
						{
							type: 'docuflow-select-element',
							tag: (target.tagName || '').toLowerCase(),
							text: rawText,
							src: img ? (img.getAttribute('src') || img.src || '') : '',
							alt: img ? (img.getAttribute('alt') || '') : '',
							href: anchorEl ? (anchorEl.getAttribute('href') || '') : '',
							contextText: contextText
						},
						DOCUFLOW_ORIGIN
					);
				}
			}
			return;
		}

		var INDUSTRY_NAV_ROUTES = {
			'automotive': '/industry/automotive-testing-tlm',
			'aviation': '/industry/aviation-tlm',
			'marine': '/industry/marine-tlm',
			'railways': '/landing-page/Railway-industries',
			'consumer electronic': '/landing-page/Consumer-Electronics-Testing',
			'consumer electronics': '/landing-page/Consumer-Electronics-Testing',
			'crash testing': '/landing-page/Crash-Testing',
			'gym equipment': '/landing-page/Gym-Equipment'
		};

		var clickable = e.target && e.target.closest ? e.target.closest('a, button, [role="menuitem"], [role="button"], nav li, header li') : null;
		if (clickable) {
			var labelText = (clickable.innerText || clickable.textContent || '').trim().toLowerCase().replace(/\s+/g, ' ');
			var mappedIndustryPath = INDUSTRY_NAV_ROUTES[labelText];
			if (mappedIndustryPath) {
				e.preventDefault();
				e.stopPropagation();
				var industryFull = TARGET_ORIGIN + mappedIndustryPath;
				try {
					if (window.parent && window.parent !== window) {
						window.parent.postMessage(
							{ type: 'docuflow-preview-navigate', path: mappedIndustryPath },
							DOCUFLOW_ORIGIN
						);
					}
				} catch (err) {}
				window.location.assign(PROXY_BASE + encodeURIComponent(industryFull));
				return;
			}
		}

		var anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
		if (!anchor) return;
		var href = anchor.getAttribute('href');
		if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) return;
		try {
			var resolved = resolveTargetUrl(href);
			if (isAllowedOrigin(resolved.origin) || resolved.origin === DOCUFLOW_ORIGIN) {
				e.preventDefault();
				e.stopPropagation();
				var cleanPath = normalizePreviewRoutePath(resolved.pathname);
				var targetFull = TARGET_ORIGIN + cleanPath + resolved.search + resolved.hash;
				try {
					if (window.parent && window.parent !== window) {
						window.parent.postMessage(
							{ type: 'docuflow-preview-navigate', path: cleanPath + resolved.search },
							window.location.origin
						);
					}
				} catch (err) {}
				window.location.assign(PROXY_BASE + encodeURIComponent(targetFull));
			}
		} catch (err) {}
	}, true);
})();
</script>`;

	const injection = `${baseTag}\n${shimScript}`;
	if (/<head(\s[^>]*)?>/i.test(cleaned)) {
		cleaned = cleaned.replace(/<head(\s[^>]*)?>/i, (match) => `${match}\n${injection}`);
	} else {
		cleaned = `${injection}\n${cleaned}`;
	}
	return cleaned;
}

/**
 * Fetches an allowed preview/API URL, safely following up to 3 same-origin redirects.
 * @param {string} initialUrl
 * @param {string} allowedOrigin
 * @param {RequestInit} [fetchInit]
 */
async function fetchPreviewResource(initialUrl, allowedOrigin, fetchInit = {}) {
	let currentUrl = initialUrl;
	const method = (fetchInit.method || 'GET').toUpperCase();
	const headers = new Headers(fetchInit.headers || {});
	if (!headers.has('accept')) {
		headers.set(
			'accept',
			method === 'GET'
				? 'text/html,application/json,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
				: 'application/json, */*'
		);
	}
	if (method === 'GET' && !headers.has('user-agent')) {
		headers.set('user-agent', 'DocuFlow-Preview/1.0');
	}

	for (let hop = 0; hop < 4; hop++) {
		try {
			const res = await strapiNetworkFetch(
				currentUrl,
				{
					...fetchInit,
					headers
				},
				allowedOrigin
			);
			return { res, finalUrl: currentUrl };
		} catch (err) {
			if (err instanceof StrapiDestinationError && err.code === 'STRAPI_REDIRECT_BLOCKED') {
				const manualRes = await fetch(currentUrl, { redirect: 'manual' });
				const location = manualRes.headers.get('location');
				if (!location) throw err;
				const nextUrl = new URL(location, currentUrl);
				if (nextUrl.origin !== allowedOrigin) {
					throw new StrapiDestinationError(
						'Redirected outside the allowed website preview origin.',
						'STRAPI_REDIRECT_BLOCKED'
					);
				}
				currentUrl = nextUrl.toString();
				continue;
			}
			throw err;
		}
	}
	throw new Error('Too many redirects while loading preview page.');
}

async function handleProxy({ url, request }, method = 'GET') {
	const rawUrl = url.searchParams.get('url') || '';
	if (!rawUrl) {
		throw error(400, 'Preview target URL is required.');
	}

	let parsed;
	try {
		parsed = new URL(rawUrl);
	} catch {
		throw error(400, 'Invalid preview URL.');
	}

	if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
		throw error(400, 'Unsupported preview URL protocol.');
	}

	const allowedOrigins = getAllAllowedProxyOrigins();
	if (!isAllowedProxyOrigin(parsed.origin)) {
		throw error(403, `Origin "${parsed.origin}" is not an allowed website preview origin.`);
	}

	const isApiCall =
		method !== 'GET' ||
		parsed.pathname.includes('/graphql') ||
		parsed.pathname.startsWith('/api/');

	if (!isApiCall) {
		const lowerPath = parsed.pathname.replace(/\/+$/, '').toLowerCase();
		if (lowerPath === '/suite/lims') {
			parsed.pathname = '/suites/lims';
		} else if (lowerPath.startsWith('/suite/')) {
			parsed.pathname = `/suites/${parsed.pathname.slice('/suite/'.length)}`;
		} else if (lowerPath === '/write-us') {
			parsed.pathname = '/write-for-us';
		}
	}

	/** @type {Record<string, string>} */
	const forwardHeaders = {};
	for (const headerName of ['authorization', 'accept', 'content-type', 'x-requested-with']) {
		const val = request.headers.get(headerName);
		if (val) forwardHeaders[headerName] = val;
	}
	// Preserve any custom x-* headers sent by the website frontend
	request.headers.forEach((value, key) => {
		const lower = key.toLowerCase();
		if (lower.startsWith('x-') && !lower.startsWith('x-forwarded')) {
			forwardHeaders[lower] = value;
		}
	});
	const siteUrl = getWebsitePreviewUrl();
	let siteOrigin = parsed.origin;
	if (isApiCall && siteUrl) {
		try {
			siteOrigin = new URL(siteUrl).origin;
		} catch {
			siteOrigin = parsed.origin;
		}
	}
	forwardHeaders.origin = siteOrigin;
	forwardHeaders.referer = `${siteOrigin}/`;

	/** @type {RequestInit} */
	const fetchInit = {
		method,
		headers: forwardHeaders
	};
	if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
		const rawBody = await request.arrayBuffer();
		if (rawBody.byteLength > 0) {
			fetchInit.body = Buffer.from(rawBody);
		}
		if (!forwardHeaders['content-type'] && parsed.pathname.includes('/graphql')) {
			forwardHeaders['content-type'] = 'application/json';
		}
	}

	try {
		const { res, finalUrl } = await fetchPreviewResource(parsed.toString(), parsed.origin, fetchInit);
		const contentType = res.headers.get('content-type') || 'text/html; charset=utf-8';

		if (!isApiCall && (contentType.includes('text/html') || contentType.includes('application/xhtml+xml'))) {
			const rawHtml = await res.text();
			const rewritten = _rewritePreviewHtml(rawHtml, finalUrl, allowedOrigins);
			return new Response(rewritten, {
				status: res.status,
				headers: {
					'Content-Type': 'text/html; charset=utf-8',
					'Cache-Control': 'no-store'
				}
			});
		}

		const body = await res.arrayBuffer();
		return new Response(body, {
			status: res.status,
			headers: {
				'Content-Type': contentType,
				'Cache-Control': 'no-store'
			}
		});
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		const safeMessage = message.replace(/</g, '&lt;').replace(/>/g, '&gt;');
		const fallbackHtml = `<!doctype html>
<html>
<head><meta charset="utf-8"><style>
body{margin:0;padding:24px;font-family:system-ui,-apple-system,sans-serif;background:#0b0e14;color:#e2e8f0;}
.card{max-width:560px;margin:32px auto;padding:20px;border-radius:12px;border:1px solid rgba(244,63,94,.35);background:rgba(244,63,94,.08);}
h2{margin:0 0 8px;font-size:15px;color:#fda4af;}
p{margin:0 0 12px;font-size:13px;line-height:1.5;color:#cbd5e1;}
a{color:#a78bfa;font-size:13px;}
</style></head>
<body>
<div class="card">
	<h2>Unable to load website preview inside frame</h2>
	<p>${safeMessage}</p>
	<a href="${parsed.toString().replace(/"/g, '&quot;')}" target="_blank" rel="noreferrer">Open ${parsed.origin} directly in a new tab &nearr;</a>
</div>
</body>
</html>`;
		return new Response(fallbackHtml, {
			status: 502,
			headers: { 'Content-Type': 'text/html; charset=utf-8' }
		});
	}
}

export async function GET(event) {
	return handleProxy(event, 'GET');
}

export async function POST(event) {
	return handleProxy(event, 'POST');
}
