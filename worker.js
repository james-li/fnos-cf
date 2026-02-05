export default {
    async fetch(request, env) {
      return proxy(request, env);
    }
  };
  
  function fullyDecode(s) {
    let prev;
    do {
      prev = s;
      try {
        s = decodeURIComponent(s);
      } catch {
        throw new Error("bad url encoding");
      }
    } while (s !== prev);
    return s;
  }
  
  /**
   * 规范化 pathname：消掉 "." / ".."
   * 策略：一旦出现越过根目录的 ".." 直接拒绝（更安全）
   */
  function normalizePathOrReject(pathname) {
    const decoded = fullyDecode(pathname);
  
    // 可选但建议：快速拒绝一些危险字符
    // - NUL: 可能触发下游解析差异
    // - "\" : Windows 风格穿越
    // - "{ } $": 避免模板/占位符类注入
    if (/[\0\\{}$]/.test(decoded)) throw new Error("illegal chars");
  
    const stack = [];
    for (const part of decoded.split("/")) {
      if (!part || part === ".") continue;
      if (part === "..") {
        if (stack.length === 0) throw new Error("path traversal");
        stack.pop();
        continue;
      }
      stack.push(part);
    }
    return "/" + stack.join("/");
  }
  
  /**
   * 取“原始 URL”的第一个 token（按你的规则：第一个 segment）
   * token 为空（根路径）则不校验
   */
  function getFirstTokenFromOriginal(pathname) {
    const decoded = fullyDecode(pathname);
    const parts = decoded.split("/").filter(Boolean);
    return parts.length ? parts[0] : null;
  }
  
  /**
   * 你的规则的安全化实现：
   * resolvedPath 必须仍然位于 "/<token>" 之下，否则 400
   */
  function assertResolvedStillUnderFirstToken(resolvedPath, token) {
    if (!token) return; // 根目录不校验
  
    const prefix = "/" + token;
    if (resolvedPath !== prefix && !resolvedPath.startsWith(prefix + "/")) {
      throw new Error("path escapes first token");
    }
  }
  
  async function proxy(request, env) {
    const url = new URL(request.url);
  
    // === 新增：path 校验 ===
    let safePath;
    try {
      const token = getFirstTokenFromOriginal(url.pathname);
      safePath = normalizePathOrReject(url.pathname);
      assertResolvedStillUnderFirstToken(safePath, token);
    } catch (e) {
      return new Response("Bad Request", { status: 400 });
    }
  
    const APP = "fnos"; // 从 KV 获取 host1，例如 1.2.3.4:8080
    const host1 = await env.APP_STORAGE.get(APP);
    if (!host1) {
      return new Response("Backend fnos not configured", { status: 500 });
    }
  
    // 定义媒体文件后缀（仍然用 safePath 判定）
    const mediaExtensions = [".ts", ".mp4", ".mkv", ".m3u8"];
    const pathnameLower = safePath.toLowerCase();
    const isMedia = mediaExtensions.some(ext => pathnameLower.endsWith(ext));
  
    // === 关键：后续只使用 safePath，不再使用 url.pathname ===
    const targetUrl = `http://${host1}${safePath}${url.search}`;
  
    if (isMedia) {
      // 302 跳转
      console.log("Redirect:", { path: safePath, target: targetUrl });
      return Response.redirect(targetUrl, 302);
    } else {
      // 转发到 host1
      console.log("Fetch:", { path: safePath, target: targetUrl });
      const newRequest = new Request(targetUrl, request);
      return fetch(newRequest);
    }
  }
  
