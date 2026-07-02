// ==========================================================================
// 智能工作总结助手 (WorkSummary) 渲染器逻辑
// 前端核心框架：Alpine.js + Vanilla JS
// ==========================================================================

// 环境感知与 API 适配器
const isElectron = typeof window.api !== 'undefined';

const backend = {
  getConfig: async () => {
    if (isElectron) return await window.api.getConfig();
    const res = await fetch('/api/config');
    return await res.json();
  },
  saveConfig: async (config) => {
    const cleanConfig = JSON.parse(JSON.stringify(config));
    if (isElectron) return await window.api.saveConfig(cleanConfig);
    const res = await fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cleanConfig)
    });
    return await res.json();
  },
  getGitCommits: async (args) => {
    const cleanArgs = JSON.parse(JSON.stringify(args));
    if (isElectron) return await window.api.getGitCommits(cleanArgs);
    const res = await fetch('/api/git-commits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cleanArgs)
    });
    return await res.json();
  },
  getGitDiffs: async (selectedCommits) => {
    const cleanCommits = JSON.parse(JSON.stringify(selectedCommits));
    if (isElectron) return await window.api.getGitDiffs(cleanCommits);
    const res = await fetch('/api/git-diffs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cleanCommits)
    });
    const data = await res.json();
    return data.diff;
  },
  generateSummary: async (args) => {
    const cleanArgs = JSON.parse(JSON.stringify(args));
    if (isElectron) return await window.api.generateSummary(cleanArgs);
    const res = await fetch('/api/generate-summary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cleanArgs)
    });
    return await res.json();
  },
  generateSummaryStream: async (args, onChunk) => {
    const cleanArgs = JSON.parse(JSON.stringify(args));
    if (isElectron) {
      // Electron 环境：使用 preload 中的单向订阅
      const unsubscribe = window.api.onSummaryChunk((data) => {
        if (data.done) {
          onChunk({ done: true });
          unsubscribe();
        } else if (data.error) {
          onChunk({ error: data.error });
          unsubscribe();
        } else {
          onChunk({ reasoning: data.reasoning || '', content: data.content || '' });
        }
      });
      window.api.generateSummaryStream(cleanArgs);
      return;
    }

    // 浏览器网页端环境：使用 fetch + ReadableStream 进行 Server-Sent Events 解析
    try {
      const res = await fetch('/api/generate-summary-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cleanArgs)
      });

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop(); // 保存未完成的行

        for (const line of lines) {
          const cleanLine = line.trim();
          if (!cleanLine) continue;

          if (cleanLine === 'data: [DONE]') {
            onChunk({ done: true });
            return;
          }

          if (cleanLine.startsWith('data: ')) {
            const jsonStr = cleanLine.substring(6);
            try {
              const data = JSON.parse(jsonStr);
              if (data.error) {
                onChunk({ error: data.error });
                return;
              }
              onChunk({ reasoning: data.reasoning || '', content: data.content || '' });
            } catch (e) {
              console.warn('解析网页流式片段 JSON 失败:', e);
            }
          }
        }
      }

      // 处理最后缓冲
      if (buffer && buffer.startsWith('data: ')) {
        const jsonStr = buffer.substring(6).trim();
        if (jsonStr !== '[DONE]') {
          try {
            const data = JSON.parse(jsonStr);
            if (data.error) {
              onChunk({ error: data.error });
            } else {
              onChunk({ reasoning: data.reasoning || '', content: data.content || '' });
            }
          } catch (e) {}
        }
      }
      onChunk({ done: true });
    } catch (err) {
      onChunk({ error: err.message });
    }
  },

  getAiLogs: async () => {
    if (isElectron) return await window.api.getAiLogs();
    const res = await fetch('/api/ai-logs');
    return await res.json();
  },
  clearAiLogs: async () => {
    if (isElectron) return await window.api.clearAiLogs();
    const res = await fetch('/api/clear-ai-logs', { method: 'POST' });
    return await res.json();
  },
  openExternal: (url) => {
    if (isElectron) {
      window.api.openExternal(url);
    } else {
      window.open(url, '_blank');
    }
  },
  parseMarkdown: (markdownText) => {
    if (window.marked && window.marked.parse) {
      return window.marked.parse(markdownText);
    }
    // 基础文本回退渲染
    return markdownText
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\n/g, "<br>");
  },
  selectDirectory: async () => {
    if (isElectron) return await window.api.selectDirectory();
    return null;
  },
  getLanStatus: async () => {
    if (isElectron) return await window.api.getLanStatus();
    const res = await fetch('/api/lan-status');
    return await res.json();
  }
};

