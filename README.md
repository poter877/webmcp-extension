# Web MCP Extend

基于 Plasmo 的 Chrome MV3 Side Panel 扩展，用于在当前页面发现 WebMCP tools、执行工具，并通过 OpenAI + Vercel AI SDK 完成工具调用式问答。  
A Chrome MV3 Side Panel extension built with Plasmo. It discovers WebMCP tools on the active page, executes tools, and runs tool-calling prompts with OpenAI + Vercel AI SDK.

## 项目简介 / Project Overview

- 中文：这是一个面向 WebMCP 调试与实验的扩展。Side panel 会展示页面工具列表，并可触发 AI 多步工具调用。
- English: This extension targets WebMCP debugging and experimentation. The side panel renders page tools and can run multi-step AI tool calls.

## 功能特性 / Features

- Side panel 展示工具列表（`name`、`description`、`inputSchema`）
- 扩展图标徽标显示当前页面工具数量
- 支持消息动作：`LIST_TOOLS`、`EXECUTE_TOOL`
- 支持跨文档脚本工具结果回读：`getCrossDocumentScriptToolResult` 兜底
- 内置 Prompt 流程：`generateText` + dynamic tools + 自动工具执行日志

## 架构与数据流 / Architecture & Message Flow

### 关键模块 / Core Modules

| 文件 / File | 作用 / Responsibility |
| --- | --- |
| `background.ts` | 打开 side panel、注入 content script、更新 badge |
| `content.ts` | 访问 `navigator.modelContextTesting`，列出工具并执行工具 |
| `sidepanel.tsx` | UI 渲染、Prompt 交互、调用 OpenAI、展示日志 |
| `sidepanel.css` | Side panel 样式 |

### 消息流 / Message Flow

1. `sidepanel -> content`: 发送 `LIST_TOOLS` 获取工具列表。  
2. `content -> runtime`: 上报 `{ tools, url }`，供 side panel 与 background 使用。  
3. `background`: 监听工具数量并更新扩展徽标。  
4. `sidepanel -> content`: 发送 `EXECUTE_TOOL` 执行具体工具。  
5. `content -> sidepanel`: 返回 `{ result }` 或 `{ error }`。  

## 环境要求 / Prerequisites

- Node.js（建议 18+）
- pnpm
- Chrome（Manifest V3）
- 启用 Chrome 的 WebMCP for testing flag（否则 `navigator.modelContextTesting` 不可用）
- OpenAI API Key（在 side panel 中设置）

## 安装与运行 / Setup & Run

```bash
pnpm install
pnpm dev
```

开发模式加载目录：`build/chrome-mv3-dev`  
Load `build/chrome-mv3-dev` in Chrome extensions page for development.

生产构建：

```bash
pnpm build
```

生产模式加载目录：`build/chrome-mv3-prod`  
Load `build/chrome-mv3-prod` for production-like testing.

打开方式：点击扩展图标，side panel 会打开。  
Open by clicking the extension action button.

## 使用步骤 / Usage

1. 打开目标网页。  
2. 点击扩展图标打开 side panel。  
3. 确认工具列表已加载。  
4. 点击 `Set OpenAI API key` 配置密钥。  
5. 输入 prompt，点击 `Send`。  
6. 在 `promptResults` 查看工具调用与 AI 输出。  

## 配置说明 / Configuration

### Local Storage Keys

| Key | 用途 / Purpose | 默认值 / Default |
| --- | --- | --- |
| `openai_api_key` | OpenAI API Key（主键） | 无 |
| `OPENAI_API_KEY` | 兼容兜底键 | 无 |
| `model` | OpenAI 模型名 | `gpt-4.1-mini` |

### Manifest 权限 / Manifest Permissions

当前 `package.json` manifest 配置：

- `permissions`: `sidePanel`, `scripting`, `tabs`
- `host_permissions`: `https://*/*`

## 接口与类型契约 / Message Contracts

### 动作定义 / Actions

| Action | From | To | 说明 / Description |
| --- | --- | --- | --- |
| `LIST_TOOLS` | sidepanel/background | content | 请求当前页面工具列表 |
| `EXECUTE_TOOL` | sidepanel | content | 请求执行指定工具 |

### `EXECUTE_TOOL` 请求结构 / Request Shape

```ts
{
  action: "EXECUTE_TOOL"
  name: string
  inputArgs: string | unknown
}
```

### `EXECUTE_TOOL` 响应结构 / Response Shape

```ts
{ result: unknown } | { error: string }
```

### 工具列表上报结构 / Tool Push Shape

```ts
{
  tools: unknown[]
  url: string
}
```

## 脚本命令 / Scripts

| 命令 / Command | 说明 / Description |
| --- | --- |
| `pnpm dev` | 启动 Plasmo 开发构建 |
| `pnpm build` | 生成生产构建 |
| `pnpm package` | 打包扩展发布产物 |

## 常见问题与排障 / Troubleshooting

- 工具列表为空：确认在网页上下文下测试，且页面确实注册了 WebMCP tools。  
- `navigator.modelContextTesting` 为 `undefined`：确认已开启 WebMCP for testing flag。  
- 看不到 side panel 日志：打开 side panel 自身的 DevTools。  
- 看不到 background 日志：在 `chrome://extensions` 中进入该扩展的 service worker inspect。  
- 某些 HTTP 页面流程异常：当前 `host_permissions` 仅配置 `https://*/*`，若你依赖 `scripting` 在 HTTP 页面主动注入，需补充权限。  

## 安全与限制 / Security & Limitations

- API Key 目前存储在扩展 `localStorage`，仅建议用于本地开发和调试。  
- 该项目以测试与实验为主，不是生产级安全方案。  
- 目前主要围绕 Chrome + WebMCP testing 场景。  

## 验收建议 / Acceptance Checklist

- 新同学可以在约 10 分钟内完成安装、加载扩展并打开 side panel。  
- 可成功设置 API Key 并执行一次 prompt。  
- 可根据文档排查至少三类问题：工具为空、日志位置、flag 未开启。  
- README 命令与当前 `package.json` scripts 保持一致。  
- README 中消息契约与当前代码实现一致。  
