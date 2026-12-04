import { sanitizeSourceText } from './chat';

export type QuizDifficulty = 'Basic' | 'Medium' | 'Hard';
export type QuizQuestionTypeOption = 'MCQ' | 'TRUE_FALSE' | 'MIXED';

export interface QuizExcerptInput {
  locator: string;
  content: string;
}

export function buildSummaryPrompt(excerptsText: string): string {
  const safeText = sanitizeSourceText(excerptsText);
  return [
    'Summarize the excerpts below for a student. Use only this text.',
    'Output:',
    '1. A summary of at most 250 words.',
    '2. Five key concepts as bullets.',
    '3. Any definitions that appear in the text (skip this part if there are none).',
    'Do not add information that is not in the excerpts.',
    '',
    '<excerpts>',
    safeText,
    '</excerpts>',
  ].join('\n');
}

export function buildReduceSummaryPrompt(groupSummaries: string[]): string {
  const combined = groupSummaries
    .map((summary, idx) => `--- Section Summary ${idx + 1} ---\n${summary}`)
    .join('\n\n');

  return [
    'Combine the section summaries below into one unified student study summary. Use only this text.',
    'Output:',
    '1. A summary of at most 250 words.',
    '2. Five key concepts as bullets.',
    '3. Any definitions that appear in the text (skip this part if there are none).',
    'Do not add information that is not in the summaries.',
    '',
    '<section_summaries>',
    sanitizeSourceText(combined),
    '</section_summaries>',
  ].join('\n');
}

export function buildQuizPrompt(params: {
  count: number;
  difficulty: QuizDifficulty;
  questionType: QuizQuestionTypeOption;
  excerpts: QuizExcerptInput[];
}): string {
  const typeInstruction =
    params.questionType === 'MCQ'
      ? 'Create only multiple-choice questions (4 options, exactly one correct).'
      : params.questionType === 'TRUE_FALSE'
        ? 'Create only true/false questions (options: ["True", "False"]).'
        : 'Mix multiple-choice questions (4 options, exactly one correct) and true/false questions.';

  const formattedExcerpts = params.excerpts
    .map((ex) => {
      const safeLocator = ex.locator.replace(/["<>]/g, ' ').trim();
      return `<excerpt locator="${safeLocator}">\n${sanitizeSourceText(ex.content)}\n</excerpt>`;
    })
    .join('\n');

  return [
    `Create ${params.count} ${params.difficulty} questions using ONLY the excerpts below.`,
    typeInstruction,
    'Return ONLY valid JSON, with no markdown and no commentary, in this shape:',
    '',
    '{"questions":[{"type":"MCQ" | "TRUE_FALSE","question":string,"options":string[] | null,"answer":string,"explanation":string,"locator":string}]}',
    '',
    'Rules:',
    '- "answer" must exactly match one of the options. For true/false, use "True" or "False".',
    '- "locator" must be copied exactly from the locator attribute of the excerpt the question came from.',
    '- "explanation" is one or two sentences that justify the answer using the excerpt.',
    '',
    '<excerpts>',
    formattedExcerpts,
    '</excerpts>',
  ].join('\n');
}

export function buildQuizRetryPrompt(
  originalPrompt: string,
  validationError: string
): string {
  return [
    originalPrompt,
    '',
    'Your previous JSON output failed validation with this error:',
    validationError,
    'Fix the issues and return ONLY valid JSON matching the exact schema and exact excerpt locators.',
  ].join('\n');
}

