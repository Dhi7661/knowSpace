import { NextRequest, NextResponse } from 'next/server';
import { Type } from '@google/genai';
import { formatGeminiError, getGeminiClient, resolveModel } from '@/lib/gemini';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { document, deckTitle, count, model } = body;

    if (!document) {
      return NextResponse.json({ error: 'Document is required.' }, { status: 400 });
    }

    const ai = getGeminiClient();
    const selectedModel = resolveModel(model);
    const numCards = Math.min(Math.max(Number(count) || 8, 4), 25);

    const docText = (document.pages || [])
      .map(
        (p: { pageNumber: number; sectionTitle: string; paragraphs: string[] }) =>
          `[Page ${p.pageNumber} — ${p.sectionTitle}]\n${p.paragraphs.join('\n')}`
      )
      .join('\n\n');

    const prompt = `Generate ${numCards} high-yield active-recall flashcards for a deck titled "${deckTitle || document.title}" strictly from "${document.title}".
Each flashcard has a concise front question/concept, a clear back answer, and the source pageNumber.

DOCUMENT CONTENT:
${docText}`;

    const response = await ai.models.generateContent({
      model: selectedModel,
      contents: prompt,
      config: {
        systemInstruction:
          'You are KnowSpace AI Flashcard Builder. Produce crisp front-and-back active-recall study cards anchored to exact document pages.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            cards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  front: { type: Type.STRING },
                  back: { type: Type.STRING },
                  pageNumber: { type: Type.INTEGER },
                },
                required: ['front', 'back', 'pageNumber'],
              },
            },
          },
          required: ['cards'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    return NextResponse.json(parsed);
  } catch (err) {
    const { message, status } = formatGeminiError(err);
    return NextResponse.json({ error: message }, { status });
  }
}
