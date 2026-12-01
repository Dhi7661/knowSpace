import { NextRequest, NextResponse } from 'next/server';
import { Type } from '@google/genai';
import { formatGeminiError, getGeminiClient, resolveModel } from '@/lib/gemini';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { docA, docB, model } = body;

    if (!docA || !docB) {
      return NextResponse.json(
        { error: 'Both baseline and comparison documents are required.' },
        { status: 400 }
      );
    }

    const ai = getGeminiClient();
    const selectedModel = resolveModel(model);

    const formatDoc = (doc: { id: string; title: string; pages: { pageNumber: number; sectionTitle: string; paragraphs: string[] }[] }) =>
      `[DocID: ${doc.id} | Title: ${doc.title}]\n` +
      (doc.pages || [])
        .map((p) => `Page ${p.pageNumber} (${p.sectionTitle}): ${p.paragraphs.join(' ')}`)
        .join('\n');

    const prompt = `Compare these two documents side by side. Identify an overview of differences, key similarities, key changes, a structured findings matrix comparing shared metrics or topics with explicit deltas, and source references.

BASELINE DOCUMENT (A):
${formatDoc(docA)}

COMPARISON DOCUMENT (B):
${formatDoc(docB)}`;

    const response = await ai.models.generateContent({
      model: selectedModel,
      contents: prompt,
      config: {
        systemInstruction:
          'You are KnowSpace AI Document Comparison engine. Compare documents accurately, highlighting concrete metric shifts, agreements, and divergences.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            overview: { type: Type.STRING },
            similarities: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            keyChanges: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            findings: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  metric: { type: Type.STRING },
                  valueA: { type: Type.STRING },
                  valueB: { type: Type.STRING },
                  delta: { type: Type.STRING },
                  trend: { type: Type.STRING, description: 'positive, warning, or neutral' },
                },
                required: ['metric', 'valueA', 'valueB', 'delta', 'trend'],
              },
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
          required: ['overview', 'similarities', 'keyChanges', 'findings', 'references'],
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
