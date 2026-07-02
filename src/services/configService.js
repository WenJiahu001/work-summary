const path = require('path');
const fs = require('fs');

let electronApp = null;
try {
  // 仅在 Electron 环境下尝试获取 app 实例
  const electron = require('electron');
  electronApp = electron.app;
} catch (e) {
  // 网页端独立运行或 node 环境下可能无 electron 模块
}

// 获取根目录或 userData 路径
function getBasePath() {
  if (electronApp && electronApp.isPackaged) {
    return electronApp.getPath('userData');
  }
  // 如果是开发环境，需要往上返回两级以对应 daily-work 根目录
  return path.join(__dirname, '../..');
}

function getConfigPath() {
  return path.join(getBasePath(), 'config.json');
}

function getAiLogsPath() {
  return path.join(getBasePath(), 'ai_logs.json');
}

// 读取 AI 日志历史记录
function loadAiLogs() {
  const logsPath = getAiLogsPath();
  
  // 如果日志文件不存在，尝试从便携目录或开发机根目录迁移
  if (!fs.existsSync(logsPath)) {
    let sourcePath = null;
    if (process.env.PORTABLE_EXECUTABLE_DIR) {
      const portablePath = path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'ai_logs.json');
      if (fs.existsSync(portablePath)) sourcePath = portablePath;
    }
    if (!sourcePath) {
      const devPath = path.join(__dirname, '../..', 'ai_logs.json');
      if (fs.existsSync(devPath)) sourcePath = devPath;
    }
    if (sourcePath) {
      try {
        fs.copyFileSync(sourcePath, logsPath);
      } catch (e) {
        console.error('[日志迁移] 复制日志文件失败:', e);
      }
    }
  }

  if (fs.existsSync(logsPath)) {
    try {
      const data = fs.readFileSync(logsPath, 'utf-8');
      return JSON.parse(data);
    } catch (e) {
      console.error('读取 ai_logs.json 失败，返回空数组', e);
      return [];
    }
  }
  return [];
}

// 保存/追加一条 AI 调用日志 (最多保留最新 100 条)
function saveAiLog(logEntry) {
  try {
    const logsPath = getAiLogsPath();
    const logs = loadAiLogs();
    
    // 追加到最前面
    logs.unshift(logEntry);
    
    // 裁剪前 100 条
    const trimmedLogs = logs.slice(0, 100);
    
    fs.writeFileSync(logsPath, JSON.stringify(trimmedLogs, null, 2), 'utf-8');
  } catch (e) {
    console.error('写入 ai_logs.json 日志失败', e);
  }
}

// 清空所有本地 AI 日志
function clearAiLogs() {
  try {
    const logsPath = getAiLogsPath();
    if (fs.existsSync(logsPath)) {
      fs.unlinkSync(logsPath);
    }
    return { success: true };
  } catch (e) {
    console.error('清除 ai_logs.json 失败', e);
    return { success: false, error: e.message };
  }
}

