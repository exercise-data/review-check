/** 접두사가 붙은 안정 ID. 로컬 생성(crypto.randomUUID)이라 네트워크가 필요 없다. */
export function newId(prefix: 'case' | 'rev' | 'cmt' | 'fnd' | 'evd' | 'his'): string {
  return `${prefix}_${crypto.randomUUID()}`;
}
