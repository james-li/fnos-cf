export default {
    async fetch(request, env) {
        return proxy(request, env);
    }
};

async function proxy(request, env) {
    const url = new URL(request.url);
    const APP = "fnos"
    // 从 KV 获取 host1，例如 1.2.3.4:8080
    const host1 = await env.APP_STORAGE.get(APP);
    if (!host1) {
        return new Response("Backend fnos not configured", {status: 500});
    }

    // 定义图片和视频文件后缀
    //const mediaExtensions = [".jpg", ".jpeg", ".png", ".ts", ".mp4", ".mkv"];
    const mediaExtensions = [".ts", ".mp4", ".mkv", ".m3u8"];
    const pathname = url.pathname.toLowerCase();

    // 判断是否为媒体文件请求
    let isMedia = mediaExtensions.some(ext => pathname.endsWith(ext)); 
    // || pathname.includes("/v1/media/");

    // 如果 Accept 头包含 image/*，也视为媒体请求
    // const acceptHeader = request.headers.get("Accept") || "";
    // if (acceptHeader.startsWith("image/")) {
    //     isMedia = true;
    // }
    const targetUrl = `http://${host1}${url.pathname}${url.search}`;

    if (isMedia) {
        // 302 跳转
        console.log("Redirect:", {path: url.pathname, target: targetUrl});
        return Response.redirect(targetUrl, 302);
    } else {
        // 转发到 host1
        console.log("Fetch:", {path: url.pathname, target: targetUrl});
        const newRequest = new Request(targetUrl, request);
        return fetch(newRequest);
    }
}


