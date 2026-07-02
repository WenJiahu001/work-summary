const express = require('express');
const path = require('path');
const os = require('os');

const WEB_PORT = 3000;
let webServerInstance = null;

// 获取局域网 IPv4 地址
function getLocalIpAddress() {
  const interfaces = os.networkInterfaces();
  for (const devName in interfaces) {
    const iface = interfaces[devName];
    for (let i = 0; i < iface.length; i++) {
      const alias = iface[i];
      if (alias.family === 'IPv4' && alias.address !== '127.0.0.1' && !alias.internal) {
        return alias.address;
      }
    }
  }
  return '127.0.0.1';
}

function startWebServer(host, services) {
  const { configService, gitService, aiService } = services;

  // 如果已经启动，先关闭它
  if (webServerInstance) {
    try {
      webServerInstance.close();
      console.log('[HTTP 服务] 已关闭现有的本地 Web 服务以应用新配置。');
    } catch (e) {
      console.error('关闭现有的 Web 服务器失败:', e);
    }
  }

  const webApp = express();
  
  // 启用 JSON 解析
  webApp.use(express.json());
  
  // 托管当前目录下的所有静态文件 (指 daily-work 根目录)
  const rootDir = path.join(__dirname, '../..');
  webApp.use(express.static(rootDir));

  // API 1: 获取配置
  webApp.get('/api/config', (req, res) => {
    res.json(configService.loadConfig());
  });

  // API 2: 保存配置
  webApp.post('/api/config', (req, res) => {
    res.json(configService.saveConfig(req.body));
  });

  // API 3: 获取 Git 提交列表
  webApp.post('/api/git-commits', async (req, res) => {
    try {
      const commits = await gitService.getGitCommits(req.body);
      res.json(commits);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // API 4: 获取 Diff
  webApp.post('/api/git-diffs', async (req, res) => {
    try {
      const diffs = await gitService.getGitDiffs(req.body);
      res.json({ diff: diffs });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // API 5: 调用 AI 生成总结
  webApp.post('/api/generate-summary', async (req, res) => {
    try {
      const summary = await aiService.generateSummary(req.body);
      res.json(summary);
    } catch (err) {
      res.json({ success: false, error: aiService.formatAiError(err) });
    }
  });

  // API 5.1: 调用 AI 生成总结 (流式接口 - Server-Sent Events)
  webApp.post('/api/generate-summary-stream', async (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    try {
      await aiService.generateSummaryStream(req.body, (chunkData) => {
        res.write(`data: ${JSON.stringify(chunkData)}\n\n`);
      });
      res.write('data: [DONE]\n\n');
      res.end();
    } catch (err) {
      const errMsg = aiService.formatAiError(err);
      res.write(`data: ${JSON.stringify({ error: errMsg })}\n\n`);
      res.end();
    }
  });

  // API 6: 获取 AI 调用日志
  webApp.get('/api/ai-logs', (req, res) => {
    res.json(configService.loadAiLogs());
  });

  // API 7: 清空 AI 调用日志
  webApp.post('/api/clear-ai-logs', (req, res) => {
    res.json(configService.clearAiLogs());
  });

  // API 8: 获取局域网 IP 与访问状态
  webApp.get('/api/lan-status', (req, res) => {
    const config = configService.loadConfig();
    const ip = getLocalIpAddress();
    res.json({
      allowLanAccess: !!config.allowLanAccess,
      lanUrl: `http://${ip}:${WEB_PORT}`,
      localIp: ip
    });
  });

  webServerInstance = webApp.listen(WEB_PORT, host, () => {
    const accessUrl = host === '0.0.0.0' ? `http://${getLocalIpAddress()}:${WEB_PORT}` : `http://localhost:${WEB_PORT}`;
    console.log(`[HTTP 服务] 网页端服务已启动 (${host === '0.0.0.0' ? '允许局域网访问' : '仅限本机访问'}): ${accessUrl}`);
  });
}

function stopWebServer() {
  if (webServerInstance) {
    try {
      webServerInstance.close();
      webServerInstance = null;
    } catch (e) {
      console.error('关闭 Web 服务器错误:', e);
    }
  }
}

module.exports = {
  startWebServer,
  stopWebServer,
  getLocalIpAddress
};
