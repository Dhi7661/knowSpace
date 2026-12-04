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

export interface TextGenerationResult {
  text: string;
  inputTokens?: number;
  outputTokens?: number;
}

export interface TextGenerationClient {
  readonly modelName: string;
  generateText(params: {
    systemInstruction?: string;
    userMessage: string;
    jsonMode?: boolean;
  }): Promise<TextGenerationResult>;
}

export interface ChatModelClient extends TextGenerationClient {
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

    async generateText({ systemInstruction, userMessage, jsonMode }) {
      const response = await ai.models.generateContent({
        model: config.model,
        contents: [{ role: 'user', parts: [{ text: userMessage }] }],
        config: {
          ...(systemInstruction ? { systemInstruction } : {}),
          temperature: 0.2,
          ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
        },
      });
      return {
        text: response.text ?? '',
        inputTokens: response.usageMetadata?.promptTokenCount,
        outputTokens: response.usageMetadata?.candidatesTokenCount,
      };
    },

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
