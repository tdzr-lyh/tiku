# tiku 题库练习

[打开 tiku 网页版](https://tdzr-lyh.github.io/tiku/)

tiku 是一款浏览器题库练习工具，支持导入 TXT、DOCX 和有文字层的 PDF。选好题库集后可随机练习；答对自动继续，答错保留结果，可手动进入下一题。

这里发布的是纯前端版。不需要创建在线账号，题目文件、题库、错题与练习进度都只保存在当前浏览器，不会上传到 GitHub。换设备前可在「进度与备份」中导出 JSON，到新设备恢复。恢复会替换当前浏览器内的 tiku 数据。

- [示例题库](frontend/tests/fixtures/pages-demo.txt)：可以下载并导入，试用单选、多选和判断题。
- [部署工作流](.github/workflows/pages.yml)：在 `main` 更新后，GitHub Actions 运行测试并发布静态网站。

本机开发：使用 Node.js 22.13 或更新的受支持版本，在 `frontend/` 执行 `npm ci`、`npm run build:pages` 和 `npm run preview:pages`。

不要将私人题库、备份、数据库或任何凭据提交到此公开仓库。
