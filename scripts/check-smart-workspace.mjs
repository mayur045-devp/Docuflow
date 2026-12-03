// Isolated browser smoke test. Never uses the connected CMS or application data.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import net from 'node:net';
import { chromium } from 'playwright';
import { Document, Packer, Paragraph, HeadingLevel } from 'docx';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'docuflow-browser-'));
async function freePort() {
	return new Promise((resolve, reject) => {
		const listener = net.createServer();
		listener.on('error', reject);
		listener.listen(0, '127.0.0.1', () => {
			const address = listener.address();
			listener.close(() => resolve(address.port));
		});
	});
}
const port = await freePort(),
	sitePort = await freePort(),
	origin = `http://localhost:${port}`,
	siteOrigin = `http://localhost:${sitePort}`;
const secret = crypto.randomBytes(32).toString('hex');
const env = {
	...process.env,
	PORT: String(port),
	HOST: '127.0.0.1',
	ORIGIN: origin,
	PROTOCOL_HEADER: 'x-forwarded-proto',
	NODE_ENV: 'production',
	DATA_DIR: dataDir,
	STRAPI_URL: 'https://cms.invalid',
	STRAPI_API_TOKEN: 'isolated-test-token',
	STRAPI_VERSION: '5',
	STRAPI_ADMIN_EMAIL: '',
	STRAPI_ADMIN_PASSWORD: '',
	APP_PASSWORD: 'isolated-admin-password',
	MARKETING_PASSWORD: 'isolated-marketing-password',
	SUPER_ADMIN_USERNAME: 'testadmin',
	MARKETING_USERNAME: 'testmarketing',
	SESSION_SECRET: secret,
	AI_PROVIDER: 'mock',
	DOCUFLOW_PUBLIC_URL: origin,
	DOCUFLOW_TITAN_SITE_URL: siteOrigin,
	DOCUFLOW_WEBSITE_PREVIEW_SECRET: secret
};
const server = spawn(process.execPath, ['scripts/start.js'], {
	cwd: process.cwd(),
	env,
	windowsHide: true,
	stdio: ['ignore', 'pipe', 'pipe']
});
const website = spawn(process.execPath, ['build/index.js'], {
	cwd: path.resolve('integrations/titan-website'),
	env: { ...env, PORT: String(sitePort) },
	windowsHide: true,
	stdio: ['ignore', 'pipe', 'pipe']
});
let serverLog = '';
server.stdout.on('data', (chunk) => (serverLog += chunk));
server.stderr.on('data', (chunk) => (serverLog += chunk));
website.stdout.on('data', (chunk) => (serverLog += chunk));
website.stderr.on('data', (chunk) => (serverLog += chunk));
let browser, page;
try {
	for (let i = 0; i < 60; i++) {
		try {
			if ((await fetch(`${origin}/api/health`)).ok) break;
		} catch {
			/* Wait for listener. */
		}
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
	browser = await chromium.launch({ headless: true });
	const context = await browser.newContext({
		viewport: { width: 1440, height: 1000 },
		extraHTTPHeaders: { 'x-forwarded-proto': 'http' }
	});
	const tokenData = Buffer.from(
		JSON.stringify({
			user: 'Browser tester',
			role: 'super_admin',
			iat: Date.now(),
			exp: Date.now() + 3600000
		})
	).toString('base64url');
	const token = `${tokenData}.${crypto.createHmac('sha256', secret).update(tokenData).digest('base64url')}`;
	await context.addCookies([{ name: 'docuflow_session', value: token, url: origin }]);
	page = await context.newPage();
	const errors = [];
	page.on('pageerror', (err) => {
		errors.push(err.message);
		console.error('Browser runtime:', err.message);
	});
	await page.goto(`${origin}/smart-publishing`, { waitUntil: 'networkidle', timeout: 90000 });
	await page.getByRole('heading', { name: 'From document to website.' }).waitFor();
	await page.locator('form select').nth(1).selectOption('api::blog.blog');
	const docx = await Packer.toBuffer(
		new Document({
			sections: [
				{
					children: [
						new Paragraph({ text: 'Browser article', heading: HeadingLevel.TITLE }),
						new Paragraph('This article is created by an isolated browser check.'),
						new Paragraph({ text: 'A useful section', heading: HeadingLevel.HEADING_1 }),
						new Paragraph('This section provides useful content to edit in the preview.')
					]
				}
			]
		})
	);
	await page.getByTestId('document-upload').setInputFiles({
		name: 'browser-article.docx',
		mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
		buffer: docx
	});
	await page
		.locator('form input[type=file]')
		.nth(1)
		.setInputFiles({
			name: 'cover.png',
			mimeType: 'image/png',
			buffer: fs.readFileSync('integrations/titan-website/static/images/blog.png')
		});
	await page.getByRole('button', { name: 'Create preview', exact: true }).click();
	await page.getByRole('button', { name: 'Publish page', exact: true }).waitFor({ timeout: 20000 });
	const title = page.locator('textarea[id="value-title"]');
	await title.fill('Edited in the browser');
	await page.getByRole('button', { name: 'Save changes', exact: true }).click();
	await page.getByRole('status').filter({ hasText: 'Changes saved in DocuFlow.' }).waitFor();
	await page.reload({ waitUntil: 'networkidle' });
	await page.getByRole('button', { name: /^My pages/ }).click();
	await page.getByRole('button').filter({ hasText: 'Edited in the browser' }).click();
	assert.equal(
		await page.locator('textarea[id="value-title"]').inputValue(),
		'Edited in the browser'
	);
	await page.getByRole('button', { name: 'History', exact: true }).click();
	await page.getByRole('button', { name: 'Restore', exact: true }).first().click();
	await page.getByRole('status').filter({ hasText: 'Previous content restored.' }).waitFor();
	assert.notEqual(
		await page.locator('textarea[id="value-title"]').inputValue(),
		'Edited in the browser'
	);
	await page.getByRole('button', { name: 'Website preview', exact: true }).click();
	const site = page.frameLocator('iframe[title="Website preview"]');
	await site.locator('h1[data-docuflow-field="title"]:visible').first().waitFor();
	await site.locator('img.cover').waitFor();
	await site.locator('img.cover').evaluate((el) => el.decode());
	assert.ok(
		await site.locator('img.cover').evaluate((el) => el.naturalWidth > 0),
		'Signed preview images load'
	);
	await page
		.getByText('Click a marked field in the website preview to edit it here.', { exact: true })
		.waitFor();
	await page.screenshot({
		path: 'test-results/smart-workspace-website-preview.png',
		fullPage: true
	});
	await page.getByRole('button', { name: 'Editable content', exact: true }).click();
	await page.locator('textarea[id="value-title"]').fill('Unsaved blog preview');
	await page.getByRole('button', { name: 'Blog section preview', exact: true }).click();
	const card = site.locator('[data-preview-card="true"]');
	await site.getByRole('heading', { name: 'All Blogs', exact: true }).waitFor();
	await card.locator('h2').waitFor();
	await card.getByRole('link', { name: 'Unsaved blog preview', exact: true }).waitFor();
	assert.equal(await card.locator('h2').innerText(), 'Unsaved blog preview');
	assert.equal(await site.locator('#blog-section-preview article').count(), 9);
	await card.locator('img.cover').evaluate((el) => el.decode());
	assert.equal(
		await site
			.locator('#blog-section-preview .grid')
			.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length),
		3,
		'Desktop listing uses three columns'
	);
	await site.getByRole('button', { name: 'Next', exact: true }).click();
	assert.equal(await site.locator('#blog-section-preview article').count(), 1);
	await site.getByRole('button', { name: 'Previous', exact: true }).click();
	assert.equal(await site.locator('#blog-section-preview article').count(), 9);
	await site.getByRole('button', { name: 'Project Management', exact: true }).click();
	assert.equal(await site.locator('#blog-section-preview article').count(), 1);
	assert.equal(await card.count(), 0);
	await site.getByRole('button', { name: 'All', exact: true }).click();
	await card.locator('h2').waitFor();
	const standalone = await context.newPage();
	await standalone.goto(await page.locator('iframe').getAttribute('src'), { waitUntil: 'networkidle' });
	await standalone.screenshot({ path: 'test-results/blog-listing-preview-desktop.png', fullPage: true });
	await standalone.setViewportSize({ width: 390, height: 844 });
	await standalone.screenshot({ path: 'test-results/blog-listing-preview-mobile.png', fullPage: true });
	await standalone.close();
	await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
	await page.screenshot({ path: 'test-results/smart-workspace-blog-section.png', fullPage: true });
	await page.setViewportSize({ width: 390, height: 844 });
	await page.getByRole('button', { name: 'Mobile', exact: true }).click();
	assert.equal(
		await site
			.locator('#blog-section-preview .grid')
			.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length),
		1,
		'Mobile section stacks cards'
	);
	assert.ok(
		await card.locator('h2').evaluate((el) => {
			const rect = el.getBoundingClientRect();
			return rect.top >= 0 && rect.top < window.innerHeight;
		}),
		'Mobile preview stays on the selected blog section'
	);
	await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
	await page.screenshot({
		path: 'test-results/smart-workspace-blog-section-mobile.png',
		fullPage: true
	});
	await page.setViewportSize({ width: 1440, height: 1000 });
	await page.getByRole('button', { name: 'Desktop', exact: true }).click();
	await card.getByRole('link', { name: 'Open blog preview', exact: false }).click();
	await site.locator('h1[data-docuflow-field="title"]:visible').filter({ hasText: 'Unsaved blog preview' }).first().waitFor();
	assert.equal(await site.locator('h1[data-docuflow-field="title"]:visible').first().innerText(), 'Unsaved blog preview');
	await site.getByRole('link', { name: 'Back to blog listing preview', exact: true }).click();
	await card.locator('h2').waitFor();
	await card.locator('[data-docuflow-field="title"]').click();
	await page.locator('textarea[id="value-title"]').waitFor();
	assert.equal(
		await page
			.locator('textarea[id="value-title"]')
			.evaluate((el) => el === document.activeElement),
		true,
		'Website field selects its editor'
	);
	await page.screenshot({ path: 'test-results/smart-workspace-desktop.png', fullPage: true });
	await page.setViewportSize({ width: 390, height: 844 });
	await page.getByRole('button', { name: 'Mobile', exact: true }).click();
	await page.screenshot({ path: 'test-results/smart-workspace-mobile.png', fullPage: true });
	assert.ok(
		await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
		'Mobile page should not overflow horizontally'
	);
	assert.deepEqual(errors, [], 'No browser runtime errors');
	console.log(
		'Browser checks passed: DOCX upload, edit/save/restore, signed article and blog listing previews, cover images, category filters, pagination, desktop/mobile layout, article navigation, click-to-edit. No live CMS writes.'
	);
} catch (err) {
	if (page) {
		console.error((await page.locator('body').innerText()).slice(-4000));
		await page.screenshot({ path: 'test-results/smart-workspace-failure.png', fullPage: true });
	}
	console.error(serverLog.slice(-3000));
	throw err;
} finally {
	await browser?.close();
	server.kill();
	website.kill();
}
