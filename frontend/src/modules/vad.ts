/**
 * VAD (Voice Activity Detection) 模块
 * 使用 Silero VAD ONNX 模型检测语音活动
 * 
 * 模型说明：
 * - Silero VAD v5: 轻量级（~1.5M），语言无关
 * - 模型会自动从 HuggingFace 下载并缓存
 */

import * as ort from 'onnxruntime-web'

export class VoiceActivityDetector {
  private session: ort.InferenceSession | null = null
  private speechState: 'idle' | 'speaking' = 'idle'
  private speechFrames: number = 0
  private silenceFrames: number = 0
  private audioBuffer: Float32Array[] = []
  private preBuffer: Float32Array[] = [] // 预缓冲区，保存检测前的音频
  
  // VAD 模型状态
  private vadState: ort.Tensor | null = null
  
  // 参数（优化响应速度）
  private readonly SAMPLE_RATE = 16000
  private readonly FRAME_MS = 30 // 30ms 一帧（减少处理频率）
  private readonly FRAME_SIZE = (this.SAMPLE_RATE * this.FRAME_MS) / 1000 // 480 samples
  private readonly SPEECH_THRESHOLD = 0.5
  private readonly START_FRAMES = 3 // 90ms 连续有声就开始（更快响应）
  private readonly END_FRAMES = 40 // 1200ms (1.2秒) 连续静音才结束（容忍说话停顿）
  private readonly MIN_UTTERANCE_FRAMES = 10 // 300ms 最短发言
  private readonly MAX_UTTERANCE_FRAMES = 500 // 15s 最长发言
  private readonly PRE_BUFFER_FRAMES = 10 // 保留前 10 帧（300ms）作为预缓冲
  
  public onSpeechStart: (() => void) | null = null
  public onSpeechEnd: ((audio: Float32Array) => void) | null = null
  public onPartialSpeech: ((audio: Float32Array) => void) | null = null
  
