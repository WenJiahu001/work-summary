const axios = require('axios');
const configService = require('./configService');

// 统一的大模型错误格式化与中文精细翻译
function formatAiError(err) {
  let errorMessage = err.message;

  if (err.response) {
    const status = err.response.status;
    const resData = err.response.data;
    let apiMsg = '';
    if (resData && resData.error) {
      apiMsg = resData.error.message || JSON.stringify(resData.error);
    }

    switch (status) {
      case 401:
        errorMessage = `API Key 无效、已过期或未授权，请检查配置中心中填写的 API Key。[API 报错: ${apiMsg || 'Unauthorized'}]`;
        break;
      case 404:
        errorMessage = `指定的 API Base URL 地址无效，或该平台暂不支持您填写的模型名，请检查配置中心。[API 报错: ${apiMsg || 'Not Found'}]`;
        break;
      case 403:
        errorMessage = `您的请求被拒绝。可能是账户已被封禁、余额不足或由于大模型平台地区网络限制。[API 报错: ${apiMsg || 'Forbidden'}]`;
        break;
      case 429:
        errorMessage = `您的请求频率过快，或者大模型服务商额度已耗尽。请稍后再试或检查您的充值额度。[API 报错: ${apiMsg || 'Rate Limit Exceeded'}]`;
        break;
      case 500:
      case 502:
      case 503:
      case 504:
        errorMessage = `大模型平台服务器故障 (状态码: ${status})，请稍后重试或联系服务商。[API 报错: ${apiMsg || 'Server Error'}]`;
        break;
      default:
        if (apiMsg) errorMessage = apiMsg;
    }
  } else if (err.code === 'ECONNABORTED' || err.message.includes('timeout')) {
    errorMessage = '大模型连接超时（限制为 60 秒）。这可能是由于网络不稳定、代理配置有误、或者 API 地址响应过慢导致的，请检查本地网络代理配置。';
  } else if (err.request) {
    errorMessage = '无法建立网络连接，请检查您的网络是否正常，或者 API Base URL 地址是否填写正确。';
  }

  return errorMessage;
}

// 核心：调用 AI 生成总结 (兼容 OpenAI 接口)
async function generateSummary({ apiBaseUrl, apiKey, modelName, prompt, diffContent, commitLogs, extraInputs }) {
  const startTime = Date.now();
  const cleanBaseUrl = apiBaseUrl.endsWith('/') ? apiBaseUrl.slice(0, -1) : apiBaseUrl;
  const url = `${cleanBaseUrl}/chat/completions`;

  const userMessageContent = `
以下是需要总结的工作记录数据：

1. Git 提交信息列表：
${commitLogs}

2. 具体的代码修改差异 (Diff)：
${diffContent}

3. 用户手动补充的其它工作内容（非常重要，需自然融入总结中）：
${extraInputs ? extraInputs : '（无额外补充）'}

请根据系统设定的写作要求，生成一份专业、面向公司主管的工作总结汇报。
`;

  try {
    const response = await axios.post(url, {
      model: modelName,
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: userMessageContent }
      ],
      temperature: 0.7
    }, {
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      timeout: 60000
    });

    if (response.data && response.data.choices && response.data.choices[0]) {
      const duration = Date.now() - startTime;
      
      // 记录成功调用日志
      const logEntry = {
        id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        timestamp: new Date().toLocaleString('zh-CN', { hour12: false }),
        model: modelName,
        apiBaseUrl: apiBaseUrl,
        status: 'success',
        duration: duration,
        tokens: {
          prompt: response.data.usage?.prompt_tokens || 0,
          completion: response.data.usage?.completion_tokens || 0,
          total: response.data.usage?.total_tokens || 0
        },
        request: {
          systemPrompt: prompt,
          userContent: userMessageContent
        },
        response: {
          content: response.data.choices[0].message.content
        },
        error: null
      };
      configService.saveAiLog(logEntry);

      return { success: true, text: response.data.choices[0].message.content };
    } else {
      throw new Error('API 返回的数据格式不正确');
    }
  } catch (err) {
    const duration = Date.now() - startTime;
    
    // 记录失败调用日志
    const logEntry = {
      id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toLocaleString('zh-CN', { hour12: false }),
      model: modelName,
      apiBaseUrl: apiBaseUrl,
      status: 'error',
      duration: duration,
      tokens: { prompt: 0, completion: 0, total: 0 },
      request: {
        systemPrompt: prompt,
        userContent: userMessageContent
      },
      response: null,
      error: formatAiError(err)
    };
    configService.saveAiLog(logEntry);

    throw err;
  }
}

