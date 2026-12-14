import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const DATA_IMAGE_REGEX = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
const MAX_IMAGE_DATA_LENGTH = 260_000; // Allows up to ~190 KB base64 payload for moderation inspection

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  // Server-side AI image safety moderation for profile avatars (blocks nudity, explicit, gore, hate symbols)
  app.post('/api/moderate-avatar', async (req, res) => {
    try {
      const imageDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';
      if (!imageDataUrl || imageDataUrl.length > MAX_IMAGE_DATA_LENGTH) {
        return res.status(400).json({
          safe: false,
          reason: 'Image is missing or exceeds the maximum allowed upload size.',
        });
      }

      const match = DATA_IMAGE_REGEX.exec(imageDataUrl);
      if (!match) {
        return res.status(400).json({
          safe: false,
          reason: 'Only JPEG, PNG, and WebP profile images are supported.',
        });
      }

      const mimeType = match[1];
      const base64Data = match[2];

      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          safe: false,
          reason: 'Image safety moderation service is not configured on the server.',
        });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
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

      // Fail-closed if Gemini's built-in safety filters blocked the image
      const blockReason = response.promptFeedback?.blockReason;
      const finishReason = response.candidates?.[0]?.finishReason;
      if (blockReason || finishReason === 'SAFETY' || finishReason === 'PROHIBITED_CONTENT') {
        return res.status(200).json({
          safe: false,
          reason: 'This image was blocked by safety filters because it may contain explicit or inappropriate content.',
        });
      }

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        return res.status(200).json({
          safe: false,
          reason: 'Image could not be verified as safe. Please choose a different photo.',
        });
      }

      const parsed = JSON.parse(rawText) as { safe?: unknown; reason?: unknown };
      const isSafe = parsed.safe === true;
      const reason =
        typeof parsed.reason === 'string' && parsed.reason.trim().length > 0
          ? parsed.reason.trim().slice(0, 160)
          : isSafe
            ? 'Image approved.'
            : 'Image is not appropriate for an all-ages chess profile.';

      return res.status(200).json({ safe: isSafe, reason });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Moderation check failed.';
      console.error('Avatar moderation error:', msg);
      return res.status(502).json({
        safe: false,
        reason: 'Unable to verify image safety right now. Please try again shortly.',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IND Chess server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
