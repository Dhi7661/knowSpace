import { NextRequest, NextResponse } from 'next/server';
import { Type } from '@google/genai';
import { formatGeminiError, getGeminiClient, resolveModel } from '@/lib/gemini';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { message, history, documents, model, settings } = body;

    if (!message || typeof message !== 'string') {
      return NextResponse.json({ error: 'Message is required.' }, { status: 400 });
    }

    const ai = getGeminiClient();
    const selectedModel = resolveModel(model);

    const docContext = Array.isArray(documents)
      ? documents
          .map((d: { id: string; title: string; pages: { pageNumber: number; sectionTitle: string; paragraphs: string[]; highlightedCitation?: { text: string } }[] }) => {
            const pageText = (d.pages || [])
              .map(
                (p) =>
                  `[Document ID: ${d.id} | Title: ${d.title} | Page ${p.pageNumber} — ${p.sectionTitle}]\n` +
                  p.paragraphs.join('\n') +
                  (p.highlightedCitation ? `\nHighlighted: ${p.highlightedCitation.text}` : '')
              )
              .join('\n\n');
            return pageText;
          })
          .join('\n\n---\n\n')
      : '';

    const conversationHistory = Array.isArray(history)
      ? history
          .slice(-6)
          .map((m: { role: string; content: string }) => `${m.role.toUpperCase()}: ${m.content}`)
          .join('\n')
      : '';

    const strictInstruction = settings?.strictSourceGrounding
      ? 'STRICT SOURCE GROUNDING ENABLED: Only state facts directly supported by the provided document pages. If the documents lack evidence, clearly state what is missing.'
      : 'Prioritize facts from the provided document pages and cite exact page numbers.';

    const styleInstruction =
      settings?.responseStyle === 'Detailed analytical'
        ? 'Provide thorough analytical context in your answer and 3-5 detailed key findings.'
        : settings?.responseStyle === 'Executive brief'
          ? 'Provide an ultra-crisp executive synthesis in 2 sentences and 2-3 high-impact findings.'
          : 'Provide a clear, structured, concise answer and 2-4 crisp key findings.';

    const systemInstruction = `You are KnowSpace AI, a citation-grounded document research assistant.
${strictInstruction}
${styleInstruction}
Always attach exact citations pointing to the provided documents and page numbers when referencing document content.
Each citation must include: sourceLabel (e.g. "Source 1", "Page 3"), documentId (must match provided Document ID), documentTitle, pageNumber (integer), and a short verbatim quote.`;

    const prompt = `DOCUMENT CONTEXT:
${docContext}

RECENT CONVERSATION:
${conversationHistory || 'None'}

USER QUESTION:
${message}`;

    const response = await ai.models.generateContent({
      model: selectedModel,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            answer: {
              type: Type.STRING,
              description: 'Direct, well-written answer to the user question.',
            },
            keyFindings: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Bullet points of key findings grounded in the document.',
            },
            citations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  sourceLabel: { type: Type.STRING },
                  documentId: { type: Type.STRING },
                  documentTitle: { type: Type.STRING },
                  pageNumber: { type: Type.INTEGER },
                  quote: { type: Type.STRING },
                },
                required: ['sourceLabel', 'documentId', 'documentTitle', 'pageNumber', 'quote'],
              },
            },
          },
          required: ['answer', 'keyFindings', 'citations'],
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
