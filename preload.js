const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getConfig: () => ipcRenderer.invoke('get-config'),
  saveConfig: (config) => ipcRenderer.invoke('save-config', config),
  getGitCommits: (args) => ipcRenderer.invoke('get-git-commits', args),
  getGitDiffs: (selectedCommits) => ipcRenderer.invoke('get-git-diffs', selectedCommits),
  generateSummary: (args) => ipcRenderer.invoke('generate-summary', args),
  generateSummaryStream: (args) => ipcRenderer.send('generate-summary-stream', args),
  onSummaryChunk: (callback) => {
    const subscription = (event, data) => callback(data);
    ipcRenderer.on('summary-chunk', subscription);
    return () => ipcRenderer.removeListener('summary-chunk', subscription);
  },
  getAiLogs: () => ipcRenderer.invoke('get-ai-logs'),
  clearAiLogs: () => ipcRenderer.invoke('clear-ai-logs'),
  openExternal: (url) => ipcRenderer.send('open-external', url),
  selectDirectory: () => ipcRenderer.invoke('select-directory'),
  getLanStatus: () => ipcRenderer.invoke('get-lan-status')
});

