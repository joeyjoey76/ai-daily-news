#!/usr/bin/env bash
# OCI 实例上的每日更新脚本：拉取最新代码 + 本地重跑采集（二选一即可，默认拉取 GitHub Actions 已更新的数据）
set -euo pipefail
APP_DIR="${APP_DIR:-/opt/ai-daily-news}"
cd "$APP_DIR"
git pull --ff-only
# 如需在实例本地采集（不依赖 GitHub Actions），取消下一行注释：
# python3 scripts/collect.py
echo "[$(date '+%F %T')] updated"
