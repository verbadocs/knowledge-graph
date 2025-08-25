export const scannerExtensions = [".js", ".jsx", ".json", ".ts", ".tsx", ".py"];

export function shouldUseFallbackChunking(extWithDot: string) {
  return !scannerExtensions.includes(extWithDot.toLowerCase());
}
