# 我的课表

## 打开

解压后保留文件夹结构，用 Chrome 或 Edge 双击打开 `index.html`，无需安装依赖。首次使用时，确认学期第一周的周一、总周数和每天的节次时间，点击“保存并添加课程”。已有备份可直接点“导入备份”。

首页按北京时间显示明天和今天的课程。点击一堂课可修改本次安排。手机上可以在下方的日期栏点选日期，或在日课表内左右滑动。

## 部署到 GitHub Pages

1. 在 GitHub 新建一个仓库，将网站文件上传至 `main` 分支根目录。确认 `index.html`、`styles.css` 和 `js/` 位于同一层。无需上传个人课表备份。
2. 在仓库的 **Settings → Pages** 中，将 **Source** 设为 **Deploy from a branch**。选择 **main** 和 **/(root)**，点击 **Save**。
3. 发布完成后，从 Pages 页面打开站点链接。手机浏览器可以将该链接添加到主屏幕。

具体设置参见 [GitHub Pages 发布来源说明](https://docs.github.com/zh/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)。

## 备份与恢复

进入“设置”，选择“导出备份”保存 JSON 文件。恢复时选择“导入备份”，选中 JSON 文件，核对学期和课程数量后确认。导入会覆盖当前课表，建议先备份现有数据。

课表仅保存在当前浏览器中，不会自动同步。电脑和手机、本地文件和线上网址各自保存数据。换设备、移动网站文件、清理浏览器数据或更换网址前，请先导出备份。不要将含有个人课表的 JSON 文件上传到公开仓库。