// 全局 Toast 通知组件
function showToast(message, type = 'success') {
  const toastContainer = document.getElementById('toast-container');
  if (!toastContainer) return;
  
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  
  let iconSvg = '';
  if (type === 'success') {
    iconSvg = `<svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>`;
  } else if (type === 'error') {
    iconSvg = `<svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`;
  } else {
    iconSvg = `<svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;
  }
  
  toast.innerHTML = `${iconSvg}<span>${message}</span>`;
  toastContainer.appendChild(toast);
  
  setTimeout(() => {
    toast.classList.add('fade-out');
    toast.addEventListener('animationend', () => {
      toast.remove();
    });
  }, 3000);
}

// ==========================================================================
// 注册 Alpine.js 应用状态模型
// ==========================================================================
document.addEventListener('alpine:init', () => {
  Alpine.data('app', () => ({
    // 环境变量
    isElectron: isElectron,

    // 全局标签页
    activeTab: 'tab-summary',
    
    // 配置管理状态
    config: {
      apiBaseUrl: 'https://api.openai.com/v1',
      apiKey: '',
      modelName: 'gpt-4o-mini',
      repos: [],
      prompts: [],
      selectedPromptId: 'builtin-corporate',
      allowLanAccess: false
    },
    showKey: false,
    editingPromptId: 'builtin-corporate',
    lanUrl: '',

    // 数据提取状态
    datePreset: 'this-week',
    startDate: '',
    endDate: '',
    commits: [],
    selectedCommits: [],
    onlyMine: true,
    extraWork: '',
    summaryType: 'weekly',
    fetching: false,

    // AI 生成状态
    outputMarkdown: '',
    reasoningText: '',
    showReasoning: true,
    isGenerating: false,
    hasDraft: false,
    loadingLogs: [],
    isEditing: false,
    editingMarkdown: '',
    loading: false,
    loadingStep: '',



    // 大模型调用日志状态
    aiLogs: [],
    expandedLogId: null,

    // 初始化生命周期
    async init() {
      this.initDates();
      await this.loadConfig();
      await this.loadAiLogs();
      await this.loadLanStatus();
      this.checkDraft();
    },

    // 加载局域网访问状态与 IP
    async loadLanStatus() {
      try {
        const status = await backend.getLanStatus();
        if (status) {
          this.lanUrl = status.lanUrl || '';
        }
      } catch (err) {
        console.error('加载局域网状态出错:', err);
      }
    },

    // 默认日期初始化
    initDates() {
      const today = new Date();
      const format = (d) => d.toISOString().split('T')[0];
      this.endDate = format(today);
      
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(today.getDate() - 7);
      this.startDate = format(sevenDaysAgo);
    },

    // 快速选择时间回调
    onDatePresetChange() {
      const today = new Date();
      const format = (d) => d.toISOString().split('T')[0];
      
      if (this.datePreset === 'today') {
        this.startDate = format(today);
        this.endDate = format(today);
      } else if (this.datePreset === 'yesterday') {
        const yesterday = new Date();
        yesterday.setDate(today.getDate() - 1);
        this.startDate = format(yesterday);
        this.endDate = format(yesterday);
      } else if (this.datePreset === 'this-week') {
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(today.getDate() - 7);
        this.startDate = format(sevenDaysAgo);
        this.endDate = format(today);
      }
    },

    // ----------------- AI 调用日志管理与监控大盘 -----------------
    async loadAiLogs() {
      try {
        this.aiLogs = await backend.getAiLogs() || [];
      } catch (err) {
        console.error('加载 AI 日志失败', err);
      }
    },

    async clearAiLogs() {
      if (!confirm('确定要清空所有的 AI 调用历史日志吗？该操作不可撤销！')) return;
      try {
        const res = await backend.clearAiLogs();
        if (res.success) {
          this.aiLogs = [];
          showToast('所有历史日志已成功清空！', 'success');
        } else {
          showToast('清空失败: ' + res.error, 'error');
        }
      } catch (err) {
        showToast('操作失败: ' + err.message, 'error');
      }
    },

    toggleLogExpand(id) {
      if (this.expandedLogId === id) {
        this.expandedLogId = null;
      } else {
        this.expandedLogId = id;
      }
    },

    // 监控卡片聚合计算属性
    get totalTokens() {
      return this.aiLogs.reduce((sum, log) => sum + (log.tokens?.total || 0), 0);
    },

    get totalTokensFriendly() {
      const total = this.totalTokens;
      if (total >= 10000) {
        return (total / 10000).toFixed(2) + ' 万';
      }
      return total.toLocaleString();
    },

    get averageDuration() {
      if (this.aiLogs.length === 0) return '0.0';
      const sum = this.aiLogs.reduce((s, log) => s + (log.duration || 0), 0);
      return (sum / this.aiLogs.length / 1000).toFixed(1);
    },

    get successRate() {
      if (this.aiLogs.length === 0) return 100;
      const successCount = this.aiLogs.filter(log => log.status === 'success').length;
      return Math.round((successCount / this.aiLogs.length) * 100);
    },

    get todayCallCount() {
      const today = new Date();
      const todayYear = today.getFullYear();
      const todayMonth = today.getMonth() + 1;
      const todayDate = today.getDate();
      const todayPattern = `${todayYear}/${todayMonth}/${todayDate}`;
      const todayPattern2 = `${todayYear}-${String(todayMonth).padStart(2, '0')}-${String(todayDate).padStart(2, '0')}`;
      
      return this.aiLogs.filter(log => {
        const logTime = log.timestamp || '';
        return logTime.includes(todayPattern) || logTime.includes(todayPattern2);
      }).length;
    },

    // 从本地加载配置
    async loadConfig() {
      try {
        const data = await backend.getConfig();
        if (data) {
          this.config = data;
          if (!this.config.repos) this.config.repos = [];
        }
      } catch (err) {
        showToast('加载配置失败: ' + err.message, 'error');
      }
    },

    // 保存所有设置
    async saveSettings() {
      try {
        const apiBaseUrl = this.config.apiBaseUrl.trim();
        if (apiBaseUrl && !apiBaseUrl.startsWith('http://') && !apiBaseUrl.startsWith('https://')) {
          showToast('API Base URL 格式无效，必须以 http:// 或 https:// 开头！', 'error');
          return;
        }

        if (!this.config.apiKey.trim()) {
          showToast('温馨提示：您尚未填写 API Key，届时将无法正常生成 AI 工作总结！', 'warning');
        }

        // 过滤空路径的仓库项，并修剪前后空格
        const reposArray = (this.config.repos || [])
          .map(repo => ({
            name: (repo.name || '').trim(),
            path: (repo.path || '').trim()
          }))
          .filter(repo => repo.path !== '');

        const newConfig = {
          apiBaseUrl: apiBaseUrl,
          apiKey: this.config.apiKey.trim(),
          modelName: this.config.modelName.trim(),
          repos: reposArray,
          prompts: this.config.prompts,
          selectedPromptId: this.config.selectedPromptId
        };

        // 深拷贝并去除 Alpine.js 的 Proxy 代理包装，防止 Electron IPC (结构化克隆) 传输时报错
        const cleanConfig = JSON.parse(JSON.stringify(newConfig));

        const result = await backend.saveConfig(cleanConfig);
        if (result.success) {
          this.config = cleanConfig;
          await this.loadLanStatus();
          showToast('所有配置已成功保存！', 'success');
        } else {
          showToast('保存失败: ' + result.error, 'error');
        }
      } catch (err) {
        showToast('保存配置出错: ' + err.message, 'error');
      }
    },

    // 获取当前正在编辑的 Prompt 风格对象
    getCurrentEditingPrompt() {
      return this.config.prompts.find(p => p.id === this.editingPromptId) || null;
    },

    // 新增自定义 Prompt 风格
    addCustomPrompt() {
      const newId = 'custom-' + Date.now();
      const newPrompt = {
        id: newId,
        name: '自定义汇报风格',
        content: `你是一个工作总结助手。请根据我提供的工作内容，生成工作总结。`,
        isBuiltIn: false
      };
      this.config.prompts.push(newPrompt);
      this.editingPromptId = newId;
      showToast('已新建自定义风格，请修改名称与指导词并保存配置！', 'success');
    },

    // 删除当前选中的 Prompt 风格
    deletePrompt(id) {
      const prompt = this.config.prompts.find(p => p.id === id);
      if (!prompt) return;
      if (prompt.isBuiltIn) {
        showToast('系统内置风格无法删除！', 'warning');
        return;
      }
      
      this.config.prompts = this.config.prompts.filter(p => p.id !== id);
      showToast('已删除风格，请记得保存配置！', 'info');
      
      // 重置编辑和选中项
      this.editingPromptId = 'builtin-corporate';
      if (this.config.selectedPromptId === id) {
        this.config.selectedPromptId = 'builtin-corporate';
      }
    },

    // 1. 数据提取：拉取 Git 提交数据
    async fetchGitCommits() {
      if (!this.config.repos || this.config.repos.length === 0) {
        showToast('尚未配置 Git 仓库路径，请前往“配置中心”配置', 'warning');
        this.activeTab = 'tab-settings';
        return;
      }

      this.fetching = true;
      try {
        const results = await backend.getGitCommits({
          repos: this.config.repos,
          startDate: this.startDate,
          endDate: this.endDate
        });
        
        this.commits = (results && results.commits) ? results.commits : [];
        // 默认全选当前可见的
        this.selectedCommits = [...this.visibleCommits];
        showToast(`成功提取到 ${this.commits.length} 个提交记录！`, 'success');

        // 如果部分仓库提取失败，向用户显示详细报错
        if (results && results.errors && results.errors.length > 0) {
          results.errors.forEach(errInfo => {
            showToast(`仓库 [${errInfo.name}] 加载失败: ${errInfo.error}`, 'error');
          });
        }
      } catch (err) {
        showToast('提取提交数据失败: ' + err.message, 'error');
      } finally {
        this.fetching = false;
      }
    },

    // 计算属性：当前根据过滤条件应当在页面展示出来的 commit 列表
    get visibleCommits() {
      return this.onlyMine 
        ? this.commits.filter(c => c.isMine) 
        : this.commits;
    },

    // 计算属性：对当前可见的 commit 列表按仓库进行分组
    get groupedCommits() {
      const groups = {};
      this.visibleCommits.forEach(commit => {
        if (!groups[commit.repoPath]) {
          groups[commit.repoPath] = {
            name: commit.repoName,
            commits: []
          };
        }
        groups[commit.repoPath].commits.push(commit);
      });
      return groups;
    },

    // 全选/反选的双向绑定 computed 属性 (基于当前可见列表)
    get allSelected() {
      const visible = this.visibleCommits;
      return visible.length > 0 && visible.every(c => this.selectedCommits.some(sc => sc.hash === c.hash));
    },
    set allSelected(value) {
      const visible = this.visibleCommits;
      if (value) {
        // 全选：将所有当前可见但还未在 selectedCommits 中的 commit 加入
        const toAdd = visible.filter(vc => !this.selectedCommits.some(sc => sc.hash === vc.hash));
        this.selectedCommits.push(...toAdd);
      } else {
        // 反选：从 selectedCommits 中将当前可见的所有 commit 剔除
        this.selectedCommits = this.selectedCommits.filter(sc => !visible.some(vc => vc.hash === sc.hash));
      }
    },

    // 计算属性：当前可见提交中已被选中的数量
    get selectedVisibleCommitsCount() {
      const visible = this.visibleCommits;
      return this.selectedCommits.filter(sc => visible.some(vc => vc.hash === sc.hash)).length;
    },

    // 格式化时间字符串
    formatDate(dateStr) {
      try {
        const d = new Date(dateStr);
        return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      } catch {
        return dateStr;
      }
    },

    // 从路径中提取目录名
    pathBasename(p) {
      if (!p) return '';
      const clean = p.replace(/\\/g, '/');
      const parts = clean.split('/');
      return parts[parts.length - 1] || p;
    },

    // 调起系统文件夹选择器选择 Git 仓库路径
    async selectRepoPath(index) {
      if (!this.isElectron) return;
      try {
        const selectedPath = await backend.selectDirectory();
        if (selectedPath) {
          this.config.repos[index].path = selectedPath;
          // 若别名为空，自动补齐为该目录的名称
          if (!this.config.repos[index].name) {
            this.config.repos[index].name = this.pathBasename(selectedPath);
          }
        }
      } catch (err) {
        showToast('选择本地目录出错: ' + err.message, 'error');
      }
    },

    // 2. AI 生成总结 (流式输出且剥离/展示 AI 的思考过程)
    async generateSummary() {
      if (!this.config.apiKey) {
        showToast('请前往“配置中心”配置有效的 API Key！', 'warning');
        this.activeTab = 'tab-settings';
        return;
      }

      if (this.selectedCommits.length === 0 && !this.extraWork.trim()) {
        showToast('请至少选择一些 Git 提交记录，或手动输入一些补充工作内容！', 'warning');
        return;
      }

      this.loading = true;
      this.loadingStep = '智能汇总引擎已启动';
      this.isGenerating = true;
      this.loadingLogs = [];

      const addLog = (msg) => {
        const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
        this.loadingLogs.push(`[${time}] ${msg}`);
        // 自动滚动到进度日志底部
        this.$nextTick(() => {
          const consoleEl = document.querySelector('.loading-console');
          if (consoleEl) {
            consoleEl.scrollTop = consoleEl.scrollHeight;
          }
        });
      };

      addLog('🚀 准备开始提炼工作总结...');

      // 声明定时器，用于在 API 连接期间模拟进度
      let aiTimer = null;

      try {
        addLog('📦 正在获取所选 Git 提交的历史日志...');
        // 整理 Commit logs 概述
        const commitLogs = this.selectedCommits.map(c => `- [${this.pathBasename(c.repoPath)}] ${c.message}`).join('\n') || '（无）';

        addLog('🔍 正在比对并拉取代码变更差异 (Diff)...');
        // 获取 diff 差异
        let diffContent = '（无代码变更，纯手动输入工作）';
        if (this.selectedCommits.length > 0) {
          diffContent = await backend.getGitDiffs(this.selectedCommits);
          addLog(`📝 代码差异拉取成功 (共 ${diffContent.length} 字符)`);
        } else {
          addLog('✏️ 未选择代码提交，转为纯手动工作总结提炼');
        }

        // 获得当前选中的模板 Prompt
        const activePromptObj = this.config.prompts.find(p => p.id === this.config.selectedPromptId);
        const systemPrompt = activePromptObj ? activePromptObj.content : '';

        addLog('🌐 正在建立大模型连接并提炼工作总结...');
        this.loadingStep = '大模型正在计算，请稍候...';
        
        let rawContentText = ''; // 累加所有的正文块
        let hasClearedOld = false; // 标记是否已清空旧内容

        // 模拟 AI 内部思考进度的定时器，在接口无响应前每隔 2.5 秒输出一条，缓解等待焦虑
        const aiSteps = [
          '🧠 大模型正在阅读代码差异细节...',
          '📐 大模型正在分析代码修改的业务价值...',
          '📌 大模型正在提取功能优化与体验改进点...',
          '🔧 大模型正在梳理工作脉络，过滤技术琐碎细节...',
          '🎨 大模型正在组织汇报语言与 Markdown 排版...'
        ];
        let aiStepIdx = 0;
        aiTimer = setInterval(() => {
          if (aiStepIdx < aiSteps.length) {
            addLog(aiSteps[aiStepIdx]);
            aiStepIdx++;
          }
        }, 2500);

        await backend.generateSummaryStream({
          apiBaseUrl: this.config.apiBaseUrl,
          apiKey: this.config.apiKey,
          modelName: this.config.modelName,
          prompt: systemPrompt,
          diffContent,
          commitLogs,
          extraInputs: this.extraWork.trim()
        }, (chunk) => {
          // 清除模拟定时器
          if (aiTimer) {
            clearInterval(aiTimer);
            aiTimer = null;
          }

          if (chunk.error) {
            this.outputMarkdown = `
### ❌ 生成失败！API 接口返回错误：
> **错误详情：**
> ${chunk.error}

请检查“配置中心”的 API Key、API Base URL 或者您的代理网络。
`;
            showToast('AI 生成总结失败', 'error');
            this.isGenerating = false;
            this.loading = false;
            return;
          }

          if (chunk.done) {
            this.isGenerating = false;
            this.isEditing = false;
            this.loading = false;
            this.saveDraft();
            showToast('总结已成功生成！', 'success');
            return;
          }

          // 接收到第一个有效 chunk 时，关闭毛玻璃 Loading，正式清空旧数据并流式显示新数据
          if (!hasClearedOld) {
            addLog('⚡ 建立大模型流式响应管道成功，开始输出...');
            hasClearedOld = true;
            this.loading = false; // 关闭传统的遮罩 Loading
            this.outputMarkdown = '';
            this.reasoningText = '';
          }

          // 1. 如果接口直接返回了 reasoning_content (如原生支持推理的大模型)
          if (chunk.reasoning) {
            this.reasoningText += chunk.reasoning;
          }

          // 2. 累加 content 正文块
          if (chunk.content) {
            rawContentText += chunk.content;
          }

          // 3. 对累加内容做 <think> 标签的正则剥离与清洗
          // 大部分大模型流式输出时会输出 <think> 思考内容 </think>
          let processedText = rawContentText;
          
          // 检测是否含有 <think> 开始标签
          if (processedText.includes('<think>')) {
            const parts = processedText.split('<think>');
            // 此时 parts[0] 是标签前的正文 (一般为空)，parts[1] 包含思考内容
            if (parts[1].includes('</think>')) {
              const subParts = parts[1].split('</think>');
              // subParts[0] 是完整的思考内容，subParts[1] 是正式的总结内容
              // 将完整的思考内容追加到 reasoningText 中并去重
              const extractedReasoning = subParts[0].trim();
              if (extractedReasoning && !this.reasoningText.includes(extractedReasoning)) {
                this.reasoningText = extractedReasoning;
              }
              // 剩下的部分是真正的正式总结内容
              processedText = parts[0] + subParts.slice(1).join('');
            } else {
              // 还没有输出 </think> 结束标签，说明整个后续流都是思考过程
              // 把 think 标签后的这一段流暂时都渲染到思考面板
              const thinkingPart = parts[1].trim();
              if (thinkingPart && !this.reasoningText.includes(thinkingPart)) {
                this.reasoningText = thinkingPart;
              }
              processedText = parts[0]; // 正文部分不展示未闭合的 think 内容
            }
          }

          // 将真正清洗后的正式总结输出到 outputMarkdown 中进行实时预览
          this.outputMarkdown = processedText;
          this.saveDraft();

          // 自动向下滚动以实现“流式跟随”效果
          this.$nextTick(() => {
            // 1. 滚动 AI 思考过程面板
            const reasoningBody = document.querySelector('.reasoning-body');
            if (reasoningBody) {
              reasoningBody.scrollTop = reasoningBody.scrollHeight;
            }
            // 2. 滚动正文面板和整体预览面板
            const markdownBody = document.querySelector('.markdown-body');
            if (markdownBody) {
              markdownBody.scrollTop = markdownBody.scrollHeight;
            }
            const previewBody = document.querySelector('.preview-body');
            if (previewBody) {
              previewBody.scrollTop = previewBody.scrollHeight;
            }
          });
        });

      } catch (err) {
        if (aiTimer) {
          clearInterval(aiTimer);
          aiTimer = null;
        }
        showToast('生成出错: ' + err.message, 'error');
        this.isGenerating = false;
        this.loading = false;
      } finally {
        await this.loadAiLogs();
      }
    },



    // 复制 Markdown 源码
    copyMarkdown() {
      if (!this.outputMarkdown) return;
      navigator.clipboard.writeText(this.outputMarkdown)
        .then(() => showToast('Markdown 源码已复制到剪贴板！', 'success'))
        .catch(err => showToast('复制失败: ' + err.message, 'error'));
    },

    // 复制富文本格式 (可直接粘贴至 Word、企业微信、飞书等，保留排版)
    copyRichText() {
      const outputHtml = document.getElementById('output-html');
      if (!outputHtml) return;

      try {
        const range = document.createRange();
        range.selectNode(outputHtml);
        
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        
        const successful = document.execCommand('copy');
        selection.removeAllRanges();
        
        if (successful) {
          showToast('富文本已复制，可直接粘贴到微信/飞书/Word等！', 'success');
        } else {
          showToast('复制富文本失败，请手动划选复制', 'warning');
        }
      } catch (err) {
        showToast('复制富文本出错: ' + err.message, 'error');
      }
    },

    // 开启实时编辑
    startEditing() {
      this.editingMarkdown = this.outputMarkdown;
      this.isEditing = true;
    },

    // 保存手动编辑
    saveEdit() {
      this.outputMarkdown = this.editingMarkdown;
      this.isEditing = false;
      this.saveDraft();
      showToast('修改已本地保存预览', 'success');
    },

    // Markdown 离线转换代理
    parseMarkdown(text) {
      return backend.parseMarkdown(text);
    },

    // 捕获 Markdown 预览中所有 A 标签的外部点击
    handleExternalLinks(event) {
      const target = event.target;
      if (target.tagName === 'A' && target.href) {
        event.preventDefault();
        backend.openExternal(target.href);
      }
    },

    // ----------------- 草稿管理逻辑 -----------------
    checkDraft() {
      const savedMarkdown = localStorage.getItem('draft_output_markdown');
      const savedReasoning = localStorage.getItem('draft_reasoning_text');
      if (savedMarkdown || savedReasoning) {
        this.hasDraft = true;
      }
    },

    saveDraft() {
      if (this.outputMarkdown) {
        localStorage.setItem('draft_output_markdown', this.outputMarkdown);
      } else {
        localStorage.removeItem('draft_output_markdown');
      }
      if (this.reasoningText) {
        localStorage.setItem('draft_reasoning_text', this.reasoningText);
      } else {
        localStorage.removeItem('draft_reasoning_text');
      }
      this.hasDraft = !!(this.outputMarkdown || this.reasoningText);
    },

    restoreDraft() {
      const savedMarkdown = localStorage.getItem('draft_output_markdown') || '';
      const savedReasoning = localStorage.getItem('draft_reasoning_text') || '';
      
      if (savedMarkdown || savedReasoning) {
        this.outputMarkdown = savedMarkdown;
        this.reasoningText = savedReasoning;
        this.hasDraft = false;
        showToast('已成功恢复上次未保存的草稿内容！', 'success');
      }
    },

    clearDraft() {
      localStorage.removeItem('draft_output_markdown');
      localStorage.removeItem('draft_reasoning_text');
      this.hasDraft = false;
      showToast('草稿已忽略清除', 'info');
    }
  }));
});