// 核心：调用 AI 生成总结 (流式版本)
async function generateSummaryStream({ apiBaseUrl, apiKey, modelName, prompt, diffContent, commitLogs, extraInputs }, callback) {
  const startTime = Date.now();
  const cleanBaseUrl = apiBaseUrl.endsWith('/') ? apiBaseUrl.slice(0, -1) : apiBaseUrl;
  const url = `${cleanBaseUrl}/chat/completions`;

  const userMessageContent = `
以下是需要总结的工作记录数据：

1. Git 提交信息列表：
${commitLogs}

2. 具体的代码修改差异 (Diff)：
${diffContent}

3. 用户手动补充的其它工作内容（非常重要，需自然融入总结中）：
${extraInputs ? extraInputs : '（无额外补充）'}

请根据系统设定的写作要求，生成一份专业、面向公司主管的工作总结汇报。
`;

  try {
    const response = await axios.post(url, {
      model: modelName,
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: userMessageContent }
      ],
      temperature: 0.7,
      stream: true
    }, {
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      responseType: 'stream',
      timeout: 60000
    });

    let fullText = '';
    let fullReasoningText = '';
    let buffer = '';

    await new Promise((resolve, reject) => {
      response.data.on('data', (chunk) => {
        buffer += chunk.toString();
        const lines = buffer.split('\n');
        buffer = lines.pop();

        for (const line of lines) {
          const cleanLine = line.trim();
          if (!cleanLine) continue;
          if (cleanLine === 'data: [DONE]') continue;

          if (cleanLine.startsWith('data: ')) {
            const jsonStr = cleanLine.substring(6);
            try {
              const parsed = JSON.parse(jsonStr);
              const choice = parsed.choices?.[0];
              if (choice) {
                // 兼容支持推理的大模型的 reasoning_content 和标准的 content
                const reasoning = choice.delta?.reasoning_content || '';
                const content = choice.delta?.content || '';

                if (reasoning) {
                  fullReasoningText += reasoning;
                }
                if (content) {
                  fullText += content;
                }

                callback({
                  reasoning: reasoning,
                  content: content
                });
              }
            } catch (e) {
              // 忽略解析失败的错误块
            }
          }
        }
      });

      response.data.on('end', () => {
        if (buffer && buffer.startsWith('data: ')) {
          const jsonStr = buffer.substring(6).trim();
          if (jsonStr !== '[DONE]') {
            try {
              const parsed = JSON.parse(jsonStr);
              const choice = parsed.choices?.[0];
              if (choice) {
                const reasoning = choice.delta?.reasoning_content || '';
                const content = choice.delta?.content || '';
                if (reasoning) fullReasoningText += reasoning;
                if (content) fullText += content;
                callback({ reasoning, content });
              }
            } catch (e) {}
          }
        }
        resolve();
      });

      response.data.on('error', (err) => {
        reject(err);
      });
    });

    const duration = Date.now() - startTime;
    const promptTokens = Math.round((prompt.length + userMessageContent.length) * 0.6);
    const completionTokens = Math.round((fullText.length + fullReasoningText.length) * 0.6);
    
    const logEntry = {
      id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toLocaleString('zh-CN', { hour12: false }),
      model: modelName,
      apiBaseUrl: apiBaseUrl,
      status: 'success',
      duration: duration,
      tokens: {
        prompt: promptTokens,
        completion: completionTokens,
        total: promptTokens + completionTokens
      },
      request: {
        systemPrompt: prompt,
        userContent: userMessageContent
      },
      response: {
        content: fullText,
        reasoning: fullReasoningText
      },
      error: null
    };
    configService.saveAiLog(logEntry);

  } catch (err) {
    const duration = Date.now() - startTime;
    const logEntry = {
      id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toLocaleString('zh-CN', { hour12: false }),
      model: modelName,
      apiBaseUrl: apiBaseUrl,
      status: 'error',
      duration: duration,
      tokens: { prompt: 0, completion: 0, total: 0 },
      request: {
        systemPrompt: prompt,
        userContent: userMessageContent
      },
      response: null,
      error: formatAiError(err)
    };
    configService.saveAiLog(logEntry);

    throw err;
  }
}

module.exports = {
  generateSummary,
  generateSummaryStream,
  formatAiError
};
