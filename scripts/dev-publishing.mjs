// Runs the branch-owned tool and Titan integration. Does not edit .env or the source website.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
if (fs.existsSync('.env')) process.loadEnvFile('.env');
const editorPort = process.env.PORT || '5173';
const editorUrl = process.env.DOCUFLOW_PUBLIC_URL || `http://localhost:${editorPort}`;
const env = {
	...process.env,
	DOCUFLOW_PUBLIC_URL: editorUrl,
	DOCUFLOW_TITAN_SITE_URL: process.env.DOCUFLOW_TITAN_SITE_URL || 'http://localhost:5200',
	DOCUFLOW_WEBSITE_PREVIEW_SECRET:
		process.env.DOCUFLOW_WEBSITE_PREVIEW_SECRET || crypto.randomBytes(32).toString('hex')
};
const children = [
	spawn(
		process.execPath,
		[
			'node_modules/vite/bin/vite.js',
			'dev',
			'--host',
			'127.0.0.1',
			'--port',
			editorPort,
			'--strictPort'
		],
		{ env, stdio: 'inherit', windowsHide: true }
	),
	spawn(
		process.execPath,
		[
			'../../node_modules/vite/bin/vite.js',
			'dev',
			'--host',
			'127.0.0.1',
			'--port',
			'5200',
			'--strictPort'
		],
		{ cwd: 'integrations/titan-website', env, stdio: 'inherit', windowsHide: true }
	)
];
const stop = () => children.forEach((child) => child.kill());
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
children.forEach((child) =>
	child.on('exit', () => {
		stop();
		process.exitCode = child.exitCode || 0;
	})
);
console.log(
	`DocuFlow: ${editorUrl}/smart-publishing\nTitan blog: ${env.DOCUFLOW_TITAN_SITE_URL}/blog`
);
