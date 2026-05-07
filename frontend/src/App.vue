<template>
  <div class="app-container">
    <div class="container">
      <h1>🎙️ Chat Hiccup</h1>
      
      <!-- 配置区 -->
      <div class="config-section">
        <div class="config-header" @click="toggleConfig">
          <h3>⚙️ 配置</h3>
          <div class="config-actions">
            <button class="btn-copy" @click.stop="copyConfigLink" title="复制配置链接">
              复制链接
            </button>
            <button class="btn-clear" @click.stop="clearConfig" title="清除所有配置">
              清除
            </button>
            <span class="toggle-icon">{{ isConfigExpanded ? '▼' : '▶' }}</span>
          </div>
        </div>
        <div v-show="isConfigExpanded" class="config-content">
        <div class="config-hint">
          配置会自动保存到浏览器本地。点击"复制链接"可生成包含配置的分享链接。
        </div>
        <div class="form-group">
          <label>LLM API Key</label>
          <input v-model="config.apiKey" type="password" placeholder="输入你的 API Key">
        </div>
        <div class="form-group">
          <label>LLM API 地址</label>
          <input v-model="config.apiUrl" type="text" placeholder="OpenAI 兼容接口">
        </div>
        <div class="form-group">
          <label>模型名称</label>
          <input v-model="config.modelName" type="text" placeholder="如 gpt-4, claude-3-sonnet">
        </div>
        <div class="form-group">
          <label>系统提示词</label>
          <textarea v-model="config.systemPrompt" placeholder="你是一个友好的AI助手..."></textarea>
        </div>
        <div class="info-text">
          前端无需配置后端地址，默认为 /
        </div>
        <div class="form-group">
          <label>语音</label>
          <select v-model="config.voice">
            <option value="zh-CN-XiaoxiaoNeural">晓晓 (女声-温柔)</option>
            <option value="zh-CN-XiaoyiNeural">晓伊 (女声-活泼)</option>
            <option value="zh-CN-YunxiNeural">云希 (男声-沉稳)</option>
            <option value="zh-CN-YunyangNeural">云扬 (男声-新闻)</option>
            <option value="zh-CN-YunjianNeural">云健 (男声-运动)</option>
            <option value="zh-CN-YunxiaNeural">云夏 (男声-年轻)</option>
          </select>
        </div>
        <div class="form-group">
          <label>识别语言</label>
          <select v-model="config.language">
            <option value="zh">中文（简体）</option>
            <option value="chinese">中文（繁体）</option>
            <option value="english">英语</option>
            <option value="japanese">日语</option>
            <option value="korean">韩语</option>
            <option value="french">法语</option>
            <option value="german">德语</option>
            <option value="spanish">西班牙语</option>
          </select>
        </div>
        <div class="form-group">
          <label>语速 ({{ config.rate }})</label>
          <input v-model="config.rate" type="text" placeholder="+0% (范围: -50% 到 +100%)">
        </div>
        <div class="form-group">
          <label>音量 ({{ config.volume }})</label>
          <input v-model="config.volume" type="text" placeholder="+0% (范围: -50% 到 +50%)">
        </div>
        </div>
      </div>
      
      <!-- 状态显示 -->
      <div :class="['status', state]">{{ statusText }}</div>
      
      <!-- 实时转录 -->
      <div :class="['transcript', { active: isTranscribing }]">
        <div class="transcript-label">实时转录</div>
        <div class="transcript-text">{{ transcriptText }}</div>
      </div>
      
      <!-- 对话区 -->
      <div class="chat-area" ref="chatArea">
        <div
          v-for="(msg, index) in messages"
          :key="index"
          :class="['message', msg.role]"
        >
          {{ msg.content }}
        </div>
      </div>
      
      <!-- 控制按钮 -->
      <div class="controls">
        <button class="btn-primary" @click="start" :disabled="isRunning">开始对话</button>
        <button class="btn-danger" @click="stop" :disabled="!isRunning">停止</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, watch } from 'vue'
import { AudioCapture } from './modules/audio'
import { VoiceActivityDetector } from './modules/vad'
import { DoubaoASRClient } from './modules/asr'
import { LLMClient } from './modules/llm'
import { TTSPlayer } from './modules/tts'

