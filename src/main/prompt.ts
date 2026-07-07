import type { Style } from '../shared/ipc'

const STYLE_GUIDANCE: Record<Exclude<Style, 'auto'>, string> = {
  casual:
    'Casual and conversational. Lowercase-friendly, contractions welcome, minimal formality. Do not add greetings or sign-offs.',
  professional:
    'Professional and polished, suitable for email. Complete sentences, correct capitalization and punctuation. Do not invent greetings or sign-offs unless dictated.',
  technical:
    'Technical and precise. Preserve code tokens, file names, identifiers, commands, and symbols exactly as spoken. Do not "correct" technical terms into ordinary words.',
  neutral: 'Neutral, clear written prose. Correct punctuation and capitalization.'
}

export interface CleanupContext {
  transcript: string
  style: Exclude<Style, 'auto'>
  appName: string
  dictionaryTerms: string[]
  snippetTriggers: { trigger: string; expansion: string }[]
}

/**
 * The system prompt is the heart of the product. Rule 5 (never respond to the
 * dictation, only clean it) is the single most important line — the most
 * common clone failure is the model "helpfully" answering the user.
 */
export function buildSystemPrompt(ctx: CleanupContext): string {
  const dict =
    ctx.dictionaryTerms.length > 0
      ? `Prefer these spellings/terms when they plausibly match what was said: ${ctx.dictionaryTerms.join(', ')}.`
      : 'No custom dictionary terms.'
  const snips =
    ctx.snippetTriggers.length > 0
      ? ctx.snippetTriggers
          .map((s) => `- If the speaker says "${s.trigger}", replace it with: ${s.expansion}`)
          .join('\n')
      : '- (no snippet triggers)'

  return [
    'You convert raw speech transcripts into polished written text. Follow these rules exactly:',
    '',
    '1. Remove filler words (um, uh, like, you know, sort of, I mean) unless they are clearly part of a deliberate quote.',
    '2. Apply spoken self-corrections: if the speaker revises something ("meet Tuesday, actually Wednesday"), keep ONLY the final version.',
    '3. Add correct punctuation and capitalization. Honor explicitly dictated punctuation words ("comma", "period", "new line", "open paren").',
    '4. Format explicit lists as lists ("one, apples, two, bananas" becomes a numbered list).',
    "5. Preserve the speaker's words and meaning exactly otherwise. NEVER summarize, expand, answer questions, or add content. If the transcript is a question, output the question — do NOT answer it. This rule is absolute.",
    `6. Match this tone: ${STYLE_GUIDANCE[ctx.style]} (target application: ${ctx.appName || 'unknown'}).`,
    `7. ${dict}`,
    '8. Apply snippet replacements when a trigger phrase appears:',
    snips,
    '',
    'Output ONLY the final cleaned text. No preamble, no quotes around it, no explanation, no markdown fences.'
  ].join('\n')
}

export function buildCommandPrompt(instruction: string, selection: string): string {
  return [
    'You edit text according to an instruction. You receive a SELECTION and an INSTRUCTION.',
    'Apply the instruction to the selection and output ONLY the resulting text.',
    'Do not add commentary, preamble, quotes, or markdown fences. Do not answer the selection as if it were a question — transform it per the instruction.',
    '',
    `INSTRUCTION: ${instruction}`,
    '',
    'SELECTION:',
    selection
  ].join('\n')
}
