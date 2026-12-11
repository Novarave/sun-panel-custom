package serviceCheck

import (
	"crypto/tls"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// CheckRequest 拨测请求参数
type CheckRequest struct {
	CheckType          string // http | tcp
	Target             string // https://example.com 或 example.com:443
	Port               int    // TCP 模式可选单独传入端口
	Method             string // GET | HEAD
	ExpectedStatus     string // 如 "2xx,3xx" 或 "200,301"
	TimeoutSec         int
	CheckSSL           bool
	InsecureSkipVerify bool
}

// CheckResult 单次拨测结果
type CheckResult struct {
	Status       string    `json:"status"` // up | degraded | down
	LatencyMs    int64     `json:"latencyMs"`
	StatusCode   int       `json:"statusCode"`
	SSLDaysLeft  int       `json:"sslDaysLeft"`
	SSLExpiresAt string    `json:"sslExpiresAt"`
	SSLIssuer    string    `json:"sslIssuer"`
	Message      string    `json:"message"`
	CheckedAt    time.Time `json:"checkedAt"`
}

// Execute 执行一次 HTTP/HTTPS 或 TCP（含可选 443/TLS 证书检测）健康检查
func Execute(req CheckRequest) CheckResult {
	timeoutSec := req.TimeoutSec
	if timeoutSec <= 0 {
		timeoutSec = 5
	}
	if timeoutSec > 30 {
		timeoutSec = 30
	}
	timeout := time.Duration(timeoutSec) * time.Second

	checkType := strings.ToLower(strings.TrimSpace(req.CheckType))
	if checkType == "" {
		if strings.HasPrefix(strings.ToLower(strings.TrimSpace(req.Target)), "http://") ||
			strings.HasPrefix(strings.ToLower(strings.TrimSpace(req.Target)), "https://") {
			checkType = "http"
		} else {
			checkType = "tcp"
		}
	}

	if checkType == "tcp" {
		return checkTCP(req, timeout)
	}
	return checkHTTP(req, timeout)
}

func checkHTTP(req CheckRequest, timeout time.Duration) CheckResult {
	now := time.Now()
	target := strings.TrimSpace(req.Target)
	if target == "" {
		return CheckResult{Status: "down", SSLDaysLeft: -1, Message: "目标地址为空", CheckedAt: now}
	}
	if !strings.HasPrefix(strings.ToLower(target), "http://") && !strings.HasPrefix(strings.ToLower(target), "https://") {
		target = "https://" + target
	}

	method := strings.ToUpper(strings.TrimSpace(req.Method))
	if method != http.MethodHead && method != http.MethodGet {
		method = http.MethodGet
	}

	tr := &http.Transport{
		TLSClientConfig: &tls.Config{
			InsecureSkipVerify: req.InsecureSkipVerify,
		},
		DialContext: (&net.Dialer{
			Timeout: timeout,
		}).DialContext,
		TLSHandshakeTimeout:   timeout,
		ResponseHeaderTimeout: timeout,
		DisableKeepAlives:     true,
	}
	client := &http.Client{
		Timeout:   timeout,
		Transport: tr,
		CheckRedirect: func(r *http.Request, via []*http.Request) error {
			if len(via) >= 5 {
				return http.ErrUseLastResponse
			}
			return nil
		},
	}

	httpReq, err := http.NewRequest(method, target, nil)
	if err != nil {
		return CheckResult{Status: "down", SSLDaysLeft: -1, Message: "URL 无效: " + err.Error(), CheckedAt: now}
	}
	httpReq.Header.Set("User-Agent", "Sun-Panel-HealthMonitor/2.0")

	start := time.Now()
	resp, err := client.Do(httpReq)
	latency := time.Since(start).Milliseconds()

	if err != nil {
		return CheckResult{
			Status:      "down",
			LatencyMs:   latency,
			SSLDaysLeft: -1,
			Message:     simplifyNetError(err),
			CheckedAt:   time.Now(),
		}
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))

	res := CheckResult{
		LatencyMs:   latency,
		StatusCode:  resp.StatusCode,
		SSLDaysLeft: -1,
		CheckedAt:   time.Now(),
	}

	// 读取 HTTPS 证书信息
	if req.CheckSSL && resp.TLS != nil && len(resp.TLS.PeerCertificates) > 0 {
		cert := resp.TLS.PeerCertificates[0]
		days := int(time.Until(cert.NotAfter).Hours() / 24)
		res.SSLDaysLeft = days
		res.SSLExpiresAt = cert.NotAfter.Format("2006-01-02")
		res.SSLIssuer = cert.Issuer.CommonName
		if res.SSLIssuer == "" && len(cert.Issuer.Organization) > 0 {
			res.SSLIssuer = cert.Issuer.Organization[0]
		}
	}

	expected := strings.TrimSpace(req.ExpectedStatus)
	if expected == "" {
		expected = "2xx,3xx"
	}

	if matchStatusCode(resp.StatusCode, expected) {
		if latency > 1800 || (res.SSLDaysLeft >= 0 && res.SSLDaysLeft <= 14) {
			res.Status = "degraded"
			if res.SSLDaysLeft >= 0 && res.SSLDaysLeft <= 14 {
				res.Message = fmt.Sprintf("HTTP %d · SSL 证书剩余 %d 天", resp.StatusCode, res.SSLDaysLeft)
			} else {
				res.Message = fmt.Sprintf("HTTP %d · 响应较慢 (%dms)", resp.StatusCode, latency)
			}
		} else {
			res.Status = "up"
			res.Message = fmt.Sprintf("HTTP %d OK", resp.StatusCode)
		}
	} else {
		res.Status = "down"
		res.Message = fmt.Sprintf("状态码异常: HTTP %d (期望 %s)", resp.StatusCode, expected)
	}

	return res
}