// Feature flag: when false, do NOT load transformers.js or Whisper model assets.
const ENABLE_FRONTEND_WHISPER = false

// Feature flag: when true, record compressed audio (webm/opus) and upload Blob to backend.
// This can reduce upload size; overall latency still depends largely on backend ASR time.
const ENABLE_COMPRESSED_UPLOAD = true

// 配置存储键
const CONFIG_STORAGE_KEY = 'voice-chat-config'

// 默认配置
const DEFAULT_CONFIG = {
  apiKey: '',
  apiUrl: 'https://api.openai.com/v1/chat/completions',
  modelName: 'gpt-3.5-turbo',
  systemPrompt: '你是一个友好、专业的AI语音助手。请遵循以下规则回答问题：\n1. 使用简洁、自然、口语化的表达方式\n2. 绝对不要使用任何markdown格式，包括星号、下划线、反引号等\n3. 不要使用特殊符号，如井号、方括号、圆括号（除非是必要的标点）\n4. 不要使用列表符号，用"第一"、"第二"、"另外"等词语代替\n5. 数字和单位之间用空格，如"10 米"而不是"10米"\n6. 代码或专业术语直接说出来，不要加任何标记\n7. 回答要像在面对面交谈一样自然流畅\n8. 避免使用表情符号和emoji\n9. 句子之间用逗号或句号连接，保持语音播放的连贯性',
  ttsUrl: window.location.origin || 'http://localhost:8000',
  voice: 'zh-CN-XiaoxiaoNeural',
  rate: '+0%',
  volume: '+0%',
  language: 'zh' // 默认简体中文
}

// 从 URL hash 加载配置
function loadConfigFromHash(): any | null {
  try {
    const hash = window.location.hash.slice(1) // 移除 #
    if (hash) {
      const decoded = decodeURIComponent(hash)
      // 将 base64 解码为字节数组
      const binaryString = atob(decoded)
      const bytes = new Uint8Array(binaryString.length)
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i)
      }
      // 使用 TextDecoder 将字节数组转为 UTF-8 字符串
      const decoder = new TextDecoder()
      const jsonString = decoder.decode(bytes)
      const parsed = JSON.parse(jsonString)
      console.log('✓ 从 URL 加载配置')
      return parsed
    }
  } catch (error) {
    console.error('从 URL 加载配置失败:', error)
  }
  return null
}

// 从 localStorage 加载配置
function loadConfig() {
  // 优先从 URL hash 加载
  const hashConfig = loadConfigFromHash()
  if (hashConfig) {
    return { ...DEFAULT_CONFIG, ...hashConfig }
  }
  
  // 否则从 localStorage 加载
  try {
    const saved = localStorage.getItem(CONFIG_STORAGE_KEY)
    if (saved) {
      const parsed = JSON.parse(saved)
      // 合并默认配置和保存的配置
      return { ...DEFAULT_CONFIG, ...parsed }
    }
  } catch (error) {
    console.error('加载配置失败:', error)
  }
  return { ...DEFAULT_CONFIG }
}

// 保存配置到 localStorage
function saveConfig(config: any) {
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config))
    console.log('✓ 配置已保存')
  } catch (error) {
    console.error('保存配置失败:', error)
  }
}

// 状态
const state = ref<'idle' | 'listening' | 'processing' | 'speaking'>('idle')
const isRunning = ref(false)
const isTranscribing = ref(false)
const transcriptText = ref('等待说话...')
const messages = ref<Array<{ role: string; content: string }>>([])
const chatArea = ref<HTMLElement>()
const isConfigExpanded = ref(false)

// 识别队列管理
const recognitionQueue = ref<Array<{ id: number; audio: Float32Array; text?: string; startTime: number }>>([])
let recognitionIdCounter = 0
let isProcessingQueue = false

// 配置（从 localStorage 加载）
const config = ref(loadConfig())

// 监听配置变化并自动保存
watch(config, (newConfig) => {
  saveConfig(newConfig)
}, { deep: true })

// 对话历史
const conversationHistory = ref<Array<{ role: string; content: string }>>([])

