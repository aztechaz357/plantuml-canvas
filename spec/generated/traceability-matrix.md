<!-- spec/usdm/*.yaml と、コードの印から `just trace` で生成する。直接編集しない。 -->

# トレーサビリティマトリクス — Canvext for PlantUML

要求から仕様、実装、テストまでのつながりを示す。抜けや食い違いがあると CI が失敗する。

- つながりの原本: `spec/usdm/*.yaml` と、コードの `// @trace`（実装）・`// @verifies`（検証）の印
- 関連文書: [要求仕様書](requirements-spec.md)、[テスト仕様書](test-spec.md)

## 1. 網羅の状況

| 対象 | 件数 | つながりあり |
|---|---|---|
| 実装済みの仕様 → テスト | 143 | 143 |
| 実装済みの仕様 → 実装（制約を除く） | 134 | 134 |
| テスト → 仕様 | 197 | 197 |
| 計画中の仕様 | 0 | — |

## 2. 要求 → 仕様 → 実装 → テスト

### VIEW — 図の表示

| 要求 | 仕様 | 実装 | テスト | 状態 |
|---|---|---|---|---|
| [REQ-VIEW-01](requirements-spec.md#view) | <a id="spec-view-001"></a>**[SPEC-VIEW-001](specification.md#spec-view-001)** クラスとインターフェースの、名前・種類・ステレオタイプ・メンバーを、区切りのある箱で表示する | [parse](../../packages/core/src/parser/parse.ts)<br>[ClassNode](../../packages/webview/src/diagram/ClassNode.tsx) | [ST-VIEW-01](test-spec.md#st-view-01)<br>[UT-NODE](test-spec.md#ut-node) | ✅ |
| [REQ-VIEW-01](requirements-spec.md#view) | <a id="spec-view-002"></a>**[SPEC-VIEW-002](specification.md#spec-view-002)** 関係線を、種類ごとの先の形・実線と点線・多重度・ラベルと一緒に表示する | [readArrow](../../packages/core/src/parser/arrow.ts)<br>[parse](../../packages/core/src/parser/parse.ts)<br>[RelationEdge](../../packages/webview/src/diagram/RelationEdge.tsx) | [ST-VIEW-01](test-spec.md#st-view-01)<br>[UT-RELATION](test-spec.md#ut-relation) | ✅ |
| [REQ-VIEW-01](requirements-spec.md#view) | <a id="spec-view-003"></a>**[SPEC-VIEW-003](specification.md#spec-view-003)** package を、中のクラスを囲む、左上のタブに名前を書いた枠で表示する | [packageBoxes](../../packages/core/src/layout/layout.ts)<br>[parse](../../packages/core/src/parser/parse.ts)<br>[PackageNode](../../packages/webview/src/diagram/PackageNode.tsx) | [ST-VIEW-01](test-spec.md#st-view-01)<br>[ST-VIEW-11](test-spec.md#st-view-11)<br>[UT-LAYOUT](test-spec.md#ut-layout)<br>[UT-PACKAGE](test-spec.md#ut-package) | ✅ |
| [REQ-VIEW-01](requirements-spec.md#view) | <a id="spec-view-004"></a>**[SPEC-VIEW-004](specification.md#spec-view-004)** entity・annotation などと、2 階層目以降の package、namespace の中は表示だけにし、図から変えようとすると理由を出す | [lockOf](../../packages/core/src/parser/parse.ts) | [ST-VIEW-05](test-spec.md#st-view-05)<br>[UT-NODE](test-spec.md#ut-node)<br>[UT-PACKAGE](test-spec.md#ut-package) | ✅ |
| [REQ-VIEW-01](requirements-spec.md#view) | <a id="spec-view-005"></a>**[SPEC-VIEW-005](specification.md#spec-view-005)** 文字は箱からはみ出さず、多重度・ラベル・操作の欄は互いに重ならず、画面からもはみ出さない | [keepInside](../../packages/webview/src/diagram/SelectionBar.tsx)<br>[barShift](../../packages/webview/src/diagram/bar-place.ts)<br>[tipOf](../../packages/webview/src/diagram/edge-path.ts)<br>[nodeSize](../../packages/webview/src/diagram/node-size.ts) | [ST-MOVE-04](test-spec.md#st-move-04)<br>[ST-VIEW-02](test-spec.md#st-view-02)<br>[ST-VIEW-07](test-spec.md#st-view-07)<br>[ST-VIEW-08](test-spec.md#st-view-08)<br>[ST-VIEW-09](test-spec.md#st-view-09)<br>[ST-VIEW-11](test-spec.md#st-view-11)<br>[ST-VIEW-12](test-spec.md#st-view-12)<br>[UT-BARPLACE](test-spec.md#ut-barplace)<br>[UT-DETOUR](test-spec.md#ut-detour)<br>[UT-NODESIZE](test-spec.md#ut-nodesize) | ✅ |
| [REQ-VIEW-01](requirements-spec.md#view) | <a id="spec-view-006"></a>**[SPEC-VIEW-006](specification.md#spec-view-006)** skinparam・!include・コメント・メモ・題名などの中身を、クラスや線と取り違えない | [knownRawBlock](../../packages/core/src/parser/raw-blocks.ts) | [UT-RAW](test-spec.md#ut-raw) | ✅ |
| [REQ-VIEW-01](requirements-spec.md#view) | <a id="spec-view-018"></a>**[SPEC-VIEW-018](specification.md#spec-view-018)** UML 2.5.1 の表記に合わせ、抽象クラスの名前を斜体にし、enum を «enumeration» とし、属性と操作の区画を線で分け、静的なメンバーの名前に下線を引く。{static} などの指定は、文字のまま出さない | [ClassNode](../../packages/webview/src/diagram/ClassNode.tsx)<br>[captionOf](../../packages/webview/src/diagram/node-size.ts)<br>[memberView](../../packages/webview/src/diagram/node-size.ts) | [ST-VIEW-12](test-spec.md#st-view-12)<br>[UT-CLASSUML](test-spec.md#ut-classuml) | ✅ |
| [REQ-VIEW-02](requirements-spec.md#view) | <a id="spec-view-007"></a>**[SPEC-VIEW-007](specification.md#spec-view-007)** 正しく読めない間は、直前の図を薄く残して図からの操作を止め、理由を出す。直ると続けられる | [parse](../../packages/core/src/parser/parse.ts)<br>[Editor](../../packages/webview/src/App.tsx)<br>[createEditorStore](../../packages/webview/src/store/editor-store.ts) | [ST-VIEW-03](test-spec.md#st-view-03)<br>[ST-VSCODE-02](test-spec.md#st-vscode-02)<br>[UT-DRAFT](test-spec.md#ut-draft)<br>[UT-STORE](test-spec.md#ut-store) | ✅ |
| [REQ-VIEW-02](requirements-spec.md#view) | <a id="spec-view-008"></a>**[SPEC-VIEW-008](specification.md#spec-view-008)** どんな本文でも、解析が途中で失敗したり、終わらなくなったりしない | — | [UT-ANYTEXT](test-spec.md#ut-anytext)<br>[UT-DRAFT](test-spec.md#ut-draft) | ✅ |
| [REQ-VIEW-03](requirements-spec.md#view) | <a id="spec-view-009"></a>**[SPEC-VIEW-009](specification.md#spec-view-009)** クラス図・シーケンス図・アクティビティ図・状態遷移図・コンポーネント図以外の図は、図にせずに理由を出す | [findDiagram](../../packages/core/src/parser/parse.ts)<br>[Editor](../../packages/webview/src/App.tsx) | [ST-VIEW-04](test-spec.md#st-view-04)<br>[UT-RAW](test-spec.md#ut-raw) | ✅ |
| [REQ-VIEW-03](requirements-spec.md#view) | <a id="spec-view-010"></a>**[SPEC-VIEW-010](specification.md#spec-view-010)** PlantUML がシーケンス図とみなす本文は、線だけのものも見分け、クラス図として見せない | [findSequence](../../packages/core/src/parser/sequence.ts) | [ST-SEQ-01](test-spec.md#st-seq-01)<br>[UT-SEQUENCE](test-spec.md#ut-sequence) | ✅ |
| [REQ-VIEW-05](requirements-spec.md#view) | <a id="spec-view-013"></a>**[SPEC-VIEW-013](specification.md#spec-view-013)** 名前だけを書いた宣言と extends・implements は、いつもそれを書いた package のクラスを指す。線と、宣言の外に書いたメンバーは、その行までに書いた同じ package のクラス、なければほかに 1 つだけあるクラスを指し、どちらもなければその package にクラスを作る。`P.Foo` は、先に書いた package P のクラスを指す | [](../../packages/core/src/parser/parse.ts)<br>[](../../packages/core/src/parser/parse.ts) | [ST-VIEW-10](test-spec.md#st-view-10)<br>[UT-SAMENAME](test-spec.md#ut-samename) | ✅ |
| [REQ-VIEW-05](requirements-spec.md#view) | <a id="spec-view-014"></a>**[SPEC-VIEW-014](specification.md#spec-view-014)** 同じ名前のクラスがいくつもあれば、位置だけを別々に動かして保存できる。名前や線などは、理由を出して、図からは変えさせない | [lockOf](../../packages/core/src/parser/parse.ts) | [ST-VIEW-10](test-spec.md#st-view-10)<br>[UT-SAMENAME](test-spec.md#ut-samename)<br>[UT-TWINEDIT](test-spec.md#ut-twinedit) | ✅ |
| [REQ-VIEW-04](requirements-spec.md#view) | <a id="spec-view-011"></a>**[SPEC-VIEW-011](specification.md#spec-view-011)** VS Code のテーマに合わせて、明るい配色と暗い配色を切り替える。テーマを変えると、開いている図もすぐに変わる。ブラウザ版では、OS の設定に合わせる | [App](../../packages/webview/src/App.tsx) | [ST-THEME-01](test-spec.md#st-theme-01)<br>[ST-THEME-02](test-spec.md#st-theme-02)<br>[ST-THEME-03](test-spec.md#st-theme-03)<br>[ST-VSCODE-12](test-spec.md#st-vscode-12) | ✅ |
| [REQ-VIEW-04](requirements-spec.md#view) | <a id="spec-view-012"></a>**[SPEC-VIEW-012](specification.md#spec-view-012)** どちらの配色でも、文字と背景のコントラスト比を 4.5 以上にする。使えないボタンの文字は除く | — | [ST-THEME-01](test-spec.md#st-theme-01)<br>[ST-THEME-02](test-spec.md#st-theme-02)<br>[ST-THEME-06](test-spec.md#st-theme-06) | ✅ |
| [REQ-VIEW-04](requirements-spec.md#view) | <a id="spec-view-015"></a>**[SPEC-VIEW-015](specification.md#spec-view-015)** VS Code の設定 canvextPlantuml.theme で、図の配色を、テーマに合わせる・いつも明るい・いつも暗いから選べる。設定を変えると、開いている図もすぐに変わる | [sendTheme](../../packages/vscode-extension/src/editor-provider.ts)<br>[](../../packages/webview/src/main.tsx) | [ST-THEME-04](test-spec.md#st-theme-04)<br>[ST-VSCODE-15](test-spec.md#st-vscode-15) | ✅ |
| [REQ-VIEW-04](requirements-spec.md#view) | <a id="spec-view-016"></a>**[SPEC-VIEW-016](specification.md#spec-view-016)** 図の上の欄のボタンで、図の明暗を切り替えられる。選んだ配色は設定に残り、VS Code のテーマと同じ明暗になれば、テーマに合わせる設定に戻す。ブラウザ版では、コード欄の明暗も一緒に変え、開いている間だけ覚える | [toggleTheme](../../packages/vscode-extension/src/editor-provider.ts)<br>[toggled](../../packages/vscode-extension/src/theme.ts)<br>[ThemeButton](../../packages/webview/src/diagram/ThemeButton.tsx) | [ST-THEME-05](test-spec.md#st-theme-05)<br>[ST-THEME-06](test-spec.md#st-theme-06)<br>[ST-VSCODE-16](test-spec.md#st-vscode-16)<br>[ST-VSCODE-17](test-spec.md#st-vscode-17)<br>[UT-THEME](test-spec.md#ut-theme) | ✅ |
| [REQ-VIEW-04](requirements-spec.md#view) | <a id="spec-view-017"></a>**[SPEC-VIEW-017](specification.md#spec-view-017)** 選んだ配色を設定に書けなくても、図の明暗はその場で変え、設定が変わるか VS Code を閉じるまで保つ。拡張機能を更新した直後で VS Code が設定の項目を知らないときは、ウィンドウの再読み込みを案内する | [](../../packages/vscode-extension/src/editor-provider.ts)<br>[toggleTheme](../../packages/vscode-extension/src/editor-provider.ts) | [ST-VSCODE-19](test-spec.md#st-vscode-19) | ✅ |

### CHECK — PlantUML での確認

| 要求 | 仕様 | 実装 | テスト | 状態 |
|---|---|---|---|---|
| [REQ-CHECK-01](requirements-spec.md#check) | <a id="spec-check-001"></a>**[SPEC-CHECK-001](specification.md#spec-check-001)** 図の上の「PlantUML で確認」を押すと、今の本文を本物の PlantUML で描いて見せる。図にできない本文や誤りのある本文でも開け、PlantUML の示す誤りが見られる | [PreviewButton](../../packages/webview/src/preview/Preview.tsx)<br>[PreviewDialog](../../packages/webview/src/preview/Preview.tsx)<br>[drawWithPlantUml](../../packages/webview/src/preview/plantuml.ts) | [ST-CHECK-01](test-spec.md#st-check-01)<br>[ST-CHECK-02](test-spec.md#st-check-02)<br>[ST-VSCODE-20](test-spec.md#st-vscode-20) | ✅ |
| [REQ-CHECK-01](requirements-spec.md#check) | <a id="spec-check-002"></a>**[SPEC-CHECK-002](specification.md#spec-check-002)** 確認の画面を開いている間に本文が変わると、描き直す | [PreviewDialog](../../packages/webview/src/preview/Preview.tsx)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-CHECK-03](test-spec.md#st-check-03)<br>[ST-VSCODE-20](test-spec.md#st-vscode-20) | ✅ |
| [REQ-CHECK-01](requirements-spec.md#check) | <a id="spec-check-003"></a>**[SPEC-CHECK-003](specification.md#spec-check-003)** 動かした位置が反映されないときと、ほかのファイルを読む !include があるときは、そのことを知らせる | [notesOf](../../packages/webview/src/preview/notes.ts) | [ST-CHECK-04](test-spec.md#st-check-04)<br>[UT-CHECKNOTE](test-spec.md#ut-checknote) | ✅ |
| [REQ-CHECK-01](requirements-spec.md#check) | <a id="spec-check-004"></a>**[SPEC-CHECK-004](specification.md#spec-check-004)** 確認の画面を開いている間のキー操作は、後ろの図に効かせない。Escape か「閉じる」で閉じる | [](../../packages/webview/src/App.tsx)<br>[PreviewDialog](../../packages/webview/src/preview/Preview.tsx) | [ST-CHECK-05](test-spec.md#st-check-05) | ✅ |
| [REQ-CHECK-01](requirements-spec.md#check) | <a id="spec-check-005"></a>**[SPEC-CHECK-005](specification.md#spec-check-005)** Java もサーバーも使わず、外部と通信しない。描く部品は、はじめて使うときに読み込む | [drawWithPlantUml](../../packages/webview/src/preview/plantuml.ts) | [ST-CHECK-01](test-spec.md#st-check-01)<br>[ST-CHECK-06](test-spec.md#st-check-06)<br>[ST-VSCODE-20](test-spec.md#st-vscode-20) | ✅ |
| [REQ-CHECK-01](requirements-spec.md#check) | <a id="spec-check-006"></a>**[SPEC-CHECK-006](specification.md#spec-check-006)** 提供インタフェースを丸で、要求インタフェースを、書いた側を向いた受け口の弧で描く。Java で動く PlantUML と同じ見え方にする | [drawWithPlantUml](../../packages/webview/src/preview/plantuml.ts) | [ST-CHECK-07](test-spec.md#st-check-07) | ✅ |

### EDIT — 図からの編集

| 要求 | 仕様 | 実装 | テスト | 状態 |
|---|---|---|---|---|
| [REQ-EDIT-01](requirements-spec.md#edit) | <a id="spec-edit-001"></a>**[SPEC-EDIT-001](specification.md#spec-edit-001)** 図の上の欄からクラスとインターフェースを足すと、そのまま名前を付けられる | [planAddNode](../../packages/core/src/serializer/node-edits.ts)<br>[Toolbar](../../packages/webview/src/diagram/Toolbar.tsx)<br>[createEditorStore](../../packages/webview/src/store/editor-store.ts) | [ST-EDIT-01](test-spec.md#st-edit-01)<br>[UT-EDITNODE](test-spec.md#ut-editnode)<br>[UT-STORE](test-spec.md#ut-store) | ✅ |
| [REQ-EDIT-01](requirements-spec.md#edit) | <a id="spec-edit-002"></a>**[SPEC-EDIT-002](specification.md#spec-edit-002)** 名前を変えると、宣言・関係線・座標など、本文に書いたすべての場所が変わる。別名（as）があれば、表示名だけを変える | [planRenameNode](../../packages/core/src/serializer/node-edits.ts)<br>[ClassNode](../../packages/webview/src/diagram/ClassNode.tsx) | [ST-EDIT-01](test-spec.md#st-edit-01)<br>[UT-EDITNODE](test-spec.md#ut-editnode)<br>[UT-STORE](test-spec.md#ut-store) | ✅ |
| [REQ-EDIT-01](requirements-spec.md#edit) | <a id="spec-edit-003"></a>**[SPEC-EDIT-003](specification.md#spec-edit-003)** メンバーを足し、変え、消せる。クラスの中と、A : +x のどちらの書き方でも、書いてある場所で直す。属性とメソッドは別のボタンから足し、メソッドにかっこがなければ補う | [planAddMember](../../packages/core/src/serializer/node-edits.ts)<br>[planEditMember](../../packages/core/src/serializer/node-edits.ts)<br>[planRemoveMember](../../packages/core/src/serializer/node-edits.ts)<br>[MemberRow](../../packages/webview/src/diagram/ClassNode.tsx)<br>[NodeActions](../../packages/webview/src/diagram/SelectionBar.tsx)<br>[methodText](../../packages/webview/src/diagram/method-text.ts) | [ST-EDIT-01](test-spec.md#st-edit-01)<br>[ST-EDIT-14](test-spec.md#st-edit-14)<br>[UT-EDITMEMBER](test-spec.md#ut-editmember)<br>[UT-METHODTEXT](test-spec.md#ut-methodtext) | ✅ |
| [REQ-EDIT-02](requirements-spec.md#edit) | <a id="spec-edit-004"></a>**[SPEC-EDIT-004](specification.md#spec-edit-004)** クラスの縁のつまみから別のクラスへドラッグすると、選んでおいた種類の線でつながる | [planConnect](../../packages/core/src/serializer/edge-edits.ts)<br>[Canvas](../../packages/webview/src/diagram/Diagram.tsx)<br>[Toolbar](../../packages/webview/src/diagram/Toolbar.tsx) | [ST-EDIT-02](test-spec.md#st-edit-02)<br>[UT-EDITRELATION](test-spec.md#ut-editrelation)<br>[UT-STORE](test-spec.md#ut-store) | ✅ |
| [REQ-EDIT-02](requirements-spec.md#edit) | <a id="spec-edit-005"></a>**[SPEC-EDIT-005](specification.md#spec-edit-005)** 線の種類とラベルを変えられる。色・向きの指定・多重度は残る | [planSetRelation](../../packages/core/src/serializer/edge-edits.ts)<br>[planRelabelEdge](../../packages/core/src/serializer/edge-edits.ts)<br>[RelationEdge](../../packages/webview/src/diagram/RelationEdge.tsx)<br>[EdgeActions](../../packages/webview/src/diagram/SelectionBar.tsx) | [ST-EDIT-02](test-spec.md#st-edit-02)<br>[UT-EDITRELATION](test-spec.md#ut-editrelation) | ✅ |
| [REQ-EDIT-03](requirements-spec.md#edit) | <a id="spec-edit-006"></a>**[SPEC-EDIT-006](specification.md#spec-edit-006)** 選んだクラスを新しい package で囲み、今ある package に入れ、外へ出し、名前を変えられる。消すときは、package だけを消して中身を残すか、中身ごと消すかを選べる。Delete キーでは中身ごと消す | [unwrapLines](../../packages/core/src/serializer/container-edits.ts)<br>[refuseIfParted](../../packages/core/src/serializer/package-edits.ts)<br>[planAddPackage](../../packages/core/src/serializer/package-edits.ts)<br>[planPlaceInPackage](../../packages/core/src/serializer/package-edits.ts)<br>[planRenamePackage](../../packages/core/src/serializer/package-edits.ts)<br>[planUnwrapPackage](../../packages/core/src/serializer/package-edits.ts)<br>[planRemovePackage](../../packages/core/src/serializer/plan-edit.ts)<br>[RemoveContainerButtons](../../packages/webview/src/diagram/SelectionBar.tsx)<br>[NodeActions](../../packages/webview/src/diagram/SelectionBar.tsx)<br>[PackageActions](../../packages/webview/src/diagram/SelectionBar.tsx)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-EDIT-03](test-spec.md#st-edit-03)<br>[ST-EDIT-15](test-spec.md#st-edit-15)<br>[UT-EDITPACKAGE](test-spec.md#ut-editpackage)<br>[UT-PARTED](test-spec.md#ut-parted)<br>[UT-STORE](test-spec.md#ut-store) | ✅ |
| [REQ-EDIT-04](requirements-spec.md#edit) | <a id="spec-edit-007"></a>**[SPEC-EDIT-007](specification.md#spec-edit-007)** クラスを消すと、つながる線・A : +x の行・座標も消える。線にだけ現れるもう一方のクラスは、宣言にして残す | [planRemove](../../packages/core/src/serializer/remove-edits.ts) | [ST-EDIT-02](test-spec.md#st-edit-02)<br>[UT-REMOVE](test-spec.md#ut-remove)<br>[UT-STORE](test-spec.md#ut-store) | ✅ |
| [REQ-EDIT-05](requirements-spec.md#edit) | <a id="spec-edit-008"></a>**[SPEC-EDIT-008](specification.md#spec-edit-008)** Tab でクラスを選び、F2 で名前を変え、Delete で消し、Escape で選択を外せる | [Editor](../../packages/webview/src/App.tsx) | [ST-EDIT-05](test-spec.md#st-edit-05) | ✅ |
| [REQ-EDIT-06](requirements-spec.md#edit) | <a id="spec-edit-009"></a>**[SPEC-EDIT-009](specification.md#spec-edit-009)** クラスの名前を変えると、そのクラスを指す note・hide・show・remove・restore の行の名前も変わる。メモの文は変えない | [withTargets](../../packages/core/src/parser/targets.ts)<br>[renameTargets](../../packages/core/src/serializer/node-edits.ts) | [UT-POINTED](test-spec.md#ut-pointed) | ✅ |
| [REQ-EDIT-06](requirements-spec.md#edit) | <a id="spec-edit-013"></a>**[SPEC-EDIT-013](specification.md#spec-edit-013)** クラスを消すと、そのクラスを指す note・hide・show・remove・restore も、何行にもわたるメモを含めて消える。of のないメモは、すぐ前のクラスかメモに付くとみなす | [withTargets](../../packages/core/src/parser/targets.ts)<br>[planRemove](../../packages/core/src/serializer/remove-edits.ts) | [UT-POINTED](test-spec.md#ut-pointed) | ✅ |
| [REQ-EDIT-07](requirements-spec.md#edit) | <a id="spec-edit-010"></a>**[SPEC-EDIT-010](specification.md#spec-edit-010)** つなぐ線と、線の種類の変更で、関連・依存・継承・実装・集約・コンポジションを選べる。集約とコンポジションでは、引き始めたクラスがひし形の側（全体の側）になる | [planConnect](../../packages/core/src/serializer/edge-edits.ts)<br>[planSetRelation](../../packages/core/src/serializer/edge-edits.ts)<br>[EdgeActions](../../packages/webview/src/diagram/SelectionBar.tsx)<br>[Toolbar](../../packages/webview/src/diagram/Toolbar.tsx) | [ST-EDIT-06](test-spec.md#st-edit-06)<br>[UT-EDITRELATION](test-spec.md#ut-editrelation) | ✅ |
| [REQ-EDIT-08](requirements-spec.md#edit) | <a id="spec-edit-011"></a>**[SPEC-EDIT-011](specification.md#spec-edit-011)** enum と abstract class を足し、名前とメンバーを変えられる。クラスを選んで、クラス・インターフェース・抽象クラス・enum の種類を変えると、宣言の種類を表す語だけが変わる | [planAddNode](../../packages/core/src/serializer/node-edits.ts)<br>[planSetNodeKind](../../packages/core/src/serializer/node-edits.ts)<br>[ClassNode](../../packages/webview/src/diagram/ClassNode.tsx)<br>[NodeActions](../../packages/webview/src/diagram/SelectionBar.tsx)<br>[Toolbar](../../packages/webview/src/diagram/Toolbar.tsx) | [ST-EDIT-07](test-spec.md#st-edit-07)<br>[UT-EDITKIND](test-spec.md#ut-editkind) | ✅ |
| [REQ-EDIT-09](requirements-spec.md#edit) | <a id="spec-edit-012"></a>**[SPEC-EDIT-012](specification.md#spec-edit-012)** 宣言に書いた線を消すと、その名前だけが宣言から消え、種類を変えると extends と implements が入れ替わる。ラベルを付けるなど、宣言に書けない変更は、理由を出して断る | [planSetRelation](../../packages/core/src/serializer/edge-edits.ts)<br>[dropParents](../../packages/core/src/serializer/parent-edits.ts)<br>[planSetParent](../../packages/core/src/serializer/parent-edits.ts)<br>[EdgeActions](../../packages/webview/src/diagram/SelectionBar.tsx) | [ST-EDIT-08](test-spec.md#st-edit-08)<br>[UT-PARENTEDIT](test-spec.md#ut-parentedit) | ✅ |

### SEQ — シーケンス図

| 要求 | 仕様 | 実装 | テスト | 状態 |
|---|---|---|---|---|
| [REQ-SEQ-01](requirements-spec.md#seq) | <a id="spec-seq-001"></a>**[SPEC-SEQ-001](specification.md#spec-seq-001)** PlantUML と同じく、すべての行がシーケンス図として読める本文をシーケンス図とみなす。書きかけの行があっても、クラス図に切り替わらない | [readDiagram](../../packages/core/src/read-diagram.ts) | [ST-SEQ-01](test-spec.md#st-seq-01)<br>[ST-VSCODE-10](test-spec.md#st-vscode-10)<br>[UT-SEQKIND](test-spec.md#ut-seqkind) | ✅ |
| [REQ-SEQ-01](requirements-spec.md#seq) | <a id="spec-seq-002"></a>**[SPEC-SEQ-002](specification.md#spec-seq-002)** 参加者の種類と表示名を、宣言か、はじめに現れた順に表示する。order があれば、それに従う | [readSequence](../../packages/core/src/sequence/read.ts)<br>[Head](../../packages/webview/src/sequence/SequenceDiagram.tsx) | [ST-SEQ-01](test-spec.md#st-seq-01)<br>[UT-SEQPART](test-spec.md#ut-seqpart) | ✅ |
| [REQ-SEQ-01](requirements-spec.md#seq) | <a id="spec-seq-003"></a>**[SPEC-SEQ-003](specification.md#spec-seq-003)** メッセージを、実線と破線・先の形・向き・文・autonumber の番号と一緒に表示する。自分への、図の外との、return のメッセージも出す | [layoutSequence](../../packages/core/src/sequence/layout.ts)<br>[readSequence](../../packages/core/src/sequence/read.ts)<br>[](../../packages/webview/src/sequence/SequenceDiagram.tsx) | [ST-SEQ-01](test-spec.md#st-seq-01)<br>[UT-SEQMSG](test-spec.md#ut-seqmsg) | ✅ |
| [REQ-SEQ-01](requirements-spec.md#seq) | <a id="spec-seq-020"></a>**[SPEC-SEQ-020](specification.md#spec-seq-020)** UML 2.5.1 の表記に合わせ、参加者と枠を、角の丸くない箱で表示する | [Head](../../packages/webview/src/sequence/SequenceDiagram.tsx) | [ST-VIEW-13](test-spec.md#st-view-13) | ✅ |
| [REQ-SEQ-01](requirements-spec.md#seq) | <a id="spec-seq-004"></a>**[SPEC-SEQ-004](specification.md#spec-seq-004)** 区切り（==）・時間の経過（...）・すき間（\|\|\|）を表示する | [layoutSequence](../../packages/core/src/sequence/layout.ts)<br>[readSequence](../../packages/core/src/sequence/read.ts)<br>[Band](../../packages/webview/src/sequence/SequenceDiagram.tsx) | [ST-SEQ-01](test-spec.md#st-seq-01)<br>[UT-SEQOTHER](test-spec.md#ut-seqother) | ✅ |
| [REQ-SEQ-01](requirements-spec.md#seq) | <a id="spec-seq-005"></a>**[SPEC-SEQ-005](specification.md#spec-seq-005)** まだ図に出していない行と、読めない行は、種類と行番号を出してそうと分かるようにする | [readSequence](../../packages/core/src/sequence/read.ts)<br>[UndrawnLines](../../packages/webview/src/sequence/SequenceDiagram.tsx) | [ST-SEQ-01](test-spec.md#st-seq-01)<br>[UT-SEQOTHER](test-spec.md#ut-seqother) | ✅ |
| [REQ-SEQ-01](requirements-spec.md#seq) | <a id="spec-seq-006"></a>**[SPEC-SEQ-006](specification.md#spec-seq-006)** 参加者とメッセージは、文が入る間隔をあけて、書いた順に自動で並べる | [layoutSequence](../../packages/core/src/sequence/layout.ts) | [UT-SEQLAYOUT](test-spec.md#ut-seqlayout) | ✅ |
| [REQ-SEQ-02](requirements-spec.md#seq) | <a id="spec-seq-007"></a>**[SPEC-SEQ-007](specification.md#spec-seq-007)** 活性の帯を、重なりも含めて表示する。++・--・autoactivate・return でも変わる。create した参加者は作るメッセージの高さに出し、destroy した所に × を付ける | [](../../packages/core/src/sequence/layout.ts)<br>[readSequence](../../packages/core/src/sequence/read.ts) | [ST-SEQ-02](test-spec.md#st-seq-02)<br>[UT-SEQLAYOUT](test-spec.md#ut-seqlayout)<br>[UT-SEQLIFE](test-spec.md#ut-seqlife) | ✅ |
| [REQ-SEQ-02](requirements-spec.md#seq) | <a id="spec-seq-010"></a>**[SPEC-SEQ-010](specification.md#spec-seq-010)** alt・opt・loop・par・break・critical・group の枠を、条件・else の仕切り・入れ子と一緒に、中のものを囲む大きさで表示する | [](../../packages/core/src/sequence/layout.ts)<br>[readSequence](../../packages/core/src/sequence/read.ts)<br>[FrameLines](../../packages/webview/src/sequence/SequenceDiagram.tsx) | [ST-SEQ-02](test-spec.md#st-seq-02)<br>[UT-SEQFRAME](test-spec.md#ut-seqframe)<br>[UT-SEQLAYOUT](test-spec.md#ut-seqlayout) | ✅ |
| [REQ-SEQ-02](requirements-spec.md#seq) | <a id="spec-seq-011"></a>**[SPEC-SEQ-011](specification.md#spec-seq-011)** メモと ref を、付けた相手の横か上に、ほかのメモやメッセージの文と重ならないように表示する | [](../../packages/core/src/sequence/layout.ts)<br>[readSequence](../../packages/core/src/sequence/read.ts)<br>[NoteItem](../../packages/webview/src/sequence/SequenceDiagram.tsx) | [ST-SEQ-02](test-spec.md#st-seq-02)<br>[UT-SEQLAYOUT](test-spec.md#ut-seqlayout)<br>[UT-SEQNOTE](test-spec.md#ut-seqnote) | ✅ |
| [REQ-SEQ-02](requirements-spec.md#seq) | <a id="spec-seq-012"></a>**[SPEC-SEQ-012](specification.md#spec-seq-012)** box の囲みを、見出しと一緒に、中の参加者の後ろに表示する | [](../../packages/core/src/sequence/layout.ts)<br>[readSequence](../../packages/core/src/sequence/read.ts) | [ST-SEQ-02](test-spec.md#st-seq-02)<br>[UT-SEQBOX](test-spec.md#ut-seqbox)<br>[UT-SEQLAYOUT](test-spec.md#ut-seqlayout) | ✅ |
| [REQ-SEQ-03](requirements-spec.md#seq) | <a id="spec-seq-008"></a>**[SPEC-SEQ-008](specification.md#spec-seq-008)** 参加者を、図から足し、名前と種類を変え、消せる。名前を変えると、本文でその参加者を指すところがすべて変わる。別名（as）があれば、表示名だけを変える | [planSequenceEdit](../../packages/core/src/sequence/edit.ts)<br>[SequenceTools](../../packages/webview/src/sequence/SequenceBar.tsx)<br>[PartField](../../packages/webview/src/sequence/SequenceDiagram.tsx)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-SEQ-03](test-spec.md#st-seq-03)<br>[ST-SEQ-05](test-spec.md#st-seq-05)<br>[ST-VSCODE-11](test-spec.md#st-vscode-11)<br>[UT-EDITPART](test-spec.md#ut-editpart)<br>[UT-SEQANYEDIT](test-spec.md#ut-seqanyedit) | ✅ |
| [REQ-SEQ-03](requirements-spec.md#seq) | <a id="spec-seq-013"></a>**[SPEC-SEQ-013](specification.md#spec-seq-013)** メッセージの文と、矢印の種類（実線・破線・細い矢じり・届かない・両向き）を変えられる。向き・色・活性の印は保つ | [planSequenceEdit](../../packages/core/src/sequence/edit.ts)<br>[MessageActions](../../packages/webview/src/sequence/SequenceBar.tsx)<br>[PartField](../../packages/webview/src/sequence/SequenceDiagram.tsx) | [ST-SEQ-04](test-spec.md#st-seq-04)<br>[ST-VSCODE-11](test-spec.md#st-vscode-11)<br>[UT-EDITMESSAGE](test-spec.md#ut-editmessage)<br>[UT-SEQANYEDIT](test-spec.md#ut-seqanyedit) | ✅ |
| [REQ-SEQ-03](requirements-spec.md#seq) | <a id="spec-seq-014"></a>**[SPEC-SEQ-014](specification.md#spec-seq-014)** 参加者の線から線へドラッグすると、その高さに当たる行へメッセージを足す。同じ線の上なら、自分へのメッセージになる。マウスを使わずに、最後へ足すこともできる | [planSequenceEdit](../../packages/core/src/sequence/edit.ts)<br>[](../../packages/core/src/sequence/layout.ts)<br>[SequenceTools](../../packages/webview/src/sequence/SequenceBar.tsx)<br>[Lifelines](../../packages/webview/src/sequence/lifelines.tsx)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-SEQ-04](test-spec.md#st-seq-04)<br>[ST-SEQ-05](test-spec.md#st-seq-05)<br>[UT-EDITMESSAGE](test-spec.md#ut-editmessage) | ✅ |
| [REQ-SEQ-03](requirements-spec.md#seq) | <a id="spec-seq-015"></a>**[SPEC-SEQ-015](specification.md#spec-seq-015)** 操作のために参加者の並びが変わるか、触っていない参加者が消えるときは、参加者の宣言を足して保つ | [](../../packages/core/src/sequence/edit.ts) | [ST-SEQ-03](test-spec.md#st-seq-03)<br>[UT-EDITMESSAGE](test-spec.md#ut-editmessage)<br>[UT-EDITPART](test-spec.md#ut-editpart) | ✅ |
| [REQ-SEQ-03](requirements-spec.md#seq) | <a id="spec-seq-016"></a>**[SPEC-SEQ-016](specification.md#spec-seq-016)** メッセージを消すと、付いたメモも消す。参加者を消すと、やり取りするメッセージも消す。活性の組やほかの参加者のメモなどに響くときは、行番号を出して断る | [planSequenceEdit](../../packages/core/src/sequence/edit.ts) | [ST-SEQ-04](test-spec.md#st-seq-04)<br>[UT-EDITMESSAGE](test-spec.md#ut-editmessage) | ✅ |
| [REQ-SEQ-04](requirements-spec.md#seq) | <a id="spec-seq-009"></a>**[SPEC-SEQ-009](specification.md#spec-seq-009)** 参加者を左右にドラッグすると、宣言の順が変わる。宣言がなければ、新しい順で宣言を足す | [planMoveParticipant](../../packages/core/src/sequence/edit.ts)<br>[useReorder](../../packages/webview/src/sequence/reorder.tsx)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-SEQ-06](test-spec.md#st-seq-06)<br>[UT-EDITORDER](test-spec.md#ut-editorder) | ✅ |
| [REQ-SEQ-04](requirements-spec.md#seq) | <a id="spec-seq-018"></a>**[SPEC-SEQ-018](specification.md#spec-seq-018)** メッセージを上下にドラッグすると、文の順が変わる。付いたメモ・活性・create の行・すぐ上のコメントと、& で並べたメッセージも一緒に動く。図の始まりのすぐ下のコメントは、図の見出しとみなして動かさない。参加者もメッセージも、ドラッグの代わりに、操作の欄のボタンで動かせる | [planMoveMessage](../../packages/core/src/sequence/edit.ts)<br>[useReorder](../../packages/webview/src/sequence/reorder.tsx)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-SEQ-06](test-spec.md#st-seq-06)<br>[UT-EDITORDER](test-spec.md#ut-editorder) | ✅ |
| [REQ-SEQ-04](requirements-spec.md#seq) | <a id="spec-seq-019"></a>**[SPEC-SEQ-019](specification.md#spec-seq-019)** 枠・box・活性・create・destroy を出入りするかまたいで意味が変わる並べ替えは、行番号を出して断る。order で並べた参加者も、理由を出して断る | [planMoveMessage](../../packages/core/src/sequence/edit.ts)<br>[planMoveParticipant](../../packages/core/src/sequence/edit.ts) | [ST-SEQ-06](test-spec.md#st-seq-06)<br>[UT-EDITORDER](test-spec.md#ut-editorder) | ✅ |

### STATE — 状態遷移図

| 要求 | 仕様 | 実装 | テスト | 状態 |
|---|---|---|---|---|
| [REQ-STATE-01](requirements-spec.md#state) | <a id="spec-state-001"></a>**[SPEC-STATE-001](specification.md#spec-state-001)** PlantUML と同じく、state の宣言か [*]・[H] があり、クラスや参加者など、ほかの図の要素がない本文を状態遷移図とみなす。書きかけの行があっても、ほかの図に切り替わらない | [readDiagram](../../packages/core/src/read-diagram.ts) | [ST-STATE-01](test-spec.md#st-state-01)<br>[UT-STATEKIND](test-spec.md#ut-statekind) | ✅ |
| [REQ-STATE-01](requirements-spec.md#state) | <a id="spec-state-002"></a>**[SPEC-STATE-002](specification.md#spec-state-002)** 状態を、表示名と説明の付いた箱で表示する | [](../../packages/core/src/state/read.ts)<br>[readState](../../packages/core/src/state/read.ts)<br>[StateBox](../../packages/webview/src/state/StateDiagram.tsx) | [ST-STATE-01](test-spec.md#st-state-01)<br>[UT-STATEREAD](test-spec.md#ut-stateread) | ✅ |
| [REQ-STATE-01](requirements-spec.md#state) | <a id="spec-state-003"></a>**[SPEC-STATE-003](specification.md#spec-state-003)** 遷移を、向き・文・実線と破線・端の印と一緒に表示する。[*] は、線の元なら開始、先なら終了とし、囲みと領域ごとに分ける | [](../../packages/core/src/state/read.ts)<br>[readState](../../packages/core/src/state/read.ts)<br>[TransitionEdge](../../packages/webview/src/state/StateDiagram.tsx)<br>[statePath](../../packages/webview/src/state/route.ts) | [ST-STATE-01](test-spec.md#st-state-01)<br>[UT-STATEREAD](test-spec.md#ut-stateread) | ✅ |
| [REQ-STATE-01](requirements-spec.md#state) | <a id="spec-state-004"></a>**[SPEC-STATE-004](specification.md#spec-state-004)** 入れ子の状態を、中の状態を囲む箱で表示し、-- と \|\| で分けた領域を、線で仕切って上下か左右に並べる | [readState](../../packages/core/src/state/read.ts)<br>[StateBox](../../packages/webview/src/state/StateDiagram.tsx) | [ST-STATE-01](test-spec.md#st-state-01)<br>[UT-STATEREAD](test-spec.md#ut-stateread) | ✅ |
| [REQ-STATE-01](requirements-spec.md#state) | <a id="spec-state-005"></a>**[SPEC-STATE-005](specification.md#spec-state-005)** 分岐（choice）・並行の始まりと終わり（fork・join）・履歴（[H]・[H*]）・出入り口を、名前の箱とは違う形で表示する | [readState](../../packages/core/src/state/read.ts)<br>[Mark](../../packages/webview/src/state/StateDiagram.tsx)<br>[StateBox](../../packages/webview/src/state/StateDiagram.tsx) | [ST-STATE-01](test-spec.md#st-state-01)<br>[UT-STATEREAD](test-spec.md#ut-stateread) | ✅ |
| [REQ-STATE-01](requirements-spec.md#state) | <a id="spec-state-006"></a>**[SPEC-STATE-006](specification.md#spec-state-006)** まだ図に出していない行と、読めない行は、種類と行番号を出してそうと分かるようにする | [readState](../../packages/core/src/state/read.ts)<br>[UndrawnLines](../../packages/webview/src/sequence/SequenceDiagram.tsx) | [ST-STATE-01](test-spec.md#st-state-01)<br>[UT-STATEREAD](test-spec.md#ut-stateread) | ✅ |
| [REQ-STATE-01](requirements-spec.md#state) | <a id="spec-state-007"></a>**[SPEC-STATE-007](specification.md#spec-state-007)** 状態は、互いに重ならず、囲む状態からはみ出さないように自動で並べる。遷移の文が入る間隔をあける | [layoutState](../../packages/core/src/state/layout.ts)<br>[statePath](../../packages/webview/src/state/route.ts) | [UT-STATELAYOUT](test-spec.md#ut-statelayout) | ✅ |
| [REQ-STATE-01](requirements-spec.md#state) | <a id="spec-state-015"></a>**[SPEC-STATE-015](specification.md#spec-state-015)** UML 2.5.1 の表記に合わせ、遷移の先を、塗りつぶさない開いた矢印にする | [TransitionEdge](../../packages/webview/src/state/StateDiagram.tsx) | [ST-VIEW-13](test-spec.md#st-view-13) | ✅ |
| [REQ-STATE-02](requirements-spec.md#state) | <a id="spec-state-008"></a>**[SPEC-STATE-008](specification.md#spec-state-008)** 状態を、いちばん外側か、選んだ状態の中に足せる | [planAddState](../../packages/core/src/state/edit.ts)<br>[planStateEdit](../../packages/core/src/state/edit.ts)<br>[StateTools](../../packages/webview/src/state/StateBar.tsx)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-STATE-02](test-spec.md#st-state-02)<br>[UT-STATEADD](test-spec.md#ut-stateadd)<br>[UT-STATEANYEDIT](test-spec.md#ut-stateanyedit) | ✅ |
| [REQ-STATE-02](requirements-spec.md#state) | <a id="spec-state-010"></a>**[SPEC-STATE-010](specification.md#spec-state-010)** 状態の名前を変えると、本文にあるその名前がすべて変わる。表示名（as）があればそれだけを変え、線に書けない名前は表示名として書く | [planRename](../../packages/core/src/state/edit.ts)<br>[planStateEdit](../../packages/core/src/state/edit.ts)<br>[NameField](../../packages/webview/src/state/StateDiagram.tsx)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-STATE-02](test-spec.md#st-state-02)<br>[UT-STATENAME](test-spec.md#ut-statename) | ✅ |
| [REQ-STATE-02](requirements-spec.md#state) | <a id="spec-state-011"></a>**[SPEC-STATE-011](specification.md#spec-state-011)** 状態から状態へドラッグして、遷移を足せる。開始・終了・履歴にもつなげる。別の領域の状態など、PlantUML がエラーにする組では理由を出して断る | [planAddTransition](../../packages/core/src/state/edit.ts)<br>[planStateEdit](../../packages/core/src/state/edit.ts)<br>[StateTools](../../packages/webview/src/state/StateBar.tsx)<br>[StateBox](../../packages/webview/src/state/StateDiagram.tsx)<br>[Canvas](../../packages/webview/src/state/StateDiagram.tsx)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-STATE-03](test-spec.md#st-state-03)<br>[UT-STATELINK](test-spec.md#ut-statelink) | ✅ |
| [REQ-STATE-02](requirements-spec.md#state) | <a id="spec-state-012"></a>**[SPEC-STATE-012](specification.md#spec-state-012)** 遷移の文を変えられる。空にすると、文を消す | [planText](../../packages/core/src/state/edit.ts)<br>[planStateEdit](../../packages/core/src/state/edit.ts)<br>[TransitionEdge](../../packages/webview/src/state/StateDiagram.tsx) | [ST-STATE-03](test-spec.md#st-state-03)<br>[UT-STATETEXT](test-spec.md#ut-statetext) | ✅ |
| [REQ-STATE-02](requirements-spec.md#state) | <a id="spec-state-013"></a>**[SPEC-STATE-013](specification.md#spec-state-013)** 状態は、中の状態・説明・出入りする遷移・付いたメモごと消せ、遷移だけも消せる。消す行にだけ現れる、ほかの状態は残す。囲みの中にほかの状態のことを書いているなど、安全に消せないときは行番号を出して断る。中に状態のある状態の消すボタンは、中身も消えることを示す | [](../../packages/core/src/state/edit.ts)<br>[planRemoval](../../packages/core/src/state/edit.ts)<br>[planStateEdit](../../packages/core/src/state/edit.ts) | [ST-STATE-02](test-spec.md#st-state-02)<br>[ST-STATE-03](test-spec.md#st-state-03)<br>[UT-STATEANYEDIT](test-spec.md#ut-stateanyedit)<br>[UT-STATEREMOVE](test-spec.md#ut-stateremove) | ✅ |
| [REQ-STATE-02](requirements-spec.md#state) | <a id="spec-state-016"></a>**[SPEC-STATE-016](specification.md#spec-state-016)** 囲む状態だけを消し、中の状態と遷移を 1 つ外側へ出せる。動かした状態は見た目の所に残す。囲む状態に遷移やメモが付いているときや、領域に分けているとき、外側の開始や同じ名前の状態と 1 つになってしまうときは、理由を出して断る | [unwrapLines](../../packages/core/src/serializer/container-edits.ts)<br>[planUnwrap](../../packages/core/src/state/edit.ts)<br>[RemoveContainerButtons](../../packages/webview/src/diagram/SelectionBar.tsx)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-EDIT-15](test-spec.md#st-edit-15)<br>[UT-STATEUNWRAP](test-spec.md#ut-stateunwrap) | ✅ |
| [REQ-STATE-03](requirements-spec.md#state) | <a id="spec-state-009"></a>**[SPEC-STATE-009](specification.md#spec-state-009)** 状態に付くメモ、遷移に付くメモ、浮いたメモを、付く相手の近くに表示する。付ける相手を書いていないメモは、PlantUML と同じく、すぐ前に作った状態に付ける | [linkNoteBoxes](../../packages/core/src/state/layout.ts)<br>[](../../packages/core/src/state/read.ts)<br>[NoteBox](../../packages/webview/src/state/NoteBox.tsx) | [ST-STATE-04](test-spec.md#st-state-04)<br>[UT-STATENOTE](test-spec.md#ut-statenote) | ✅ |
| [REQ-STATE-03](requirements-spec.md#state) | <a id="spec-state-014"></a>**[SPEC-STATE-014](specification.md#spec-state-014)** ドラッグした状態の位置を、ファイルの末尾に「' @canvas-pos 名前 x y」のコメントで残し、開き直しても同じ所に出す。囲む状態を動かすと中も一緒に動き、中の状態を動かすと囲みが広がる | [planMove](../../packages/core/src/state/edit.ts)<br>[planStateEdit](../../packages/core/src/state/edit.ts)<br>[layoutState](../../packages/core/src/state/layout.ts)<br>[Canvas](../../packages/webview/src/state/StateDiagram.tsx)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-STATE-05](test-spec.md#st-state-05)<br>[UT-STATEMOVE](test-spec.md#ut-statemove) | ✅ |

### ACT — アクティビティ図

| 要求 | 仕様 | 実装 | テスト | 状態 |
|---|---|---|---|---|
| [REQ-ACT-01](requirements-spec.md#act) | <a id="spec-act-001"></a>**[SPEC-ACT-001](specification.md#spec-act-001)** PlantUML と同じく、start・:処理;・if などがあり、クラスや参加者など、ほかの図の要素がない本文をアクティビティ図とみなす。古い書き方（(*) -->）には、対応していないことと直し方を出す | [readDiagram](../../packages/core/src/read-diagram.ts) | [ST-ACT-01](test-spec.md#st-act-01)<br>[UT-ACTKIND](test-spec.md#ut-actkind) | ✅ |
| [REQ-ACT-01](requirements-spec.md#act) | <a id="spec-act-002"></a>**[SPEC-ACT-002](specification.md#spec-act-002)** 開始・終了・処理・1 文字の丸を表示する。処理の箱は、文の終わりの文字（; や \| など）で形を変える | [](../../packages/core/src/activity/read.ts)<br>[Shape](../../packages/webview/src/activity/ActivityDiagram.tsx) | [ST-ACT-01](test-spec.md#st-act-01)<br>[ST-ACT-02](test-spec.md#st-act-02)<br>[UT-ACTREAD](test-spec.md#ut-actread) | ✅ |
| [REQ-ACT-01](requirements-spec.md#act) | <a id="spec-act-003"></a>**[SPEC-ACT-003](specification.md#spec-act-003)** 処理と処理をつなぐ線を、向き・文・実線と破線と一緒に表示する。stop・kill・detach の先へは引かない | [](../../packages/core/src/activity/read.ts)<br>[Wire](../../packages/webview/src/activity/ActivityDiagram.tsx) | [ST-ACT-02](test-spec.md#st-act-02)<br>[UT-ACTREAD](test-spec.md#ut-actread) | ✅ |
| [REQ-ACT-01](requirements-spec.md#act) | <a id="spec-act-004"></a>**[SPEC-ACT-004](specification.md#spec-act-004)** 分岐（if・elseif・switch）を、条件から分かれて下で合わさる枝として、繰り返し（while・repeat）を、条件へ戻る線として表示する。break は、繰り返しの外へ出る線にする | [](../../packages/core/src/activity/layout.ts)<br>[](../../packages/core/src/activity/layout.ts)<br>[](../../packages/core/src/activity/layout.ts)<br>[](../../packages/core/src/activity/read.ts)<br>[](../../packages/core/src/activity/read.ts)<br>[](../../packages/core/src/activity/read.ts)<br>[Shape](../../packages/webview/src/activity/ActivityDiagram.tsx) | [ST-ACT-01](test-spec.md#st-act-01)<br>[UT-ACTREAD](test-spec.md#ut-actread) | ✅ |
| [REQ-ACT-01](requirements-spec.md#act) | <a id="spec-act-005"></a>**[SPEC-ACT-005](specification.md#spec-act-005)** 並行（fork・split）を、帯の間に横に並べて表示し、partition や group などの囲みを、見出しの付いた枠で表示する | [](../../packages/core/src/activity/layout.ts)<br>[](../../packages/core/src/activity/layout.ts)<br>[](../../packages/core/src/activity/read.ts)<br>[](../../packages/core/src/activity/read.ts)<br>[Group](../../packages/webview/src/activity/ActivityDiagram.tsx) | [ST-ACT-01](test-spec.md#st-act-01)<br>[UT-ACTREAD](test-spec.md#ut-actread) | ✅ |
| [REQ-ACT-01](requirements-spec.md#act) | <a id="spec-act-006"></a>**[SPEC-ACT-006](specification.md#spec-act-006)** レーンを、現れた順に左から並べた列で表示し、処理をそのレーンの列に置く。1 つだけなら、列に分けない | [layoutActivity](../../packages/core/src/activity/layout.ts)<br>[](../../packages/core/src/activity/read.ts) | [ST-ACT-01](test-spec.md#st-act-01)<br>[UT-ACTLANE](test-spec.md#ut-actlane) | ✅ |
| [REQ-ACT-01](requirements-spec.md#act) | <a id="spec-act-007"></a>**[SPEC-ACT-007](specification.md#spec-act-007)** メモを、すぐ前の処理の左か右に表示する | [](../../packages/core/src/activity/layout.ts)<br>[](../../packages/core/src/activity/read.ts)<br>[Shape](../../packages/webview/src/activity/ActivityDiagram.tsx) | [ST-ACT-02](test-spec.md#st-act-02)<br>[UT-ACTREAD](test-spec.md#ut-actread) | ✅ |
| [REQ-ACT-01](requirements-spec.md#act) | <a id="spec-act-008"></a>**[SPEC-ACT-008](specification.md#spec-act-008)** まだ図に出していない行と、読めない行は、種類と行番号を出してそうと分かるようにする | [](../../packages/core/src/activity/read.ts)<br>[UndrawnLines](../../packages/webview/src/sequence/SequenceDiagram.tsx) | [ST-ACT-01](test-spec.md#st-act-01)<br>[UT-ACTUNDRAWN](test-spec.md#ut-actundrawn) | ✅ |
| [REQ-ACT-01](requirements-spec.md#act) | <a id="spec-act-009"></a>**[SPEC-ACT-009](specification.md#spec-act-009)** 処理は、上から下へ、箱と文が重ならないように並べる | [layoutActivity](../../packages/core/src/activity/layout.ts)<br>[ActivityDiagram](../../packages/webview/src/activity/ActivityDiagram.tsx) | [ST-ACT-02](test-spec.md#st-act-02)<br>[UT-ACTLAYOUT](test-spec.md#ut-actlayout) | ✅ |
| [REQ-ACT-01](requirements-spec.md#act) | <a id="spec-act-014"></a>**[SPEC-ACT-014](specification.md#spec-act-014)** UML 2.5.1 の表記に合わせ、条件をひし形に、線の先を開いた矢印にし、分かれる線の文を [はい] のように角括弧で囲む。本文で囲んであれば、重ねない | [guard](../../packages/core/src/activity/layout.ts)<br>[Shape](../../packages/webview/src/activity/ActivityDiagram.tsx)<br>[Wire](../../packages/webview/src/activity/ActivityDiagram.tsx) | [ST-VIEW-13](test-spec.md#st-view-13) | ✅ |
| [REQ-ACT-02](requirements-spec.md#act) | <a id="spec-act-010"></a>**[SPEC-ACT-010](specification.md#spec-act-010)** 処理・分岐・繰り返し・並行・終了を、選んだ処理の次か、選んだ線の上か、流れの最後に足せる。分岐と繰り返しの線の文は、表示する言語に関わらず yes と no にする | [planAdd](../../packages/core/src/activity/edit.ts)<br>[planActivityEdit](../../packages/core/src/activity/edit.ts)<br>[ActivityTools](../../packages/webview/src/activity/ActivityBar.tsx)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-ACT-03](test-spec.md#st-act-03)<br>[UT-ACTADD](test-spec.md#ut-actadd)<br>[UT-ACTANYEDIT](test-spec.md#ut-actanyedit) | ✅ |
| [REQ-ACT-02](requirements-spec.md#act) | <a id="spec-act-011"></a>**[SPEC-ACT-011](specification.md#spec-act-011)** 処理の文、分岐と繰り返しの条件、枝と線の文、囲みの見出しを変えられる。何行にも書いた処理の文は、行のまま残す | [planText](../../packages/core/src/activity/edit.ts)<br>[planActivityEdit](../../packages/core/src/activity/edit.ts)<br>[TextField](../../packages/webview/src/activity/ActivityDiagram.tsx) | [ST-ACT-04](test-spec.md#st-act-04)<br>[UT-ACTANYEDIT](test-spec.md#ut-actanyedit)<br>[UT-ACTTEXT](test-spec.md#ut-acttext) | ✅ |
| [REQ-ACT-02](requirements-spec.md#act) | <a id="spec-act-012"></a>**[SPEC-ACT-012](specification.md#spec-act-012)** 分岐と並行に枝を足し、消せる。if に else がなければ else を、あれば elseif を足す | [planAddBranch](../../packages/core/src/activity/edit.ts)<br>[planRemoveBranch](../../packages/core/src/activity/edit.ts)<br>[planActivityEdit](../../packages/core/src/activity/edit.ts)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-ACT-04](test-spec.md#st-act-04)<br>[UT-ACTANYEDIT](test-spec.md#ut-actanyedit)<br>[UT-ACTBRANCH](test-spec.md#ut-actbranch) | ✅ |
| [REQ-ACT-02](requirements-spec.md#act) | <a id="spec-act-013"></a>**[SPEC-ACT-013](specification.md#spec-act-013)** 処理と、分岐などのまとまりを消せる。中の処理・付いたメモ・上の線の文も消し、残る処理のレーンは変えない。中に処理のある囲みと繰り返しの消すボタンは、中身も消えることを示す | [planRemoveStep](../../packages/core/src/activity/edit.ts)<br>[planActivityEdit](../../packages/core/src/activity/edit.ts) | [ST-ACT-03](test-spec.md#st-act-03)<br>[ST-ACT-04](test-spec.md#st-act-04)<br>[UT-ACTANYEDIT](test-spec.md#ut-actanyedit)<br>[UT-ACTREMOVE](test-spec.md#ut-actremove) | ✅ |
| [REQ-ACT-02](requirements-spec.md#act) | <a id="spec-act-015"></a>**[SPEC-ACT-015](specification.md#spec-act-015)** partition や group などの囲みだけを消し、中の処理と、囲みに出入りする線の文を残せる | [planUnwrap](../../packages/core/src/activity/edit.ts)<br>[unwrapLines](../../packages/core/src/serializer/container-edits.ts)<br>[RemoveContainerButtons](../../packages/webview/src/diagram/SelectionBar.tsx)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-EDIT-15](test-spec.md#st-edit-15)<br>[UT-ACTUNWRAP](test-spec.md#ut-actunwrap) | ✅ |

### COMP — コンポーネント図

| 要求 | 仕様 | 実装 | テスト | 状態 |
|---|---|---|---|---|
| [REQ-COMP-01](requirements-spec.md#comp) | <a id="spec-comp-001"></a>**[SPEC-COMP-001](specification.md#spec-comp-001)** PlantUML と同じく、[部品] や component・node などがあり、クラスや参加者など、ほかの図の要素がない本文をコンポーネント図とみなす。書きかけの行があっても、ほかの図に切り替わらない | [readDiagram](../../packages/core/src/read-diagram.ts) | [ST-COMP-01](test-spec.md#st-comp-01)<br>[UT-COMPKIND](test-spec.md#ut-compkind) | ✅ |
| [REQ-COMP-01](requirements-spec.md#comp) | <a id="spec-comp-002"></a>**[SPEC-COMP-002](specification.md#spec-comp-002)** 部品を、種類ごとの形に、表示名と型（&lt;&lt;…>>）を付けて表示する。線の端にだけ書いた名前は、アクターかユースケースのある図ではアクター、ほかではインターフェースとする | [](../../packages/core/src/component/read.ts)<br>[readComponent](../../packages/core/src/component/read.ts)<br>[ElementBox](../../packages/webview/src/component/ComponentDiagram.tsx)<br>[ComponentDiagram](../../packages/webview/src/component/ComponentDiagram.tsx)<br>[ComponentShapeView](../../packages/webview/src/component/shapes.tsx) | [ST-COMP-01](test-spec.md#st-comp-01)<br>[ST-COMP-02](test-spec.md#st-comp-02)<br>[UT-COMPREAD](test-spec.md#ut-compread) | ✅ |
| [REQ-COMP-01](requirements-spec.md#comp) | <a id="spec-comp-003"></a>**[SPEC-COMP-003](specification.md#spec-comp-003)** package・node・database などの囲みを、中の部品を囲む枠で表示する。入れ子にもでき、ポートは囲みの縁に置く | [readComponent](../../packages/core/src/component/read.ts)<br>[ElementBox](../../packages/webview/src/component/ComponentDiagram.tsx)<br>[ComponentShapeView](../../packages/webview/src/component/shapes.tsx) | [ST-COMP-01](test-spec.md#st-comp-01)<br>[UT-COMPREAD](test-spec.md#ut-compread) | ✅ |
| [REQ-COMP-01](requirements-spec.md#comp) | <a id="spec-comp-004"></a>**[SPEC-COMP-004](specification.md#spec-comp-004)** 線を、文・両端の文・実線と破線と太線・端と途中の印と一緒に表示する | [](../../packages/core/src/component/read.ts)<br>[readComponent](../../packages/core/src/component/read.ts)<br>[LinkLine](../../packages/webview/src/component/ComponentDiagram.tsx)<br>[linkPath](../../packages/webview/src/component/link-path.ts)<br>[Head](../../packages/webview/src/component/shapes.tsx) | [ST-COMP-01](test-spec.md#st-comp-01)<br>[UT-COMPREAD](test-spec.md#ut-compread) | ✅ |
| [REQ-COMP-01](requirements-spec.md#comp) | <a id="spec-comp-005"></a>**[SPEC-COMP-005](specification.md#spec-comp-005)** 部品と囲みを、重ならないように自動で並べる。囲みには、中の部品と見出しが収まる | [](../../packages/core/src/component/layout.ts)<br>[](../../packages/core/src/component/layout.ts)<br>[prepareComponentLayout](../../packages/core/src/component/layout.ts)<br>[steadyOrder](../../packages/core/src/layout/order.ts) | [ST-COMP-02](test-spec.md#st-comp-02)<br>[UT-COMPLAYOUT](test-spec.md#ut-complayout) | ✅ |
| [REQ-COMP-01](requirements-spec.md#comp) | <a id="spec-comp-006"></a>**[SPEC-COMP-006](specification.md#spec-comp-006)** 1 本の線（->）と left・right は横に、2 本以上の線（-->）と up・down は縦に並べる。長い線は、その分だけ離す | [](../../packages/core/src/component/layout.ts)<br>[prepareComponentLayout](../../packages/core/src/component/layout.ts)<br>[linkPath](../../packages/webview/src/component/link-path.ts) | [UT-COMPLAYOUT](test-spec.md#ut-complayout) | ✅ |
| [REQ-COMP-01](requirements-spec.md#comp) | <a id="spec-comp-007"></a>**[SPEC-COMP-007](specification.md#spec-comp-007)** メモを、部品か線の文の横に表示する。浮いたメモは、線でつないだ部品の近くに置く | [](../../packages/core/src/component/layout.ts)<br>[](../../packages/core/src/component/read.ts)<br>[NoteBox](../../packages/webview/src/state/NoteBox.tsx) | [ST-COMP-01](test-spec.md#st-comp-01)<br>[UT-COMPLAYOUT](test-spec.md#ut-complayout)<br>[UT-COMPREAD](test-spec.md#ut-compread) | ✅ |
| [REQ-COMP-01](requirements-spec.md#comp) | <a id="spec-comp-008"></a>**[SPEC-COMP-008](specification.md#spec-comp-008)** まだ図に出していない行と、読めない行は、種類と行番号を出してそうと分かるようにする | [readComponent](../../packages/core/src/component/read.ts)<br>[UndrawnLines](../../packages/webview/src/sequence/SequenceDiagram.tsx) | [ST-COMP-01](test-spec.md#st-comp-01) | ✅ |
| [REQ-COMP-01](requirements-spec.md#comp) | <a id="spec-comp-015"></a>**[SPEC-COMP-015](specification.md#spec-comp-015)** UML 2.5.1 の表記に合わせ、依存と関連の先を開いた矢印にし、中身のある package の名前を左上のタブに書く。タブは名前に合わせて広げる | [tabHeight](../../packages/core/src/component/layout.ts)<br>[ElementBox](../../packages/webview/src/component/ComponentDiagram.tsx)<br>[Head](../../packages/webview/src/component/shapes.tsx) | [ST-VIEW-13](test-spec.md#st-view-13) | ✅ |
| [REQ-COMP-02](requirements-spec.md#comp) | <a id="spec-comp-009"></a>**[SPEC-COMP-009](specification.md#spec-comp-009)** 種類を選んで、部品と囲みを、いちばん外側か、選んだ部品の中に足せる | [planAdd](../../packages/core/src/component/edit.ts)<br>[planComponentEdit](../../packages/core/src/component/edit.ts)<br>[ComponentTools](../../packages/webview/src/component/ComponentBar.tsx)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-COMP-03](test-spec.md#st-comp-03)<br>[UT-COMPADD](test-spec.md#ut-compadd)<br>[UT-COMPANYEDIT](test-spec.md#ut-companyedit) | ✅ |
| [REQ-COMP-02](requirements-spec.md#comp) | <a id="spec-comp-010"></a>**[SPEC-COMP-010](specification.md#spec-comp-010)** 部品と囲みの名前を変えられる。表示名があればそれだけを、なければ本文にある名前をすべて変える | [planRename](../../packages/core/src/component/edit.ts)<br>[planComponentEdit](../../packages/core/src/component/edit.ts)<br>[NameField](../../packages/webview/src/component/ComponentDiagram.tsx)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-COMP-03](test-spec.md#st-comp-03)<br>[UT-COMPANYEDIT](test-spec.md#ut-companyedit)<br>[UT-COMPRENAME](test-spec.md#ut-comprename) | ✅ |
| [REQ-COMP-02](requirements-spec.md#comp) | <a id="spec-comp-011"></a>**[SPEC-COMP-011](specification.md#spec-comp-011)** 部品の縁から別の部品へのドラッグか、選んだ部品の欄から、線をつなげる | [planAddLink](../../packages/core/src/component/edit.ts)<br>[planComponentEdit](../../packages/core/src/component/edit.ts)<br>[Canvas](../../packages/webview/src/component/ComponentDiagram.tsx)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-COMP-04](test-spec.md#st-comp-04)<br>[UT-COMPLINK](test-spec.md#ut-complink) | ✅ |
| [REQ-COMP-02](requirements-spec.md#comp) | <a id="spec-comp-012"></a>**[SPEC-COMP-012](specification.md#spec-comp-012)** 線の文と種類と向きを変えられる。提供インタフェースと要求インタフェースをつなぐ線（-(0-）も選べる。長さと色と、置く向きの指定は残す | [planLinkText](../../packages/core/src/component/edit.ts)<br>[planComponentEdit](../../packages/core/src/component/edit.ts)<br>[LinkActions](../../packages/webview/src/component/ComponentBar.tsx) | [ST-COMP-04](test-spec.md#st-comp-04)<br>[UT-COMPANYEDIT](test-spec.md#ut-companyedit)<br>[UT-COMPARROW](test-spec.md#ut-comparrow) | ✅ |
| [REQ-COMP-02](requirements-spec.md#comp) | <a id="spec-comp-013"></a>**[SPEC-COMP-013](specification.md#spec-comp-013)** 部品と線を消せる。部品を消すと、中の部品と、つながる線と、付いたメモも消し、ほかの部品は種類と囲みを変えずに残す。中に部品のある囲みの消すボタンは、中身も消えることを示す | [](../../packages/core/src/component/edit.ts)<br>[planRemoval](../../packages/core/src/component/edit.ts)<br>[planComponentEdit](../../packages/core/src/component/edit.ts) | [ST-COMP-03](test-spec.md#st-comp-03)<br>[ST-COMP-04](test-spec.md#st-comp-04)<br>[UT-COMPANYEDIT](test-spec.md#ut-companyedit)<br>[UT-COMPREMOVE](test-spec.md#ut-compremove) | ✅ |
| [REQ-COMP-02](requirements-spec.md#comp) | <a id="spec-comp-017"></a>**[SPEC-COMP-017](specification.md#spec-comp-017)** 囲みだけを消し、中の部品と線を 1 つ外側へ出せる。動かした部品は見た目の所に残す。囲みに線やメモが付いているときや、ポートがあるときは、理由を出して断る | [planUnwrap](../../packages/core/src/component/edit.ts)<br>[unwrapLines](../../packages/core/src/serializer/container-edits.ts)<br>[RemoveContainerButtons](../../packages/webview/src/diagram/SelectionBar.tsx)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-EDIT-15](test-spec.md#st-edit-15)<br>[UT-COMPUNWRAP](test-spec.md#ut-compunwrap) | ✅ |
| [REQ-COMP-02](requirements-spec.md#comp) | <a id="spec-comp-014"></a>**[SPEC-COMP-014](specification.md#spec-comp-014)** 部品と囲みをドラッグで動かすと、位置が本文の末尾にコメントで残り、開き直しても同じ所に出る。中の部品は囲みからはみ出さず、自動の配置にも戻せる | [planMove](../../packages/core/src/component/edit.ts)<br>[planComponentEdit](../../packages/core/src/component/edit.ts)<br>[](../../packages/core/src/component/layout.ts)<br>[ComponentTools](../../packages/webview/src/component/ComponentBar.tsx)<br>[Canvas](../../packages/webview/src/component/ComponentDiagram.tsx)<br>[](../../packages/webview/src/store/editor-store.ts) | [ST-COMP-05](test-spec.md#st-comp-05)<br>[UT-COMPMOVED](test-spec.md#ut-compmoved)<br>[UT-COMPPOS](test-spec.md#ut-comppos) | ✅ |
| [REQ-COMP-02](requirements-spec.md#comp) | <a id="spec-comp-016"></a>**[SPEC-COMP-016](specification.md#spec-comp-016)** 線を選んだときの操作の欄は、その線の端と途中の印と、文を隠さない所に置く。置ける所がなければ、画面の中に収めることを優先する | [marksOf](../../packages/webview/src/component/ComponentBar.tsx)<br>[keepInside](../../packages/webview/src/diagram/SelectionBar.tsx)<br>[barShift](../../packages/webview/src/diagram/bar-place.ts) | [ST-COMP-06](test-spec.md#st-comp-06)<br>[UT-BARPLACE](test-spec.md#ut-barplace) | ✅ |

### MOVE — 配置と位置

| 要求 | 仕様 | 実装 | テスト | 状態 |
|---|---|---|---|---|
| [REQ-MOVE-01](requirements-spec.md#move) | <a id="spec-move-001"></a>**[SPEC-MOVE-001](specification.md#spec-move-001)** 位置を決めていないクラスは、同じ段では `node_gap`（50 px）、段の間は `rank_gap`（100 px）離して自動で並べる。left to right direction なら横に並べる | [layoutGraph](../../packages/core/src/layout/layout.ts)<br>[steadyOrder](../../packages/core/src/layout/order.ts) | [ST-VIEW-10](test-spec.md#st-view-10)<br>[UT-LAYOUT](test-spec.md#ut-layout) | ✅ |
| [REQ-MOVE-01](requirements-spec.md#move) | <a id="spec-move-002"></a>**[SPEC-MOVE-002](specification.md#spec-move-002)** ドラッグした位置を、ファイルの末尾に「' @canvas-pos 名前 x y」のコメントで残し、開き直しても同じ所に出す | [layoutGraph](../../packages/core/src/layout/layout.ts)<br>[readPositions](../../packages/core/src/parser/parse.ts)<br>[planMoves](../../packages/core/src/serializer/position-edits.ts)<br>[Canvas](../../packages/webview/src/diagram/Diagram.tsx) | [ST-MOVE-01](test-spec.md#st-move-01)<br>[ST-VSCODE-05](test-spec.md#st-vscode-05)<br>[UT-LAYOUT](test-spec.md#ut-layout)<br>[UT-MOVE](test-spec.md#ut-move)<br>[UT-POSITION](test-spec.md#ut-position)<br>[UT-STORE](test-spec.md#ut-store) | ✅ |
| [REQ-MOVE-01](requirements-spec.md#move) | <a id="spec-move-003"></a>**[SPEC-MOVE-003](specification.md#spec-move-003)** package を動かすと、中のクラスも一緒に動く | [nodesInside](../../packages/webview/src/diagram/flow-items.ts) | [ST-MOVE-02](test-spec.md#st-move-02) | ✅ |
| [REQ-MOVE-01](requirements-spec.md#move) | <a id="spec-move-004"></a>**[SPEC-MOVE-004](specification.md#spec-move-004)** 線は箱の辺どうしを結ぶ。同じ 2 つのクラスを結ぶ線は重ならず、自分に戻る線は箱の外を回る | [directLine](../../packages/webview/src/diagram/edge-path.ts)<br>[edgePath](../../packages/webview/src/diagram/edge-path.ts) | [UT-EDGEPATH](test-spec.md#ut-edgepath) | ✅ |
| [REQ-MOVE-02](requirements-spec.md#move) | <a id="spec-move-005"></a>**[SPEC-MOVE-005](specification.md#spec-move-005)** 自動で並べた図では、線・ラベル・多重度が、ほかのクラスの箱と重ならない。クラスを動かした後と、動かしている間も、間にあるクラスをよける。重ねて置いたクラスは、よけないことがある | [layoutGraph](../../packages/core/src/layout/layout.ts)<br>[](../../packages/webview/src/diagram/detour.ts)<br>[directLine](../../packages/webview/src/diagram/edge-path.ts)<br>[tipOf](../../packages/webview/src/diagram/edge-path.ts) | [ST-MOVE-04](test-spec.md#st-move-04)<br>[UT-DETOUR](test-spec.md#ut-detour) | ✅ |

### SAFE — 本文を守る

| 要求 | 仕様 | 実装 | テスト | 状態 |
|---|---|---|---|---|
| [REQ-SAFE-01](requirements-spec.md#safe) | <a id="spec-safe-001"></a>**[SPEC-SAFE-001](specification.md#spec-safe-001)** 本文の該当箇所だけを書き換える。ほかの行は、コメント・字下げ・改行コードも含めて 1 文字も変わらない | [applyEdits](../../packages/core/src/serializer/text-edit.ts) | [ST-VSCODE-06](test-spec.md#st-vscode-06)<br>[ST-VSCODE-13](test-spec.md#st-vscode-13)<br>[UT-ACTANYEDIT](test-spec.md#ut-actanyedit)<br>[UT-ANYEDIT](test-spec.md#ut-anyedit)<br>[UT-COMPANYEDIT](test-spec.md#ut-companyedit)<br>[UT-EOL](test-spec.md#ut-eol)<br>[UT-SEQANYEDIT](test-spec.md#ut-seqanyedit)<br>[UT-STATEANYEDIT](test-spec.md#ut-stateanyedit)<br>[UT-UNTOUCHED](test-spec.md#ut-untouched) | ✅ |
| [REQ-SAFE-01](requirements-spec.md#safe) | <a id="spec-safe-002"></a>**[SPEC-SAFE-002](specification.md#spec-safe-002)** 書き換えた本文を読み直し、操作したところ以外の図が変わるときは、書き換えずに理由を出す | [planActivityEdit](../../packages/core/src/activity/edit.ts)<br>[planComponentEdit](../../packages/core/src/component/edit.ts)<br>[planSequenceEdit](../../packages/core/src/sequence/edit.ts)<br>[isExpectedEdit](../../packages/core/src/serializer/check.ts)<br>[planEdit](../../packages/core/src/serializer/plan-edit.ts)<br>[planStateEdit](../../packages/core/src/state/edit.ts) | [UT-ACTANYEDIT](test-spec.md#ut-actanyedit)<br>[UT-ANYEDIT](test-spec.md#ut-anyedit)<br>[UT-COMPANYEDIT](test-spec.md#ut-companyedit)<br>[UT-SEQANYEDIT](test-spec.md#ut-seqanyedit)<br>[UT-STATEANYEDIT](test-spec.md#ut-stateanyedit)<br>[UT-STORE](test-spec.md#ut-store) | ✅ |
| [REQ-SAFE-01](requirements-spec.md#safe) | <a id="spec-safe-003"></a>**[SPEC-SAFE-003](specification.md#spec-safe-003)** 図にしない行がクラスを指していて、安全に直せないときは、行番号を出して断る | [planRenameNode](../../packages/core/src/serializer/node-edits.ts)<br>[refuseIfParted](../../packages/core/src/serializer/package-edits.ts)<br>[refuseIfNoted](../../packages/core/src/serializer/remove-edits.ts) | [UT-EDITNODE](test-spec.md#ut-editnode)<br>[UT-PARTED](test-spec.md#ut-parted)<br>[UT-POINTED](test-spec.md#ut-pointed)<br>[UT-REMOVE](test-spec.md#ut-remove)<br>[UT-TWINEDIT](test-spec.md#ut-twinedit) | ✅ |
| [REQ-SAFE-01](requirements-spec.md#safe) | <a id="spec-safe-004"></a>**[SPEC-SAFE-004](specification.md#spec-safe-004)** 空の名前・同じ名前・引用符や、クラスを閉じてしまう文字は、理由を出して断り、入力の欄を残す | [nameProblem](../../packages/core/src/names.ts)<br>[memberText](../../packages/core/src/serializer/node-edits.ts) | [ST-EDIT-04](test-spec.md#st-edit-04)<br>[ST-EDIT-08](test-spec.md#st-edit-08)<br>[UT-EDITMEMBER](test-spec.md#ut-editmember)<br>[UT-EDITNODE](test-spec.md#ut-editnode) | ✅ |
| [REQ-SAFE-01](requirements-spec.md#safe) | <a id="spec-safe-005"></a>**[SPEC-SAFE-005](specification.md#spec-safe-005)** 操作の結果、PlantUML がシーケンス図とみなす本文になるときは断る | [planEdit](../../packages/core/src/serializer/plan-edit.ts) | [UT-SEQUENCE](test-spec.md#ut-sequence) | ✅ |
| [REQ-SAFE-01](requirements-spec.md#safe) | <a id="spec-safe-006"></a>**[SPEC-SAFE-006](specification.md#spec-safe-006)** 操作の後に逆の操作をすると、本文が元に戻る | — | [UT-ROUNDTRIP](test-spec.md#ut-roundtrip) | ✅ |

### SYNC — コードと図の同期

| 要求 | 仕様 | 実装 | テスト | 状態 |
|---|---|---|---|---|
| [REQ-SYNC-01](requirements-spec.md#sync) | <a id="spec-sync-001"></a>**[SPEC-SYNC-001](specification.md#spec-sync-001)** 文書の変更が `redraw_delay`（150 ms）止まると図を作り直し、図での操作は文書に書き込む | [createDocumentSync](../../packages/vscode-extension/src/document-sync.ts)<br>[diagramEditorProvider](../../packages/vscode-extension/src/editor-provider.ts) | [ST-SYNC-05](test-spec.md#st-sync-05)<br>[ST-VIEW-06](test-spec.md#st-view-06)<br>[ST-VSCODE-02](test-spec.md#st-vscode-02)<br>[ST-VSCODE-03](test-spec.md#st-vscode-03)<br>[ST-VSCODE-11](test-spec.md#st-vscode-11)<br>[UT-DOCSYNC](test-spec.md#ut-docsync)<br>[UT-LINK](test-spec.md#ut-link) | ✅ |
| [REQ-SYNC-01](requirements-spec.md#sync) | <a id="spec-sync-002"></a>**[SPEC-SYNC-002](specification.md#spec-sync-002)** 図での操作とコードの変更が行き違ったら、図の操作を断ってコードを優先し、知らせる | [createDocumentSync](../../packages/vscode-extension/src/document-sync.ts)<br>[createLink](../../packages/webview/src/store/link.ts) | [UT-DOCSYNC](test-spec.md#ut-docsync)<br>[UT-LINK](test-spec.md#ut-link)<br>[UT-MOCK](test-spec.md#ut-mock)<br>[UT-STORE](test-spec.md#ut-store) | ✅ |
| [REQ-SYNC-01](requirements-spec.md#sync) | <a id="spec-sync-003"></a>**[SPEC-SYNC-003](specification.md#spec-sync-003)** 自分の書き換えの通知では何もしない。どう行き違っても、同じ本文に落ち着く | [createLink](../../packages/webview/src/store/link.ts) | [UT-DOCSYNC](test-spec.md#ut-docsync)<br>[UT-LINK](test-spec.md#ut-link) | ✅ |
| [REQ-SYNC-01](requirements-spec.md#sync) | <a id="spec-sync-004"></a>**[SPEC-SYNC-004](specification.md#spec-sync-004)** 続けて届いた操作は、前のものが終わってから順に行う。1 つが失敗しても、次を行う | [createDocumentSync](../../packages/vscode-extension/src/document-sync.ts) | [UT-DOCSYNC](test-spec.md#ut-docsync) | ✅ |
| [REQ-SYNC-02](requirements-spec.md#sync) | <a id="spec-sync-005"></a>**[SPEC-SYNC-005](specification.md#spec-sync-005)** 図で選んだものを書いた行を、コードで強調し、見える所まで動かす。コードのカーソルとファイルの中身は変えない | [placesOf](../../packages/core/src/places.ts)<br>[codeHighlighter](../../packages/vscode-extension/src/highlight.ts)<br>[createCodeEditor](../../packages/webview/src/mock/code-editor.ts)<br>[light](../../packages/webview/src/store/editor-store.ts) | [ST-SYNC-01](test-spec.md#st-sync-01)<br>[ST-SYNC-03](test-spec.md#st-sync-03)<br>[ST-SYNC-04](test-spec.md#st-sync-04)<br>[ST-VSCODE-13](test-spec.md#st-vscode-13)<br>[UT-DOCSYNC](test-spec.md#ut-docsync)<br>[UT-FOLLOW](test-spec.md#ut-follow)<br>[UT-PLACES](test-spec.md#ut-places) | ✅ |
| [REQ-SYNC-02](requirements-spec.md#sync) | <a id="spec-sync-006"></a>**[SPEC-SYNC-006](specification.md#spec-sync-006)** コードでカーソルを動かすと、その行にあるものを図で強調し、図の外なら見える所まで動かす。囲みの中なら、いちばん内側のものにする。指しているだけの間は、操作の欄を出さない | [placesOf](../../packages/core/src/places.ts)<br>[itemAt](../../packages/core/src/places.ts)<br>[](../../packages/vscode-extension/src/editor-provider.ts)<br>[PointedView](../../packages/webview/src/diagram/PointedView.tsx)<br>[createCodeEditor](../../packages/webview/src/mock/code-editor.ts)<br>[useChosen](../../packages/webview/src/store/context.ts)<br>[point](../../packages/webview/src/store/editor-store.ts) | [ST-SYNC-01](test-spec.md#st-sync-01)<br>[ST-SYNC-02](test-spec.md#st-sync-02)<br>[ST-SYNC-03](test-spec.md#st-sync-03)<br>[ST-SYNC-05](test-spec.md#st-sync-05)<br>[ST-VSCODE-13](test-spec.md#st-vscode-13)<br>[UT-DOCSYNC](test-spec.md#ut-docsync)<br>[UT-FOLLOW](test-spec.md#ut-follow)<br>[UT-PLACES](test-spec.md#ut-places) | ✅ |
| [REQ-SYNC-02](requirements-spec.md#sync) | <a id="spec-sync-007"></a>**[SPEC-SYNC-007](specification.md#spec-sync-007)** ブラウザ版のコード欄では、キーワード・文字列・コメントを色分けする。自由に書いた文と、キーワードと同じ名前には、キーワードの色を付けない | [plantuml](../../packages/webview/src/mock/plantuml-language.ts) | [ST-THEME-06](test-spec.md#st-theme-06)<br>[UT-COLOR](test-spec.md#ut-color) | ✅ |

### HIST — 元に戻す・保存

| 要求 | 仕様 | 実装 | テスト | 状態 |
|---|---|---|---|---|
| [REQ-HIST-01](requirements-spec.md#hist) | <a id="spec-hist-001"></a>**[SPEC-HIST-001](specification.md#spec-hist-001)** 図の側の Ctrl+Z と Ctrl+Y は、ファイルの履歴を戻し、進める | [syncedDocument](../../packages/vscode-extension/src/editor-provider.ts)<br>[historyKey](../../packages/webview/src/App.tsx) | [ST-ACT-03](test-spec.md#st-act-03)<br>[ST-COMP-05](test-spec.md#st-comp-05)<br>[ST-EDIT-06](test-spec.md#st-edit-06)<br>[ST-EDIT-07](test-spec.md#st-edit-07)<br>[ST-EDIT-08](test-spec.md#st-edit-08)<br>[ST-MOVE-01](test-spec.md#st-move-01)<br>[ST-STATE-02](test-spec.md#st-state-02)<br>[ST-STATE-05](test-spec.md#st-state-05)<br>[ST-VSCODE-03](test-spec.md#st-vscode-03)<br>[UT-MOCK](test-spec.md#ut-mock)<br>[UT-STORE](test-spec.md#ut-store) | ✅ |
| [REQ-HIST-01](requirements-spec.md#hist) | <a id="spec-hist-002"></a>**[SPEC-HIST-002](specification.md#spec-hist-002)** 図の側の Ctrl+S は、それまでの操作と、打っている途中の文字を文書に入れてから保存する | [syncedDocument](../../packages/vscode-extension/src/editor-provider.ts)<br>[isSaveKey](../../packages/webview/src/App.tsx) | [ST-SAVE-01](test-spec.md#st-save-01)<br>[ST-VSCODE-03](test-spec.md#st-vscode-03)<br>[ST-VSCODE-04](test-spec.md#st-vscode-04)<br>[ST-VSCODE-06](test-spec.md#st-vscode-06) | ✅ |
| [REQ-HIST-02](requirements-spec.md#hist) | <a id="spec-hist-003"></a>**[SPEC-HIST-003](specification.md#spec-hist-003)** クラスや package を足して名前を付けた後、Ctrl+Z 1 回で足す前に戻る。ほかの種類の図でも、足した直後に名前や文を付けるものは同じ。付け終えるか、やめるまでは、本文に入れない | [composeEdits](../../packages/core/src/serializer/text-edit.ts)<br>[adding](../../packages/webview/src/store/editor-store.ts)<br>[](../../packages/webview/src/store/link.ts) | [ST-HIST-01](test-spec.md#st-hist-01)<br>[ST-VSCODE-14](test-spec.md#st-vscode-14)<br>[UT-COMPOSE](test-spec.md#ut-compose)<br>[UT-LINK](test-spec.md#ut-link)<br>[UT-UNDOONCE](test-spec.md#ut-undoonce) | ✅ |

### VSC — VS Code

| 要求 | 仕様 | 実装 | テスト | 状態 |
|---|---|---|---|---|
| [REQ-VSC-01](requirements-spec.md#vsc) | <a id="spec-vsc-001"></a>**[SPEC-VSC-001](specification.md#spec-vsc-001)** .puml・.plantuml・.pu・.iuml・.wsd のファイルで使える | — | [ST-VSCODE-07](test-spec.md#st-vscode-07)<br>[UT-MANIFEST](test-spec.md#ut-manifest) | ✅ |
| [REQ-VSC-01](requirements-spec.md#vsc) | <a id="spec-vsc-002"></a>**[SPEC-VSC-002](specification.md#spec-vsc-002)** エディタ右上のボタンで、コードの横に図を開く。もう開いていれば、増やさずにそこへ移る | [openBeside](../../packages/vscode-extension/src/open-beside.ts) | [ST-VSCODE-01](test-spec.md#st-vscode-01)<br>[UT-TITLEICON](test-spec.md#ut-titleicon) | ✅ |
| [REQ-VSC-01](requirements-spec.md#vsc) | <a id="spec-vsc-003"></a>**[SPEC-VSC-003](specification.md#spec-vsc-003)** 図だけを開いた所からも、コードを横に開ける | [openBeside](../../packages/vscode-extension/src/open-beside.ts) | [ST-VSCODE-07](test-spec.md#st-vscode-07)<br>[UT-TITLEICON](test-spec.md#ut-titleicon) | ✅ |
| [REQ-VSC-01](requirements-spec.md#vsc) | <a id="spec-vsc-004"></a>**[SPEC-VSC-004](specification.md#spec-vsc-004)** 配布ファイル（.vsix）を入れるだけで使える | — | [ST-VSCODE-08](test-spec.md#st-vscode-08) | ✅ |
| [REQ-VSC-02](requirements-spec.md#vsc) | <a id="spec-vsc-005"></a>**[SPEC-VSC-005](specification.md#spec-vsc-005)** PlantUML のファイルを開くと、図も右に開く。カーソルはコードに残る。図の列は 1 つだけで、次のファイルの図も同じ列に開く | [openBeside](../../packages/vscode-extension/src/open-beside.ts)<br>[watchOpenedCode](../../packages/vscode-extension/src/open-beside.ts) | [ST-VSCODE-09](test-spec.md#st-vscode-09)<br>[ST-VSCODE-10](test-spec.md#st-vscode-10) | ✅ |
| [REQ-VSC-02](requirements-spec.md#vsc) | <a id="spec-vsc-006"></a>**[SPEC-VSC-006](specification.md#spec-vsc-006)** 図を閉じたら、そのコードに切り替え直すまで開き直さない。設定で、自動で開くのを止められる | [opensAutomatically](../../packages/vscode-extension/src/auto-open.ts)<br>[watchOpenedCode](../../packages/vscode-extension/src/open-beside.ts) | [ST-VSCODE-01](test-spec.md#st-vscode-01)<br>[ST-VSCODE-09](test-spec.md#st-vscode-09)<br>[UT-AUTOOPEN](test-spec.md#ut-autoopen) | ✅ |
| [REQ-VSC-02](requirements-spec.md#vsc) | <a id="spec-vsc-007"></a>**[SPEC-VSC-007](specification.md#spec-vsc-007)** 図にできないファイルと、過去の版など書き換えられないファイルでは、自動で開かない。ボタンでは開ける | [opensAutomatically](../../packages/vscode-extension/src/auto-open.ts) | [ST-VSCODE-09](test-spec.md#st-vscode-09)<br>[UT-AUTOOPEN](test-spec.md#ut-autoopen) | ✅ |
| [REQ-VSC-03](requirements-spec.md#vsc) | <a id="spec-vsc-008"></a>**[SPEC-VSC-008](specification.md#spec-vsc-008)** 拡張機能・設定・コマンドの説明は英語で、VS Code の表示言語が日本語なら日本語になる。説明のページと変更履歴も英語で、冒頭のリンクから日本語版へ移れる | — | [UT-LANGUAGE](test-spec.md#ut-language) | ✅ |

### LANG — 表示する言語

| 要求 | 仕様 | 実装 | テスト | 状態 |
|---|---|---|---|---|
| [REQ-LANG-01](requirements-spec.md#lang) | <a id="spec-lang-001"></a>**[SPEC-LANG-001](specification.md#spec-lang-001)** 表示言語が日本語なら日本語、それ以外なら英語で、ボタン・知らせ・断りの理由・図のタブの名前・足したものの仮の名前を出す。VS Code では VS Code の、ブラウザ版ではブラウザの言語に合わせる | [languageOf](../../packages/core/src/text.ts)<br>[language](../../packages/vscode-extension/src/editor-provider.ts)<br>[useSay](../../packages/webview/src/language.ts) | [ST-LANG-01](test-spec.md#st-lang-01)<br>[ST-LANG-02](test-spec.md#st-lang-02)<br>[ST-LANG-03](test-spec.md#st-lang-03)<br>[ST-VSCODE-18](test-spec.md#st-vscode-18)<br>[UT-LANG](test-spec.md#ut-lang) | ✅ |
| [REQ-LANG-01](requirements-spec.md#lang) | <a id="spec-lang-002"></a>**[SPEC-LANG-002](specification.md#spec-lang-002)** 読み上げと、吹き出しの文字も、同じ言語で出す | [useAriaLabels](../../packages/webview/src/diagram/aria-labels.ts)<br>[useSay](../../packages/webview/src/language.ts) | [ST-LANG-01](test-spec.md#st-lang-01)<br>[ST-LANG-03](test-spec.md#st-lang-03) | ✅ |
| [REQ-LANG-01](requirements-spec.md#lang) | <a id="spec-lang-003"></a>**[SPEC-LANG-003](specification.md#spec-lang-003)** 画面に出す文字の片方の言語を書き忘れたら、検査を失敗させる | [text](../../packages/core/src/text.ts) | [UT-WORDS](test-spec.md#ut-words) | ✅ |

### ARCH — 構造と文書

| 要求 | 仕様 | 実装 | テスト | 状態 |
|---|---|---|---|---|
| [REQ-ARCH-01](requirements-spec.md#arch) | <a id="spec-arch-001"></a>**[SPEC-ARCH-001](specification.md#spec-arch-001)** core は VS Code と React を、webview は VS Code を、拡張機能の本体は React を使わない。ブラウザ版だけの部品は、拡張機能に入れない | — | [SA-LAYER](test-spec.md#sa-layer) | ✅ |
| [REQ-ARCH-01](requirements-spec.md#arch) | <a id="spec-arch-002"></a>**[SPEC-ARCH-002](specification.md#spec-arch-002)** 仕様・実装・テストのつながりの抜けと食い違いを見つけ、CI を失敗させる | [findProblems](../../spec/tools/trace.ts) | [UT-CONSTANT](test-spec.md#ut-constant)<br>[UT-DOC](test-spec.md#ut-doc)<br>[UT-TRACE](test-spec.md#ut-trace) | ✅ |
| [REQ-ARCH-01](requirements-spec.md#arch) | <a id="spec-arch-003"></a>**[SPEC-ARCH-003](specification.md#spec-arch-003)** 文書を 1 つのサイトにまとめる。文書どうしのリンクはサイトの中で、コードへのリンクは GitHub でつながる | [renderPage](../../spec/tools/pages.ts) | [UT-PAGE](test-spec.md#ut-page) | ✅ |
| [REQ-ARCH-01](requirements-spec.md#arch) | <a id="spec-arch-004"></a>**[SPEC-ARCH-004](specification.md#spec-arch-004)** 仕様とファイルの対応を、要求グループごとの表にする。列は、そのグループに関係するファイルだけにする。サイトでは、表を動かしても、見出しの行と仕様の ID の列が残る | [filesTable](../../spec/tools/documents.ts) | [UT-MATRIX](test-spec.md#ut-matrix) | ✅ |
| [REQ-ARCH-01](requirements-spec.md#arch) | <a id="spec-arch-005"></a>**[SPEC-ARCH-005](specification.md#spec-arch-005)** サイトでは、実装のリンクから宣言の行へ、テストの ID からテスト仕様書の行へ飛べ、Vitest のテストの ID の横に結果が出る | [renderPage](../../spec/tools/pages.ts) | [UT-FACTS](test-spec.md#ut-facts)<br>[UT-TESTLINK](test-spec.md#ut-testlink) | ✅ |
| [REQ-ARCH-02](requirements-spec.md#arch) | <a id="spec-arch-006"></a>**[SPEC-ARCH-006](specification.md#spec-arch-006)** 今の版の変更点が変更履歴にない、または説明の画像がないときは、CI を失敗させる | [releaseNotes](../../spec/tools/release.ts) | [SA-IMAGES](test-spec.md#sa-images)<br>[SA-NOTES](test-spec.md#sa-notes) | ✅ |
| [REQ-ARCH-02](requirements-spec.md#arch) | <a id="spec-arch-007"></a>**[SPEC-ARCH-007](specification.md#spec-arch-007)** 版のタグを push すると、テストした配布ファイルを Marketplace に鍵なしで公開する。タグと版の番号が違うとき、変更履歴にその版がないとき、main にないコミットのとき、テストに失敗したときは公開しない | [releaseNotes](../../spec/tools/release.ts) | [SA-NOTES](test-spec.md#sa-notes)<br>[SA-RELEASE](test-spec.md#sa-release) | ✅ |

## 3. 仕様 × ファイル（XDDP 形式）

●は、仕様を実装しているファイル。数字は、テストの段階ごとの ID の数。仕様を変えるときは行を横に見て影響するファイルを、ファイルを変えるときは列を縦に見て確かめ直す仕様を探す。

### VIEW — 図の表示

<!-- matrix -->

| 仕様 | [layout.ts](../../packages/core/src/layout/layout.ts) | [arrow.ts](../../packages/core/src/parser/arrow.ts) | [parse.ts](../../packages/core/src/parser/parse.ts) | [raw-blocks.ts](../../packages/core/src/parser/raw-blocks.ts) | [sequence.ts](../../packages/core/src/parser/sequence.ts) | [editor-provider.ts](../../packages/vscode-extension/src/editor-provider.ts) | [theme.ts](../../packages/vscode-extension/src/theme.ts) | [App.tsx](../../packages/webview/src/App.tsx) | [ClassNode.tsx](../../packages/webview/src/diagram/ClassNode.tsx) | [PackageNode.tsx](../../packages/webview/src/diagram/PackageNode.tsx) | [RelationEdge.tsx](../../packages/webview/src/diagram/RelationEdge.tsx) | [SelectionBar.tsx](../../packages/webview/src/diagram/SelectionBar.tsx) | [ThemeButton.tsx](../../packages/webview/src/diagram/ThemeButton.tsx) | [bar-place.ts](../../packages/webview/src/diagram/bar-place.ts) | [edge-path.ts](../../packages/webview/src/diagram/edge-path.ts) | [node-size.ts](../../packages/webview/src/diagram/node-size.ts) | [main.tsx](../../packages/webview/src/main.tsx) | [editor-store.ts](../../packages/webview/src/store/editor-store.ts) | UT | ST | SA |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| [SPEC-VIEW-001](#spec-view-001) |  |  | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  | 1 | 1 |  |
| [SPEC-VIEW-002](#spec-view-002) |  | ● | ● |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  | 1 | 1 |  |
| [SPEC-VIEW-003](#spec-view-003) | ● |  | ● |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  | 2 | 2 |  |
| [SPEC-VIEW-004](#spec-view-004) |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | 2 | 1 |  |
| [SPEC-VIEW-005](#spec-view-005) |  |  |  |  |  |  |  |  |  |  |  | ● |  | ● | ● | ● |  |  | 3 | 7 |  |
| [SPEC-VIEW-006](#spec-view-006) |  |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  | 1 |  |  |
| [SPEC-VIEW-018](#spec-view-018) |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  | ● |  |  | 1 | 1 |  |
| [SPEC-VIEW-007](#spec-view-007) |  |  | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |  | ● | 2 | 2 |  |
| [SPEC-VIEW-008](#spec-view-008) |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | 2 |  |  |
| [SPEC-VIEW-009](#spec-view-009) |  |  | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |  | 1 | 1 |  |
| [SPEC-VIEW-010](#spec-view-010) |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  | 1 | 1 |  |
| [SPEC-VIEW-013](#spec-view-013) |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | 1 | 1 |  |
| [SPEC-VIEW-014](#spec-view-014) |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | 2 | 1 |  |
| [SPEC-VIEW-011](#spec-view-011) |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |  |  | 4 |  |
| [SPEC-VIEW-012](#spec-view-012) |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  | 3 |  |
| [SPEC-VIEW-015](#spec-view-015) |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |  | ● |  |  | 2 |  |
| [SPEC-VIEW-016](#spec-view-016) |  |  |  |  |  | ● | ● |  |  |  |  |  | ● |  |  |  |  |  | 1 | 4 |  |
| [SPEC-VIEW-017](#spec-view-017) |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  | 1 |  |

### CHECK — PlantUML での確認

<!-- matrix -->

| 仕様 | [App.tsx](../../packages/webview/src/App.tsx) | [Preview.tsx](../../packages/webview/src/preview/Preview.tsx) | [notes.ts](../../packages/webview/src/preview/notes.ts) | [plantuml.ts](../../packages/webview/src/preview/plantuml.ts) | [editor-store.ts](../../packages/webview/src/store/editor-store.ts) | UT | ST | SA |
|---|---|---|---|---|---|---|---|---|
| [SPEC-CHECK-001](#spec-check-001) |  | ● |  | ● |  |  | 3 |  |
| [SPEC-CHECK-002](#spec-check-002) |  | ● |  |  | ● |  | 2 |  |
| [SPEC-CHECK-003](#spec-check-003) |  |  | ● |  |  | 1 | 1 |  |
| [SPEC-CHECK-004](#spec-check-004) | ● | ● |  |  |  |  | 1 |  |
| [SPEC-CHECK-005](#spec-check-005) |  |  |  | ● |  |  | 3 |  |
| [SPEC-CHECK-006](#spec-check-006) |  |  |  | ● |  |  | 1 |  |

### EDIT — 図からの編集

<!-- matrix -->

| 仕様 | [targets.ts](../../packages/core/src/parser/targets.ts) | [container-edits.ts](../../packages/core/src/serializer/container-edits.ts) | [edge-edits.ts](../../packages/core/src/serializer/edge-edits.ts) | [node-edits.ts](../../packages/core/src/serializer/node-edits.ts) | [package-edits.ts](../../packages/core/src/serializer/package-edits.ts) | [parent-edits.ts](../../packages/core/src/serializer/parent-edits.ts) | [plan-edit.ts](../../packages/core/src/serializer/plan-edit.ts) | [remove-edits.ts](../../packages/core/src/serializer/remove-edits.ts) | [App.tsx](../../packages/webview/src/App.tsx) | [ClassNode.tsx](../../packages/webview/src/diagram/ClassNode.tsx) | [Diagram.tsx](../../packages/webview/src/diagram/Diagram.tsx) | [RelationEdge.tsx](../../packages/webview/src/diagram/RelationEdge.tsx) | [SelectionBar.tsx](../../packages/webview/src/diagram/SelectionBar.tsx) | [Toolbar.tsx](../../packages/webview/src/diagram/Toolbar.tsx) | [method-text.ts](../../packages/webview/src/diagram/method-text.ts) | [editor-store.ts](../../packages/webview/src/store/editor-store.ts) | UT | ST | SA |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| [SPEC-EDIT-001](#spec-edit-001) |  |  |  | ● |  |  |  |  |  |  |  |  |  | ● |  | ● | 2 | 1 |  |
| [SPEC-EDIT-002](#spec-edit-002) |  |  |  | ● |  |  |  |  |  | ● |  |  |  |  |  |  | 2 | 1 |  |
| [SPEC-EDIT-003](#spec-edit-003) |  |  |  | ● |  |  |  |  |  | ● |  |  | ● |  | ● |  | 2 | 2 |  |
| [SPEC-EDIT-004](#spec-edit-004) |  |  | ● |  |  |  |  |  |  |  | ● |  |  | ● |  |  | 2 | 1 |  |
| [SPEC-EDIT-005](#spec-edit-005) |  |  | ● |  |  |  |  |  |  |  |  | ● | ● |  |  |  | 1 | 1 |  |
| [SPEC-EDIT-006](#spec-edit-006) |  | ● |  |  | ● |  | ● |  |  |  |  |  | ● |  |  | ● | 3 | 2 |  |
| [SPEC-EDIT-007](#spec-edit-007) |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  | 2 | 1 |  |
| [SPEC-EDIT-008](#spec-edit-008) |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  | 1 |  |
| [SPEC-EDIT-009](#spec-edit-009) | ● |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  | 1 |  |  |
| [SPEC-EDIT-013](#spec-edit-013) | ● |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  | 1 |  |  |
| [SPEC-EDIT-010](#spec-edit-010) |  |  | ● |  |  |  |  |  |  |  |  |  | ● | ● |  |  | 1 | 1 |  |
| [SPEC-EDIT-011](#spec-edit-011) |  |  |  | ● |  |  |  |  |  | ● |  |  | ● | ● |  |  | 1 | 1 |  |
| [SPEC-EDIT-012](#spec-edit-012) |  |  | ● |  |  | ● |  |  |  |  |  |  | ● |  |  |  | 1 | 1 |  |

### SEQ — シーケンス図

<!-- matrix -->

| 仕様 | [read-diagram.ts](../../packages/core/src/read-diagram.ts) | [edit.ts](../../packages/core/src/sequence/edit.ts) | [layout.ts](../../packages/core/src/sequence/layout.ts) | [read.ts](../../packages/core/src/sequence/read.ts) | [SequenceBar.tsx](../../packages/webview/src/sequence/SequenceBar.tsx) | [SequenceDiagram.tsx](../../packages/webview/src/sequence/SequenceDiagram.tsx) | [lifelines.tsx](../../packages/webview/src/sequence/lifelines.tsx) | [reorder.tsx](../../packages/webview/src/sequence/reorder.tsx) | [editor-store.ts](../../packages/webview/src/store/editor-store.ts) | UT | ST | SA |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| [SPEC-SEQ-001](#spec-seq-001) | ● |  |  |  |  |  |  |  |  | 1 | 2 |  |
| [SPEC-SEQ-002](#spec-seq-002) |  |  |  | ● |  | ● |  |  |  | 1 | 1 |  |
| [SPEC-SEQ-003](#spec-seq-003) |  |  | ● | ● |  | ● |  |  |  | 1 | 1 |  |
| [SPEC-SEQ-020](#spec-seq-020) |  |  |  |  |  | ● |  |  |  |  | 1 |  |
| [SPEC-SEQ-004](#spec-seq-004) |  |  | ● | ● |  | ● |  |  |  | 1 | 1 |  |
| [SPEC-SEQ-005](#spec-seq-005) |  |  |  | ● |  | ● |  |  |  | 1 | 1 |  |
| [SPEC-SEQ-006](#spec-seq-006) |  |  | ● |  |  |  |  |  |  | 1 |  |  |
| [SPEC-SEQ-007](#spec-seq-007) |  |  | ● | ● |  |  |  |  |  | 2 | 1 |  |
| [SPEC-SEQ-010](#spec-seq-010) |  |  | ● | ● |  | ● |  |  |  | 2 | 1 |  |
| [SPEC-SEQ-011](#spec-seq-011) |  |  | ● | ● |  | ● |  |  |  | 2 | 1 |  |
| [SPEC-SEQ-012](#spec-seq-012) |  |  | ● | ● |  |  |  |  |  | 2 | 1 |  |
| [SPEC-SEQ-008](#spec-seq-008) |  | ● |  |  | ● | ● |  |  | ● | 2 | 3 |  |
| [SPEC-SEQ-013](#spec-seq-013) |  | ● |  |  | ● | ● |  |  |  | 2 | 2 |  |
| [SPEC-SEQ-014](#spec-seq-014) |  | ● | ● |  | ● |  | ● |  | ● | 1 | 2 |  |
| [SPEC-SEQ-015](#spec-seq-015) |  | ● |  |  |  |  |  |  |  | 2 | 1 |  |
| [SPEC-SEQ-016](#spec-seq-016) |  | ● |  |  |  |  |  |  |  | 1 | 1 |  |
| [SPEC-SEQ-009](#spec-seq-009) |  | ● |  |  |  |  |  | ● | ● | 1 | 1 |  |
| [SPEC-SEQ-018](#spec-seq-018) |  | ● |  |  |  |  |  | ● | ● | 1 | 1 |  |
| [SPEC-SEQ-019](#spec-seq-019) |  | ● |  |  |  |  |  |  |  | 1 | 1 |  |

### STATE — 状態遷移図

<!-- matrix -->

| 仕様 | [read-diagram.ts](../../packages/core/src/read-diagram.ts) | [container-edits.ts](../../packages/core/src/serializer/container-edits.ts) | [edit.ts](../../packages/core/src/state/edit.ts) | [layout.ts](../../packages/core/src/state/layout.ts) | [read.ts](../../packages/core/src/state/read.ts) | [SelectionBar.tsx](../../packages/webview/src/diagram/SelectionBar.tsx) | [SequenceDiagram.tsx](../../packages/webview/src/sequence/SequenceDiagram.tsx) | [NoteBox.tsx](../../packages/webview/src/state/NoteBox.tsx) | [StateBar.tsx](../../packages/webview/src/state/StateBar.tsx) | [StateDiagram.tsx](../../packages/webview/src/state/StateDiagram.tsx) | [route.ts](../../packages/webview/src/state/route.ts) | [editor-store.ts](../../packages/webview/src/store/editor-store.ts) | UT | ST | SA |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| [SPEC-STATE-001](#spec-state-001) | ● |  |  |  |  |  |  |  |  |  |  |  | 1 | 1 |  |
| [SPEC-STATE-002](#spec-state-002) |  |  |  |  | ● |  |  |  |  | ● |  |  | 1 | 1 |  |
| [SPEC-STATE-003](#spec-state-003) |  |  |  |  | ● |  |  |  |  | ● | ● |  | 1 | 1 |  |
| [SPEC-STATE-004](#spec-state-004) |  |  |  |  | ● |  |  |  |  | ● |  |  | 1 | 1 |  |
| [SPEC-STATE-005](#spec-state-005) |  |  |  |  | ● |  |  |  |  | ● |  |  | 1 | 1 |  |
| [SPEC-STATE-006](#spec-state-006) |  |  |  |  | ● |  | ● |  |  |  |  |  | 1 | 1 |  |
| [SPEC-STATE-007](#spec-state-007) |  |  |  | ● |  |  |  |  |  |  | ● |  | 1 |  |  |
| [SPEC-STATE-015](#spec-state-015) |  |  |  |  |  |  |  |  |  | ● |  |  |  | 1 |  |
| [SPEC-STATE-008](#spec-state-008) |  |  | ● |  |  |  |  |  | ● |  |  | ● | 2 | 1 |  |
| [SPEC-STATE-010](#spec-state-010) |  |  | ● |  |  |  |  |  |  | ● |  | ● | 1 | 1 |  |
| [SPEC-STATE-011](#spec-state-011) |  |  | ● |  |  |  |  |  | ● | ● |  | ● | 1 | 1 |  |
| [SPEC-STATE-012](#spec-state-012) |  |  | ● |  |  |  |  |  |  | ● |  |  | 1 | 1 |  |
| [SPEC-STATE-013](#spec-state-013) |  |  | ● |  |  |  |  |  |  |  |  |  | 2 | 2 |  |
| [SPEC-STATE-016](#spec-state-016) |  | ● | ● |  |  | ● |  |  |  |  |  | ● | 1 | 1 |  |
| [SPEC-STATE-009](#spec-state-009) |  |  |  | ● | ● |  |  | ● |  |  |  |  | 1 | 1 |  |
| [SPEC-STATE-014](#spec-state-014) |  |  | ● | ● |  |  |  |  |  | ● |  | ● | 1 | 1 |  |

### ACT — アクティビティ図

<!-- matrix -->

| 仕様 | [edit.ts](../../packages/core/src/activity/edit.ts) | [layout.ts](../../packages/core/src/activity/layout.ts) | [read.ts](../../packages/core/src/activity/read.ts) | [read-diagram.ts](../../packages/core/src/read-diagram.ts) | [container-edits.ts](../../packages/core/src/serializer/container-edits.ts) | [ActivityBar.tsx](../../packages/webview/src/activity/ActivityBar.tsx) | [ActivityDiagram.tsx](../../packages/webview/src/activity/ActivityDiagram.tsx) | [SelectionBar.tsx](../../packages/webview/src/diagram/SelectionBar.tsx) | [SequenceDiagram.tsx](../../packages/webview/src/sequence/SequenceDiagram.tsx) | [editor-store.ts](../../packages/webview/src/store/editor-store.ts) | UT | ST | SA |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| [SPEC-ACT-001](#spec-act-001) |  |  |  | ● |  |  |  |  |  |  | 1 | 1 |  |
| [SPEC-ACT-002](#spec-act-002) |  |  | ● |  |  |  | ● |  |  |  | 1 | 2 |  |
| [SPEC-ACT-003](#spec-act-003) |  |  | ● |  |  |  | ● |  |  |  | 1 | 1 |  |
| [SPEC-ACT-004](#spec-act-004) |  | ● | ● |  |  |  | ● |  |  |  | 1 | 1 |  |
| [SPEC-ACT-005](#spec-act-005) |  | ● | ● |  |  |  | ● |  |  |  | 1 | 1 |  |
| [SPEC-ACT-006](#spec-act-006) |  | ● | ● |  |  |  |  |  |  |  | 1 | 1 |  |
| [SPEC-ACT-007](#spec-act-007) |  | ● | ● |  |  |  | ● |  |  |  | 1 | 1 |  |
| [SPEC-ACT-008](#spec-act-008) |  |  | ● |  |  |  |  |  | ● |  | 1 | 1 |  |
| [SPEC-ACT-009](#spec-act-009) |  | ● |  |  |  |  | ● |  |  |  | 1 | 1 |  |
| [SPEC-ACT-014](#spec-act-014) |  | ● |  |  |  |  | ● |  |  |  |  | 1 |  |
| [SPEC-ACT-010](#spec-act-010) | ● |  |  |  |  | ● |  |  |  | ● | 2 | 1 |  |
| [SPEC-ACT-011](#spec-act-011) | ● |  |  |  |  |  | ● |  |  |  | 2 | 1 |  |
| [SPEC-ACT-012](#spec-act-012) | ● |  |  |  |  |  |  |  |  | ● | 2 | 1 |  |
| [SPEC-ACT-013](#spec-act-013) | ● |  |  |  |  |  |  |  |  |  | 2 | 2 |  |
| [SPEC-ACT-015](#spec-act-015) | ● |  |  |  | ● |  |  | ● |  | ● | 1 | 1 |  |

### COMP — コンポーネント図

<!-- matrix -->

| 仕様 | [edit.ts](../../packages/core/src/component/edit.ts) | [layout.ts](../../packages/core/src/component/layout.ts) | [read.ts](../../packages/core/src/component/read.ts) | [order.ts](../../packages/core/src/layout/order.ts) | [read-diagram.ts](../../packages/core/src/read-diagram.ts) | [container-edits.ts](../../packages/core/src/serializer/container-edits.ts) | [ComponentBar.tsx](../../packages/webview/src/component/ComponentBar.tsx) | [ComponentDiagram.tsx](../../packages/webview/src/component/ComponentDiagram.tsx) | [link-path.ts](../../packages/webview/src/component/link-path.ts) | [shapes.tsx](../../packages/webview/src/component/shapes.tsx) | [SelectionBar.tsx](../../packages/webview/src/diagram/SelectionBar.tsx) | [bar-place.ts](../../packages/webview/src/diagram/bar-place.ts) | [SequenceDiagram.tsx](../../packages/webview/src/sequence/SequenceDiagram.tsx) | [NoteBox.tsx](../../packages/webview/src/state/NoteBox.tsx) | [editor-store.ts](../../packages/webview/src/store/editor-store.ts) | UT | ST | SA |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| [SPEC-COMP-001](#spec-comp-001) |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |  | 1 | 1 |  |
| [SPEC-COMP-002](#spec-comp-002) |  |  | ● |  |  |  |  | ● |  | ● |  |  |  |  |  | 1 | 2 |  |
| [SPEC-COMP-003](#spec-comp-003) |  |  | ● |  |  |  |  | ● |  | ● |  |  |  |  |  | 1 | 1 |  |
| [SPEC-COMP-004](#spec-comp-004) |  |  | ● |  |  |  |  | ● | ● | ● |  |  |  |  |  | 1 | 1 |  |
| [SPEC-COMP-005](#spec-comp-005) |  | ● |  | ● |  |  |  |  |  |  |  |  |  |  |  | 1 | 1 |  |
| [SPEC-COMP-006](#spec-comp-006) |  | ● |  |  |  |  |  |  | ● |  |  |  |  |  |  | 1 |  |  |
| [SPEC-COMP-007](#spec-comp-007) |  | ● | ● |  |  |  |  |  |  |  |  |  |  | ● |  | 2 | 1 |  |
| [SPEC-COMP-008](#spec-comp-008) |  |  | ● |  |  |  |  |  |  |  |  |  | ● |  |  |  | 1 |  |
| [SPEC-COMP-015](#spec-comp-015) |  | ● |  |  |  |  |  | ● |  | ● |  |  |  |  |  |  | 1 |  |
| [SPEC-COMP-009](#spec-comp-009) | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  | ● | 2 | 1 |  |
| [SPEC-COMP-010](#spec-comp-010) | ● |  |  |  |  |  |  | ● |  |  |  |  |  |  | ● | 2 | 1 |  |
| [SPEC-COMP-011](#spec-comp-011) | ● |  |  |  |  |  |  | ● |  |  |  |  |  |  | ● | 1 | 1 |  |
| [SPEC-COMP-012](#spec-comp-012) | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |  | 2 | 1 |  |
| [SPEC-COMP-013](#spec-comp-013) | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  | 2 | 2 |  |
| [SPEC-COMP-017](#spec-comp-017) | ● |  |  |  |  | ● |  |  |  |  | ● |  |  |  | ● | 1 | 1 |  |
| [SPEC-COMP-014](#spec-comp-014) | ● | ● |  |  |  |  | ● | ● |  |  |  |  |  |  | ● | 2 | 1 |  |
| [SPEC-COMP-016](#spec-comp-016) |  |  |  |  |  |  | ● |  |  |  | ● | ● |  |  |  | 1 | 1 |  |

### MOVE — 配置と位置

<!-- matrix -->

| 仕様 | [layout.ts](../../packages/core/src/layout/layout.ts) | [order.ts](../../packages/core/src/layout/order.ts) | [parse.ts](../../packages/core/src/parser/parse.ts) | [position-edits.ts](../../packages/core/src/serializer/position-edits.ts) | [Diagram.tsx](../../packages/webview/src/diagram/Diagram.tsx) | [detour.ts](../../packages/webview/src/diagram/detour.ts) | [edge-path.ts](../../packages/webview/src/diagram/edge-path.ts) | [flow-items.ts](../../packages/webview/src/diagram/flow-items.ts) | UT | ST | SA |
|---|---|---|---|---|---|---|---|---|---|---|---|
| [SPEC-MOVE-001](#spec-move-001) | ● | ● |  |  |  |  |  |  | 1 | 1 |  |
| [SPEC-MOVE-002](#spec-move-002) | ● |  | ● | ● | ● |  |  |  | 4 | 2 |  |
| [SPEC-MOVE-003](#spec-move-003) |  |  |  |  |  |  |  | ● |  | 1 |  |
| [SPEC-MOVE-004](#spec-move-004) |  |  |  |  |  |  | ● |  | 1 |  |  |
| [SPEC-MOVE-005](#spec-move-005) | ● |  |  |  |  | ● | ● |  | 1 | 1 |  |

### SAFE — 本文を守る

<!-- matrix -->

| 仕様 | [packages/core/src/activity/edit.ts](../../packages/core/src/activity/edit.ts) | [packages/core/src/component/edit.ts](../../packages/core/src/component/edit.ts) | [names.ts](../../packages/core/src/names.ts) | [packages/core/src/sequence/edit.ts](../../packages/core/src/sequence/edit.ts) | [check.ts](../../packages/core/src/serializer/check.ts) | [node-edits.ts](../../packages/core/src/serializer/node-edits.ts) | [package-edits.ts](../../packages/core/src/serializer/package-edits.ts) | [plan-edit.ts](../../packages/core/src/serializer/plan-edit.ts) | [remove-edits.ts](../../packages/core/src/serializer/remove-edits.ts) | [text-edit.ts](../../packages/core/src/serializer/text-edit.ts) | [packages/core/src/state/edit.ts](../../packages/core/src/state/edit.ts) | UT | ST | SA |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| [SPEC-SAFE-001](#spec-safe-001) |  |  |  |  |  |  |  |  |  | ● |  | 7 | 2 |  |
| [SPEC-SAFE-002](#spec-safe-002) | ● | ● |  | ● | ● |  |  | ● |  |  | ● | 6 |  |  |
| [SPEC-SAFE-003](#spec-safe-003) |  |  |  |  |  | ● | ● |  | ● |  |  | 5 |  |  |
| [SPEC-SAFE-004](#spec-safe-004) |  |  | ● |  |  | ● |  |  |  |  |  | 2 | 2 |  |
| [SPEC-SAFE-005](#spec-safe-005) |  |  |  |  |  |  |  | ● |  |  |  | 1 |  |  |
| [SPEC-SAFE-006](#spec-safe-006) |  |  |  |  |  |  |  |  |  |  |  | 1 |  |  |

### SYNC — コードと図の同期

<!-- matrix -->

| 仕様 | [places.ts](../../packages/core/src/places.ts) | [document-sync.ts](../../packages/vscode-extension/src/document-sync.ts) | [editor-provider.ts](../../packages/vscode-extension/src/editor-provider.ts) | [highlight.ts](../../packages/vscode-extension/src/highlight.ts) | [PointedView.tsx](../../packages/webview/src/diagram/PointedView.tsx) | [code-editor.ts](../../packages/webview/src/mock/code-editor.ts) | [plantuml-language.ts](../../packages/webview/src/mock/plantuml-language.ts) | [context.ts](../../packages/webview/src/store/context.ts) | [editor-store.ts](../../packages/webview/src/store/editor-store.ts) | [link.ts](../../packages/webview/src/store/link.ts) | UT | ST | SA |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| [SPEC-SYNC-001](#spec-sync-001) |  | ● | ● |  |  |  |  |  |  |  | 2 | 5 |  |
| [SPEC-SYNC-002](#spec-sync-002) |  | ● |  |  |  |  |  |  |  | ● | 4 |  |  |
| [SPEC-SYNC-003](#spec-sync-003) |  |  |  |  |  |  |  |  |  | ● | 2 |  |  |
| [SPEC-SYNC-004](#spec-sync-004) |  | ● |  |  |  |  |  |  |  |  | 1 |  |  |
| [SPEC-SYNC-005](#spec-sync-005) | ● |  |  | ● |  | ● |  |  | ● |  | 3 | 4 |  |
| [SPEC-SYNC-006](#spec-sync-006) | ● |  | ● |  | ● | ● |  | ● | ● |  | 3 | 5 |  |
| [SPEC-SYNC-007](#spec-sync-007) |  |  |  |  |  |  | ● |  |  |  | 1 | 1 |  |

### HIST — 元に戻す・保存

<!-- matrix -->

| 仕様 | [text-edit.ts](../../packages/core/src/serializer/text-edit.ts) | [editor-provider.ts](../../packages/vscode-extension/src/editor-provider.ts) | [App.tsx](../../packages/webview/src/App.tsx) | [editor-store.ts](../../packages/webview/src/store/editor-store.ts) | [link.ts](../../packages/webview/src/store/link.ts) | UT | ST | SA |
|---|---|---|---|---|---|---|---|---|
| [SPEC-HIST-001](#spec-hist-001) |  | ● | ● |  |  | 2 | 9 |  |
| [SPEC-HIST-002](#spec-hist-002) |  | ● | ● |  |  |  | 4 |  |
| [SPEC-HIST-003](#spec-hist-003) | ● |  |  | ● | ● | 3 | 2 |  |

### VSC — VS Code

<!-- matrix -->

| 仕様 | [auto-open.ts](../../packages/vscode-extension/src/auto-open.ts) | [open-beside.ts](../../packages/vscode-extension/src/open-beside.ts) | UT | ST | SA |
|---|---|---|---|---|---|
| [SPEC-VSC-001](#spec-vsc-001) |  |  | 1 | 1 |  |
| [SPEC-VSC-002](#spec-vsc-002) |  | ● | 1 | 1 |  |
| [SPEC-VSC-003](#spec-vsc-003) |  | ● | 1 | 1 |  |
| [SPEC-VSC-004](#spec-vsc-004) |  |  |  | 1 |  |
| [SPEC-VSC-005](#spec-vsc-005) |  | ● |  | 2 |  |
| [SPEC-VSC-006](#spec-vsc-006) | ● | ● | 1 | 2 |  |
| [SPEC-VSC-007](#spec-vsc-007) | ● |  | 1 | 1 |  |
| [SPEC-VSC-008](#spec-vsc-008) |  |  | 1 |  |  |

### LANG — 表示する言語

<!-- matrix -->

| 仕様 | [text.ts](../../packages/core/src/text.ts) | [editor-provider.ts](../../packages/vscode-extension/src/editor-provider.ts) | [aria-labels.ts](../../packages/webview/src/diagram/aria-labels.ts) | [language.ts](../../packages/webview/src/language.ts) | UT | ST | SA |
|---|---|---|---|---|---|---|---|
| [SPEC-LANG-001](#spec-lang-001) | ● | ● |  | ● | 1 | 4 |  |
| [SPEC-LANG-002](#spec-lang-002) |  |  | ● | ● |  | 2 |  |
| [SPEC-LANG-003](#spec-lang-003) | ● |  |  |  | 1 |  |  |

### ARCH — 構造と文書

<!-- matrix -->

| 仕様 | [documents.ts](../../spec/tools/documents.ts) | [pages.ts](../../spec/tools/pages.ts) | [release.ts](../../spec/tools/release.ts) | [trace.ts](../../spec/tools/trace.ts) | UT | ST | SA |
|---|---|---|---|---|---|---|---|
| [SPEC-ARCH-001](#spec-arch-001) |  |  |  |  |  |  | 1 |
| [SPEC-ARCH-002](#spec-arch-002) |  |  |  | ● | 3 |  |  |
| [SPEC-ARCH-003](#spec-arch-003) |  | ● |  |  | 1 |  |  |
| [SPEC-ARCH-004](#spec-arch-004) | ● |  |  |  | 1 |  |  |
| [SPEC-ARCH-005](#spec-arch-005) |  | ● |  |  | 2 |  |  |
| [SPEC-ARCH-006](#spec-arch-006) |  |  | ● |  |  |  | 2 |
| [SPEC-ARCH-007](#spec-arch-007) |  |  | ● |  |  |  | 2 |

## 4. 実装 → 仕様

コードを変えるときに、どの仕様に影響するかを調べるための逆引き。

| ファイル | 仕様 |
|---|---|
| [packages/core/src/activity/edit.ts](../../packages/core/src/activity/edit.ts) | [SPEC-ACT-010](#spec-act-010)、[SPEC-ACT-011](#spec-act-011)、[SPEC-ACT-012](#spec-act-012)、[SPEC-ACT-013](#spec-act-013)、[SPEC-ACT-015](#spec-act-015)、[SPEC-SAFE-002](#spec-safe-002) |
| [packages/core/src/activity/layout.ts](../../packages/core/src/activity/layout.ts) | [SPEC-ACT-004](#spec-act-004)、[SPEC-ACT-005](#spec-act-005)、[SPEC-ACT-006](#spec-act-006)、[SPEC-ACT-007](#spec-act-007)、[SPEC-ACT-009](#spec-act-009)、[SPEC-ACT-014](#spec-act-014) |
| [packages/core/src/activity/read.ts](../../packages/core/src/activity/read.ts) | [SPEC-ACT-002](#spec-act-002)、[SPEC-ACT-003](#spec-act-003)、[SPEC-ACT-004](#spec-act-004)、[SPEC-ACT-005](#spec-act-005)、[SPEC-ACT-006](#spec-act-006)、[SPEC-ACT-007](#spec-act-007)、[SPEC-ACT-008](#spec-act-008) |
| [packages/core/src/component/edit.ts](../../packages/core/src/component/edit.ts) | [SPEC-COMP-009](#spec-comp-009)、[SPEC-COMP-010](#spec-comp-010)、[SPEC-COMP-011](#spec-comp-011)、[SPEC-COMP-012](#spec-comp-012)、[SPEC-COMP-013](#spec-comp-013)、[SPEC-COMP-014](#spec-comp-014)、[SPEC-COMP-017](#spec-comp-017)、[SPEC-SAFE-002](#spec-safe-002) |
| [packages/core/src/component/layout.ts](../../packages/core/src/component/layout.ts) | [SPEC-COMP-005](#spec-comp-005)、[SPEC-COMP-006](#spec-comp-006)、[SPEC-COMP-007](#spec-comp-007)、[SPEC-COMP-014](#spec-comp-014)、[SPEC-COMP-015](#spec-comp-015) |
| [packages/core/src/component/read.ts](../../packages/core/src/component/read.ts) | [SPEC-COMP-002](#spec-comp-002)、[SPEC-COMP-003](#spec-comp-003)、[SPEC-COMP-004](#spec-comp-004)、[SPEC-COMP-007](#spec-comp-007)、[SPEC-COMP-008](#spec-comp-008) |
| [packages/core/src/layout/layout.ts](../../packages/core/src/layout/layout.ts) | [SPEC-MOVE-001](#spec-move-001)、[SPEC-MOVE-002](#spec-move-002)、[SPEC-MOVE-005](#spec-move-005)、[SPEC-VIEW-003](#spec-view-003) |
| [packages/core/src/layout/order.ts](../../packages/core/src/layout/order.ts) | [SPEC-COMP-005](#spec-comp-005)、[SPEC-MOVE-001](#spec-move-001) |
| [packages/core/src/names.ts](../../packages/core/src/names.ts) | [SPEC-SAFE-004](#spec-safe-004) |
| [packages/core/src/parser/arrow.ts](../../packages/core/src/parser/arrow.ts) | [SPEC-VIEW-002](#spec-view-002) |
| [packages/core/src/parser/parse.ts](../../packages/core/src/parser/parse.ts) | [SPEC-MOVE-002](#spec-move-002)、[SPEC-VIEW-001](#spec-view-001)、[SPEC-VIEW-002](#spec-view-002)、[SPEC-VIEW-003](#spec-view-003)、[SPEC-VIEW-004](#spec-view-004)、[SPEC-VIEW-007](#spec-view-007)、[SPEC-VIEW-009](#spec-view-009)、[SPEC-VIEW-013](#spec-view-013)、[SPEC-VIEW-014](#spec-view-014) |
| [packages/core/src/parser/raw-blocks.ts](../../packages/core/src/parser/raw-blocks.ts) | [SPEC-VIEW-006](#spec-view-006) |
| [packages/core/src/parser/sequence.ts](../../packages/core/src/parser/sequence.ts) | [SPEC-VIEW-010](#spec-view-010) |
| [packages/core/src/parser/targets.ts](../../packages/core/src/parser/targets.ts) | [SPEC-EDIT-009](#spec-edit-009)、[SPEC-EDIT-013](#spec-edit-013) |
| [packages/core/src/places.ts](../../packages/core/src/places.ts) | [SPEC-SYNC-005](#spec-sync-005)、[SPEC-SYNC-006](#spec-sync-006) |
| [packages/core/src/read-diagram.ts](../../packages/core/src/read-diagram.ts) | [SPEC-ACT-001](#spec-act-001)、[SPEC-COMP-001](#spec-comp-001)、[SPEC-SEQ-001](#spec-seq-001)、[SPEC-STATE-001](#spec-state-001) |
| [packages/core/src/sequence/edit.ts](../../packages/core/src/sequence/edit.ts) | [SPEC-SAFE-002](#spec-safe-002)、[SPEC-SEQ-008](#spec-seq-008)、[SPEC-SEQ-009](#spec-seq-009)、[SPEC-SEQ-013](#spec-seq-013)、[SPEC-SEQ-014](#spec-seq-014)、[SPEC-SEQ-015](#spec-seq-015)、[SPEC-SEQ-016](#spec-seq-016)、[SPEC-SEQ-018](#spec-seq-018)、[SPEC-SEQ-019](#spec-seq-019) |
| [packages/core/src/sequence/layout.ts](../../packages/core/src/sequence/layout.ts) | [SPEC-SEQ-003](#spec-seq-003)、[SPEC-SEQ-004](#spec-seq-004)、[SPEC-SEQ-006](#spec-seq-006)、[SPEC-SEQ-007](#spec-seq-007)、[SPEC-SEQ-010](#spec-seq-010)、[SPEC-SEQ-011](#spec-seq-011)、[SPEC-SEQ-012](#spec-seq-012)、[SPEC-SEQ-014](#spec-seq-014) |
| [packages/core/src/sequence/read.ts](../../packages/core/src/sequence/read.ts) | [SPEC-SEQ-002](#spec-seq-002)、[SPEC-SEQ-003](#spec-seq-003)、[SPEC-SEQ-004](#spec-seq-004)、[SPEC-SEQ-005](#spec-seq-005)、[SPEC-SEQ-007](#spec-seq-007)、[SPEC-SEQ-010](#spec-seq-010)、[SPEC-SEQ-011](#spec-seq-011)、[SPEC-SEQ-012](#spec-seq-012) |
| [packages/core/src/serializer/check.ts](../../packages/core/src/serializer/check.ts) | [SPEC-SAFE-002](#spec-safe-002) |
| [packages/core/src/serializer/container-edits.ts](../../packages/core/src/serializer/container-edits.ts) | [SPEC-ACT-015](#spec-act-015)、[SPEC-COMP-017](#spec-comp-017)、[SPEC-EDIT-006](#spec-edit-006)、[SPEC-STATE-016](#spec-state-016) |
| [packages/core/src/serializer/edge-edits.ts](../../packages/core/src/serializer/edge-edits.ts) | [SPEC-EDIT-004](#spec-edit-004)、[SPEC-EDIT-005](#spec-edit-005)、[SPEC-EDIT-010](#spec-edit-010)、[SPEC-EDIT-012](#spec-edit-012) |
| [packages/core/src/serializer/node-edits.ts](../../packages/core/src/serializer/node-edits.ts) | [SPEC-EDIT-001](#spec-edit-001)、[SPEC-EDIT-002](#spec-edit-002)、[SPEC-EDIT-003](#spec-edit-003)、[SPEC-EDIT-009](#spec-edit-009)、[SPEC-EDIT-011](#spec-edit-011)、[SPEC-SAFE-003](#spec-safe-003)、[SPEC-SAFE-004](#spec-safe-004) |
| [packages/core/src/serializer/package-edits.ts](../../packages/core/src/serializer/package-edits.ts) | [SPEC-EDIT-006](#spec-edit-006)、[SPEC-SAFE-003](#spec-safe-003) |
| [packages/core/src/serializer/parent-edits.ts](../../packages/core/src/serializer/parent-edits.ts) | [SPEC-EDIT-012](#spec-edit-012) |
| [packages/core/src/serializer/plan-edit.ts](../../packages/core/src/serializer/plan-edit.ts) | [SPEC-EDIT-006](#spec-edit-006)、[SPEC-SAFE-002](#spec-safe-002)、[SPEC-SAFE-005](#spec-safe-005) |
| [packages/core/src/serializer/position-edits.ts](../../packages/core/src/serializer/position-edits.ts) | [SPEC-MOVE-002](#spec-move-002) |
| [packages/core/src/serializer/remove-edits.ts](../../packages/core/src/serializer/remove-edits.ts) | [SPEC-EDIT-007](#spec-edit-007)、[SPEC-EDIT-013](#spec-edit-013)、[SPEC-SAFE-003](#spec-safe-003) |
| [packages/core/src/serializer/text-edit.ts](../../packages/core/src/serializer/text-edit.ts) | [SPEC-HIST-003](#spec-hist-003)、[SPEC-SAFE-001](#spec-safe-001) |
| [packages/core/src/state/edit.ts](../../packages/core/src/state/edit.ts) | [SPEC-SAFE-002](#spec-safe-002)、[SPEC-STATE-008](#spec-state-008)、[SPEC-STATE-010](#spec-state-010)、[SPEC-STATE-011](#spec-state-011)、[SPEC-STATE-012](#spec-state-012)、[SPEC-STATE-013](#spec-state-013)、[SPEC-STATE-014](#spec-state-014)、[SPEC-STATE-016](#spec-state-016) |
| [packages/core/src/state/layout.ts](../../packages/core/src/state/layout.ts) | [SPEC-STATE-007](#spec-state-007)、[SPEC-STATE-009](#spec-state-009)、[SPEC-STATE-014](#spec-state-014) |
| [packages/core/src/state/read.ts](../../packages/core/src/state/read.ts) | [SPEC-STATE-002](#spec-state-002)、[SPEC-STATE-003](#spec-state-003)、[SPEC-STATE-004](#spec-state-004)、[SPEC-STATE-005](#spec-state-005)、[SPEC-STATE-006](#spec-state-006)、[SPEC-STATE-009](#spec-state-009) |
| [packages/core/src/text.ts](../../packages/core/src/text.ts) | [SPEC-LANG-001](#spec-lang-001)、[SPEC-LANG-003](#spec-lang-003) |
| [packages/vscode-extension/src/auto-open.ts](../../packages/vscode-extension/src/auto-open.ts) | [SPEC-VSC-006](#spec-vsc-006)、[SPEC-VSC-007](#spec-vsc-007) |
| [packages/vscode-extension/src/document-sync.ts](../../packages/vscode-extension/src/document-sync.ts) | [SPEC-SYNC-001](#spec-sync-001)、[SPEC-SYNC-002](#spec-sync-002)、[SPEC-SYNC-004](#spec-sync-004) |
| [packages/vscode-extension/src/editor-provider.ts](../../packages/vscode-extension/src/editor-provider.ts) | [SPEC-HIST-001](#spec-hist-001)、[SPEC-HIST-002](#spec-hist-002)、[SPEC-LANG-001](#spec-lang-001)、[SPEC-SYNC-001](#spec-sync-001)、[SPEC-SYNC-006](#spec-sync-006)、[SPEC-VIEW-015](#spec-view-015)、[SPEC-VIEW-016](#spec-view-016)、[SPEC-VIEW-017](#spec-view-017) |
| [packages/vscode-extension/src/highlight.ts](../../packages/vscode-extension/src/highlight.ts) | [SPEC-SYNC-005](#spec-sync-005) |
| [packages/vscode-extension/src/open-beside.ts](../../packages/vscode-extension/src/open-beside.ts) | [SPEC-VSC-002](#spec-vsc-002)、[SPEC-VSC-003](#spec-vsc-003)、[SPEC-VSC-005](#spec-vsc-005)、[SPEC-VSC-006](#spec-vsc-006) |
| [packages/vscode-extension/src/theme.ts](../../packages/vscode-extension/src/theme.ts) | [SPEC-VIEW-016](#spec-view-016) |
| [packages/webview/src/App.tsx](../../packages/webview/src/App.tsx) | [SPEC-CHECK-004](#spec-check-004)、[SPEC-EDIT-008](#spec-edit-008)、[SPEC-HIST-001](#spec-hist-001)、[SPEC-HIST-002](#spec-hist-002)、[SPEC-VIEW-007](#spec-view-007)、[SPEC-VIEW-009](#spec-view-009)、[SPEC-VIEW-011](#spec-view-011) |
| [packages/webview/src/activity/ActivityBar.tsx](../../packages/webview/src/activity/ActivityBar.tsx) | [SPEC-ACT-010](#spec-act-010) |
| [packages/webview/src/activity/ActivityDiagram.tsx](../../packages/webview/src/activity/ActivityDiagram.tsx) | [SPEC-ACT-002](#spec-act-002)、[SPEC-ACT-003](#spec-act-003)、[SPEC-ACT-004](#spec-act-004)、[SPEC-ACT-005](#spec-act-005)、[SPEC-ACT-007](#spec-act-007)、[SPEC-ACT-009](#spec-act-009)、[SPEC-ACT-011](#spec-act-011)、[SPEC-ACT-014](#spec-act-014) |
| [packages/webview/src/component/ComponentBar.tsx](../../packages/webview/src/component/ComponentBar.tsx) | [SPEC-COMP-009](#spec-comp-009)、[SPEC-COMP-012](#spec-comp-012)、[SPEC-COMP-014](#spec-comp-014)、[SPEC-COMP-016](#spec-comp-016) |
| [packages/webview/src/component/ComponentDiagram.tsx](../../packages/webview/src/component/ComponentDiagram.tsx) | [SPEC-COMP-002](#spec-comp-002)、[SPEC-COMP-003](#spec-comp-003)、[SPEC-COMP-004](#spec-comp-004)、[SPEC-COMP-010](#spec-comp-010)、[SPEC-COMP-011](#spec-comp-011)、[SPEC-COMP-014](#spec-comp-014)、[SPEC-COMP-015](#spec-comp-015) |
| [packages/webview/src/component/link-path.ts](../../packages/webview/src/component/link-path.ts) | [SPEC-COMP-004](#spec-comp-004)、[SPEC-COMP-006](#spec-comp-006) |
| [packages/webview/src/component/shapes.tsx](../../packages/webview/src/component/shapes.tsx) | [SPEC-COMP-002](#spec-comp-002)、[SPEC-COMP-003](#spec-comp-003)、[SPEC-COMP-004](#spec-comp-004)、[SPEC-COMP-015](#spec-comp-015) |
| [packages/webview/src/diagram/ClassNode.tsx](../../packages/webview/src/diagram/ClassNode.tsx) | [SPEC-EDIT-002](#spec-edit-002)、[SPEC-EDIT-003](#spec-edit-003)、[SPEC-EDIT-011](#spec-edit-011)、[SPEC-VIEW-001](#spec-view-001)、[SPEC-VIEW-018](#spec-view-018) |
| [packages/webview/src/diagram/Diagram.tsx](../../packages/webview/src/diagram/Diagram.tsx) | [SPEC-EDIT-004](#spec-edit-004)、[SPEC-MOVE-002](#spec-move-002) |
| [packages/webview/src/diagram/PackageNode.tsx](../../packages/webview/src/diagram/PackageNode.tsx) | [SPEC-VIEW-003](#spec-view-003) |
| [packages/webview/src/diagram/PointedView.tsx](../../packages/webview/src/diagram/PointedView.tsx) | [SPEC-SYNC-006](#spec-sync-006) |
| [packages/webview/src/diagram/RelationEdge.tsx](../../packages/webview/src/diagram/RelationEdge.tsx) | [SPEC-EDIT-005](#spec-edit-005)、[SPEC-VIEW-002](#spec-view-002) |
| [packages/webview/src/diagram/SelectionBar.tsx](../../packages/webview/src/diagram/SelectionBar.tsx) | [SPEC-ACT-015](#spec-act-015)、[SPEC-COMP-016](#spec-comp-016)、[SPEC-COMP-017](#spec-comp-017)、[SPEC-EDIT-003](#spec-edit-003)、[SPEC-EDIT-005](#spec-edit-005)、[SPEC-EDIT-006](#spec-edit-006)、[SPEC-EDIT-010](#spec-edit-010)、[SPEC-EDIT-011](#spec-edit-011)、[SPEC-EDIT-012](#spec-edit-012)、[SPEC-STATE-016](#spec-state-016)、[SPEC-VIEW-005](#spec-view-005) |
| [packages/webview/src/diagram/ThemeButton.tsx](../../packages/webview/src/diagram/ThemeButton.tsx) | [SPEC-VIEW-016](#spec-view-016) |
| [packages/webview/src/diagram/Toolbar.tsx](../../packages/webview/src/diagram/Toolbar.tsx) | [SPEC-EDIT-001](#spec-edit-001)、[SPEC-EDIT-004](#spec-edit-004)、[SPEC-EDIT-010](#spec-edit-010)、[SPEC-EDIT-011](#spec-edit-011) |
| [packages/webview/src/diagram/aria-labels.ts](../../packages/webview/src/diagram/aria-labels.ts) | [SPEC-LANG-002](#spec-lang-002) |
| [packages/webview/src/diagram/bar-place.ts](../../packages/webview/src/diagram/bar-place.ts) | [SPEC-COMP-016](#spec-comp-016)、[SPEC-VIEW-005](#spec-view-005) |
| [packages/webview/src/diagram/detour.ts](../../packages/webview/src/diagram/detour.ts) | [SPEC-MOVE-005](#spec-move-005) |
| [packages/webview/src/diagram/edge-path.ts](../../packages/webview/src/diagram/edge-path.ts) | [SPEC-MOVE-004](#spec-move-004)、[SPEC-MOVE-005](#spec-move-005)、[SPEC-VIEW-005](#spec-view-005) |
| [packages/webview/src/diagram/flow-items.ts](../../packages/webview/src/diagram/flow-items.ts) | [SPEC-MOVE-003](#spec-move-003) |
| [packages/webview/src/diagram/method-text.ts](../../packages/webview/src/diagram/method-text.ts) | [SPEC-EDIT-003](#spec-edit-003) |
| [packages/webview/src/diagram/node-size.ts](../../packages/webview/src/diagram/node-size.ts) | [SPEC-VIEW-005](#spec-view-005)、[SPEC-VIEW-018](#spec-view-018) |
| [packages/webview/src/language.ts](../../packages/webview/src/language.ts) | [SPEC-LANG-001](#spec-lang-001)、[SPEC-LANG-002](#spec-lang-002) |
| [packages/webview/src/main.tsx](../../packages/webview/src/main.tsx) | [SPEC-VIEW-015](#spec-view-015) |
| [packages/webview/src/mock/code-editor.ts](../../packages/webview/src/mock/code-editor.ts) | [SPEC-SYNC-005](#spec-sync-005)、[SPEC-SYNC-006](#spec-sync-006) |
| [packages/webview/src/mock/plantuml-language.ts](../../packages/webview/src/mock/plantuml-language.ts) | [SPEC-SYNC-007](#spec-sync-007) |
| [packages/webview/src/preview/Preview.tsx](../../packages/webview/src/preview/Preview.tsx) | [SPEC-CHECK-001](#spec-check-001)、[SPEC-CHECK-002](#spec-check-002)、[SPEC-CHECK-004](#spec-check-004) |
| [packages/webview/src/preview/notes.ts](../../packages/webview/src/preview/notes.ts) | [SPEC-CHECK-003](#spec-check-003) |
| [packages/webview/src/preview/plantuml.ts](../../packages/webview/src/preview/plantuml.ts) | [SPEC-CHECK-001](#spec-check-001)、[SPEC-CHECK-005](#spec-check-005)、[SPEC-CHECK-006](#spec-check-006) |
| [packages/webview/src/sequence/SequenceBar.tsx](../../packages/webview/src/sequence/SequenceBar.tsx) | [SPEC-SEQ-008](#spec-seq-008)、[SPEC-SEQ-013](#spec-seq-013)、[SPEC-SEQ-014](#spec-seq-014) |
| [packages/webview/src/sequence/SequenceDiagram.tsx](../../packages/webview/src/sequence/SequenceDiagram.tsx) | [SPEC-ACT-008](#spec-act-008)、[SPEC-COMP-008](#spec-comp-008)、[SPEC-SEQ-002](#spec-seq-002)、[SPEC-SEQ-003](#spec-seq-003)、[SPEC-SEQ-004](#spec-seq-004)、[SPEC-SEQ-005](#spec-seq-005)、[SPEC-SEQ-008](#spec-seq-008)、[SPEC-SEQ-010](#spec-seq-010)、[SPEC-SEQ-011](#spec-seq-011)、[SPEC-SEQ-013](#spec-seq-013)、[SPEC-SEQ-020](#spec-seq-020)、[SPEC-STATE-006](#spec-state-006) |
| [packages/webview/src/sequence/lifelines.tsx](../../packages/webview/src/sequence/lifelines.tsx) | [SPEC-SEQ-014](#spec-seq-014) |
| [packages/webview/src/sequence/reorder.tsx](../../packages/webview/src/sequence/reorder.tsx) | [SPEC-SEQ-009](#spec-seq-009)、[SPEC-SEQ-018](#spec-seq-018) |
| [packages/webview/src/state/NoteBox.tsx](../../packages/webview/src/state/NoteBox.tsx) | [SPEC-COMP-007](#spec-comp-007)、[SPEC-STATE-009](#spec-state-009) |
| [packages/webview/src/state/StateBar.tsx](../../packages/webview/src/state/StateBar.tsx) | [SPEC-STATE-008](#spec-state-008)、[SPEC-STATE-011](#spec-state-011) |
| [packages/webview/src/state/StateDiagram.tsx](../../packages/webview/src/state/StateDiagram.tsx) | [SPEC-STATE-002](#spec-state-002)、[SPEC-STATE-003](#spec-state-003)、[SPEC-STATE-004](#spec-state-004)、[SPEC-STATE-005](#spec-state-005)、[SPEC-STATE-010](#spec-state-010)、[SPEC-STATE-011](#spec-state-011)、[SPEC-STATE-012](#spec-state-012)、[SPEC-STATE-014](#spec-state-014)、[SPEC-STATE-015](#spec-state-015) |
| [packages/webview/src/state/route.ts](../../packages/webview/src/state/route.ts) | [SPEC-STATE-003](#spec-state-003)、[SPEC-STATE-007](#spec-state-007) |
| [packages/webview/src/store/context.ts](../../packages/webview/src/store/context.ts) | [SPEC-SYNC-006](#spec-sync-006) |
| [packages/webview/src/store/editor-store.ts](../../packages/webview/src/store/editor-store.ts) | [SPEC-ACT-010](#spec-act-010)、[SPEC-ACT-012](#spec-act-012)、[SPEC-ACT-015](#spec-act-015)、[SPEC-CHECK-002](#spec-check-002)、[SPEC-COMP-009](#spec-comp-009)、[SPEC-COMP-010](#spec-comp-010)、[SPEC-COMP-011](#spec-comp-011)、[SPEC-COMP-014](#spec-comp-014)、[SPEC-COMP-017](#spec-comp-017)、[SPEC-EDIT-001](#spec-edit-001)、[SPEC-EDIT-006](#spec-edit-006)、[SPEC-HIST-003](#spec-hist-003)、[SPEC-SEQ-008](#spec-seq-008)、[SPEC-SEQ-009](#spec-seq-009)、[SPEC-SEQ-014](#spec-seq-014)、[SPEC-SEQ-018](#spec-seq-018)、[SPEC-STATE-008](#spec-state-008)、[SPEC-STATE-010](#spec-state-010)、[SPEC-STATE-011](#spec-state-011)、[SPEC-STATE-014](#spec-state-014)、[SPEC-STATE-016](#spec-state-016)、[SPEC-SYNC-005](#spec-sync-005)、[SPEC-SYNC-006](#spec-sync-006)、[SPEC-VIEW-007](#spec-view-007) |
| [packages/webview/src/store/link.ts](../../packages/webview/src/store/link.ts) | [SPEC-HIST-003](#spec-hist-003)、[SPEC-SYNC-002](#spec-sync-002)、[SPEC-SYNC-003](#spec-sync-003) |
| [spec/tools/documents.ts](../../spec/tools/documents.ts) | [SPEC-ARCH-004](#spec-arch-004) |
| [spec/tools/pages.ts](../../spec/tools/pages.ts) | [SPEC-ARCH-003](#spec-arch-003)、[SPEC-ARCH-005](#spec-arch-005) |
| [spec/tools/release.ts](../../spec/tools/release.ts) | [SPEC-ARCH-006](#spec-arch-006)、[SPEC-ARCH-007](#spec-arch-007) |
| [spec/tools/trace.ts](../../spec/tools/trace.ts) | [SPEC-ARCH-002](#spec-arch-002) |
