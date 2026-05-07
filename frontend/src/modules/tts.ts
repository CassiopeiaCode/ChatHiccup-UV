/**
 * TTS (Text-to-Speech) 模块
 * 使用 Edge TTS 后端代理（支持缓存）
 */

export class TTSPlayer {
  private audio: HTMLAudioElement | null = null
  private isPlaying = false
  
  constructor(
    private ttsUrl: string,
    private voice: string,
    private rate: string = '+0%',
    private volume: string = '+0%'
  ) {}
  
  async speak(text: string): Promise<void> {
    let lastError: Error | null = null
    
    // 重试最多 10 次，无等待
    const maxRetries = 10
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        console.log(`TTS 尝试 ${attempt}/${maxRetries}`)
        
        // 每次都重新请求后端
        await this.speakWithValidation(text)
        
        console.log(`✓ TTS 播放成功 (尝试 ${attempt}/${maxRetries})`)
        return // 成功，直接返回
      } catch (error: any) {
        lastError = error
        console.warn(`TTS 第 ${attempt} 次尝试失败:`, error.message)
        
        // 清理失败的音频对象
        this.stop()
        
        // 无等待，直接重试
        if (attempt < maxRetries) {
          console.log(`立即重试 (${attempt + 1}/${maxRetries})...`)
        }
      }
    }
    
    // 所有重试都失败
    console.error(`TTS 失败，已重试 ${maxRetries} 次`)
    throw new Error(`语音播放失败（已重试${maxRetries}次）: ${lastError?.message}`)
  }
  
  private async speakWithValidation(text: string): Promise<void> {
    // 停止当前播放
    this.stop()
    
    try {
      // 构建请求 URL
      const baseUrl = this.ttsUrl.endsWith('/') ? this.ttsUrl.slice(0, -1) : this.ttsUrl
      const url = `${baseUrl}/tts?${new URLSearchParams({
        text: text,
        voice: this.voice,
        rate: this.rate,
        pitch: '+0Hz',
        volume: this.volume
      })}`
      
      console.log('TTS 流式请求:', url)
      
      // 开始流式下载
      const response = await fetch(url)
      if (!response.ok) {
        throw new Error(`TTS 请求失败: ${response.status} ${response.statusText}`)
      }
      
      if (!response.body) {
        throw new Error('响应体为空')
      }
      
      const MIN_BYTES_TO_START = 3 * 1024 // 3KB 就开始播放
      const VALIDATION_TIMEOUT = 3000 // 3秒
      const READ_TIMEOUT = 1000 // 每次读取超时 1 秒
      
      const reader = response.body.getReader()
      const chunks: Uint8Array[] = []
      let totalBytes = 0
      let streamComplete = false
      let lastReadTime = Date.now()
      let playbackStarted = false
      
      const startTime = Date.now()
      
      console.log('开始流式下载...')
      
      // 创建 Blob URL 用于播放
      let audioBlobUrl: string | null = null
      
      // 后台持续读取流
      const downloadPromise = (async () => {
        try {
          while (!streamComplete) {
            // 检查总超时
            const elapsed = Date.now() - startTime
            if (elapsed > VALIDATION_TIMEOUT && totalBytes === 0) {
              reader.cancel()
              throw new Error(`流式下载超时: ${elapsed}ms 无数据`)
            }
            
            // 检查读取超时
            if (totalBytes > 0 && Date.now() - lastReadTime > READ_TIMEOUT) {
              // 如果已经达到 3KB，可以视为完成
              if (totalBytes >= MIN_BYTES_TO_START) {
                console.log(`读取超时，已接收 ${totalBytes} 字节（>= 3KB），视为完成`)
                streamComplete = true
                break
              } else {
                // 未达到 3KB，抛出错误重试
                throw new Error(`流式下载中断: ${totalBytes} 字节后无新数据（< 3KB）`)
              }
            }
            
            try {
              const readPromise = reader.read()
              const timeoutPromise = new Promise<never>((_, reject) => {
                setTimeout(() => reject(new Error('读取超时')), READ_TIMEOUT)
              })
              
              const { done, value } = await Promise.race([readPromise, timeoutPromise])
              
              if (done) {
                streamComplete = true
                console.log(`流已完成，总共 ${totalBytes} 字节`)
                break
              }
              
              if (value) {
                chunks.push(value)
                totalBytes += value.length
                lastReadTime = Date.now()
                
                // 每收到 50KB 打印一次进度
                if (chunks.length % 5 === 0) {
                  console.log(`已接收: ${(totalBytes / 1024).toFixed(1)} KB`)
                }
                
                // 达到 3KB 且还未开始播放，立即开始
                if (totalBytes >= MIN_BYTES_TO_START && !playbackStarted) {
                  playbackStarted = true
                  console.log(`达到 ${(totalBytes / 1024).toFixed(1)} KB，开始播放（使用部分数据）`)
                  
                  // 创建当前数据的 Blob 并开始播放
                  const currentData = new Uint8Array(totalBytes)
                  let offset = 0
                  for (const chunk of chunks) {
                    currentData.set(chunk, offset)
                    offset += chunk.length
                  }
                  
                  const audioBlob = new Blob([currentData], { type: 'audio/mpeg' })
                  audioBlobUrl = URL.createObjectURL(audioBlob)
                  
                  this.audio = new Audio()
                  this.audio.src = audioBlobUrl
                  this.isPlaying = true
                  
                  this.audio.onerror = (e) => {
                    console.error('音频播放错误:', e)
                  }
                  
                  this.audio.play().catch(err => {
                    console.error('播放启动失败:', err)
                  })
                }
              }
            } catch (error: any) {
              if (error.message === '读取超时') {
                // 如果已经达到 3KB，可以视为完成
                if (totalBytes >= MIN_BYTES_TO_START) {
                  console.log(`读取超时，但已有 ${totalBytes} 字节（>= 3KB），视为完成`)
                  streamComplete = true
                  break
                } else {
                  // 未达到 3KB，抛出错误重试
                  throw new Error(`读取超时且数据不足: ${totalBytes} 字节（< 3KB）`)
                }
              }
              throw error
            }
          }
        } catch (error) {
          console.error('下载过程出错:', error)
          throw error
        }
      })()
      
      // 等待下载完成
      await downloadPromise
      
      console.log(`下载完成: ${(totalBytes / 1024).toFixed(1)} KB`)
      
      // 检查是否有足够的数据
      if (totalBytes < 1024) {
        throw new Error(`音频数据太小: ${totalBytes} 字节`)
      }
      
      // 如果还没开始播放（短文本，小于 3KB），现在播放
      if (!playbackStarted) {
        console.log(`短文本 ${(totalBytes / 1024).toFixed(1)} KB，开始播放`)
        
        const audioData = new Uint8Array(totalBytes)
        let offset = 0
        for (const chunk of chunks) {
          audioData.set(chunk, offset)
          offset += chunk.length
        }
        
        const audioBlob = new Blob([audioData], { type: 'audio/mpeg' })
        audioBlobUrl = URL.createObjectURL(audioBlob)
        
        this.audio = new Audio()
        this.audio.src = audioBlobUrl
        this.isPlaying = true
        
        await new Promise<void>((resolve, reject) => {
          if (!this.audio) {
            reject(new Error('音频元素未创建'))
            return
          }
          
          this.audio.onended = () => {
            this.isPlaying = false
            if (audioBlobUrl) URL.revokeObjectURL(audioBlobUrl)
            resolve()
          }
          
          this.audio.onerror = (e) => {
            this.isPlaying = false
            if (audioBlobUrl) URL.revokeObjectURL(audioBlobUrl)
            console.error('音频播放错误:', e)
            reject(new Error('音频播放失败'))
          }
          
          this.audio.oncanplaythrough = () => {
            console.log('音频已加载，开始播放')
            this.audio!.play().catch(err => {
              this.isPlaying = false
              if (audioBlobUrl) URL.revokeObjectURL(audioBlobUrl)
              reject(new Error('播放启动失败: ' + err.message))
            })
          }
          
          this.audio.load()
        })
      } else {
        // 已经开始播放，用完整数据替换音频源
        console.log(`流完成，用完整数据 ${(totalBytes / 1024).toFixed(1)} KB 替换音频源`)
        
        // 清理旧的 Blob URL
        if (audioBlobUrl) {
          URL.revokeObjectURL(audioBlobUrl)
        }
        
        // 创建完整数据的 Blob
        const audioData = new Uint8Array(totalBytes)
        let offset = 0
        for (const chunk of chunks) {
          audioData.set(chunk, offset)
          offset += chunk.length
        }
        
        const audioBlob = new Blob([audioData], { type: 'audio/mpeg' })
        audioBlobUrl = URL.createObjectURL(audioBlob)
        
        // 保存当前播放位置和状态
        const currentTime = this.audio?.currentTime || 0
        const wasPlaying = this.audio && !this.audio.paused
        const audioEnded = this.audio?.ended || false
        
        console.log(`保存状态: 播放位置=${currentTime.toFixed(1)}s, 正在播放=${wasPlaying}, 已结束=${audioEnded}`)
        
        // 尝试替换音频源并恢复播放，最多重试 5 次
        let replaceSuccess = false
        const maxReplaceRetries = 5
        
        for (let attempt = 1; attempt <= maxReplaceRetries; attempt++) {
          try {
            console.log(`尝试替换音频源 (${attempt}/${maxReplaceRetries})`)
            
            if (!this.audio) {
              throw new Error('音频元素不存在')
            }
            
            // 更新音频源
            this.audio.src = audioBlobUrl
            
            // 等待加载完成
            await new Promise<void>((resolve, reject) => {
              if (!this.audio) {
                reject(new Error('音频元素不存在'))
                return
              }
              
              const timeout = setTimeout(() => {
                reject(new Error('加载超时'))
              }, 3000)
              
              this.audio.onloadeddata = () => {
                clearTimeout(timeout)
                resolve()
              }
              
              this.audio.onerror = () => {
                clearTimeout(timeout)
                reject(new Error('加载失败'))
              }
              
              this.audio.load()
            })
            
            // 恢复播放位置
            if (this.audio) {
              this.audio.currentTime = currentTime
              
              // 强制播放：如果之前在播放，或者已经播放到末尾（需要继续播放完整音频）
              if (wasPlaying || audioEnded) {
                await this.audio.play()
                if (audioEnded) {
                  console.log(`✓ 音频源替换成功，原始片段已播放完，继续播放完整音频 (尝试 ${attempt}/${maxReplaceRetries})`)
                } else {
                  console.log(`✓ 音频源替换成功，已恢复播放 (尝试 ${attempt}/${maxReplaceRetries})`)
                }
              } else {
                console.log(`✓ 音频源替换成功 (尝试 ${attempt}/${maxReplaceRetries})`)
              }
              
              replaceSuccess = true
              break
            }
          } catch (error: any) {
            console.warn(`替换音频源失败 (尝试 ${attempt}/${maxReplaceRetries}):`, error.message)
            
            if (attempt < maxReplaceRetries) {
              console.log('立即重试...')
            }
          }
        }
        
        if (!replaceSuccess) {
          console.error('替换音频源失败，尝试强制播放完整音频')
          
          // 最后尝试：创建新的音频元素
          try {
            this.audio = new Audio()
            this.audio.src = audioBlobUrl
            this.audio.currentTime = currentTime
            await this.audio.play()
            console.log('✓ 使用新音频元素播放成功')
          } catch (error) {
            console.error('强制播放也失败:', error)
          }
        }
        
        // 等待播放完成
        console.log('等待播放完成...')
        
        await new Promise<void>((resolve, reject) => {
          if (!this.audio) {
            reject(new Error('音频元素未创建'))
            return
          }
          
          // 如果音频已经播放完了，直接返回
          if (this.audio.ended) {
            console.log('音频已播放完成')
            this.isPlaying = false
            if (audioBlobUrl) URL.revokeObjectURL(audioBlobUrl)
            resolve()
            return
          }
          
          this.audio.onended = () => {
            this.isPlaying = false
            if (audioBlobUrl) URL.revokeObjectURL(audioBlobUrl)
            resolve()
          }
          
          this.audio.onerror = (e) => {
            this.isPlaying = false
            if (audioBlobUrl) URL.revokeObjectURL(audioBlobUrl)
            console.error('音频播放错误:', e)
            reject(new Error('音频播放失败'))
          }
        })
      }
      
    } catch (error: any) {
      this.isPlaying = false
      this.stop()
      throw error
    }
  }
  
  stop(): void {
    if (this.audio) {
      this.audio.pause()
      this.audio.currentTime = 0
      this.audio = null
    }
    this.isPlaying = false
  }
  
  getIsPlaying(): boolean {
    return this.isPlaying
  }
  
  setVoice(voice: string): void {
    this.voice = voice
  }
  
  setRate(rate: string): void {
    this.rate = rate
  }
  
  setVolume(volume: string): void {
    this.volume = volume
  }
}