  async init(): Promise<void> {
    try {
      console.log('正在加载 Silero VAD 模型...')
      
      // 配置 ONNX Runtime WASM 后端
      ort.env.wasm.numThreads = 1 // 单线程避免开销
      ort.env.wasm.simd = true // 启用SIMD加速
      
      // 启用 WASM 文件缓存
      ort.env.wasm.proxy = false // 禁用 worker 代理以支持缓存
      console.log('✓ WASM 缓存已启用')
      
      // 加载 Silero VAD 模型（必须使用本地模型）
      const modelUrl = window.location.origin + '/models/silero-vad/onnx/model.onnx'
      console.log('模型路径:', modelUrl)
      
      this.session = await ort.InferenceSession.create(modelUrl, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
        executionMode: 'sequential',
        enableCpuMemArena: true,
        enableMemPattern: true
      })
      
      // 初始化 LSTM 状态
      this.resetState()
      
      console.log('✓ Silero VAD 模型加载完成！')
      console.log('✓ 使用模型:', modelUrl)
      
    } catch (error) {
      console.error('❌ VAD 初始化失败:', error)
      console.error('模型路径:', window.location.origin + '/models/silero-vad/onnx/model.onnx')
      throw new Error('Silero VAD 模型加载失败，请确保模型文件存在: ' + (error as Error).message)
    }
  }
  
  private resetState(): void {
    // 初始化 Silero VAD 状态 (2, 1, 128)
    this.vadState = new ort.Tensor('float32', new Float32Array(256).fill(0), [2, 1, 128])
  }
  
  private isProcessing = false
  private lastProcessTime = 0
  
  process(audioData: Float32Array): void {
    // 累积音频数据到帧大小
    this.audioBuffer.push(audioData)
    
    // 计算总样本数
    const totalSamples = this.audioBuffer.reduce((sum, buf) => sum + buf.length, 0)
    
    // 如果缓冲区过大，清理旧数据避免延迟累积
    // NOTE: 阈值过小会导致起音被裁掉（表现为“漏首字”）
    const MAX_BUFFER_FRAMES = 20
    const KEEP_BUFFER_FRAMES = 10
    if (totalSamples > this.FRAME_SIZE * MAX_BUFFER_FRAMES) {
      console.warn('VAD 缓冲区过大，清理旧数据')
      const excess = totalSamples - this.FRAME_SIZE * KEEP_BUFFER_FRAMES
      let removed = 0
      while (removed < excess && this.audioBuffer.length > 0) {
        const buf = this.audioBuffer.shift()!
        removed += buf.length
      }
    }
    
    // 处理所有完整的帧（不要等待）
    while (this.audioBuffer.reduce((sum, buf) => sum + buf.length, 0) >= this.FRAME_SIZE && !this.isProcessing) {
      // 提取一帧
      const frame = this.extractFrame(this.FRAME_SIZE)
      
      // 非阻塞检测
      this.isProcessing = true
      const startTime = performance.now()
      
      this.detectSpeech(frame).then(isSpeech => {
        const processingTime = performance.now() - startTime
        
        // 只在第一次或每秒记录一次性能
        if (this.lastProcessTime === 0 || startTime - this.lastProcessTime > 1000) {
          console.log(`VAD 处理时间: ${processingTime.toFixed(1)}ms`)
          this.lastProcessTime = startTime
        }
        
        this.updateState(isSpeech, frame)
        this.isProcessing = false
      }).catch(err => {
        console.error('VAD处理错误:', err)
        this.isProcessing = false
      })
      
      // 只处理一帧，避免阻塞
      break
    }
  }
  
  private extractFrame(size: number): Float32Array {
    const frame = new Float32Array(size)
    let offset = 0
    
    while (offset < size && this.audioBuffer.length > 0) {
      const buf = this.audioBuffer[0]
      const remaining = size - offset
      const toCopy = Math.min(remaining, buf.length)
      
      frame.set(buf.subarray(0, toCopy), offset)
      offset += toCopy
      
      if (toCopy < buf.length) {
        this.audioBuffer[0] = buf.subarray(toCopy)
      } else {
        this.audioBuffer.shift()
      }
    }
    
    return frame
  }
  
  private async detectSpeech(frame: Float32Array): Promise<boolean> {
    if (!this.session || !this.vadState) {
      throw new Error('VAD 模型未初始化')
    }
    
    // 使用 Silero VAD 模型
    const inputTensor = new ort.Tensor('float32', frame, [1, frame.length])
    const srTensor = new ort.Tensor('int64', BigInt64Array.from([BigInt(this.SAMPLE_RATE)]), [1])
    
    const feeds = {
      input: inputTensor,
      sr: srTensor,
      state: this.vadState
    }
    
    const results = await this.session.run(feeds)
    
    // 更新状态
    this.vadState = results.stateN
    
    // 获取语音概率
    const probability = results.output.data[0] as number
    
    return probability > this.SPEECH_THRESHOLD
  }
  
  private utteranceBuffer: Float32Array[] = []
  
  private updateState(isSpeech: boolean, frame: Float32Array): void {
    // 始终保存到预缓冲区（用于捕获开头）
    if (this.speechState === 'idle') {
      this.preBuffer.push(new Float32Array(frame))
      // 限制预缓冲区大小
      if (this.preBuffer.length > this.PRE_BUFFER_FRAMES) {
        this.preBuffer.shift()
      }
    }
    
    if (isSpeech) {
      this.speechFrames++
      this.silenceFrames = 0
      
      // 如果在说话状态，累积音频
      if (this.speechState === 'speaking') {
        this.utteranceBuffer.push(new Float32Array(frame))
        
        // 检查是否超过最大长度
        if (this.utteranceBuffer.length > this.MAX_UTTERANCE_FRAMES) {
          this.endSpeech()
        }
      }
      
      // 检测说话开始
      if (this.speechState === 'idle' && this.speechFrames >= this.START_FRAMES) {
        this.startSpeech()
        // 将预缓冲区的音频加入到发言缓冲区（捕获开头）
        for (const buf of this.preBuffer) {
          this.utteranceBuffer.push(new Float32Array(buf))
        }
        this.utteranceBuffer.push(new Float32Array(frame))
      }
      
    } else {
      this.silenceFrames++
      this.speechFrames = 0
      
      // 如果在说话状态，也要累积静音帧
      if (this.speechState === 'speaking') {
        this.utteranceBuffer.push(new Float32Array(frame))
      }
      
      // 检测说话结束
      if (this.speechState === 'speaking' && this.silenceFrames >= this.END_FRAMES) {
        if (this.utteranceBuffer.length >= this.MIN_UTTERANCE_FRAMES) {
          this.endSpeech()
        } else {
          // 太短，忽略
          this.speechState = 'idle'
          this.utteranceBuffer = []
        }
      }
    }
  }
  
  private startSpeech(): void {
    this.speechState = 'speaking'
    this.utteranceBuffer = []
    console.log('VAD: 说话开始（包含预缓冲）')
    if (this.onSpeechStart) {
      this.onSpeechStart()
    }
  }
  
  private endSpeech(): void {
    this.speechState = 'idle'
    
    // 合并所有帧
    const totalLength = this.utteranceBuffer.reduce((sum, buf) => sum + buf.length, 0)
    const utterance = new Float32Array(totalLength)
    let offset = 0
    for (const buf of this.utteranceBuffer) {
      utterance.set(buf, offset)
      offset += buf.length
    }
    
    console.log('VAD: 说话结束，总长度:', utterance.length, '样本')
    
    if (this.onSpeechEnd) {
      this.onSpeechEnd(utterance)
    }
    
    this.utteranceBuffer = []
    this.preBuffer = [] // 清空预缓冲区
    this.speechFrames = 0
    this.silenceFrames = 0
    
    // 重置 LSTM 状态
    this.resetState()
  }
}