// 模块实例
let audioCapture: AudioCapture | null = null
let vad: VoiceActivityDetector | null = null
let asrBackend: DoubaoASRClient | null = null
let whisperAsr: any = null
let llm: LLMClient | null = null
let tts: TTSPlayer | null = null

let mediaRecorder: MediaRecorder | null = null
let recorderChunks: BlobPart[] = []
let stopRecorderResolver: ((b: Blob) => void) | null = null
let recorderMimeType = 'audio/webm'

// 计算属性
const statusText = computed(() => {
  const statusMap = {
    idle: '空闲中',
    listening: '🎤 监听中',
    processing: '⚙️ 处理中',
    speaking: '🔊 播放中'
  }
  return statusMap[state.value]
})

// 开始对话
async function start() {
  if (!config.value.apiKey) {
    alert('请填写 API Key')
    return
  }
  
  try {
    addMessage('system', '正在初始化...')
    isRunning.value = true
    
    await initModules()
    
    state.value = 'listening'
    addMessage('system', '系统已就绪，请开始说话')
    
  } catch (error: any) {
    console.error('启动失败:', error)
    alert('启动失败: ' + error.message)
    isRunning.value = false
  }
}

// 初始化模块
async function initModules() {
  // 1. 音频采集
  audioCapture = new AudioCapture()
  await audioCapture.start()

  // 2. VAD
  vad = new VoiceActivityDetector()
  await vad.init()

  // 3. ASR
  asrBackend = new DoubaoASRClient()

  if (ENABLE_FRONTEND_WHISPER) {
    const mod = await import('./modules/whisper_asr')
    whisperAsr = new mod.WhisperASR()
    await whisperAsr.init()
    whisperAsr.setLanguage(config.value.language)
  } else {
    whisperAsr = null
  }

  // 4. LLM
  llm = new LLMClient(
    config.value.apiUrl,
    config.value.apiKey,
    config.value.modelName
  )

  // 5. TTS
  tts = new TTSPlayer(
    config.value.ttsUrl,
    config.value.voice,
    config.value.rate,
    config.value.volume
  )
  
  // 连接管道
  audioCapture.onAudioData = (audioData: Float32Array) => {
    vad?.process(audioData)
  }

  function setupMediaRecorder() {
    if (!ENABLE_COMPRESSED_UPLOAD) return
    const stream = audioCapture?.getStream()
    if (!stream) return

    const preferred = 'audio/webm;codecs=opus'
    if (typeof MediaRecorder !== 'undefined' && (MediaRecorder as any).isTypeSupported?.(preferred)) {
      recorderMimeType = preferred
    } else {
      recorderMimeType = 'audio/webm'
    }

    try {
      mediaRecorder = new MediaRecorder(stream, { mimeType: recorderMimeType })
      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) recorderChunks.push(e.data)
      }
      mediaRecorder.onstop = () => {
        const blob = new Blob(recorderChunks, { type: recorderMimeType })
        recorderChunks = []
        if (stopRecorderResolver) {
          stopRecorderResolver(blob)
          stopRecorderResolver = null
        }
      }
      console.log('MediaRecorder ready:', recorderMimeType)
    } catch (e) {
      console.warn('MediaRecorder init failed, fallback to WAV upload:', e)
      mediaRecorder = null
    }
  }

  async function stopRecorderAndGetBlob(): Promise<Blob | null> {
    if (!mediaRecorder) return null
    if (mediaRecorder.state !== 'recording') return null

    const p = new Promise<Blob>((resolve) => {
      stopRecorderResolver = resolve
    })
    try {
      mediaRecorder.stop()
    } catch (e) {
      console.warn('MediaRecorder stop failed:', e)
      stopRecorderResolver = null
      return null
    }
    return await p
  }

  setupMediaRecorder()

  vad.onSpeechStart = () => {
    console.log('检测到说话开始')
    transcriptText.value = '正在说话...'
    isTranscribing.value = true

    if (ENABLE_COMPRESSED_UPLOAD && mediaRecorder) {
      try {
        recorderChunks = []
        mediaRecorder.start()
      } catch (e) {
        console.warn('MediaRecorder start failed:', e)
      }
    }

    // 如果正在播放，立即打断
    if (state.value === 'speaking') {
      console.log('打断机器人说话')
      tts?.stop()
      state.value = 'listening'

      // 清空识别队列和重置标志
      recognitionQueue.value = []
      isProcessingQueue = false
      console.log('已清空队列并重置处理标志')
    }
  }

  async function recognizeBlob(id: number, blob: Blob) {
    try {
      const startTime = Date.now()
      const text = await asrBackend!.transcribeBlob(blob, 'audio.webm')
      const duration = Date.now() - startTime
      console.log(`识别结果 #${id}:`, text, `耗时: ${duration}ms`)

      const item = recognitionQueue.value.find(i => i.id === id)
      if (item) item.text = text
    } catch (error: any) {
      console.error(`识别失败 #${id}:`, error)
      const item = recognitionQueue.value.find(i => i.id === id)
      if (item) item.text = ''
    }
  }

  vad.onSpeechEnd = async (audioBuffer: Float32Array) => {
    console.log('检测到说话结束，音频长度:', audioBuffer.length)
    isTranscribing.value = false

    const id = recognitionIdCounter++
    recognitionQueue.value.push({ id, audio: audioBuffer, startTime: Date.now() })
    console.log(`添加到识别队列 #${id}，当前队列长度:`, recognitionQueue.value.length)

    if (ENABLE_COMPRESSED_UPLOAD && mediaRecorder) {
      const blob = await stopRecorderAndGetBlob()
      if (blob && blob.size > 0) {
        recognizeBlob(id, blob)
      } else {
        recognizeAudio(id, audioBuffer)
      }
    } else {
      recognizeAudio(id, audioBuffer)
    }

    console.log('检查队列处理状态:', isProcessingQueue)
    if (!isProcessingQueue) {
      console.log('启动队列处理')
      processRecognitionQueue()
    } else {
      console.log('队列处理已在运行中')
    }
  }
}

