import { textLines } from './text.ts';

const START =
  /^\s*autonumber(?:\s+(?<start>\d+(?:[.,;:]\d+)*))?(?:\s+(?<step>\d+))?(?:\s+"(?<format>[^"]*)")?\s*$/;
const RESUME = /^\s*autonumber\s+resume(?:\s+(?<step>\d+))?(?:\s+"(?<format>[^"]*)")?\s*$/;
const STOP = /^\s*autonumber\s+stop\s*$/;
const INCREASE = /^\s*autonumber\s+inc\s+(?<level>[A-Za-z])\s*$/;

/** メッセージの番号を数える。 */
export class AutoNumber {
  #parts = [1];
  #separator = '.';
  #step = 1;
  #format = '';
  #isOn = false;

  /** `autonumber` の行なら読んで、`true` を返す。 */
  read(line: string): boolean {
    if (STOP.test(line)) {
      this.#isOn = false;
      return true;
    }
    const level = INCREASE.exec(line)?.groups?.level;
    if (level) {
      const at = level.toUpperCase().charCodeAt(0) - 65;
      this.#parts = this.#parts.map((n, i) => (i < at ? n : i === at ? n + 1 : 1));
      return true;
    }
    const started = START.exec(line)?.groups;
    const read = started ?? RESUME.exec(line)?.groups;
    if (!read) return false;
    if (started) {
      const start = started.start ?? '1';
      this.#parts = start.split(/\D/).map(Number);
      this.#separator = /\D/.exec(start)?.[0] ?? '.';
      this.#format = '';
    }
    this.#step = Number(read.step ?? (started ? 1 : this.#step));
    if (read.format !== undefined) this.#format = textLines(read.format).join(' ');
    this.#isOn = true;
    return true;
  }

  next(): string | null {
    if (!this.#isOn) return null;
    const parts = this.#parts;
    this.#parts = parts.map((n, i) => (i === parts.length - 1 ? n + this.#step : n));
    const written = parts.join(this.#separator);
    if (parts.length > 1 || !/[0#]/.test(this.#format)) return written;
    // `[000]` のように、0 の数だけ桁をそろえる
    return this.#format.replace(/0+|#+/, (digits) =>
      digits.startsWith('0') ? written.padStart(digits.length, '0') : written,
    );
  }
}
