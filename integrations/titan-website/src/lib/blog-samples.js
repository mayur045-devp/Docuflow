// Deliberately fictional neighbors: never presented as live CMS entries.
import { resourceCard } from './resource-card.js';

export const blogSamples = [
	['Planning a test campaign', 'Project Management'],
	['Keeping test procedures current', 'Test Catalog Management'],
	['A practical guide to lab scheduling', 'Test Scheduling'],
	['From test request to final report', 'Reporting'],
	['Organizing equipment records', 'Inventory Management'],
	['Preparing the lab for an audit', 'ISO/IEC 17025'],
	['Connecting engineering teams', 'Platform Overview'],
	['Understanding test data traceability', 'ALCOA'],
	['Building a reliable testing workflow', 'Test Lab Management']
].map(([title, category], index) => ({
	...resourceCard({
		title: `Sample: ${title}`,
		description: 'Sample content for checking the blog layout. This is not a published article.',
		categoryname: category,
		date: `2026-01-${String(20 - index).padStart(2, '0')}`
	}),
	sample: true,
	slug: `layout-sample-${index}`
}));
