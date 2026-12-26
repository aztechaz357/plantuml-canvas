import { type KeyboardEvent, useEffect, useRef } from 'react';

type Props = {
  readonly label: string;
  readonly initial: string;
  readonly placeholder?: string;
  /** 断られたら `false`。そのときは欄を残し、直せるようにする */
  readonly onCommit: (text: string) => boolean;
  readonly onClose: () => void;
};

/** Enter か、ほかの場所を押すと確定。Escape で取りやめ。 */
export function LabelField({ label, initial, placeholder, onCommit, onClose }: Props) {
  const field = useRef<HTMLInputElement>(null);
  // 確定や取りやめで欄が消えるときの blur を、もう一度の確定にしない
  const isFinished = useRef(false);

  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);

  const finish = (text: string | null, keepsRefused: boolean) => {
    if (isFinished.current) return;
    isFinished.current = true;
    const isAccepted = text === null || text === initial || onCommit(text);
    if (isAccepted || !keepsRefused) onClose();
    else isFinished.current = false;
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    // 229 は、日本語入力が処理中のキー
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter') finish(event.currentTarget.value, true);
    else if (event.key === 'Escape') finish(null, true);
  };
  return (
    <input
      ref={field}
      className="label-field nodrag nopan nowheel"
      aria-label={label}
      defaultValue={initial}
      placeholder={placeholder}
      onKeyDown={onKeyDown}
      onBlur={(event) => finish(event.currentTarget.value, false)}
      onDoubleClick={(event) => event.stopPropagation()}
    />
  );
}