// 识别单个音频
async function recognizeAudio(id: number, audioBuffer: Float32Array) {
  try {
    console.log(`开始识别 #${id}，音频长度:`, audioBuffer.length, '样本')
    const startTime = Date.now()

    let text = ''
    if (ENABLE_FRONTEND_WHISPER) {
      if (!whisperAsr) {
        throw new Error('Whisper ASR 未初始化')
      }
      text = await whisperAsr.transcribe(audioBuffer)
    } else {
      if (!asrBackend) {
        throw new Error('后端 ASR 未初始化')
      }
      text = await asrBackend.transcribe(audioBuffer)
    }

    const duration = Date.now() - startTime
    console.log(`识别结果 #${id}:`, text, `耗时: ${duration}ms`)

    const item = recognitionQueue.value.find(i => i.id === id)
    if (item) {
      item.text = text
      console.log(`识别完成 #${id}`)
    }
  } catch (error: any) {
    console.error(`识别失败 #${id}:`, error)
    const item = recognitionQueue.value.find(i => i.id === id)
    if (item) {
      item.text = ''
    }
  }
}

// 处理识别队列
async function processRecognitionQueue() {
  if (isProcessingQueue) {
    console.log('队列处理已在运行，跳过')
    return
  }
  isProcessingQueue = true
  
  console.log('开始处理识别队列，当前队列长度:', recognitionQueue.value.length)
  
  const MAX_WAIT_TIME = 30000 // 最多等待 30 秒（后端 ASR 有时会 > 10s）
  const ITEM_TIMEOUT = 20000  // 单条识别超时 20 秒（避免过早标记为空）
  const queueStartTime = Date.now()
  
  while (recognitionQueue.value.length > 0) {
    // 检查是否被打断（队列被清空）
    if (recognitionQueue.value.length === 0) {
      console.log('队列已被清空（可能被打断），退出处理')
      isProcessingQueue = false
      return
    }
    
    // 检查超时
    if (Date.now() - queueStartTime > MAX_WAIT_TIME) {
      console.warn('队列处理超时，强制处理已完成的项')
      break
    }
    
    // 检查是否所有项都已识别完成
    const allCompleted = recognitionQueue.value.every(item => item.text !== undefined)
    
    console.log('队列状态检查 - 总数:', recognitionQueue.value.length, '已完成:', allCompleted)
    
    if (!allCompleted) {
      // 检查是否有项超时（超过 ITEM_TIMEOUT）
      const now = Date.now()
      recognitionQueue.value.forEach(item => {
        if (item.text === undefined && now - item.startTime > ITEM_TIMEOUT) {
          console.warn(`识别 #${item.id} 超时，标记为空`)
          item.text = '' // 标记为空，避免无限等待
        }
      })
      
      // 还有未完成的识别，等待 100ms 后重新检查
      console.log('等待识别完成...')
      await new Promise(resolve => setTimeout(resolve, 100))
      continue
    }
    
    // 所有识别都完成了，立即处理
    console.log('所有识别完成，立即处理')
    
    const completedItems = recognitionQueue.value.filter(item => item.text !== undefined)
    
    if (completedItems.length === 0) {
      console.log('没有已完成的项，退出')
      break
    }
    
    // 合并所有文本
    const combinedText = completedItems
      .map(item => item.text)
      .filter(text => text && text.trim().length > 0)
      .join('，')
    
    console.log('合并识别结果:', combinedText)
    
    if (combinedText.trim().length === 0) {
      console.log('未识别到有效内容')
      recognitionQueue.value = []
      transcriptText.value = '等待说话...'
      state.value = 'listening'
      isProcessingQueue = false
      return
    }
    
    // 清空队列
    recognitionQueue.value = []
    
    // 显示合并后的文本
    transcriptText.value = combinedText
    addMessage('user', combinedText)
    
    // 调用 LLM
    state.value = 'processing'
    try {
      const response = await getLLMResponse(combinedText)
      addMessage('assistant', response)
      
      // 检查是否在 LLM 处理期间被打断
      if (recognitionQueue.value.length === 0 && state.value === 'processing') {
        // TTS 播放
        state.value = 'speaking'
        await tts!.speak(response)
        
        state.value = 'listening'
        transcriptText.value = '等待说话...'
      } else {
        console.log('LLM 处理期间被打断，跳过 TTS')
        state.value = 'listening'
        transcriptText.value = '等待说话...'
      }
    } catch (error: any) {
      console.error('处理错误:', error)
      addMessage('system', '处理出错: ' + error.message)
      state.value = 'listening'
      transcriptText.value = '等待说话...'
    } finally {
      // 确保无论如何都重置标志
      isProcessingQueue = false
      console.log('队列处理完成，标志已重置')
    }
    
    break
  }
  
  // 兜底：确保标志被重置
  isProcessingQueue = false
  console.log('队列处理完成')
}

