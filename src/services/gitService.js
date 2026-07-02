const path = require('path');
const fs = require('fs');
const simpleGit = require('simple-git');

// 获取 Git 提交记录核心
async function getGitCommits({ repos, startDate, endDate }) {
  // 1. 环境依赖检测：检查本地系统是否安装了 Git
  try {
    const git = simpleGit();
    await git.version();
  } catch (err) {
    throw new Error('未检测到本地安装的 Git 命令行工具，或 Git 未配置到系统环境变量 PATH 中。请先安装 Git。');
  }

  const allCommits = [];
  const repoErrors = [];
  
  for (const repo of repos) {
    if (!repo) continue;
    const repoPath = repo.path;
    const repoName = repo.name || path.basename(repoPath);
    if (!repoPath) {
      continue;
    }

    // 2. 异常检查：物理路径是否存在
    if (!fs.existsSync(repoPath)) {
      repoErrors.push({
        name: repoName,
        path: repoPath,
        error: '仓库目录物理路径不存在，请检查配置。'
      });
      continue;
    }
    
    try {
      const git = simpleGit(repoPath);
      
      // 3. 异常检查：是否为有效的 Git 仓库
      const isRepo = await git.checkIsRepo();
      if (!isRepo) {
        repoErrors.push({
          name: repoName,
          path: repoPath,
          error: '指定的目录不是一个有效的 Git 仓库（未包含 .git 目录）。'
        });
        continue;
      }

      // 获取当前仓库配置的 Git 用户名与邮箱
      let localUserName = '';
      let localUserEmail = '';
      try {
        const nameConf = await git.getConfig('user.name');
        const emailConf = await git.getConfig('user.email');
        localUserName = (nameConf && nameConf.value) ? nameConf.value.trim() : '';
        localUserEmail = (emailConf && emailConf.value) ? emailConf.value.trim() : '';
      } catch (e) {
        try {
          localUserName = (await git.raw(['config', 'user.name'])).trim();
          localUserEmail = (await git.raw(['config', 'user.email'])).trim();
        } catch (e2) {
          console.warn(`获取仓库 ${repoPath} 的用户信息失败:`, e2.message);
        }
      }

      const logOptions = {
        '--since': `${startDate} 00:00:00`,
        '--until': `${endDate} 23:59:59`,
        '--no-merges': null
      };

      const logs = await git.log(logOptions);
      
      logs.all.forEach(commit => {
        // 全字匹配判断是否为当前仓库对应的本人提交
        const isMine = 
          (localUserName && commit.author_name === localUserName) ||
          (localUserEmail && commit.author_email === localUserEmail);

        allCommits.push({
          hash: commit.hash,
          date: commit.date,
          message: commit.message,
          author_name: commit.author_name,
          author_email: commit.author_email,
          repoName: repoName,
          repoPath: repoPath,
          isMine: !!isMine
        });
      });
    } catch (err) {
      console.error(`读取仓库 ${repoPath} 的提交记录失败:`, err);
      repoErrors.push({
        name: repoName,
        path: repoPath,
        error: err.message || '读取 Git 提交记录时发生未知错误。'
      });
    }
  }

  // 按时间降序排序
  allCommits.sort((a, b) => new Date(b.date) - new Date(a.date));
  return {
    commits: allCommits,
    errors: repoErrors
  };
}

// 获取选中提交的 Diff 并发版本
async function getGitDiffs(selectedCommits) {
  const repoGroups = {};
  selectedCommits.forEach(c => {
    if (!repoGroups[c.repoPath]) {
      repoGroups[c.repoPath] = [];
    }
    repoGroups[c.repoPath].push(c.hash);
  });

  let totalDiff = '';
  const excludePatterns = [
    ':(exclude)*package-lock.json',
    ':(exclude)*pnpm-lock.yaml',
    ':(exclude)*yarn.lock',
    ':(exclude)*.png',
    ':(exclude)*.jpg',
    ':(exclude)*.jpeg',
    ':(exclude)*.gif',
    ':(exclude)*.svg',
    ':(exclude)*.ico',
    ':(exclude)*.woff',
    ':(exclude)*.woff2',
    ':(exclude)*.eot',
    ':(exclude)*.ttf',
    ':(exclude)*.mp4',
    ':(exclude)*.mp3',
    ':(exclude)*.pdf',
    ':(exclude)*.zip',
    ':(exclude)*.gz'
  ];

  // 对所有仓库并行处理，每个仓库在内部对其 commits 并行拉取，提升 IO 效率
  const repoPromises = Object.entries(repoGroups).map(async ([repoPath, hashes]) => {
    try {
      const git = simpleGit(repoPath);
      const repoName = selectedCommits.find(c => c.repoPath === repoPath)?.repoName || path.basename(repoPath);
      
      let repoDiffResult = '';
      repoDiffResult += `\n=========================================\n`;
      repoDiffResult += `项目仓库: ${repoName}\n`;
      repoDiffResult += `=========================================\n`;

      // 并行拉取该仓库下的所有 commits 变更
      const diffPromises = hashes.map(async (hash) => {
        const diff = await git.show([
          hash,
          '--stat',
          '-p',
          '--',
          ...excludePatterns
        ]);
        return `\n--- 提交哈希: ${hash.substring(0, 7)} ---\n${diff}\n`;
      });

      const diffs = await Promise.all(diffPromises);
      repoDiffResult += diffs.join('');
      return { success: true, diffText: repoDiffResult };
    } catch (err) {
      console.error(`获取仓库 ${repoPath} 的 diff 失败:`, err);
      return { 
        success: false, 
        diffText: `\n[获取仓库 ${path.basename(repoPath)} 的 Diff 失败: ${err.message}]\n` 
      };
    }
  });

  const repoResults = await Promise.all(repoPromises);
  repoResults.forEach(res => {
    totalDiff += res.diffText;
  });

  const maxChars = 40000;
  if (totalDiff.length > maxChars) {
    totalDiff = totalDiff.substring(0, maxChars) + '\n\n... [警告: 代码 Diff 数据过大，已被截断] ...';
  }

  return totalDiff;
}

module.exports = {
  getGitCommits,
  getGitDiffs
};
