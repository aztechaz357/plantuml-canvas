import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../store/context.ts';
import { notesOf } from './notes.ts';
import { type Drawn, drawWithPlantUml } from './plantuml.ts';
import './preview.css';

// @trace SPEC-CHECK-001
export function PreviewButton() {
  const openPreview = useEditor((s) => s.openPreview);
  return (
    <button
      type="button"
      className="preview-button"
      aria-label="PlantUML で確認"
      title="本物の PlantUML で描いた図を見る"
      onClick={openPreview}
    >
      ✓<span> PlantUML で確認</span>
    </button>
  );
}

// @trace SPEC-CHECK-001 SPEC-CHECK-002 SPEC-CHECK-004
function PreviewDialog({ source }: { source: string }) {
  const closePreview = useEditor((s) => s.closePreview);
  const dialog = useRef<HTMLDialogElement>(null);
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => dialog.current?.showModal(), []);
  useEffect(() => {
    let isOld = false;
    drawWithPlantUml(source).then(
      (next) => {
        if (isOld) return;
        setDrawn(next);
        setError(null);
      },
      (reason: unknown) => {
        if (!isOld) setError(reason instanceof Error ? reason.message : String(reason));
      },
    );
    return () => {
      isOld = true;
    };
  }, [source]);

  return (
    <dialog ref={dialog} className="preview" aria-labelledby="preview-title" onClose={closePreview}>
      <header className="bar">
        <h2 id="preview-title">PlantUML での見え方</h2>
        <button type="button" onClick={() => dialog.current?.close()}>
          閉じる
        </button>
      </header>
      {notesOf(source).map((note) => (
        <p key={note}>{note}</p>
      ))}
      {error !== null && <p role="alert">PlantUML で描けませんでした: {error}</p>}
      {drawn ? (
        <>
          {/* 本文に何が書かれていても、この画面に影響しないように、画像として出す */}
          <div className="preview-picture">
            <img
              src={`data:image/svg+xml,${encodeURIComponent(drawn.svg)}`}
              alt="PlantUML で描いた図"
            />
          </div>
          <p>
            PlantUML {drawn.version}{' '}
            で描いています。貼り付け先の版や設定によって、少し違って見えます。
          </p>
        </>
      ) : (
        error === null && <p role="status">描いています…</p>
      )}
    </dialog>
  );
}

/** 確認の画面。開いていなければ、何も出さない。 */
export function Preview() {
  const source = useEditor((s) => s.previewed);
  return source === null ? null : <PreviewDialog source={source} />;
}