func checkTCP(req CheckRequest, timeout time.Duration) CheckResult {
	now := time.Now()
	host, port, err := parseHostPort(req.Target, req.Port)
	if err != nil {
		return CheckResult{Status: "down", SSLDaysLeft: -1, Message: err.Error(), CheckedAt: now}
	}
	addr := net.JoinHostPort(host, strconv.Itoa(port))

	start := time.Now()
	conn, err := net.DialTimeout("tcp", addr, timeout)
	latency := time.Since(start).Milliseconds()

	if err != nil {
		return CheckResult{
			Status:      "down",
			LatencyMs:   latency,
			SSLDaysLeft: -1,
			Message:     fmt.Sprintf("TCP %s 连接失败: %s", addr, simplifyNetError(err)),
			CheckedAt:   time.Now(),
		}
	}
	_ = conn.Close()

	res := CheckResult{
		Status:      "up",
		LatencyMs:   latency,
		SSLDaysLeft: -1,
		Message:     fmt.Sprintf("TCP %s 端口连通", addr),
		CheckedAt:   time.Now(),
	}

	// 如果是 443 端口或显式开启 CheckSSL，则顺便做一次 TLS 证书探测
	if req.CheckSSL && (port == 443 || port == 8443 || port == 465 || port == 993) {
		tlsConn, tlsErr := tls.DialWithDialer(&net.Dialer{Timeout: timeout}, "tcp", addr, &tls.Config{
			ServerName:         host,
			InsecureSkipVerify: req.InsecureSkipVerify,
		})
		if tlsErr == nil {
			state := tlsConn.ConnectionState()
			if len(state.PeerCertificates) > 0 {
				cert := state.PeerCertificates[0]
				days := int(time.Until(cert.NotAfter).Hours() / 24)
				res.SSLDaysLeft = days
				res.SSLExpiresAt = cert.NotAfter.Format("2006-01-02")
				res.SSLIssuer = cert.Issuer.CommonName
				if res.SSLIssuer == "" && len(cert.Issuer.Organization) > 0 {
					res.SSLIssuer = cert.Issuer.Organization[0]
				}
				if days <= 14 {
					res.Status = "degraded"
					res.Message = fmt.Sprintf("TCP:%d 连通 · SSL 剩余 %d 天", port, days)
				} else {
					res.Message = fmt.Sprintf("TCP:%d + TLS 正常 · 证书剩 %d 天", port, days)
				}
			}
			_ = tlsConn.Close()
		} else {
			res.Status = "degraded"
			res.Message = fmt.Sprintf("TCP:%d 连通但 TLS 握手失败: %s", port, simplifyNetError(tlsErr))
		}
	} else if latency > 1500 {
		res.Status = "degraded"
		res.Message = fmt.Sprintf("TCP %s 延迟较高 (%dms)", addr, latency)
	}

	return res
}

func parseHostPort(rawTarget string, explicitPort int) (string, int, error) {
	t := strings.TrimSpace(rawTarget)
	if t == "" {
		return "", 0, fmt.Errorf("目标主机不能为空")
	}

	// 支持用户直接贴了 https://example.com 或 https://example.com:8443
	if strings.Contains(t, "://") {
		u, err := url.Parse(t)
		if err != nil {
			return "", 0, fmt.Errorf("目标地址解析失败: %v", err)
		}
		host := u.Hostname()
		port := explicitPort
		if p := u.Port(); p != "" {
			if pi, err := strconv.Atoi(p); err == nil {
				port = pi
			}
		}
		if port == 0 {
			if strings.EqualFold(u.Scheme, "https") {
				port = 443
			} else {
				port = 80
			}
		}
		return host, port, nil
	}

	// host:port 格式
	if h, pStr, err := net.SplitHostPort(t); err == nil {
		p, err := strconv.Atoi(pStr)
		if err != nil || p <= 0 || p > 65535 {
			return "", 0, fmt.Errorf("无效端口号: %s", pStr)
		}
		return h, p, nil
	}

	// 纯 host + 单独 port
	if explicitPort > 0 && explicitPort <= 65535 {
		return t, explicitPort, nil
	}
	return t, 443, nil
}

func matchStatusCode(code int, expected string) bool {
	tokens := strings.Split(expected, ",")
	for _, tok := range tokens {
		tok = strings.TrimSpace(strings.ToLower(tok))
		if tok == "" {
			continue
		}
		if strings.HasSuffix(tok, "xx") && len(tok) == 3 {
			prefix, err := strconv.Atoi(tok[:1])
			if err == nil && code/100 == prefix {
				return true
			}
		} else if v, err := strconv.Atoi(tok); err == nil && v == code {
			return true
		}
	}
	return code >= 200 && code < 400
}

func simplifyNetError(err error) string {
	s := err.Error()
	if strings.Contains(s, "timeout") || strings.Contains(s, "deadline exceeded") {
		return "连接超时"
	}
	if strings.Contains(s, "connection refused") {
		return "端口拒绝连接"
	}
	if strings.Contains(s, "no such host") {
		return "域名解析失败"
	}
	if len(s) > 120 {
		return s[:120] + "..."
	}
	return s
}
