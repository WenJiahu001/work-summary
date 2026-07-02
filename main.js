const { app, BrowserWindow, shell } = require('electron');
const path = require('path');

// 引入解耦后的各个服务层
const configService = require('./src/services/configService');
const gitService = require('./src/services/gitService');
const aiService = require('./src/services/aiService');

// 引入解耦后的传输层
const { registerIpcHandlers } = require('./src/transports/ipcRouter');
const { startWebServer, stopWebServer, getLocalIpAddress } = require('./src/transports/webServer');

let mainWindow;
const services = { configService, gitService, aiService };

// 保存原始的 saveConfig 方法以避免递归死循环
const originalSaveConfig = configService.saveConfig;

// 监听配置保存的勾子：处理允许局域网访问状态变化时动态重启 Express 服务
function saveConfigWithReloadHook(config) {
  const oldConfig = configService.loadConfig();
  const result = originalSaveConfig(config);
  
  if (result.success && oldConfig.allowLanAccess !== config.allowLanAccess) {
    console.log(`[HTTP 服务] allowLanAccess 发生变化 (${oldConfig.allowLanAccess} -> ${config.allowLanAccess})，正在重启 Express...`);
    setTimeout(() => {
      const host = config.allowLanAccess ? '0.0.0.0' : '127.0.0.1';
      startWebServer(host, services);
    }, 500);
  }
  return result;
}

// 覆盖修改保存配置，使其注入重启勾子
services.configService.saveConfig = saveConfigWithReloadHook;

// ==========================================================================
// Electron 窗口生命周期
// ==========================================================================
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    autoHideMenuBar: true
  });

  mainWindow.loadFile('index.html');
}

app.whenReady().then(() => {
  // 1. 注册 Electron 本地 IPC 处理器
  registerIpcHandlers(services);

  // 2. 同时启动 HTTP Web 服务，支持浏览器网页端访问
  const config = configService.loadConfig();
  const host = config.allowLanAccess ? '0.0.0.0' : '127.0.0.1';
  startWebServer(host, services);

  // 3. 创建主窗口
  createWindow();

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', function () {
  stopWebServer();
  if (process.platform !== 'darwin') app.quit();
});

// 重构 open-external 转移
const { ipcMain } = require('electron');
ipcMain.on('open-external', (event, url) => {
  shell.openExternal(url);
});
