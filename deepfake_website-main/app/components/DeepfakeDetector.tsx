'use client'

import { useState, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link'
import { MdKeyboardBackspace } from "react-icons/md";



function verdictLabel(label: string) {
  if (label === 'Artificial') return 'AI-generated';
  if (label === 'Real' || label === 'Realism') return 'Real';
  return 'Deepfake';
}

// Cache the pipeline so the model loads once per page session.
let classifierPromise: Promise<any> | null = null;
function getClassifier(pipeline: any, setStatus: (s: string) => void, forceWasm = false) {
  if (!classifierPromise) {
    const progress = (p: any) => {
      if (p?.status === 'progress' && p?.file?.endsWith('.onnx')) {
        setStatus(`Downloading model... ${Math.round(p.progress || 0)}%`);
      }
    };
    classifierPromise = (async () => {
      // Only use WebGPU when an adapter actually exists; otherwise the
      // pipeline loads fine but fails at inference with "no available backend".
      let useWebGPU = false;
      // Android/iOS WebGPU fails on the 4-bit model's MatMulNBits kernels
      // (OrtRun Transpose error), so phones always take the WASM path.
      const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad/i.test(navigator.userAgent);
      if (!forceWasm && !isMobile && typeof navigator !== 'undefined' && (navigator as any).gpu) {
        try { useWebGPU = !!(await (navigator as any).gpu.requestAdapter()); } catch { useWebGPU = false; }
      }
      if (useWebGPU) {
        try {
          return await pipeline(
            'image-classification',
            'prithivMLmods/AI-vs-Deepfake-vs-Real-ONNX',
            { dtype: 'q4f16', device: 'webgpu', progress_callback: progress },
          );
        } catch { /* fall through to WASM */ }
      }
      return pipeline(
        'image-classification',
        'prithivMLmods/AI-vs-Deepfake-vs-Real-ONNX',
        { dtype: 'q8', device: 'wasm', progress_callback: progress },
      );
    })().catch((e) => { classifierPromise = null; throw e; });
  }
  return classifierPromise;
}

export default function DeepfakeDetector() {
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>('');
  const [result, setResult] = useState<any>(null);
  const [status, setStatus] = useState<string>('');

  const handleImageChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      
      if (file.size > 5 * 1024 * 1024) {
        alert('File size must be less than 5MB ');
        return;
      }

      if (!file.type.startsWith('image/')) {
        alert('Please upload an image file ');
        return;
      }

      setSelectedImage(file);
      setPreview(URL.createObjectURL(file));
    }
  }, []);

  const handleAnalyze = useCallback(async () => {
    if (!selectedImage) return;
    setLoading(true);
    setError('');
    setResult(null);

    try {
      // Run the model in the browser (Transformers.js + ONNX): no API key,
      // no server cost, and the image never leaves the user's device.
      // First run downloads the quantized model (~50 MB), then it is cached.
      setStatus('Loading model (first time downloads ~50 MB, then cached)...');
      const { pipeline } = await import('@huggingface/transformers');
      let classifier = await getClassifier(pipeline, setStatus);
      setStatus('Analyzing image on your device...');
      let output;
      try {
        output = await classifier(URL.createObjectURL(selectedImage));
      } catch (inferenceError) {
        // GPU backend failed at inference time: rebuild on WASM and retry once.
        classifierPromise = null;
        setStatus('GPU unavailable, switching to CPU (WASM)...');
        classifier = await getClassifier(pipeline, setStatus, true);
        output = await classifier(URL.createObjectURL(selectedImage));
      }
      setResult(output);
      setStatus('');

    } catch (err) {
      console.error('Error:', err);
      setError('Detection failed on this device. Please try again, or use a desktop browser.');
      console.error(err);
    } finally {
      setLoading(false);
      setStatus('');
    }
  }, [selectedImage]);

  const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      
      if (file.size > 5 * 1024 * 1024) {
        alert('File size must be less than 5MB');
        return;
      }

      if (!file.type.startsWith('image/')) {
        alert('Please upload an image file');
        return;
      }

      setSelectedImage(file);
      setPreview(URL.createObjectURL(file));
    }
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  return (
    
    <div className="min-h-screen bg-black text-white p-6">
      <div className="max-w-4xl mx-auto">
        <div className="bg-black/95 backdrop-blur-lg rounded-xl shadow-lg p-8 border border-[#D5FE52]/30">
          <div className="mb-8">
            <h2 className="text-3xl font-bold text-[#D5FE52]">🔍 TruthLens</h2>
            <p className="text-gray-300 mt-2">
              Upload an image to check if it's real and fake as based on confidence.
            </p>
          </div>

          <div className="space-y-6">
            <div 
              className="border-2 border-dashed border-[#D5FE52]/30 rounded-lg p-8 hover:border-[#D5FE52] transition-colors"
              onDrop={handleDrop}
              onDragOver={handleDragOver}
            >
              <label className="flex flex-col items-center cursor-pointer">
                <div className="text-center">
                  <p className="text-gray-300">Click to upload or drag and drop</p>
                  <p className="text-sm text-gray-400">PNG, JPG up to 5MB</p>
                </div>
                <input
                  type="file"
                  className="hidden"
                  onChange={handleImageChange}
                  accept="image/*"
                />
              </label>
            </div>

            {preview && (
              <div className="relative w-full h-64 border rounded-lg overflow-hidden">
                <Image
                  src={preview}
                  alt="Preview"
                  fill
                  className="object-contain"
                  priority
                />
              </div>
            )}

            {error && (
              <div className="p-4 bg-red-900/50 text-red-200 rounded-lg border border-red-500/50">
                {error}
              </div>
            )}

            <button
              onClick={handleAnalyze}
              disabled={!selectedImage || loading}
              className={`
                w-full py-3 px-4 rounded-lg font-medium transition-all duration-300  transform
                ${loading || !selectedImage 
                  ? 'bg-[#D5FE52]/50 text-black cursor-not-allowed'
                  : 'bg-[#D5FE52] text-black  hover:bg-[#D5FE52]/90 '}`}
            >
              {loading ? (
                <div className="flex items-center justify-center">
                  <svg className="animate-spin h-5 w-5 mr-3" viewBox="0 0 24 24">
                    <circle 
                      className="opacity-25" 
                      cx="12" 
                      cy="12" 
                      r="10" 
                      stroke="currentColor" 
                      strokeWidth="4"
                      fill="none"
                    />
                    <path 
                      className="opacity-75" 
                      fill="currentColor" 
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    />
                  </svg>
                  {status || 'Processing...'}
                </div>
              ) : (
                'Detect the image'
              )}
            </button>

            {result && (
              <div className="mt-6 p-6 bg-black/50 rounded-lg border border-[#D5FE52]/30">
                <div className="space-y-4">
                  <h3 className="text-xl font-semibold text-[#D5FE52]">Analysis Results</h3>
                  
                  {Array.isArray(result) && result.length > 0 ? (
                    <div className="space-y-4">
                      <p className="text-2xl font-bold text-white">
                        {result[0].score < 0.6
                          ? `Uncertain — leaning ${verdictLabel(result[0].label)}`
                          : `Verdict: Likely ${verdictLabel(result[0].label)}`}
                        {' '}({(result[0].score * 100).toFixed(1)}% confidence)
                      </p>
                      {result[0].score < 0.6 && (
                        <p className="text-sm text-yellow-300">Low confidence: this image is ambiguous for the model (common with photos of printed photos, heavy compression, or posters). Treat the result as inconclusive.</p>
                      )}
                      {result.map((r: any) => (
                        <div key={r.label}>
                          <div className="flex justify-between text-sm text-gray-300 mb-1">
                            <span>{r.label === 'Artificial' ? 'AI-generated' : r.label}</span>
                            <span>{(r.score * 100).toFixed(1)}%</span>
                          </div>
                          <div className="h-2 bg-white/10 rounded">
                            <div className="h-2 bg-[#D5FE52] rounded" style={{ width: `${Math.round(r.score * 100)}%` }} />
                          </div>
                        </div>
                      ))}
                      <p className="text-xs text-gray-500">Model output is a probability estimate, not proof. Verify important media through other sources.</p>
                    </div>
                  ) : (
                    <div className="bg-black/90 p-4 rounded border border-[#D5FE52]/20">
                      <pre className="text-sm whitespace-pre-wrap break-words text-white">
                        {JSON.stringify(result, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
        <Link
        href="/"
        >
         <button 
          className='w-full py-3 px-4 rounded-lg font-medium mt-10 bg-[#D5FE52] text-black transition-transform duration-0.4 hover:bg-[#b3d543]'>
          Back 
         </button>
      </Link>
    </div>
    
      
    </div>
  );
}
