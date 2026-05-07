/**
 * LLM 客户端模块
 * 支持 OpenAI 兼容接口
 */

export interface Message {
  role: string
  content: string
}

export class LLMClient {
  constructor(
    private apiUrl: string,
    private apiKey: string,
    private model: string
  ) {}
  
  async chat(messages: Message[], maxRetries: number = 10): Promise<string> {
    let lastError: Error | null = null
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        console.log(`LLM 请求尝试 ${attempt}/${maxRetries}`)
        
        const response = await fetch(this.apiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.apiKey}`
          },
          body: JSON.stringify({
            model: this.model,
            messages: messages,
            temperature: 0.7,
            max_tokens: 500
          })
        })
        
        if (!response.ok) {
          const error = await response.json()
          throw new Error(error.error?.message || '请求失败')
        }
        
        const data = await response.json()
        console.log(`✓ LLM 请求成功 (尝试 ${attempt}/${maxRetries})`)
        return data.choices[0].message.content
        
      } catch (error: any) {
        lastError = error
        console.error(`LLM 请求失败 (尝试 ${attempt}/${maxRetries}):`, error)
        
        // 无等待，直接重试
        if (attempt < maxRetries) {
          console.log(`立即重试 (${attempt + 1}/${maxRetries})...`)
        }
      }
    }
    
    // 所有重试都失败
    throw new Error(`LLM 调用失败 (已重试 ${maxRetries} 次): ${lastError?.message}`)
  }
  
  async chatStream(messages: Message[], onChunk: (text: string) => void): Promise<void> {
    try {
      const response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`
        },
        body: JSON.stringify({
          model: this.model,
          messages: messages,
          temperature: 0.7,
          max_tokens: 500,
          stream: true
        })
      })
      
      if (!response.ok) {
        throw new Error('请求失败')
      }
      
      const reader = response.body?.getReader()
      if (!reader) {
        throw new Error('无法读取响应流')
      }
      
      const decoder = new TextDecoder()
      let buffer = ''
      
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''
        
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6)
            if (data === '[DONE]') continue
            
            try {
              const json = JSON.parse(data)
              const content = json.choices[0]?.delta?.content
              if (content) {
                onChunk(content)
              }
            } catch (e) {
              // 忽略解析错误
            }
          }
        }
      }
      
    } catch (error: any) {
      console.error('LLM 流式请求失败:', error)
      throw new Error('LLM 流式调用失败: ' + error.message)
    }
  }
}
