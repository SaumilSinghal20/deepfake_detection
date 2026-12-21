import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

// Server-side proxy so the Hugging Face token never ships to the browser.
// Model: ViT fine-tuned for deepfake vs real (labels: Realism / Deepfake),
// served by the hf-inference provider. The original Hemg model is not
// supported by any Inference Provider, so it cannot be called this way.
// Set HF_API_TOKEN (or NEXT_PUBLIC_MODEL_API) in the deployment's env vars.
export async function POST(req: NextRequest) {
  const token = process.env.HF_API_TOKEN || process.env.NEXT_PUBLIC_MODEL_API;
  if (!token) {
    return NextResponse.json(
      { error: 'Detection model is not configured yet: set the HF_API_TOKEN environment variable on the deployment.' },
      { status: 503 },
    );
  }

  const body = await req.arrayBuffer();
  if (!body.byteLength) {
    return NextResponse.json({ error: 'No image received.' }, { status: 400 });
  }

  const upstream = await fetch(
    'https://router.huggingface.co/hf-inference/models/prithivMLmods/Deep-Fake-Detector-v2-Model',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': req.headers.get('content-type') || 'application/octet-stream',
      },
      body,
    },
  );

  const text = await upstream.text();
  let data: unknown;
  try { data = JSON.parse(text); } catch { data = { error: text.slice(0, 500) }; }

  if (!upstream.ok) {
    const message =
      upstream.status === 503
        ? 'Model is loading. Please try again in a few seconds.'
        : `Model API error (${upstream.status}).`;
    return NextResponse.json({ error: message, detail: data }, { status: upstream.status });
  }

  return NextResponse.json(data);
}