// 获取 LLM 响应
async function getLLMResponse(userMessage: string): Promise<string> {
  conversationHistory.value.push({
    role: 'user',
    content: userMessage
  })
  
  const msgs = [
    { role: 'system', content: config.value.systemPrompt },
    ...conversationHistory.value // 保留所有历史对话
  ]
  
  const response = await llm!.chat(msgs)
  
  conversationHistory.value.push({
    role: 'assistant',
    content: response
  })
  
  return response
}

// 停止对话
function stop() {
  audioCapture?.stop()
  tts?.stop()
  
  // 清空识别队列
  recognitionQueue.value = []
  isProcessingQueue = false
  
  state.value = 'idle'
  isRunning.value = false
  transcriptText.value = '已停止'
  addMessage('system', '对话已结束')
}

// 清除配置
function clearConfig() {
  if (confirm('确定要清除所有配置吗？')) {
    localStorage.removeItem(CONFIG_STORAGE_KEY)
    config.value = { ...DEFAULT_CONFIG }
    // 清除 URL hash
    window.location.hash = ''
    addMessage('system', '配置已清除')
  }
}

// 复制配置链接
async function copyConfigLink() {
  try {
    // 将配置转为 base64（支持中文）
    const configJson = JSON.stringify(config.value)
    // 使用 TextEncoder 将字符串转为 UTF-8 字节数组
    const encoder = new TextEncoder()
    const data = encoder.encode(configJson)
    // 将字节数组转为 base64
    const base64 = btoa(String.fromCharCode(...data))
    const url = `${window.location.origin}${window.location.pathname}#${encodeURIComponent(base64)}`
    
    // 复制到剪贴板
    await navigator.clipboard.writeText(url)
    addMessage('system', '配置链接已复制到剪贴板')
  } catch (error) {
    console.error('复制失败:', error)
    // 降级方案：显示链接让用户手动复制
    try {
      const configJson = JSON.stringify(config.value)
      const encoder = new TextEncoder()
      const data = encoder.encode(configJson)
      const base64 = btoa(String.fromCharCode(...data))
      const url = `${window.location.origin}${window.location.pathname}#${encodeURIComponent(base64)}`
      prompt('复制此链接:', url)
    } catch (e) {
      addMessage('system', '生成链接失败，请检查配置')
    }
  }
}

