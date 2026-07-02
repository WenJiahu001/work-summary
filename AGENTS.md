# AI 编码指南 (AGENTS.md) - WorkSummary 项目专用

本文档用于指导后续参与本项目的 AI 编码助手。在修改、重构或在此项目之上添加新功能时，请严格遵守以下架构设计与代码风格规范。

---

## 🏗️ 架构与技术栈规范

1. **混合双栖架构 (Desktop + Web)**
   - 本项目兼具 **Electron 客户端** 和 **局域网/本地网页版服务**。
   - 所有本地核心操作（读写配置、Git 指令提取、AI 网络接口请求）在 `main.js` 中开发为可复用的**公共核心函数**。
   - 这套核心函数必须同时绑定到 `ipcMain.handle` 监听器（用于 Electron IPC 通信）以及 `express` 路由（用于网页端通信）。禁止在两套环境中编写不一致的逻辑。

2. **前端开发规范 (No-Build & No-Framework)**
   - 前端界面采用**无构建工具**的纯原生开发方式：**HTML5 + Vanilla CSS + Vanilla JS**。
   - **禁止**引入 React, Vue, Svelte 等前端框架及相关的 webpack/vite 构建打包流程。
   - **禁止**引入 TailwindCSS、Bootstrap 等样式类库（除非用户显式要求）。

3. **安全与隔离原则**
   - 必须保持 `contextIsolation: true` 和 `nodeIntegration: false` 的安全设置。
   - **绝对禁止**在 `renderer.js` 或网页端代码中直接 `require` Node.js 的原生模块（如 `fs`, `child_process`, `path` 等）。
   - 所有的敏感逻辑必须由主进程 `main.js` 统一调度。

---

## 🎨 视觉与设计系统规范 (Rich Aesthetics)

1. **界面风格**：
   - 页面必须保持**深色玻璃拟态 (Dark Glassmorphism)** 主题风格。
   - 统一使用 `CSS Variables` (定义在 `style.css` 的 `:root` 中) 管理配色、圆角、模糊深度和间距。修改或新增组件时必须引用变量，禁止直接硬编码颜色。

2. **动画与反馈**：
   - 所有按钮、复选框和输入框的悬停 (hover)、激活 (active) 状态必须配置平滑的过渡动画 (`transition`)。
   - 关键的异步任务（如 AI 生成）必须展示毛玻璃遮罩和动态呼吸态 Loading，增强反馈体验。
   - 操作成功或失败时，前端必须通过原生的 Toast 通知组件向上气泡浮动，给用户带来优雅的提示。

---

## 💻 核心逻辑编码准则

### 1. 跨环境适配处理 (`renderer.js`)
前端必须保持对 Electron 环境和普通 Web 浏览器环境的双重兼容。
在编写需要访问底层的网络或文件请求时，必须通过 `backend` 适配器转发。适配器逻辑必须沿用如下模式：
```javascript
const isElectron = typeof window.api !== 'undefined';
const backend = {
  someAction: async (args) => {
    if (isElectron) return await window.api.someAction(args);
    // 普通网页浏览器环境下发起标准 HTTP 交互
    const res = await fetch('/api/some-action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args)
    });
    return await res.json();
  }
};
```

### 2. 外部链接跳转处理
为了防止用户误点击链接导致 Electron 窗口内部发生非预期重定向（从而卡死界面），链接点击捕获必须兼容处理：
- 桌面客户端环境下：调用主进程的 `shell.openExternal(url)`，用系统默认浏览器打开；
- 浏览器网页环境下：调用 `window.open(url, '_blank')`。

### 3. Markdown 解析与安全
- `marked` 库被作为 Markdown 到 HTML 的转化工具。
- 在 `preload.js` 中需将 marked 转化为安全的 `parseMarkdown` 接口；
- 在普通浏览器中，通过 `index.html` 引入的 JS CDN 库暴露出的 `window.marked` 变量作为降级方案，以保持无缝支持。

### 4. 路径处理的兼容性
- 由于本地路径可能运行在 Windows 或 macOS 下，当提取和拼接项目仓库路径时，务必将反斜杠替换为斜杠以避免跨平台路径报错（例如：`const cleanPath = p.replace(/\\/g, '/')`）。
- 配置文件 `config.json` 的读写必须区分开发与生产打包环境：
  - 生产环境：必须使用 `app.getPath('userData')` 来确保存储目录在用户 AppData 目录下，规避 Windows 权限写失败的异常。
  - 开发环境：保持写在项目根目录下，便于调试。

---

## 📝 注释与提交规范

- 所有的核心导出函数必须编写 `JSDoc` 注释，详细标明参数和返回值的结构。
- 编写的代码应当具备防御性，对 API 请求、Git 路径读取等极易产生网络或权限报错的地方，必须进行完整的 `try-catch` 捕获，并向前端返回友好的 JSON 错误结构，禁止将进程级崩溃暴露在前端。
