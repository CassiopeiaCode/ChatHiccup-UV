/**
 * ASR (Automatic Speech Recognition) 模块
 *
 * 仅包含后端 ASR（Doubao）调用与音频编码工具。
 * 前端 Whisper（Transformers.js）已迁移到 `frontend/src/modules/whisper_asr.ts`
 * 以便通过 const 开关进行动态加载，关闭时不加载 transformers 与模型文件。
 */

function float32ToInt16PCM(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length)
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]))
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff
  }
  return out
}

function encodeWav16kMonoPCM(audio: Float32Array, sampleRate = 16000): Blob {
  const pcm16 = float32ToInt16PCM(audio)
  const bytesPerSample = 2
  const blockAlign = 1 * bytesPerSample
  const byteRate = sampleRate * blockAlign
  const dataSize = pcm16.length * bytesPerSample

  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)

  let offset = 0
  const writeString = (s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i))
    offset += s.length
  }

  writeString('RIFF')
  view.setUint32(offset, 36 + dataSize, true); offset += 4
  writeString('WAVE')
  writeString('fmt ')
  view.setUint32(offset, 16, true); offset += 4
  view.setUint16(offset, 1, true); offset += 2
  view.setUint16(offset, 1, true); offset += 2
  view.setUint32(offset, sampleRate, true); offset += 4
  view.setUint32(offset, byteRate, true); offset += 4
  view.setUint16(offset, blockAlign, true); offset += 2
  view.setUint16(offset, 16, true); offset += 2
  writeString('data')
  view.setUint32(offset, dataSize, true); offset += 4

  for (let i = 0; i < pcm16.length; i++, offset += 2) {
    view.setInt16(offset, pcm16[i], true)
  }

  return new Blob([buffer], { type: 'audio/wav' })
}

export class DoubaoASRClient {
  private endpoint = '/api/asr'

  async transcribeBlob(blob: Blob, filename = 'audio.webm'): Promise<string> {
    const fd = new FormData()
    fd.append('audio', blob, filename)

    const resp = await fetch(this.endpoint, {
      method: 'POST',
      body: fd,
    })

    const json = await resp.json().catch(() => ({}))
    if (!resp.ok) {
      throw new Error(json?.detail || json?.error || `ASR HTTP ${resp.status}`)
    }
    const text = (json?.text || '').toString().trim()
    return text
  }

  async transcribe(audioBuffer: Float32Array): Promise<string> {
    const wav = encodeWav16kMonoPCM(audioBuffer, 16000)
    return this.transcribeBlob(wav, 'audio.wav')
  }
}
