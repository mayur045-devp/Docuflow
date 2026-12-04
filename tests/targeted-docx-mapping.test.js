import { describe, expect, it } from 'vitest';
import { extractIntermediateDocument } from '../src/lib/server/document/intermediate.js';
import { mapDocumentToSchema } from '../src/lib/server/mapping/semantic-mapper.js';

function makeSchema() {
	return {
		attributes: {
			title: { type: 'string' },
			slug: { type: 'uid', targetField: 'title' },
			content: { type: 'blocks' },
			coverImage: { type: 'media', multiple: false },
			buttontitle: { type: 'string' },
			buttonsubtitle: { type: 'string' },
			contentNew: {
				type: 'component',
				repeatable: true,
				schema: { attributes: { title: { type: 'string' }, content: { type: 'richtext' } } }
			}
		}
	};
}

function makeDocument() {
	return {
		blocks: [
			{ id: 'b1', type: 'heading', level: 1, text: 'Test Lab Scheduling', html: 'Test Lab Scheduling', sectionPath: ['Test Lab Scheduling'] },
			{ id: 'b2', type: 'paragraph', text: 'Introductory description.', html: '<p>Introductory description.</p>', sectionPath: ['Test Lab Scheduling'] },
			{ id: 'b3', type: 'list', ordered: false, text: 'First point', items: [{ text: 'First point', html: 'First point', level: 0 }], html: '<li>First point</li>', sectionPath: ['Test Lab Scheduling'] },
			{ id: 'b4', type: 'heading', level: 2, text: 'The Constraints Every Booking Has to Hold', html: 'The Constraints Every Booking Has to Hold', sectionPath: ['Test Lab Scheduling', 'The Constraints Every Booking Has to Hold'] },
			{ id: 'b5', type: 'heading', level: 3, text: 'Test articles and prototype build states', html: 'Test articles and prototype build states', sectionPath: ['Test Lab Scheduling', 'The Constraints Every Booking Has to Hold', 'Test articles and prototype build states'] },
			{ id: 'b6', type: 'paragraph', text: 'Prototype parts are often the scarcest resource.', html: '<p>Prototype parts are often the scarcest resource.</p>', sectionPath: ['Test Lab Scheduling', 'The Constraints Every Booking Has to Hold'] },
			{ id: 'b7', type: 'image', imageId: 'img-1', text: '[Image: section image]', alt: 'section image', html: '<img src="docimg://img-1" alt="section image">', sectionPath: ['Test Lab Scheduling', 'The Constraints Every Booking Has to Hold'] },
			{ id: 'b8', type: 'heading', level: 2, text: 'Ready to schedule your lab?', html: 'Ready to schedule your lab?', sectionPath: ['Test Lab Scheduling', 'Ready to schedule your lab?'] },
			{ id: 'b9', type: 'paragraph', text: 'Bring DVPs and technicians together with TITAN.', html: '<p>Bring DVPs and technicians together with TITAN.</p>', sectionPath: ['Test Lab Scheduling', 'Ready to schedule your lab?'] }
		],
		images: [{ id: 'img-1', mime: 'image/png', bytes: 10, alt: 'section image' }],
		hints: [],
		plainText: '',
		markdown: '',
		warnings: []
	};
}

describe('targeted DOCX-to-Strapi mapping rules', () => {
	it('keeps content images out of coverImage, maps CTA fields, and groups internal headings', () => {
		const documentModel = makeDocument();
		const mapped = mapDocumentToSchema({
			intermediateDoc: extractIntermediateDocument(documentModel),
			documentModel,
			contentTypeDef: makeSchema()
		});

		expect(mapped.data.coverImage).toBeNull();
		expect(mapped.data.buttontitle).toBe('Ready to schedule your lab?');
		expect(mapped.data.buttonsubtitle).toContain('Bring DVPs');
		expect(mapped.data.slug).toBe('test-lab-scheduling');
		expect(mapped.data.content).toContain('First point');
		expect(mapped.data.content).not.toContain('Prototype parts');
		expect(mapped.data.contentNew).toHaveLength(1);
		expect(mapped.data.contentNew[0].title).toBe('The Constraints Every Booking Has to Hold');
		expect(mapped.data.contentNew[0].content).toContain('<h3>Test articles and prototype build states</h3>');
		expect(mapped.data.contentNew[0].content).toContain('docimg://img-1');
	});
});
