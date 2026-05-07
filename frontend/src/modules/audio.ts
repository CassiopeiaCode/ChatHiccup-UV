/**
 * 音频采集模块
 * 使用 ScriptProcessor 实现音频处理（兼容性好）
 */

export class AudioCapture {
  private audioContext: AudioContext | null = null
  private stream: MediaStream | null = null
  private source: MediaStreamAudioSourceNode | null = null
  private processor: ScriptProcessorNode | null = null
  public onAudioData: ((data: Float32Array) => void) | null = null

  getStream(): MediaStream | null {
    return this.stream
  }

  async start(): Promise<void> {
    try {
      // 请求麦克风权限
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          sampleRate: 16000 // VAD 和 Whisper 都用 16kHz
        }
      })
      
      // 创建音频上下文
      this.audioContext = new AudioContext({ sampleRate: 16000 })
      this.source = this.audioContext.createMediaStreamSource(this.stream)
      
      // 使用 ScriptProcessor（兼容性更好）
      // bufferSize 必须是 256, 512, 1024, 2048, 4096, 8192, 16384 之一
      // 使用 256 (16ms @ 16kHz) 减少延迟
      const bufferSize = 256
      this.processor = this.audioContext.createScriptProcessor(bufferSize, 1, 1)
      
      this.processor.onaudioprocess = (e) => {
        const inputData = e.inputBuffer.getChannelData(0)
        if (this.onAudioData) {
          // 复制数据（避免被覆盖）
          const audioData = new Float32Array(inputData)
          this.onAudioData(audioData)
        }
      }
      
      this.source.connect(this.processor)
      this.processor.connect(this.audioContext.destination)
      
      console.log('音频采集已启动，采样率:', this.audioContext.sampleRate)
      
    } catch (error: any) {
      console.error('音频采集失败:', error)
      throw new Error('无法访问麦克风: ' + error.message)
    }
  }
  
  stop(): void {
    if (this.processor) {
      this.processor.disconnect()
      this.processor = null
    }
    
    if (this.source) {
      this.source.disconnect()
      this.source = null
    }
    
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop())
      this.stream = null
    }
    
    if (this.audioContext) {
      this.audioContext.close()
      this.audioContext = null
    }
    
    console.log('音频采集已停止')
  }
}
