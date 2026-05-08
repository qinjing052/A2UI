// 文件作用：
// 按 URL 路径选择渲染入口（自定义版 or SDK 版）。

import { renderCustomApp } from "./main";
import { renderSdkApp } from "./sdkMain";

const path = window.location.pathname.replace(/\/+$/, "") || "/";

if (path === "/enterprise/canteen-sdk") {
  renderSdkApp();
} else {
  renderCustomApp();
}
