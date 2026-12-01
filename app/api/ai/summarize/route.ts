import { NextRequest, NextResponse } from 'next/server';
import { Type } from '@google/genai';
import { formatGeminiError, getGeminiClient, resolveModel } from '@/lib/gemini';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { documents, length, summaryType, model } = body;

    if (!Array.isArray(documents) || documents.length === 0) {
      return NextResponse.json({ error: 'Select at least one document.' }, { status: 400 });
    }

    const ai = getGeminiClient();
    const selectedModel = resolveModel(model);

    const docText = documents
      .map((d: { id: string; title: string; pages: { pageNumber: number; sectionTitle: string; paragraphs: string[] }[] }) =>
        (d.pages || [])
          .map(
            (p) =>
              `[DocID: ${d.id} | Title: ${d.title} | Page ${p.pageNumber} — ${p.sectionTitle}]\n${p.paragraphs.join('\n')}`
          )
          .join('\n\n')
      )
      .join('\n\n---\n\n');

    const prompt = `Generate a ${length || 'Standard'} length "${summaryType || 'Executive summary'}" from the following documents.
Return structured JSON with overview, mainFindings, importantDetails, keyTakeaways, and exact page references.

DOCUMENTS:
${docText}`;

    const response = await ai.models.generateContent({
      model: selectedModel,
      contents: prompt,
      config: {
        systemInstruction:
          'You are KnowSpace AI Summarizer. Synthesize documents faithfully with quantitative precision and accurate page-level references.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            overview: { type: Type.STRING },
            mainFindings: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            importantDetails: { type: Type.STRING },
            keyTakeaways: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            references: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  documentId: { type: Type.STRING },
                  documentTitle: { type: Type.STRING },
                  pageNumber: { type: Type.INTEGER },
                },
                required: ['documentId', 'documentTitle', 'pageNumber'],
              },
            },
          },
          required: ['overview', 'mainFindings', 'importantDetails', 'keyTakeaways', 'references'],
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
