/** 이 컴퓨터의 클립보드로 텍스트 복사 — 브라우저 안의 동작이며 외부로 보내지 않는다 */
export function copyText(text: string): Promise<void> {
  if (!navigator.clipboard) return Promise.reject(new Error('clipboard unavailable'));
  return navigator.clipboard.writeText(text);
}