// 切换配置区域展开/折叠
function toggleConfig() {
  isConfigExpanded.value = !isConfigExpanded.value
}

// 添加消息
function addMessage(role: string, content: string) {
  messages.value.push({ role, content })
  nextTick(() => {
    if (chatArea.value) {
      chatArea.value.scrollTop = chatArea.value.scrollHeight
    }
  })
}
</script>

<style>
body {
  margin: 0;
  padding: 0;
}
</style>

<style scoped>
* {
  box-sizing: border-box;
}

.app-container {
  min-height: 100vh;
  background: linear-gradient(135deg, #1e3c72 0%, #2a5298 100%);
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 20px;
  overflow-y: auto;
}

.container {
  background: white;
  border-radius: 12px;
  box-shadow: 0 10px 40px rgba(0,0,0,0.15);
  max-width: 900px;
  width: 100%;
  padding: 24px;
  margin: 20px auto;
}

h1 {
  text-align: center;
  color: #1a1a1a;
  margin: 0 0 24px 0;
  font-size: 24px;
  font-weight: 600;
}

.config-section {
  background: #f5f7fa;
  border: 1px solid #e1e4e8;
  border-radius: 8px;
  margin-bottom: 20px;
  overflow: hidden;
}

.config-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 18px;
  cursor: pointer;
  user-select: none;
  background: #ffffff;
  border-bottom: 1px solid #e1e4e8;
  transition: background 0.2s;
}

.config-header:hover {
  background: #f8f9fa;
}

.config-section h3 {
  margin: 0;
  color: #24292e;
  font-size: 16px;
  font-weight: 600;
}

.config-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.toggle-icon {
  color: #586069;
  font-size: 12px;
  transition: transform 0.2s;
  margin-left: 4px;
}

.config-content {
  padding: 18px;
  animation: slideDown 0.2s ease-out;
}

