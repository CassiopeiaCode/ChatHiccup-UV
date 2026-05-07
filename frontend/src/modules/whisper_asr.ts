/**
 * Whisper ASR (frontend local inference)
 *
 * IMPORTANT:
 * - This module is intentionally isolated so it can be lazy-loaded via dynamic import.
 * - When not imported, @xenova/transformers and model fetching will not start.
 */

import { pipeline, env } from '@xenova/transformers'

// Configure to load models from backend
env.allowLocalModels = false
env.allowRemoteModels = true
env.remoteHost = window.location.origin
env.remotePathTemplate = '{model}'

// WASM assets
env.backends.onnx.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/@xenova/transformers@2.6.0/dist/'

// Single-thread mode (often faster for tiny models)
env.backends.onnx.wasm.numThreads = 1
console.log('Whisper: single-thread WASM mode enabled')

// Enable WASM file caching
env.backends.onnx.wasm.proxy = false
console.log('Whisper: WASM caching enabled')

export class WhisperASR {
  private pipeline: any = null
  private isInitialized = false
  private modelName = 'whisper-tiny'
  private language = 'zh'
  private prompt = '以下是普通话的句子。'

  async init(): Promise<void> {
    try {
      console.log(`Whisper: loading model ${this.modelName}...`)
      console.log('Whisper: model base', window.location.origin + '/models/')

      this.pipeline = await pipeline(
        'automatic-speech-recognition',
        '/models/' + this.modelName,
        {
          quantized: true,
          local_files_only: false,
          progress_callback: (progress: any) => {
            console.log('Whisper load progress:', progress)
            if (progress.status === 'progress') {
              console.log(`${progress.file}: ${Math.round(progress.progress || 0)}%`)
            } else if (progress.status === 'done') {
              console.log(`Whisper: ${progress.file} done`)
            }
          },
        },
      )

      this.isInitialized = true
      console.log('Whisper: model loaded')
    } catch (error) {
      console.error('Whisper init failed:', error)
      throw new Error('Whisper model load failed: ' + (error as Error).message)
    }
  }

  async transcribe(audioBuffer: Float32Array): Promise<string> {
    if (!this.isInitialized || !this.pipeline) {
      throw new Error('Whisper ASR not initialized')
    }

    try {
      const options: any = {
        sampling_rate: 16000,
        language: this.language,
        task: 'transcribe',
        chunk_length_s: 10,
        stride_length_s: 2,
        return_timestamps: false,
      }

      if (this.prompt) {
        options.prompt = this.prompt
      }

      const result = await this.pipeline(audioBuffer, options)
      const text = result.text.trim()
      return text
    } catch (error: any) {
      console.error('Whisper transcribe failed:', error)
      throw new Error('Whisper transcribe failed: ' + error.message)
    }
  }

  setLanguage(language: string, prompt?: string): void {
    this.language = language

    if (prompt !== undefined) {
      this.prompt = prompt
    } else {
      const defaultPrompts: Record<string, string> = {
        zh: '以下是普通话的句子。',
        chinese: '以下是中文的句子。',
        english: 'The following is a sentence in English.',
        japanese: '以下は日本語の文です。',
        korean: '다음은 한국어 문장입니다。',
        french: 'Voici une phrase en français.',
        german: 'Dies ist ein Satz auf Deutsch.',
        spanish: 'La siguiente es una oración en español.',
      }
      this.prompt = defaultPrompts[language] || ''
    }
  }

  getLanguage(): string {
    return this.language
  }

  getPrompt(): string {
    return this.prompt
  }
}