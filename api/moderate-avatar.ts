import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const DATA_IMAGE_REGEX = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
const MAX_IMAGE_DATA_LENGTH = 260_000;

interface ServerlessRequest {
  method?: string;
  body?: { imageDataUrl?: unknown } | string;
}

interface ServerlessResponse {
  status(code: number): ServerlessResponse;
  json(payload: unknown): void;
}

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ safe: false, reason: 'Method not allowed.' });
    return;
  }

  try {
    const rawBody = typeof req.body === 'string' ? (JSON.parse(req.body) as { imageDataUrl?: unknown }) : req.body;
    const imageDataUrl = typeof rawBody?.imageDataUrl === 'string' ? rawBody.imageDataUrl.trim() : '';

    if (!imageDataUrl || imageDataUrl.length > MAX_IMAGE_DATA_LENGTH) {
      res.status(400).json({
        safe: false,
        reason: 'Image is missing or exceeds the maximum allowed upload size.',
      });
      return;
    }

    const match = DATA_IMAGE_REGEX.exec(imageDataUrl);
    if (!match) {
      res.status(400).json({
        safe: false,
        reason: 'Only JPEG, PNG, and WebP profile images are supported.',
      });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        safe: false,
        reason: 'Image safety moderation service is not configured on the server.',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: match[1],
              data: match[2],
            },
          },
          {
            text:
              'Evaluate whether this image is appropriate as a public profile picture on an all-ages online chess platform. ' +
              'Mark safe=false if it contains ANY nudity, partial nudity, sexually explicit or suggestive content, lingerie/swimwear focus, pornography, graphic violence/gore, hate symbols, self-harm, illegal drugs, or explicit profanity. ' +
              'Mark safe=true only if the image is clearly family-friendly and safe for all ages (such as a regular portrait, chess theme, pet, scenery, illustration, or logo).',
          },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            safe: {
              type: Type.BOOLEAN,
              description: 'True only if the image is strictly safe for an all-ages public profile picture.',
            },
            reason: {
              type: Type.STRING,
              description: 'Short plain-language reason (under 140 characters).',
            },
          },
          required: ['safe', 'reason'],
        },
      },
    });

    const blockReason = response.promptFeedback?.blockReason;
    const finishReason = response.candidates?.[0]?.finishReason;
    if (blockReason || finishReason === 'SAFETY' || finishReason === 'PROHIBITED_CONTENT') {
      res.status(200).json({
        safe: false,
        reason: 'This image was blocked by safety filters because it may contain explicit or inappropriate content.',
      });
      return;
    }

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      res.status(200).json({
        safe: false,
        reason: 'Image could not be verified as safe. Please choose a different photo.',
      });
      return;
    }

    const parsed = JSON.parse(rawText) as { safe?: unknown; reason?: unknown };
    const isSafe = parsed.safe === true;
    const reason =
      typeof parsed.reason === 'string' && parsed.reason.trim().length > 0
        ? parsed.reason.trim().slice(0, 160)
        : isSafe
          ? 'Image approved.'
          : 'Image is not appropriate for an all-ages chess profile.';

    res.status(200).json({ safe: isSafe, reason });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Moderation check failed.';
    console.error('Avatar moderation error:', msg);
    res.status(502).json({
      safe: false,
      reason: 'Unable to verify image safety right now. Please try again shortly.',
    });
  }
}
