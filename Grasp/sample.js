export const sample = [
	{
		question: 'You type A, then B, then C. Which letter disappears when you press Undo once?',
		answers: ['C, the last one I typed.', 'A, because it came first.']
	},
	{
		question: 'Imagine each edit goes on top of a stack. Which edit is on top after those three letters?',
		answers: ['C is on top.', 'I’m unsure how the order works.']
	},
	{
		question: 'After removing C, you type D. What would the next two Undo actions remove, in order?',
		answers: ['D, then B. C is already gone.', 'D, then C.']
	}
];

export function review(answers) {
	const gaps = [];
	const strengths = [];
	if (answers[1] === 0) strengths.push('You identified C as the most recent edit on the stack.');
	else gaps.push({ concept: 'Top of the stack', note: 'Write A, B and C in order. Circle the last edit added.' });
	if (answers[2] === 0) strengths.push('You tracked the stack after removing C and adding D.');
	else gaps.push({ concept: 'What stays after Undo', note: 'Removing C leaves A and B. Adding D puts it above B. Trace the two removals again.' });
	return {
		summary: answers[2] === 0 ? 'You traced the two Undo actions correctly. Try explaining why B comes next in your own words.' : 'Try drawing the stack after each edit. Cross out an edit as soon as you undo it.',
		gaps, strengths
	};
}
