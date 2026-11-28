import { GoogleGenAI } from '@google/genai';
import {
  ChatModelId,
  ChatTurn,
  VIDEO_GENERATION_MODEL,
  VideoAspectRatio,
  VideoDuration,
  VideoResolution,
} from '../engine/aiStudioConfig.ts';

export function getGeminiApiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please verify your API key in Settings > Secrets.'
    );
  }
  return key;
}

export function createGeminiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: getGeminiApiKey(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|403/i.test(raw)) {
    return {
      status: 403,
      message:
        'Gemini API access denied or key invalid. Please check your API key in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return {
      status: 429,
      message:
        'Gemini API quota reached (429). Please verify a billing-enabled API key in Settings > Secrets.',
    };
  }
  if (/NOT_FOUND|404/i.test(raw)) {
    return {
      status: 404,
      message: `Requested Gemini model was not found: ${raw}`,
    };
  }
  return { status: 500, message: raw || 'Unexpected Gemini API error.' };
}

export async function runMentorChat(params: {
  model: ChatModelId;
  systemInstruction: string;
  history: ChatTurn[];
  message: string;
}): Promise<{ reply: string; model: ChatModelId }> {
  const ai = createGeminiClient();
  const contents = [
    ...params.history.map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.text }],
    })),
    {
      role: 'user' as const,
      parts: [{ text: params.message }],
    },
  ];

  // Do not pass deprecated sampling parameters (temperature, topP, topK) to Gemini 4 models.
  const response = await ai.models.generateContent({
    model: params.model,
    contents,
    config: {
      systemInstruction: params.systemInstruction,
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error('The model returned an empty response. Please try again.');
  }
  return { reply: text, model: params.model };
}

export async function* streamMentorChat(params: {
  model: ChatModelId;
  systemInstruction: string;
  history: ChatTurn[];
  message: string;
}): AsyncGenerator<string, void, unknown> {
  const ai = createGeminiClient();
  const contents = [
    ...params.history.map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.text }],
    })),
    {
      role: 'user' as const,
      parts: [{ text: params.message }],
    },
  ];

  // Do not pass deprecated sampling parameters (temperature, topP, topK) to Gemini 4 models.
  const stream = await ai.models.generateContentStream({
    model: params.model,
    contents,
    config: {
      systemInstruction: params.systemInstruction,
    },
  });

  for await (const chunk of stream) {
    if (chunk.text) {
      yield chunk.text;
    }
  }
}

export interface VideoGenerationOutput {
  videoDataUrl?: string;
  videoUri?: string;
  mimeType: string;
  aspectRatio: VideoAspectRatio;
  model: string;
}

function extractVideoFromInteraction(
  interaction: { output_video?: { data?: string; uri?: string; mime_type?: string } | null },
  aspectRatio: VideoAspectRatio
): VideoGenerationOutput {
  const videoPart = interaction.output_video;
  if (!videoPart) {
    throw new Error('No video output was returned by gemini-omni-1.2-flash.');
  }
  const mimeType = videoPart.mime_type || 'video/mp4';
  if (videoPart.data) {
    return {
      videoDataUrl: `data:${mimeType};base64,${videoPart.data}`,
      mimeType,
      aspectRatio,
      model: VIDEO_GENERATION_MODEL,
    };
  }
  if (videoPart.uri) {
    return {
      videoUri: videoPart.uri,
      mimeType,
      aspectRatio,
      model: VIDEO_GENERATION_MODEL,
    };
  }
  throw new Error('Video output contained neither inline bytes nor a download URI.');
}

export async function generateVideoFromText(params: {
  prompt: string;
  aspectRatio: VideoAspectRatio;
  duration: VideoDuration;
  resolution: VideoResolution;
}): Promise<VideoGenerationOutput> {
  const ai = createGeminiClient();

  const interaction = await ai.interactions.create(
    {
      model: VIDEO_GENERATION_MODEL,
      input: params.prompt,
      background: false,
      store: false,
      stream: false,
      response_format: {
        type: 'video',
        aspect_ratio: params.aspectRatio,
        duration: params.duration,
        resolution: params.resolution,
      },
    } as Parameters<typeof ai.interactions.create>[0],
    { timeout: 300000 }
  );

  return extractVideoFromInteraction(
    interaction as { output_video?: { data?: string; uri?: string; mime_type?: string } | null },
    params.aspectRatio
  );
}

export async function animateImageToVideo(params: {
  imageBase64: string;
  mimeType: string;
  prompt: string;
  aspectRatio: VideoAspectRatio;
}): Promise<VideoGenerationOutput> {
  const ai = createGeminiClient();

  const interaction = await ai.interactions.create(
    {
      model: VIDEO_GENERATION_MODEL,
      input: [
        {
          type: 'image',
          mime_type: params.mimeType,
          data: params.imageBase64,
        },
        {
          type: 'text',
          text: params.prompt,
        },
      ],
      background: false,
      store: false,
      stream: false,
      response_format: {
        type: 'video',
        aspect_ratio: params.aspectRatio,
      },
    } as Parameters<typeof ai.interactions.create>[0],
    { timeout: 300000 }
  );

  return extractVideoFromInteraction(
    interaction as { output_video?: { data?: string; uri?: string; mime_type?: string } | null },
    params.aspectRatio
  );
}
