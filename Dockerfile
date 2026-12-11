# =========================================
# Stage 1: Build Frontend (Vue 3 + Vite)
# =========================================
FROM node:22-alpine AS web_image

# 国内加速源（按需取消注释）
# RUN npm config set registry https://registry.npmmirror.com

RUN npm install -g pnpm

WORKDIR /build

COPY ./package.json ./pnpm-lock.yaml ./pnpm-workspace.yaml /build/

RUN pnpm install --frozen-lockfile || pnpm install

COPY . /build

RUN pnpm run add-version && pnpm run type-check && pnpm run build-only

# =========================================
# Stage 2: Build Backend (Go 1.22 + SQLite CGO)
# =========================================
# 说明：Alpine 3.19 (musl 1.2.4+) 移除了 LFS64 默认宏定义，
# 通过 CGO_CFLAGS="-D_LARGEFILE64_SOURCE" 可完美兼容 mattn/go-sqlite3 v1.14.18 编译。
FROM golang:1.22-alpine3.19 AS server_image

WORKDIR /build

# 中国国内源（按需取消注释）
# RUN sed -i "s@dl-cdn.alpinelinux.org@mirrors.aliyun.com@g" /etc/apk/repositories \
#     && go env -w GOPROXY=https://goproxy.cn,direct

RUN apk add --no-cache bash curl gcc git musl-dev

ENV GO111MODULE=on \
    CGO_ENABLED=1 \
    CGO_CFLAGS="-D_LARGEFILE64_SOURCE"

COPY ./service/go.mod ./service/go.sum ./

RUN go mod download

COPY ./service .

# 仓库已自带最新 assets/bindata.go；仅当缺失时才在线安装 go-bindata 重新生成，降低断网失败率
RUN if [ ! -f assets/bindata.go ]; then \
        export PATH=$PATH:/go/bin \
        && go install -a -v github.com/go-bindata/go-bindata/...@latest \
        && go install -a -v github.com/elazarl/go-bindata-assetfs/...@latest \
        && go-bindata-assetfs -o=assets/bindata.go -pkg=assets assets/...; \
    fi \
    && go build -o sun-panel --ldflags="-s -w -X sun-panel/global.RUNCODE=release -X sun-panel/global.ISDOCKER=true" main.go

# =========================================
# Stage 3: Runtime Image (Alpine 3.19)
# =========================================
FROM alpine:3.19

WORKDIR /app

COPY --from=web_image /build/dist /app/web

COPY --from=server_image /build/sun-panel /app/sun-panel

# 中国国内源（按需取消注释）
# RUN sed -i "s@dl-cdn.alpinelinux.org@mirrors.aliyun.com@g" /etc/apk/repositories

EXPOSE 3002

RUN apk add --no-cache bash ca-certificates su-exec tzdata \
    && chmod +x ./sun-panel \
    && ./sun-panel -config-reset

CMD ["./sun-panel"]

