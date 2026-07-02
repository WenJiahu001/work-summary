const { ipcMain, dialog, BrowserWindow } = require('electron');
const path = require('path');
/**
 * 注册 Electron IPC 消息通道
 * @param {object} services - 包含后端所有服务实例的对象
 */
function registerIpcHandlers(services) {
  const { configService, gitService, aiService } = services;

  ipcMain.handle('get-config', () => {
    return configService.loadConfig();
  });

  ipcMain.handle('save-config', (event, config) => {
    return configService.saveConfig(config);
  });

  ipcMain.handle('get-git-commits', async (event, args) => {
    try {
      const commits = await gitService.getGitCommits(args);
      return JSON.parse(JSON.stringify(commits));
    } catch (err) {
      console.error('get-git-commits IPC 错误:', err);
      throw new Error(err.message);
    }
  });

  ipcMain.handle('get-git-diffs', async (event, selectedCommits) => {
    return await gitService.getGitDiffs(selectedCommits);
  });

  ipcMain.handle('generate-summary', async (event, args) => {
    try {
      return await aiService.generateSummary(args);
    } catch (err) {
      return { success: false, error: aiService.formatAiError(err) };
    }
  });

  // 处理 Electron 下的流式生成 IPC 通道
  ipcMain.on('generate-summary-stream', async (event, args) => {
    const sender = event.sender;
    try {
      await aiService.generateSummaryStream(args, (chunkData) => {
        if (sender && !sender.isDestroyed()) {
          sender.send('summary-chunk', chunkData);
        }
      });
      if (sender && !sender.isDestroyed()) {
        sender.send('summary-chunk', { done: true });
      }
    } catch (err) {
      const errMsg = aiService.formatAiError(err);
      if (sender && !sender.isDestroyed()) {
        sender.send('summary-chunk', { error: errMsg });
      }
    }
  });

  ipcMain.handle('get-ai-logs', () => {
    return configService.loadAiLogs();
  });

  ipcMain.handle('clear-ai-logs', () => {
    return configService.clearAiLogs();
  });

  ipcMain.handle('select-directory', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
    const result = await dialog.showOpenDialog(win, {
      properties: ['openDirectory'],
      title: '选择 Git 本地仓库目录'
    });
    if (result.canceled) {
      return null;
    } else {
      // 将路径中的反斜杠替换为斜杠以避免跨平台路径报错
      return result.filePaths[0].replace(/\\/g, '/');
    }
  });

  ipcMain.handle('get-lan-status', () => {
    const config = configService.loadConfig();
    const os = require('os');
    
    // 内聚获取局域网 IPv4 逻辑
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

    const ip = getLocalIpAddress();
    return {
      allowLanAccess: !!config.allowLanAccess,
      lanUrl: `http://${ip}:3000`,
      localIp: ip
    };
  });
}

module.exports = {
  registerIpcHandlers
};
