/**
 * accuracy.js
 *
 * Independent recognition accuracy evaluator for Checkpoint 2 and automated tests.
 * Measures title recognition, heading precision/recall/F1, heading hierarchy,
 * section-content association, FAQ pairing, CTA recognition, specialized roles,
 * content preservation, false positives/negatives, and ambiguity counts.
 *
 * @module recognition/accuracy
 */

function norm(s) {
	return (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Evaluates a UniversalStructuredDocument against an independently defined expectation spec.
 *
 * @param {ReturnType<import('./structured-doc.js').buildUniversalStructuredDocument>} doc
 * @param {object} expected
 * @param {string | null} [expected.title]
 * @param {string[]} [expected.headings]
 * @param {{ heading: string, mustContain?: string[], minBlocks?: number }[]} [expected.sectionAssociations]
 * @param {{ question: string, answerIncludes?: string }[]} [expected.faqPairs]
 * @param {{ heading: string, descriptionIncludes?: string } | null} [expected.cta]
 * @param {string[]} [expected.specializedRoles]
 * @param {number} [expected.expectedTables]
 * @param {number} [expected.expectedBulletItems]
 */
export function evaluateRecognitionAccuracy(doc, expected) {
	const actualTitle = doc.metadata.title?.text || null;
	const titleMatch =
		expected.title === undefined
			? true
			: expected.title === null
				? actualTitle === null
				: norm(actualTitle) === norm(expected.title);

	// Headings precision & recall
	const actualHeadings = doc.sections.map((s) => s.heading.text);
	const expectedHeadings = expected.headings || [];
	const expectedSet = new Set(expectedHeadings.map(norm));
	const actualSet = new Set(actualHeadings.map(norm));

	const truePositives = actualHeadings.filter((h) => expectedSet.has(norm(h)));
	const falsePositiveHeadings = actualHeadings.filter((h) => !expectedSet.has(norm(h)));
	const falseNegativeHeadings = expectedHeadings.filter((h) => !actualSet.has(norm(h)));

	const headingPrecision =
		actualHeadings.length === 0
			? expectedHeadings.length === 0
				? 1
				: 0
			: truePositives.length / actualHeadings.length;
	const headingRecall =
		expectedHeadings.length === 0
			? 1
			: truePositives.length / expectedHeadings.length;
	const headingF1 =
		headingPrecision + headingRecall === 0
			? 0
			: (2 * headingPrecision * headingRecall) / (headingPrecision + headingRecall);

	// Heading hierarchy (all main sections have valid level >= 2 and subsections level > parent)
	const validHierarchy = doc.sections.every(
		(s) =>
			s.heading.level >= 2 &&
			s.subsections.every((sub) => sub.heading.level > s.heading.level)
	);
	const headingHierarchyAccuracy = doc.sections.length === 0 ? 1 : validHierarchy ? 1 : 0;

	// Section-content association
	const assocSpecs = expected.sectionAssociations || [];
	let assocMatched = 0;
	for (const spec of assocSpecs) {
		const sec = doc.sections.find((s) => norm(s.heading.text) === norm(spec.heading));
		if (!sec) continue;
		const secText = norm(sec.contentBlocks.map((b) => b.text).join(' '));
		const minOk = spec.minBlocks ? sec.contentBlocks.length >= spec.minBlocks : sec.contentBlocks.length > 0;
		const snippetsOk = (spec.mustContain || []).every((snip) => secText.includes(norm(snip)));
		if (minOk && snippetsOk) assocMatched += 1;
	}
	const sectionAssociationAccuracy =
		assocSpecs.length === 0 ? 1 : assocMatched / assocSpecs.length;

	// FAQ pairing
	const expectedFaqs = expected.faqPairs || [];
	const actualFaqs = doc.faq?.items || [];
	let faqMatched = 0;
	for (const expFaq of expectedFaqs) {
		const found = actualFaqs.find(
			(a) =>
				norm(a.question) === norm(expFaq.question) &&
				(!expFaq.answerIncludes || norm(a.answerText).includes(norm(expFaq.answerIncludes)))
		);
		if (found) faqMatched += 1;
	}
	const falsePositiveFaqs = actualFaqs
		.filter((a) => !expectedFaqs.some((e) => norm(e.question) === norm(a.question)))
		.map((a) => a.question);
	const falseNegativeFaqs = expectedFaqs
		.filter((e) => !actualFaqs.some((a) => norm(a.question) === norm(e.question)))
		.map((e) => e.question);
	const faqPairingAccuracy =
		expectedFaqs.length === 0
			? actualFaqs.length === 0
				? 1
				: 0
			: faqMatched / expectedFaqs.length;

	// CTA recognition
	let ctaRecognitionAccuracy = 1;
	const ctaFalsePositives = [];
	const ctaFalseNegatives = [];
	if (expected.cta === null) {
		if (doc.cta) {
			ctaRecognitionAccuracy = 0;
			ctaFalsePositives.push(doc.cta.headingText);
		}
	} else if (expected.cta) {
		const hMatch = norm(doc.cta?.headingText) === norm(expected.cta.heading);
		const dMatch =
			!expected.cta.descriptionIncludes ||
			norm(doc.cta?.descriptionText).includes(norm(expected.cta.descriptionIncludes));
		ctaRecognitionAccuracy = hMatch && dMatch ? 1 : hMatch || dMatch ? 0.5 : 0;
		if (!hMatch) ctaFalseNegatives.push(expected.cta.heading);
	}

	// Specialized roles
	const expRoles = expected.specializedRoles || [];
	const actualRoles = new Set(Object.keys(doc.specializedSections || {}));
	const matchedRoles = expRoles.filter((r) => actualRoles.has(r));
	const missingRoles = expRoles.filter((r) => !actualRoles.has(r));
	const specializedRoleAccuracy =
		expRoles.length === 0 ? 1 : matchedRoles.length / expRoles.length;

	// Content preservation (tables, bullets, complete coverage)
	const tablesOk =
		expected.expectedTables === undefined || doc.tables.length === expected.expectedTables;
	const actualBullets = doc.lists.reduce((sum, l) => sum + l.items.length, 0);
	const bulletsOk =
		expected.expectedBulletItems === undefined || actualBullets === expected.expectedBulletItems;
	const contentPreservation = doc.coverage.isComplete && tablesOk && bulletsOk ? 1 : 0;

	const dimensions = [
		titleMatch ? 1 : 0,
		headingF1,
		headingHierarchyAccuracy,
		sectionAssociationAccuracy,
		faqPairingAccuracy,
		ctaRecognitionAccuracy,
		specializedRoleAccuracy,
		contentPreservation
	];
	const overallAccuracy =
		Math.round((dimensions.reduce((a, b) => a + b, 0) / dimensions.length) * 1000) / 1000;

	return {
		titleMatch,
		headingPrecision: Math.round(headingPrecision * 1000) / 1000,
		headingRecall: Math.round(headingRecall * 1000) / 1000,
		headingF1: Math.round(headingF1 * 1000) / 1000,
		headingHierarchyAccuracy,
		sectionAssociationAccuracy: Math.round(sectionAssociationAccuracy * 1000) / 1000,
		faqPairingAccuracy: Math.round(faqPairingAccuracy * 1000) / 1000,
		ctaRecognitionAccuracy,
		specializedRoleAccuracy: Math.round(specializedRoleAccuracy * 1000) / 1000,
		contentPreservation,
		overallAccuracy,
		falsePositives: {
			headings: falsePositiveHeadings,
			faqs: falsePositiveFaqs,
			ctas: ctaFalsePositives
		},
		falseNegatives: {
			headings: falseNegativeHeadings,
			faqs: falseNegativeFaqs,
			ctas: ctaFalseNegatives,
			specializedRoles: missingRoles
		},
		ambiguities: {
			count: doc.ambiguities.length,
			ambiguousBlocksCount: doc.ambiguousBlocks.length,
			eligibleForAutoPublish: doc.validationStatus.eligibleForAutoPublish,
			items: doc.ambiguities
		}
	};
}
