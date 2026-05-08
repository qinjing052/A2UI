// 文件作用：
// 统一提供前端 ID 生成能力。
// 在非安全上下文（例如通过局域网 IP 的 http）下，crypto.randomUUID 可能不可用，
// 此处提供降级实现，避免页面初始化报错。

let localCounter = 0;

export function createId() {
  if (
    typeof globalThis !== "undefined" &&
    globalThis.crypto &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }

  localCounter += 1;
  const randomPart = Math.random().toString(36).slice(2, 10);
  return `id_${Date.now()}_${localCounter}_${randomPart}`;
}
