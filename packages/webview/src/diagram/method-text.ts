// @trace SPEC-EDIT-003
/** メソッドとして足す文。かっこがなければ、名前の後ろに補う。ないと PlantUML は属性とみなす */
export function methodText(written: string): string {
  const text = written.trim();
  if (text === '' || text.includes('(') || /\{method\}/.test(text)) return text;
  // 型と、後ろに書いた {static} などの前が、名前の終わり
  const tail = /(?:\s*\{[^{}]*\})*\s*(?::.*)?$/.exec(text);
  const end = tail?.index ?? text.length;
  return `${text.slice(0, end)}()${text.slice(end)}`;
}
