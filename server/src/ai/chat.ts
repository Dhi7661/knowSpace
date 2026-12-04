import { Content, GoogleGenAI } from '@google/genai';

export interface ChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

export interface ChatStreamChunk {
  text?: string;
  inputTokens?: number;
  outputTokens?: number;
}

export interface ChatModelClient {
  readonly modelName: string;
  streamAnswer(params: {
    systemInstruction: string;
    history: ChatHistoryTurn[];
    userMessage: string;
    abortSignal?: AbortSignal;
  }): AsyncIterable<ChatStreamChunk>;
}

export function createGeminiChatClient(config: {
  apiKey: string;
  model: string;
}): ChatModelClient {
  const ai = new GoogleGenAI({ apiKey: config.apiKey });

  return {
    modelName: config.model,

    async *streamAnswer({
      systemInstruction,
      history,
      userMessage,
      abortSignal,
    }): AsyncIterable<ChatStreamChunk> {
      const contents: Content[] = [
        ...history.map((turn) => ({
          role: turn.role,
          parts: [{ text: turn.text }],
        })),
        {
          role: 'user',
          parts: [{ text: userMessage }],
        },
      ];

      const stream = await ai.models.generateContentStream({
        model: config.model,
        contents,
        config: {
          systemInstruction,
          temperature: 0.2,
          abortSignal,
        },
      });

      for await (const chunk of stream) {
        if (abortSignal?.aborted) {
          break;
        }
        yield {
          text: chunk.text,
          inputTokens: chunk.usageMetadata?.promptTokenCount,
          outputTokens: chunk.usageMetadata?.candidatesTokenCount,
        };
      }
    },
  };
}
