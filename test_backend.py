"""
测试 Edge TTS 后端
"""
import asyncio
import edge_tts

async def test_tts():
    """测试 Edge TTS 是否正常工作"""
    print("测试 Edge TTS...")
    
    text = "你好，这是一个测试。"
    voice = "zh-CN-XiaoxiaoNeural"
    
    communicate = edge_tts.Communicate(text, voice)
    
    # 保存到文件
    output_file = "test_output.mp3"
    await communicate.save(output_file)
    
    print(f"✅ 测试成功！音频已保存到 {output_file}")
    print("可以播放该文件验证语音质量。")

async def list_voices():
    """列出所有中文语音"""
    print("\n可用的中文语音：")
    voices = await edge_tts.list_voices()
    
    zh_voices = [v for v in voices if v["Locale"].startswith("zh-")]
    
    for v in zh_voices:
        print(f"  - {v['ShortName']}: {v['FriendlyName']} ({v['Gender']})")

if __name__ == "__main__":
    asyncio.run(test_tts())
    asyncio.run(list_voices())