// 加载配置
function loadConfig() {
  const configPath = getConfigPath();
  const defaultPrompts = [
    {
      id: 'builtin-corporate',
      name: '公司主管汇报型',
      content: `你是一个专业的职场工作汇报助手。请根据用户提供的 Git 提交历史、代码变更差异（Diff）以及手动输入的一些额外工作，生成一份简洁、专业、面向公司主管汇报的工作总结（日报或周报）。
      
写作要求：
1. 去除技术琐碎描述：不要包含具体的 Git 哈希、Issue ID、Task ID，也不要列出非常琐碎的 CSS 样式微调、拼写纠正或打包配置等。
2. 突出业务产出与价值：将具体的代码修改翻译为高级别的功能实现、稳定性提升或体验优化。例如，把“修改了登录页面输入框的 CSS 边距”翻译为“优化登录界面的输入交互体验，提升界面视觉的一致性”。
3. 融合非 Git 工作：将用户手动输入的额外工作内容自然有机地融入到相应的总结版块中。
4. 使用 Markdown 格式输出，排版清晰、用词严谨专业。`,
      isBuiltIn: true
    },
    {
      id: 'builtin-technical',
      name: '极客技术细节型',
      content: `你是一个严谨的软件开发技术总结助手。请根据用户提供的 Git 提交历史和具体的代码变更差异（Diff），生成一份结构详尽、偏向技术交流和架构实现的总结。
      
写作要求：
1. 保留关键技术细节：包含修改的文件模块、核心重构逻辑、采用的设计模式或优化算法。
2. 突出技术产出：列出性能优化数据（如包体积、响应延迟、内存占用）、修复的核心 Bug 根因分析。
3. 融合非 Git 工作：将用户手动输入的额外技术评审、文档编写、新人指导等内容自然整理。
4. 使用 Markdown 格式输出，包含“核心功能迭代”、“技术改造/重构点”和“遗留技术债”等板块，排版清晰。`,
      isBuiltIn: true
    },
    {
      id: 'builtin-minimalist',
      name: '极简便签摘要型',
      content: `你是一个追求高效的极简工作总结助手。请根据用户提供的 Git 提交历史和额外工作内容，生成一份极为精炼的工作要点总结。
      
写作要求：
1. 极简呈现：去除非必要的修饰语，只保留核心完成的事项。
2. 条目化排版：以简明扼要的 Bullet-points 形式呈现。
3. 限制字数：每条总结字数控制在两句话以内，直奔主题。
4. 使用 Markdown 格式输出，不要包含冗长的前言 and 结语。`,
      isBuiltIn: true
    }
  ];

  const defaultConfig = {
    apiBaseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    modelName: 'gpt-4o-mini',
    repos: [],
    prompts: defaultPrompts,
    selectedPromptId: 'builtin-corporate',
    allowLanAccess: false
  };

  // 如果配置文件不存在，尝试平滑迁移
  if (!fs.existsSync(configPath)) {
    let sourcePath = null;
    // 1. 尝试从打包便携版 exe 的同级目录下获取（适用于携带配置便携运行）
    if (process.env.PORTABLE_EXECUTABLE_DIR) {
      const portablePath = path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'config.json');
      if (fs.existsSync(portablePath)) sourcePath = portablePath;
    }
    // 2. 尝试从开发测试的源码根目录下获取（适用于本机的 exe 直接同步开发配置）
    if (!sourcePath) {
      const devPath = path.join(__dirname, '../..', 'config.json');
      if (fs.existsSync(devPath)) sourcePath = devPath;
    }
    
    if (sourcePath) {
      try {
        console.log(`[配置迁移] 检测到可用配置源 ${sourcePath}，自动复制至 ${configPath}`);
        fs.copyFileSync(sourcePath, configPath);
      } catch (err) {
        console.error('[配置迁移] 复制配置文件失败:', err);
      }
    }
  }

  if (fs.existsSync(configPath)) {
    try {
      const data = fs.readFileSync(configPath, 'utf-8');
      const parsed = JSON.parse(data);
      
      // 合并基本配置项
      const merged = { ...defaultConfig, ...parsed };
      
      // 融合并升级 Prompts 数组
      const userPrompts = parsed.prompts || [];
      // 过滤出用户自定义的提示词 (isBuiltIn 不为 true 的)
      const customPrompts = userPrompts.filter(p => !p.isBuiltIn);
      // 内置 3 套最新提示词 + 用户自定义的提示词
      merged.prompts = [...defaultPrompts, ...customPrompts];
      
      // 校验 selectedPromptId 是否有效，若无效重置为默认值
      const exists = merged.prompts.some(p => p.id === merged.selectedPromptId);
      if (!exists) {
        merged.selectedPromptId = 'builtin-corporate';
      }

      // 平滑升级：若 repos 是旧版纯路径字符串数组，自动升级为包含 path 和 name 的对象数组
      if (Array.isArray(merged.repos)) {
        merged.repos = merged.repos.map(repo => {
          if (typeof repo === 'string') {
            return {
              path: repo,
              name: path.basename(repo)
            };
          }
          return repo;
        });
      }

      return merged;
    } catch (e) {
      console.error('读取 config.json 失败，使用默认配置', e);
      return defaultConfig;
    }
  }
  return defaultConfig;
}

// 保存配置
function saveConfig(config) {
  try {
    const configPath = getConfigPath();
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8');
    return { success: true };
  } catch (e) {
    console.error('保存 config.json 失败', e);
    return { success: false, error: e.message };
  }
}

module.exports = {
  loadConfig,
  saveConfig,
  loadAiLogs,
  saveAiLog,
  clearAiLogs,
  getConfigPath
};