@keyframes slideDown {
  from {
    opacity: 0;
    transform: translateY(-10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.config-hint {
  font-size: 13px;
  color: #586069;
  margin-bottom: 16px;
  padding: 10px 14px;
  background: #e8f4f8;
  border-radius: 6px;
  border-left: 3px solid #0366d6;
}

.btn-copy {
  padding: 6px 14px;
  font-size: 13px;
  background: #0366d6;
  color: white;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.2s;
  font-weight: 500;
}

.btn-copy:hover {
  background: #0256c7;
}

.btn-clear {
  padding: 6px 14px;
  font-size: 13px;
  background: #d73a49;
  color: white;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.2s;
  font-weight: 500;
}

.btn-clear:hover {
  background: #cb2431;
}

.form-group {
  margin-bottom: 16px;
}

.info-text {
  margin-bottom: 16px;
  padding: 10px 14px;
  background-color: #fff8e1;
  border-left: 3px solid #ffa726;
  color: #5d4037;
  font-size: 13px;
  border-radius: 4px;
}

label {
  display: block;
  margin-bottom: 6px;
  color: #24292e;
  font-size: 14px;
  font-weight: 500;
}

input, textarea, select {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid #d1d5da;
  border-radius: 6px;
  font-size: 14px;
  transition: border-color 0.2s;
  background: white;
}

input:focus, textarea:focus, select:focus {
  outline: none;
  border-color: #0366d6;
  box-shadow: 0 0 0 3px rgba(3, 102, 214, 0.1);
}

textarea {
  resize: vertical;
  min-height: 80px;
  font-family: inherit;
  line-height: 1.5;
}

.chat-area {
  border: 1px solid #e1e4e8;
  border-radius: 8px;
  height: 400px;
  overflow-y: auto;
  padding: 16px;
  margin-bottom: 20px;
  background: #fafbfc;
}

.message {
  margin-bottom: 12px;
  padding: 12px 16px;
  border-radius: 8px;
  max-width: 75%;
  line-height: 1.5;
  word-wrap: break-word;
}

.message.user {
  background: #0366d6;
  color: white;
  margin-left: auto;
}

.message.assistant {
  background: #f1f3f5;
  color: #24292e;
  border: 1px solid #e1e4e8;
}

.message.system {
  background: #fffbdd;
  color: #735c0f;
  font-size: 13px;
  text-align: center;
  max-width: 100%;
  border: 1px solid #f9e79f;
}

.controls {
  display: flex;
  gap: 12px;
  justify-content: center;
  margin-bottom: 20px;
  flex-wrap: wrap;
}

button {
  padding: 12px 28px;
  border: none;
  border-radius: 6px;
  font-size: 15px;
  cursor: pointer;
  transition: all 0.2s;
  font-weight: 500;
}

button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-primary {
  background: #28a745;
  color: white;
}

.btn-primary:hover:not(:disabled) {
  background: #218838;
}

.btn-danger {
  background: #d73a49;
  color: white;
}

.btn-danger:hover:not(:disabled) {
  background: #cb2431;
}

.status {
  text-align: center;
  padding: 12px;
  border-radius: 6px;
  margin-bottom: 20px;
  font-weight: 500;
  font-size: 14px;
}

.status.idle { background: #e1f5fe; color: #01579b; }
.status.listening { background: #e8f5e9; color: #1b5e20; }
.status.processing { background: #fff3e0; color: #e65100; }
.status.speaking { background: #e3f2fd; color: #0d47a1; }

.transcript {
  background: white;
  padding: 16px;
  border-radius: 8px;
  margin-bottom: 20px;
  min-height: 70px;
  border: 2px dashed #d1d5da;
  transition: border-color 0.2s;
}

.transcript.active {
  border-color: #28a745;
  background: #f6ffed;
}

.transcript-label {
  font-size: 12px;
  color: #586069;
  margin-bottom: 6px;
  font-weight: 500;
}

.transcript-text {
  color: #24292e;
  font-size: 15px;
  line-height: 1.5;
}

/* 移动端适配 */
@media (max-width: 768px) {
  .app-container {
    padding: 10px;
  }
  
  .container {
    padding: 16px;
    margin: 10px auto;
    border-radius: 8px;
  }
  
  h1 {
    font-size: 20px;
    margin-bottom: 16px;
  }
  
  .chat-area {
    height: 300px;
    padding: 12px;
  }
  
  .message {
    max-width: 85%;
    padding: 10px 14px;
    font-size: 14px;
  }
  
  button {
    padding: 10px 20px;
    font-size: 14px;
  }
  
  .config-content {
    padding: 14px;
  }
  
  .form-group {
    margin-bottom: 14px;
  }
  
  .config-actions {
    gap: 6px;
  }
  
  .btn-copy, .btn-clear {
    padding: 5px 10px;
    font-size: 12px;
  }
  
  input, textarea, select {
    font-size: 16px; /* 防止iOS自动缩放 */
  }
}

@media (max-width: 480px) {
  .container {
    padding: 12px;
  }
  
  h1 {
    font-size: 18px;
  }
  
  .chat-area {
    height: 250px;
  }
  
  .message {
    max-width: 90%;
  }
  
  .controls {
    gap: 8px;
  }
  
  button {
    padding: 10px 16px;
    font-size: 13px;
  }
  
  .config-header h3 {
    font-size: 14px;
  }
  
  .btn-copy, .btn-clear {
    padding: 4px 8px;
    font-size: 11px;
  }
  
  .toggle-icon {
    font-size: 10px;
  }
}
</style>
