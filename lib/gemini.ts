import { GoogleGenAI } from '@google/genai';

export const ALLOWED_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
export type AllowedModel = (typeof ALLOWED_MODELS)[number];

export function resolveModel(requested?: string): AllowedModel {
  if (requested === 'gemini-3.1-flash-lite') return 'gemini-3.1-flash-lite';
  return 'gemini-4-hydrogen';
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add a valid Gemini API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function formatGeminiError(err: unknown): { message: string; status: number } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return { message: raw, status: 400 };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      message: 'API key permission denied. Check your GEMINI_API_KEY in Settings > Secrets.',
      status: 403,
    };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('400')) {
    return {
      message: 'Invalid Gemini API request or key. Please verify your configuration.',
      status: 400,
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      message: 'Rate limit or quota reached for Gemini API. Please retry shortly.',
      status: 429,
    };
  }
  return { message: raw || 'Failed to generate AI response.', status: 500 };
}
