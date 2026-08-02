# ModelProbe 便携 Docker 部署

这套部署方式适合把 ModelProbe 放在一台电脑、迷你主机或 VPS 上，再通过樱花 FRP 提供公网访问。

## 安全架构

```text
公网用户
   │ HTTPS
   ▼
樱花 FRP
   │ 只转发到本机回环地址
   ▼
127.0.0.1:4173
   │
   ▼
ModelProbe Docker 容器
```

容器默认具备以下限制：

- 宿主机只绑定 `127.0.0.1:4173`，不直接绑定公网网卡；
- 容器以非 root 用户 `node` 运行；
- 根文件系统只读；
- `/tmp` 是临时、不可执行目录；
- 删除全部 Linux capabilities；
- 禁止提权；
- 限制 CPU、内存和进程数量；
- 不挂载宿主机目录、Docker Socket 或 CC Switch 数据库；
- 关闭服务器端 CC Switch、本地网段目标和 HTTP 上游目标。

这些设置可以降低容器被突破后的影响范围，但不能替代操作系统更新、防火墙、账号安全和隧道服务本身的安全措施。

## 启动

要求：Docker Desktop 或 Docker Engine，包含 Compose v2。

```bash
docker compose up -d --build
```

在本机验证：

```bash
curl http://127.0.0.1:4173/
docker compose ps
docker compose logs -f model-probe
```

停止和更新：

```bash
docker compose down
docker compose up -d --build
```

如需修改宿主机本地端口，可以在启动前设置 `MODEL_PROBE_PORT`：

```bash
MODEL_PROBE_PORT=5173 docker compose up -d --build
```

Windows PowerShell：

```powershell
$env:MODEL_PROBE_PORT = "5173"
docker compose up -d --build
```

## 樱花 FRP 配置原则

在樱花控制台创建 HTTP/HTTPS 隧道，目标填写：

```text
目标地址：127.0.0.1
目标端口：4173
```

优先使用樱花提供的 HTTPS 隧道或绑定 HTTPS 自定义域名。不要把 API Key 通过明文 HTTP 页面传输，也不要把隧道 Token 写入 Git、Dockerfile、Compose 文件或公开截图。

樱花客户端建议直接运行在宿主机上，只访问 `127.0.0.1:4173`。不要让隧道客户端运行在拥有管理员权限的账户下，也不要把 ModelProbe 容器设置为 `privileged`。

## 上线前检查

- `NODE_ENV=production`；
- `ENABLE_LOCAL_CC_SWITCH=0`；
- `ALLOW_PRIVATE_ENDPOINTS=0`；
- `ALLOW_HTTP_ENDPOINTS=0`；
- 宿主机防火墙没有开放 4173；
- Docker 没有挂载 `/`、用户目录或 `/var/run/docker.sock`；
- 樱花 Token 只保存在本地配置；
- 电脑和 Docker Desktop 保持更新；
- ModelProbe 不与其他重要后端共用同一个高权限容器或数据目录；
- 通过 `https://` 访问公开地址。

## 限制

这套部署只能保护 ModelProbe 容器和宿主机边界，不能保证“绝对不会被入侵”。如果宿主机本身已经运行其他高权限服务，或者 Docker、操作系统、樱花客户端存在漏洞，仍然可能产生风险。正式商业服务建议使用独立 VPS/虚拟机、Cloudflare/WAF 和只开放 443 的反向代理。
