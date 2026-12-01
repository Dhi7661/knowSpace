import { NextRequest, NextResponse } from 'next/server';
import { Type } from '@google/genai';
import { formatGeminiError, getGeminiClient, resolveModel } from '@/lib/gemini';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { document, count, difficulty, questionType, model } = body;

    if (!document) {
      return NextResponse.json({ error: 'Document is required.' }, { status: 400 });
    }

    const ai = getGeminiClient();
    const selectedModel = resolveModel(model);
    const numQuestions = Math.min(Math.max(Number(count) || 5, 3), 15);

    const docText = (document.pages || [])
      .map(
        (p: { pageNumber: number; sectionTitle: string; paragraphs: string[] }) =>
          `[Page ${p.pageNumber} — ${p.sectionTitle}]\n${p.paragraphs.join('\n')}`
      )
      .join('\n\n');

    const prompt = `Create ${numQuestions} ${difficulty || 'Medium'} difficulty "${questionType || 'Multiple choice'}" comprehension questions strictly grounded in "${document.title}".
For True / False questions, provide exactly 2 options: ["True", "False"]. For Multiple choice, provide 4 options.
Include the exact pageNumber and a brief explanation for the correct answer.

DOCUMENT CONTENT:
${docText}`;

    const response = await ai.models.generateContent({
      model: selectedModel,
      contents: prompt,
      config: {
        systemInstruction:
          'You are KnowSpace AI Quiz Generator. Create rigorous, unambiguous assessment questions directly grounded in the document text.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  pageNumber: { type: Type.INTEGER },
                  question: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                },
                required: ['pageNumber', 'question', 'options', 'correctIndex', 'explanation'],
              },
            },
          },
          required: ['questions'],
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
