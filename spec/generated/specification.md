<!-- spec/usdm/*.yaml と、コードの印から `just trace` で生成する。直接編集しない。 -->

# 仕様書 — Canvext for PlantUML

[要求仕様書](requirements-spec.md)の仕様を 1 件ずつ取り出し、上位の要求・種別・検証の方法をまとめる。

- **種別**: 「機能」は、実装とテストの両方が必要。「制約」は構造や性質の決まりで、テストだけが必要
- **検証**: 確かめているテストの ID の数。レベルの意味は[テスト設計書](../../docs/design/test-design.md)にある

## 定数

| 名前 | 値 | 単位 | 内容 | グループ |
|---|---|---|---|---|
| `node_gap` | 50 | px | 自動で並べるときの、同じ段のクラスの間隔 | MOVE |
| `rank_gap` | 100 | px | 自動で並べるときの、段と段の間隔 | MOVE |
| `redraw_delay` | 150 | ms | 本文の入力が止まってから、図を作り直すまでの時間 | SYNC |

## VIEW — 図の表示

| 仕様 | 内容 | 上位の要求 | 種別 | 検証 | 状態 |
|---|---|---|---|---|---|
| <a id="spec-view-001"></a>**[SPEC-VIEW-001](traceability-matrix.md#spec-view-001)** | クラスとインターフェースの、名前・種類・ステレオタイプ・メンバーを、区切りのある箱で表示する | [REQ-VIEW-01](requirements-spec.md#view) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-view-002"></a>**[SPEC-VIEW-002](traceability-matrix.md#spec-view-002)** | 関係線を、種類ごとの先の形・実線と点線・多重度・ラベルと一緒に表示する | [REQ-VIEW-01](requirements-spec.md#view) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-view-003"></a>**[SPEC-VIEW-003](traceability-matrix.md#spec-view-003)** | package を、中のクラスを囲む、左上のタブに名前を書いた枠で表示する | [REQ-VIEW-01](requirements-spec.md#view) | 機能 | UT 2、ST 2 | ✅ 実装済 |
| <a id="spec-view-004"></a>**[SPEC-VIEW-004](traceability-matrix.md#spec-view-004)** | entity・annotation などと、2 階層目以降の package、namespace の中は表示だけにし、図から変えようとすると理由を出す | [REQ-VIEW-01](requirements-spec.md#view) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-view-005"></a>**[SPEC-VIEW-005](traceability-matrix.md#spec-view-005)** | 文字は箱からはみ出さず、多重度・ラベル・操作の欄は互いに重ならず、画面からもはみ出さない | [REQ-VIEW-01](requirements-spec.md#view) | 機能 | UT 3、ST 7 | ✅ 実装済 |
| <a id="spec-view-006"></a>**[SPEC-VIEW-006](traceability-matrix.md#spec-view-006)** | skinparam・!include・コメント・メモ・題名などの中身を、クラスや線と取り違えない | [REQ-VIEW-01](requirements-spec.md#view) | 機能 | UT 1 | ✅ 実装済 |
| <a id="spec-view-018"></a>**[SPEC-VIEW-018](traceability-matrix.md#spec-view-018)** | UML 2.5.1 の表記に合わせ、抽象クラスの名前を斜体にし、enum を «enumeration» とし、属性と操作の区画を線で分け、静的なメンバーの名前に下線を引く。{static} などの指定は、文字のまま出さない | [REQ-VIEW-01](requirements-spec.md#view) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-view-007"></a>**[SPEC-VIEW-007](traceability-matrix.md#spec-view-007)** | 正しく読めない間は、直前の図を薄く残して図からの操作を止め、理由を出す。直ると続けられる | [REQ-VIEW-02](requirements-spec.md#view) | 機能 | UT 2、ST 2 | ✅ 実装済 |
| <a id="spec-view-008"></a>**[SPEC-VIEW-008](traceability-matrix.md#spec-view-008)** | どんな本文でも、解析が途中で失敗したり、終わらなくなったりしない | [REQ-VIEW-02](requirements-spec.md#view) | 制約 | UT 2 | ✅ 実装済 |
| <a id="spec-view-009"></a>**[SPEC-VIEW-009](traceability-matrix.md#spec-view-009)** | クラス図・シーケンス図・アクティビティ図・状態遷移図・コンポーネント図以外の図は、図にせずに理由を出す | [REQ-VIEW-03](requirements-spec.md#view) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-view-010"></a>**[SPEC-VIEW-010](traceability-matrix.md#spec-view-010)** | PlantUML がシーケンス図とみなす本文は、線だけのものも見分け、クラス図として見せない | [REQ-VIEW-03](requirements-spec.md#view) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-view-013"></a>**[SPEC-VIEW-013](traceability-matrix.md#spec-view-013)** | 名前だけを書いた宣言と extends・implements は、いつもそれを書いた package のクラスを指す。線と、宣言の外に書いたメンバーは、その行までに書いた同じ package のクラス、なければほかに 1 つだけあるクラスを指し、どちらもなければその package にクラスを作る。`P.Foo` は、先に書いた package P のクラスを指す | [REQ-VIEW-05](requirements-spec.md#view) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-view-014"></a>**[SPEC-VIEW-014](traceability-matrix.md#spec-view-014)** | 同じ名前のクラスがいくつもあれば、位置だけを別々に動かして保存できる。名前や線などは、理由を出して、図からは変えさせない | [REQ-VIEW-05](requirements-spec.md#view) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-view-011"></a>**[SPEC-VIEW-011](traceability-matrix.md#spec-view-011)** | VS Code のテーマに合わせて、明るい配色と暗い配色を切り替える。テーマを変えると、開いている図もすぐに変わる。ブラウザ版では、OS の設定に合わせる | [REQ-VIEW-04](requirements-spec.md#view) | 機能 | ST 4 | ✅ 実装済 |
| <a id="spec-view-012"></a>**[SPEC-VIEW-012](traceability-matrix.md#spec-view-012)** | どちらの配色でも、文字と背景のコントラスト比を 4.5 以上にする。使えないボタンの文字は除く | [REQ-VIEW-04](requirements-spec.md#view) | 制約 | ST 3 | ✅ 実装済 |
| <a id="spec-view-015"></a>**[SPEC-VIEW-015](traceability-matrix.md#spec-view-015)** | VS Code の設定 canvextPlantuml.theme で、図の配色を、テーマに合わせる・いつも明るい・いつも暗いから選べる。設定を変えると、開いている図もすぐに変わる | [REQ-VIEW-04](requirements-spec.md#view) | 機能 | ST 2 | ✅ 実装済 |
| <a id="spec-view-016"></a>**[SPEC-VIEW-016](traceability-matrix.md#spec-view-016)** | 図の上の欄のボタンで、図の明暗を切り替えられる。選んだ配色は設定に残り、VS Code のテーマと同じ明暗になれば、テーマに合わせる設定に戻す。ブラウザ版では、コード欄の明暗も一緒に変え、開いている間だけ覚える | [REQ-VIEW-04](requirements-spec.md#view) | 機能 | UT 1、ST 4 | ✅ 実装済 |
| <a id="spec-view-017"></a>**[SPEC-VIEW-017](traceability-matrix.md#spec-view-017)** | 選んだ配色を設定に書けなくても、図の明暗はその場で変え、設定が変わるか VS Code を閉じるまで保つ。拡張機能を更新した直後で VS Code が設定の項目を知らないときは、ウィンドウの再読み込みを案内する | [REQ-VIEW-04](requirements-spec.md#view) | 機能 | ST 1 | ✅ 実装済 |

## CHECK — PlantUML での確認

| 仕様 | 内容 | 上位の要求 | 種別 | 検証 | 状態 |
|---|---|---|---|---|---|
| <a id="spec-check-001"></a>**[SPEC-CHECK-001](traceability-matrix.md#spec-check-001)** | 図の上の「PlantUML で確認」を押すと、今の本文を本物の PlantUML で描いて見せる。図にできない本文や誤りのある本文でも開け、PlantUML の示す誤りが見られる | [REQ-CHECK-01](requirements-spec.md#check) | 機能 | ST 3 | ✅ 実装済 |
| <a id="spec-check-002"></a>**[SPEC-CHECK-002](traceability-matrix.md#spec-check-002)** | 確認の画面を開いている間に本文が変わると、描き直す | [REQ-CHECK-01](requirements-spec.md#check) | 機能 | ST 2 | ✅ 実装済 |
| <a id="spec-check-003"></a>**[SPEC-CHECK-003](traceability-matrix.md#spec-check-003)** | 動かした位置が反映されないときと、ほかのファイルを読む !include があるときは、そのことを知らせる | [REQ-CHECK-01](requirements-spec.md#check) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-check-004"></a>**[SPEC-CHECK-004](traceability-matrix.md#spec-check-004)** | 確認の画面を開いている間のキー操作は、後ろの図に効かせない。Escape か「閉じる」で閉じる | [REQ-CHECK-01](requirements-spec.md#check) | 機能 | ST 1 | ✅ 実装済 |
| <a id="spec-check-005"></a>**[SPEC-CHECK-005](traceability-matrix.md#spec-check-005)** | Java もサーバーも使わず、外部と通信しない。描く部品は、はじめて使うときに読み込む | [REQ-CHECK-01](requirements-spec.md#check) | 制約 | ST 3 | ✅ 実装済 |
| <a id="spec-check-006"></a>**[SPEC-CHECK-006](traceability-matrix.md#spec-check-006)** | 提供インタフェースを丸で、要求インタフェースを、書いた側を向いた受け口の弧で描く。Java で動く PlantUML と同じ見え方にする | [REQ-CHECK-01](requirements-spec.md#check) | 機能 | ST 1 | ✅ 実装済 |

## EDIT — 図からの編集

| 仕様 | 内容 | 上位の要求 | 種別 | 検証 | 状態 |
|---|---|---|---|---|---|
| <a id="spec-edit-001"></a>**[SPEC-EDIT-001](traceability-matrix.md#spec-edit-001)** | 図の上の欄からクラスとインターフェースを足すと、そのまま名前を付けられる | [REQ-EDIT-01](requirements-spec.md#edit) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-edit-002"></a>**[SPEC-EDIT-002](traceability-matrix.md#spec-edit-002)** | 名前を変えると、宣言・関係線・座標など、本文に書いたすべての場所が変わる。別名（as）があれば、表示名だけを変える | [REQ-EDIT-01](requirements-spec.md#edit) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-edit-003"></a>**[SPEC-EDIT-003](traceability-matrix.md#spec-edit-003)** | メンバーを足し、変え、消せる。クラスの中と、A : +x のどちらの書き方でも、書いてある場所で直す。属性とメソッドは別のボタンから足し、メソッドにかっこがなければ補う | [REQ-EDIT-01](requirements-spec.md#edit) | 機能 | UT 2、ST 2 | ✅ 実装済 |
| <a id="spec-edit-004"></a>**[SPEC-EDIT-004](traceability-matrix.md#spec-edit-004)** | クラスの縁のつまみから別のクラスへドラッグすると、選んでおいた種類の線でつながる | [REQ-EDIT-02](requirements-spec.md#edit) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-edit-005"></a>**[SPEC-EDIT-005](traceability-matrix.md#spec-edit-005)** | 線の種類とラベルを変えられる。色・向きの指定・多重度は残る | [REQ-EDIT-02](requirements-spec.md#edit) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-edit-006"></a>**[SPEC-EDIT-006](traceability-matrix.md#spec-edit-006)** | 選んだクラスを新しい package で囲み、今ある package に入れ、外へ出し、名前を変えられる。消すときは、package だけを消して中身を残すか、中身ごと消すかを選べる。Delete キーでは中身ごと消す | [REQ-EDIT-03](requirements-spec.md#edit) | 機能 | UT 3、ST 2 | ✅ 実装済 |
| <a id="spec-edit-007"></a>**[SPEC-EDIT-007](traceability-matrix.md#spec-edit-007)** | クラスを消すと、つながる線・A : +x の行・座標も消える。線にだけ現れるもう一方のクラスは、宣言にして残す | [REQ-EDIT-04](requirements-spec.md#edit) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-edit-008"></a>**[SPEC-EDIT-008](traceability-matrix.md#spec-edit-008)** | Tab でクラスを選び、F2 で名前を変え、Delete で消し、Escape で選択を外せる | [REQ-EDIT-05](requirements-spec.md#edit) | 機能 | ST 1 | ✅ 実装済 |
| <a id="spec-edit-009"></a>**[SPEC-EDIT-009](traceability-matrix.md#spec-edit-009)** | クラスの名前を変えると、そのクラスを指す note・hide・show・remove・restore の行の名前も変わる。メモの文は変えない | [REQ-EDIT-06](requirements-spec.md#edit) | 機能 | UT 1 | ✅ 実装済 |
| <a id="spec-edit-013"></a>**[SPEC-EDIT-013](traceability-matrix.md#spec-edit-013)** | クラスを消すと、そのクラスを指す note・hide・show・remove・restore も、何行にもわたるメモを含めて消える。of のないメモは、すぐ前のクラスかメモに付くとみなす | [REQ-EDIT-06](requirements-spec.md#edit) | 機能 | UT 1 | ✅ 実装済 |
| <a id="spec-edit-010"></a>**[SPEC-EDIT-010](traceability-matrix.md#spec-edit-010)** | つなぐ線と、線の種類の変更で、関連・依存・継承・実装・集約・コンポジションを選べる。集約とコンポジションでは、引き始めたクラスがひし形の側（全体の側）になる | [REQ-EDIT-07](requirements-spec.md#edit) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-edit-011"></a>**[SPEC-EDIT-011](traceability-matrix.md#spec-edit-011)** | enum と abstract class を足し、名前とメンバーを変えられる。クラスを選んで、クラス・インターフェース・抽象クラス・enum の種類を変えると、宣言の種類を表す語だけが変わる | [REQ-EDIT-08](requirements-spec.md#edit) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-edit-012"></a>**[SPEC-EDIT-012](traceability-matrix.md#spec-edit-012)** | 宣言に書いた線を消すと、その名前だけが宣言から消え、種類を変えると extends と implements が入れ替わる。ラベルを付けるなど、宣言に書けない変更は、理由を出して断る | [REQ-EDIT-09](requirements-spec.md#edit) | 機能 | UT 1、ST 1 | ✅ 実装済 |

## SEQ — シーケンス図

| 仕様 | 内容 | 上位の要求 | 種別 | 検証 | 状態 |
|---|---|---|---|---|---|
| <a id="spec-seq-001"></a>**[SPEC-SEQ-001](traceability-matrix.md#spec-seq-001)** | PlantUML と同じく、すべての行がシーケンス図として読める本文をシーケンス図とみなす。書きかけの行があっても、クラス図に切り替わらない | [REQ-SEQ-01](requirements-spec.md#seq) | 機能 | UT 1、ST 2 | ✅ 実装済 |
| <a id="spec-seq-002"></a>**[SPEC-SEQ-002](traceability-matrix.md#spec-seq-002)** | 参加者の種類と表示名を、宣言か、はじめに現れた順に表示する。order があれば、それに従う | [REQ-SEQ-01](requirements-spec.md#seq) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-seq-003"></a>**[SPEC-SEQ-003](traceability-matrix.md#spec-seq-003)** | メッセージを、実線と破線・先の形・向き・文・autonumber の番号と一緒に表示する。自分への、図の外との、return のメッセージも出す | [REQ-SEQ-01](requirements-spec.md#seq) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-seq-020"></a>**[SPEC-SEQ-020](traceability-matrix.md#spec-seq-020)** | UML 2.5.1 の表記に合わせ、参加者と枠を、角の丸くない箱で表示する | [REQ-SEQ-01](requirements-spec.md#seq) | 機能 | ST 1 | ✅ 実装済 |
| <a id="spec-seq-004"></a>**[SPEC-SEQ-004](traceability-matrix.md#spec-seq-004)** | 区切り（==）・時間の経過（...）・すき間（\|\|\|）を表示する | [REQ-SEQ-01](requirements-spec.md#seq) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-seq-005"></a>**[SPEC-SEQ-005](traceability-matrix.md#spec-seq-005)** | まだ図に出していない行と、読めない行は、種類と行番号を出してそうと分かるようにする | [REQ-SEQ-01](requirements-spec.md#seq) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-seq-006"></a>**[SPEC-SEQ-006](traceability-matrix.md#spec-seq-006)** | 参加者とメッセージは、文が入る間隔をあけて、書いた順に自動で並べる | [REQ-SEQ-01](requirements-spec.md#seq) | 機能 | UT 1 | ✅ 実装済 |
| <a id="spec-seq-007"></a>**[SPEC-SEQ-007](traceability-matrix.md#spec-seq-007)** | 活性の帯を、重なりも含めて表示する。++・--・autoactivate・return でも変わる。create した参加者は作るメッセージの高さに出し、destroy した所に × を付ける | [REQ-SEQ-02](requirements-spec.md#seq) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-seq-010"></a>**[SPEC-SEQ-010](traceability-matrix.md#spec-seq-010)** | alt・opt・loop・par・break・critical・group の枠を、条件・else の仕切り・入れ子と一緒に、中のものを囲む大きさで表示する | [REQ-SEQ-02](requirements-spec.md#seq) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-seq-011"></a>**[SPEC-SEQ-011](traceability-matrix.md#spec-seq-011)** | メモと ref を、付けた相手の横か上に、ほかのメモやメッセージの文と重ならないように表示する | [REQ-SEQ-02](requirements-spec.md#seq) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-seq-012"></a>**[SPEC-SEQ-012](traceability-matrix.md#spec-seq-012)** | box の囲みを、見出しと一緒に、中の参加者の後ろに表示する | [REQ-SEQ-02](requirements-spec.md#seq) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-seq-008"></a>**[SPEC-SEQ-008](traceability-matrix.md#spec-seq-008)** | 参加者を、図から足し、名前と種類を変え、消せる。名前を変えると、本文でその参加者を指すところがすべて変わる。別名（as）があれば、表示名だけを変える | [REQ-SEQ-03](requirements-spec.md#seq) | 機能 | UT 2、ST 3 | ✅ 実装済 |
| <a id="spec-seq-013"></a>**[SPEC-SEQ-013](traceability-matrix.md#spec-seq-013)** | メッセージの文と、矢印の種類（実線・破線・細い矢じり・届かない・両向き）を変えられる。向き・色・活性の印は保つ | [REQ-SEQ-03](requirements-spec.md#seq) | 機能 | UT 2、ST 2 | ✅ 実装済 |
| <a id="spec-seq-014"></a>**[SPEC-SEQ-014](traceability-matrix.md#spec-seq-014)** | 参加者の線から線へドラッグすると、その高さに当たる行へメッセージを足す。同じ線の上なら、自分へのメッセージになる。マウスを使わずに、最後へ足すこともできる | [REQ-SEQ-03](requirements-spec.md#seq) | 機能 | UT 1、ST 2 | ✅ 実装済 |
| <a id="spec-seq-015"></a>**[SPEC-SEQ-015](traceability-matrix.md#spec-seq-015)** | 操作のために参加者の並びが変わるか、触っていない参加者が消えるときは、参加者の宣言を足して保つ | [REQ-SEQ-03](requirements-spec.md#seq) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-seq-016"></a>**[SPEC-SEQ-016](traceability-matrix.md#spec-seq-016)** | メッセージを消すと、付いたメモも消す。参加者を消すと、やり取りするメッセージも消す。活性の組やほかの参加者のメモなどに響くときは、行番号を出して断る | [REQ-SEQ-03](requirements-spec.md#seq) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-seq-009"></a>**[SPEC-SEQ-009](traceability-matrix.md#spec-seq-009)** | 参加者を左右にドラッグすると、宣言の順が変わる。宣言がなければ、新しい順で宣言を足す | [REQ-SEQ-04](requirements-spec.md#seq) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-seq-018"></a>**[SPEC-SEQ-018](traceability-matrix.md#spec-seq-018)** | メッセージを上下にドラッグすると、文の順が変わる。付いたメモ・活性・create の行・すぐ上のコメントと、& で並べたメッセージも一緒に動く。図の始まりのすぐ下のコメントは、図の見出しとみなして動かさない。参加者もメッセージも、ドラッグの代わりに、操作の欄のボタンで動かせる | [REQ-SEQ-04](requirements-spec.md#seq) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-seq-019"></a>**[SPEC-SEQ-019](traceability-matrix.md#spec-seq-019)** | 枠・box・活性・create・destroy を出入りするかまたいで意味が変わる並べ替えは、行番号を出して断る。order で並べた参加者も、理由を出して断る | [REQ-SEQ-04](requirements-spec.md#seq) | 機能 | UT 1、ST 1 | ✅ 実装済 |

## STATE — 状態遷移図

| 仕様 | 内容 | 上位の要求 | 種別 | 検証 | 状態 |
|---|---|---|---|---|---|
| <a id="spec-state-001"></a>**[SPEC-STATE-001](traceability-matrix.md#spec-state-001)** | PlantUML と同じく、state の宣言か [*]・[H] があり、クラスや参加者など、ほかの図の要素がない本文を状態遷移図とみなす。書きかけの行があっても、ほかの図に切り替わらない | [REQ-STATE-01](requirements-spec.md#state) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-state-002"></a>**[SPEC-STATE-002](traceability-matrix.md#spec-state-002)** | 状態を、表示名と説明の付いた箱で表示する | [REQ-STATE-01](requirements-spec.md#state) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-state-003"></a>**[SPEC-STATE-003](traceability-matrix.md#spec-state-003)** | 遷移を、向き・文・実線と破線・端の印と一緒に表示する。[*] は、線の元なら開始、先なら終了とし、囲みと領域ごとに分ける | [REQ-STATE-01](requirements-spec.md#state) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-state-004"></a>**[SPEC-STATE-004](traceability-matrix.md#spec-state-004)** | 入れ子の状態を、中の状態を囲む箱で表示し、-- と \|\| で分けた領域を、線で仕切って上下か左右に並べる | [REQ-STATE-01](requirements-spec.md#state) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-state-005"></a>**[SPEC-STATE-005](traceability-matrix.md#spec-state-005)** | 分岐（choice）・並行の始まりと終わり（fork・join）・履歴（[H]・[H*]）・出入り口を、名前の箱とは違う形で表示する | [REQ-STATE-01](requirements-spec.md#state) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-state-006"></a>**[SPEC-STATE-006](traceability-matrix.md#spec-state-006)** | まだ図に出していない行と、読めない行は、種類と行番号を出してそうと分かるようにする | [REQ-STATE-01](requirements-spec.md#state) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-state-007"></a>**[SPEC-STATE-007](traceability-matrix.md#spec-state-007)** | 状態は、互いに重ならず、囲む状態からはみ出さないように自動で並べる。遷移の文が入る間隔をあける | [REQ-STATE-01](requirements-spec.md#state) | 機能 | UT 1 | ✅ 実装済 |
| <a id="spec-state-015"></a>**[SPEC-STATE-015](traceability-matrix.md#spec-state-015)** | UML 2.5.1 の表記に合わせ、遷移の先を、塗りつぶさない開いた矢印にする | [REQ-STATE-01](requirements-spec.md#state) | 機能 | ST 1 | ✅ 実装済 |
| <a id="spec-state-008"></a>**[SPEC-STATE-008](traceability-matrix.md#spec-state-008)** | 状態を、いちばん外側か、選んだ状態の中に足せる | [REQ-STATE-02](requirements-spec.md#state) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-state-010"></a>**[SPEC-STATE-010](traceability-matrix.md#spec-state-010)** | 状態の名前を変えると、本文にあるその名前がすべて変わる。表示名（as）があればそれだけを変え、線に書けない名前は表示名として書く | [REQ-STATE-02](requirements-spec.md#state) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-state-011"></a>**[SPEC-STATE-011](traceability-matrix.md#spec-state-011)** | 状態から状態へドラッグして、遷移を足せる。開始・終了・履歴にもつなげる。別の領域の状態など、PlantUML がエラーにする組では理由を出して断る | [REQ-STATE-02](requirements-spec.md#state) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-state-012"></a>**[SPEC-STATE-012](traceability-matrix.md#spec-state-012)** | 遷移の文を変えられる。空にすると、文を消す | [REQ-STATE-02](requirements-spec.md#state) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-state-013"></a>**[SPEC-STATE-013](traceability-matrix.md#spec-state-013)** | 状態は、中の状態・説明・出入りする遷移・付いたメモごと消せ、遷移だけも消せる。消す行にだけ現れる、ほかの状態は残す。囲みの中にほかの状態のことを書いているなど、安全に消せないときは行番号を出して断る。中に状態のある状態の消すボタンは、中身も消えることを示す | [REQ-STATE-02](requirements-spec.md#state) | 機能 | UT 2、ST 2 | ✅ 実装済 |
| <a id="spec-state-016"></a>**[SPEC-STATE-016](traceability-matrix.md#spec-state-016)** | 囲む状態だけを消し、中の状態と遷移を 1 つ外側へ出せる。動かした状態は見た目の所に残す。囲む状態に遷移やメモが付いているときや、領域に分けているとき、外側の開始や同じ名前の状態と 1 つになってしまうときは、理由を出して断る | [REQ-STATE-02](requirements-spec.md#state) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-state-009"></a>**[SPEC-STATE-009](traceability-matrix.md#spec-state-009)** | 状態に付くメモ、遷移に付くメモ、浮いたメモを、付く相手の近くに表示する。付ける相手を書いていないメモは、PlantUML と同じく、すぐ前に作った状態に付ける | [REQ-STATE-03](requirements-spec.md#state) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-state-014"></a>**[SPEC-STATE-014](traceability-matrix.md#spec-state-014)** | ドラッグした状態の位置を、ファイルの末尾に「' @canvas-pos 名前 x y」のコメントで残し、開き直しても同じ所に出す。囲む状態を動かすと中も一緒に動き、中の状態を動かすと囲みが広がる | [REQ-STATE-03](requirements-spec.md#state) | 機能 | UT 1、ST 1 | ✅ 実装済 |

## ACT — アクティビティ図

| 仕様 | 内容 | 上位の要求 | 種別 | 検証 | 状態 |
|---|---|---|---|---|---|
| <a id="spec-act-001"></a>**[SPEC-ACT-001](traceability-matrix.md#spec-act-001)** | PlantUML と同じく、start・:処理;・if などがあり、クラスや参加者など、ほかの図の要素がない本文をアクティビティ図とみなす。古い書き方（(*) -->）には、対応していないことと直し方を出す | [REQ-ACT-01](requirements-spec.md#act) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-act-002"></a>**[SPEC-ACT-002](traceability-matrix.md#spec-act-002)** | 開始・終了・処理・1 文字の丸を表示する。処理の箱は、文の終わりの文字（; や \| など）で形を変える | [REQ-ACT-01](requirements-spec.md#act) | 機能 | UT 1、ST 2 | ✅ 実装済 |
| <a id="spec-act-003"></a>**[SPEC-ACT-003](traceability-matrix.md#spec-act-003)** | 処理と処理をつなぐ線を、向き・文・実線と破線と一緒に表示する。stop・kill・detach の先へは引かない | [REQ-ACT-01](requirements-spec.md#act) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-act-004"></a>**[SPEC-ACT-004](traceability-matrix.md#spec-act-004)** | 分岐（if・elseif・switch）を、条件から分かれて下で合わさる枝として、繰り返し（while・repeat）を、条件へ戻る線として表示する。break は、繰り返しの外へ出る線にする | [REQ-ACT-01](requirements-spec.md#act) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-act-005"></a>**[SPEC-ACT-005](traceability-matrix.md#spec-act-005)** | 並行（fork・split）を、帯の間に横に並べて表示し、partition や group などの囲みを、見出しの付いた枠で表示する | [REQ-ACT-01](requirements-spec.md#act) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-act-006"></a>**[SPEC-ACT-006](traceability-matrix.md#spec-act-006)** | レーンを、現れた順に左から並べた列で表示し、処理をそのレーンの列に置く。1 つだけなら、列に分けない | [REQ-ACT-01](requirements-spec.md#act) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-act-007"></a>**[SPEC-ACT-007](traceability-matrix.md#spec-act-007)** | メモを、すぐ前の処理の左か右に表示する | [REQ-ACT-01](requirements-spec.md#act) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-act-008"></a>**[SPEC-ACT-008](traceability-matrix.md#spec-act-008)** | まだ図に出していない行と、読めない行は、種類と行番号を出してそうと分かるようにする | [REQ-ACT-01](requirements-spec.md#act) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-act-009"></a>**[SPEC-ACT-009](traceability-matrix.md#spec-act-009)** | 処理は、上から下へ、箱と文が重ならないように並べる | [REQ-ACT-01](requirements-spec.md#act) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-act-014"></a>**[SPEC-ACT-014](traceability-matrix.md#spec-act-014)** | UML 2.5.1 の表記に合わせ、条件をひし形に、線の先を開いた矢印にし、分かれる線の文を [はい] のように角括弧で囲む。本文で囲んであれば、重ねない | [REQ-ACT-01](requirements-spec.md#act) | 機能 | ST 1 | ✅ 実装済 |
| <a id="spec-act-010"></a>**[SPEC-ACT-010](traceability-matrix.md#spec-act-010)** | 処理・分岐・繰り返し・並行・終了を、選んだ処理の次か、選んだ線の上か、流れの最後に足せる。分岐と繰り返しの線の文は、表示する言語に関わらず yes と no にする | [REQ-ACT-02](requirements-spec.md#act) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-act-011"></a>**[SPEC-ACT-011](traceability-matrix.md#spec-act-011)** | 処理の文、分岐と繰り返しの条件、枝と線の文、囲みの見出しを変えられる。何行にも書いた処理の文は、行のまま残す | [REQ-ACT-02](requirements-spec.md#act) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-act-012"></a>**[SPEC-ACT-012](traceability-matrix.md#spec-act-012)** | 分岐と並行に枝を足し、消せる。if に else がなければ else を、あれば elseif を足す | [REQ-ACT-02](requirements-spec.md#act) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-act-013"></a>**[SPEC-ACT-013](traceability-matrix.md#spec-act-013)** | 処理と、分岐などのまとまりを消せる。中の処理・付いたメモ・上の線の文も消し、残る処理のレーンは変えない。中に処理のある囲みと繰り返しの消すボタンは、中身も消えることを示す | [REQ-ACT-02](requirements-spec.md#act) | 機能 | UT 2、ST 2 | ✅ 実装済 |
| <a id="spec-act-015"></a>**[SPEC-ACT-015](traceability-matrix.md#spec-act-015)** | partition や group などの囲みだけを消し、中の処理と、囲みに出入りする線の文を残せる | [REQ-ACT-02](requirements-spec.md#act) | 機能 | UT 1、ST 1 | ✅ 実装済 |

## COMP — コンポーネント図

| 仕様 | 内容 | 上位の要求 | 種別 | 検証 | 状態 |
|---|---|---|---|---|---|
| <a id="spec-comp-001"></a>**[SPEC-COMP-001](traceability-matrix.md#spec-comp-001)** | PlantUML と同じく、[部品] や component・node などがあり、クラスや参加者など、ほかの図の要素がない本文をコンポーネント図とみなす。書きかけの行があっても、ほかの図に切り替わらない | [REQ-COMP-01](requirements-spec.md#comp) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-comp-002"></a>**[SPEC-COMP-002](traceability-matrix.md#spec-comp-002)** | 部品を、種類ごとの形に、表示名と型（&lt;&lt;…>>）を付けて表示する。線の端にだけ書いた名前は、アクターかユースケースのある図ではアクター、ほかではインターフェースとする | [REQ-COMP-01](requirements-spec.md#comp) | 機能 | UT 1、ST 2 | ✅ 実装済 |
| <a id="spec-comp-003"></a>**[SPEC-COMP-003](traceability-matrix.md#spec-comp-003)** | package・node・database などの囲みを、中の部品を囲む枠で表示する。入れ子にもでき、ポートは囲みの縁に置く | [REQ-COMP-01](requirements-spec.md#comp) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-comp-004"></a>**[SPEC-COMP-004](traceability-matrix.md#spec-comp-004)** | 線を、文・両端の文・実線と破線と太線・端と途中の印と一緒に表示する | [REQ-COMP-01](requirements-spec.md#comp) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-comp-005"></a>**[SPEC-COMP-005](traceability-matrix.md#spec-comp-005)** | 部品と囲みを、重ならないように自動で並べる。囲みには、中の部品と見出しが収まる | [REQ-COMP-01](requirements-spec.md#comp) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-comp-006"></a>**[SPEC-COMP-006](traceability-matrix.md#spec-comp-006)** | 1 本の線（->）と left・right は横に、2 本以上の線（-->）と up・down は縦に並べる。長い線は、その分だけ離す | [REQ-COMP-01](requirements-spec.md#comp) | 機能 | UT 1 | ✅ 実装済 |
| <a id="spec-comp-007"></a>**[SPEC-COMP-007](traceability-matrix.md#spec-comp-007)** | メモを、部品か線の文の横に表示する。浮いたメモは、線でつないだ部品の近くに置く | [REQ-COMP-01](requirements-spec.md#comp) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-comp-008"></a>**[SPEC-COMP-008](traceability-matrix.md#spec-comp-008)** | まだ図に出していない行と、読めない行は、種類と行番号を出してそうと分かるようにする | [REQ-COMP-01](requirements-spec.md#comp) | 機能 | ST 1 | ✅ 実装済 |
| <a id="spec-comp-015"></a>**[SPEC-COMP-015](traceability-matrix.md#spec-comp-015)** | UML 2.5.1 の表記に合わせ、依存と関連の先を開いた矢印にし、中身のある package の名前を左上のタブに書く。タブは名前に合わせて広げる | [REQ-COMP-01](requirements-spec.md#comp) | 機能 | ST 1 | ✅ 実装済 |
| <a id="spec-comp-009"></a>**[SPEC-COMP-009](traceability-matrix.md#spec-comp-009)** | 種類を選んで、部品と囲みを、いちばん外側か、選んだ部品の中に足せる | [REQ-COMP-02](requirements-spec.md#comp) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-comp-010"></a>**[SPEC-COMP-010](traceability-matrix.md#spec-comp-010)** | 部品と囲みの名前を変えられる。表示名があればそれだけを、なければ本文にある名前をすべて変える | [REQ-COMP-02](requirements-spec.md#comp) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-comp-011"></a>**[SPEC-COMP-011](traceability-matrix.md#spec-comp-011)** | 部品の縁から別の部品へのドラッグか、選んだ部品の欄から、線をつなげる | [REQ-COMP-02](requirements-spec.md#comp) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-comp-012"></a>**[SPEC-COMP-012](traceability-matrix.md#spec-comp-012)** | 線の文と種類と向きを変えられる。提供インタフェースと要求インタフェースをつなぐ線（-(0-）も選べる。長さと色と、置く向きの指定は残す | [REQ-COMP-02](requirements-spec.md#comp) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-comp-013"></a>**[SPEC-COMP-013](traceability-matrix.md#spec-comp-013)** | 部品と線を消せる。部品を消すと、中の部品と、つながる線と、付いたメモも消し、ほかの部品は種類と囲みを変えずに残す。中に部品のある囲みの消すボタンは、中身も消えることを示す | [REQ-COMP-02](requirements-spec.md#comp) | 機能 | UT 2、ST 2 | ✅ 実装済 |
| <a id="spec-comp-017"></a>**[SPEC-COMP-017](traceability-matrix.md#spec-comp-017)** | 囲みだけを消し、中の部品と線を 1 つ外側へ出せる。動かした部品は見た目の所に残す。囲みに線やメモが付いているときや、ポートがあるときは、理由を出して断る | [REQ-COMP-02](requirements-spec.md#comp) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-comp-014"></a>**[SPEC-COMP-014](traceability-matrix.md#spec-comp-014)** | 部品と囲みをドラッグで動かすと、位置が本文の末尾にコメントで残り、開き直しても同じ所に出る。中の部品は囲みからはみ出さず、自動の配置にも戻せる | [REQ-COMP-02](requirements-spec.md#comp) | 機能 | UT 2、ST 1 | ✅ 実装済 |
| <a id="spec-comp-016"></a>**[SPEC-COMP-016](traceability-matrix.md#spec-comp-016)** | 線を選んだときの操作の欄は、その線の端と途中の印と、文を隠さない所に置く。置ける所がなければ、画面の中に収めることを優先する | [REQ-COMP-02](requirements-spec.md#comp) | 機能 | UT 1、ST 1 | ✅ 実装済 |

## MOVE — 配置と位置

| 仕様 | 内容 | 上位の要求 | 種別 | 検証 | 状態 |
|---|---|---|---|---|---|
| <a id="spec-move-001"></a>**[SPEC-MOVE-001](traceability-matrix.md#spec-move-001)** | 位置を決めていないクラスは、同じ段では `node_gap`（50 px）、段の間は `rank_gap`（100 px）離して自動で並べる。left to right direction なら横に並べる | [REQ-MOVE-01](requirements-spec.md#move) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-move-002"></a>**[SPEC-MOVE-002](traceability-matrix.md#spec-move-002)** | ドラッグした位置を、ファイルの末尾に「' @canvas-pos 名前 x y」のコメントで残し、開き直しても同じ所に出す | [REQ-MOVE-01](requirements-spec.md#move) | 機能 | UT 4、ST 2 | ✅ 実装済 |
| <a id="spec-move-003"></a>**[SPEC-MOVE-003](traceability-matrix.md#spec-move-003)** | package を動かすと、中のクラスも一緒に動く | [REQ-MOVE-01](requirements-spec.md#move) | 機能 | ST 1 | ✅ 実装済 |
| <a id="spec-move-004"></a>**[SPEC-MOVE-004](traceability-matrix.md#spec-move-004)** | 線は箱の辺どうしを結ぶ。同じ 2 つのクラスを結ぶ線は重ならず、自分に戻る線は箱の外を回る | [REQ-MOVE-01](requirements-spec.md#move) | 機能 | UT 1 | ✅ 実装済 |
| <a id="spec-move-005"></a>**[SPEC-MOVE-005](traceability-matrix.md#spec-move-005)** | 自動で並べた図では、線・ラベル・多重度が、ほかのクラスの箱と重ならない。クラスを動かした後と、動かしている間も、間にあるクラスをよける。重ねて置いたクラスは、よけないことがある | [REQ-MOVE-02](requirements-spec.md#move) | 機能 | UT 1、ST 1 | ✅ 実装済 |

## SAFE — 本文を守る

| 仕様 | 内容 | 上位の要求 | 種別 | 検証 | 状態 |
|---|---|---|---|---|---|
| <a id="spec-safe-001"></a>**[SPEC-SAFE-001](traceability-matrix.md#spec-safe-001)** | 本文の該当箇所だけを書き換える。ほかの行は、コメント・字下げ・改行コードも含めて 1 文字も変わらない | [REQ-SAFE-01](requirements-spec.md#safe) | 機能 | UT 7、ST 2 | ✅ 実装済 |
| <a id="spec-safe-002"></a>**[SPEC-SAFE-002](traceability-matrix.md#spec-safe-002)** | 書き換えた本文を読み直し、操作したところ以外の図が変わるときは、書き換えずに理由を出す | [REQ-SAFE-01](requirements-spec.md#safe) | 機能 | UT 6 | ✅ 実装済 |
| <a id="spec-safe-003"></a>**[SPEC-SAFE-003](traceability-matrix.md#spec-safe-003)** | 図にしない行がクラスを指していて、安全に直せないときは、行番号を出して断る | [REQ-SAFE-01](requirements-spec.md#safe) | 機能 | UT 5 | ✅ 実装済 |
| <a id="spec-safe-004"></a>**[SPEC-SAFE-004](traceability-matrix.md#spec-safe-004)** | 空の名前・同じ名前・引用符や、クラスを閉じてしまう文字は、理由を出して断り、入力の欄を残す | [REQ-SAFE-01](requirements-spec.md#safe) | 機能 | UT 2、ST 2 | ✅ 実装済 |
| <a id="spec-safe-005"></a>**[SPEC-SAFE-005](traceability-matrix.md#spec-safe-005)** | 操作の結果、PlantUML がシーケンス図とみなす本文になるときは断る | [REQ-SAFE-01](requirements-spec.md#safe) | 機能 | UT 1 | ✅ 実装済 |
| <a id="spec-safe-006"></a>**[SPEC-SAFE-006](traceability-matrix.md#spec-safe-006)** | 操作の後に逆の操作をすると、本文が元に戻る | [REQ-SAFE-01](requirements-spec.md#safe) | 制約 | UT 1 | ✅ 実装済 |

## SYNC — コードと図の同期

| 仕様 | 内容 | 上位の要求 | 種別 | 検証 | 状態 |
|---|---|---|---|---|---|
| <a id="spec-sync-001"></a>**[SPEC-SYNC-001](traceability-matrix.md#spec-sync-001)** | 文書の変更が `redraw_delay`（150 ms）止まると図を作り直し、図での操作は文書に書き込む | [REQ-SYNC-01](requirements-spec.md#sync) | 機能 | UT 2、ST 5 | ✅ 実装済 |
| <a id="spec-sync-002"></a>**[SPEC-SYNC-002](traceability-matrix.md#spec-sync-002)** | 図での操作とコードの変更が行き違ったら、図の操作を断ってコードを優先し、知らせる | [REQ-SYNC-01](requirements-spec.md#sync) | 機能 | UT 4 | ✅ 実装済 |
| <a id="spec-sync-003"></a>**[SPEC-SYNC-003](traceability-matrix.md#spec-sync-003)** | 自分の書き換えの通知では何もしない。どう行き違っても、同じ本文に落ち着く | [REQ-SYNC-01](requirements-spec.md#sync) | 機能 | UT 2 | ✅ 実装済 |
| <a id="spec-sync-004"></a>**[SPEC-SYNC-004](traceability-matrix.md#spec-sync-004)** | 続けて届いた操作は、前のものが終わってから順に行う。1 つが失敗しても、次を行う | [REQ-SYNC-01](requirements-spec.md#sync) | 機能 | UT 1 | ✅ 実装済 |
| <a id="spec-sync-005"></a>**[SPEC-SYNC-005](traceability-matrix.md#spec-sync-005)** | 図で選んだものを書いた行を、コードで強調し、見える所まで動かす。コードのカーソルとファイルの中身は変えない | [REQ-SYNC-02](requirements-spec.md#sync) | 機能 | UT 3、ST 4 | ✅ 実装済 |
| <a id="spec-sync-006"></a>**[SPEC-SYNC-006](traceability-matrix.md#spec-sync-006)** | コードでカーソルを動かすと、その行にあるものを図で強調し、図の外なら見える所まで動かす。囲みの中なら、いちばん内側のものにする。指しているだけの間は、操作の欄を出さない | [REQ-SYNC-02](requirements-spec.md#sync) | 機能 | UT 3、ST 5 | ✅ 実装済 |
| <a id="spec-sync-007"></a>**[SPEC-SYNC-007](traceability-matrix.md#spec-sync-007)** | ブラウザ版のコード欄では、キーワード・文字列・コメントを色分けする。自由に書いた文と、キーワードと同じ名前には、キーワードの色を付けない | [REQ-SYNC-02](requirements-spec.md#sync) | 機能 | UT 1、ST 1 | ✅ 実装済 |

## HIST — 元に戻す・保存

| 仕様 | 内容 | 上位の要求 | 種別 | 検証 | 状態 |
|---|---|---|---|---|---|
| <a id="spec-hist-001"></a>**[SPEC-HIST-001](traceability-matrix.md#spec-hist-001)** | 図の側の Ctrl+Z と Ctrl+Y は、ファイルの履歴を戻し、進める | [REQ-HIST-01](requirements-spec.md#hist) | 機能 | UT 2、ST 9 | ✅ 実装済 |
| <a id="spec-hist-002"></a>**[SPEC-HIST-002](traceability-matrix.md#spec-hist-002)** | 図の側の Ctrl+S は、それまでの操作と、打っている途中の文字を文書に入れてから保存する | [REQ-HIST-01](requirements-spec.md#hist) | 機能 | ST 4 | ✅ 実装済 |
| <a id="spec-hist-003"></a>**[SPEC-HIST-003](traceability-matrix.md#spec-hist-003)** | クラスや package を足して名前を付けた後、Ctrl+Z 1 回で足す前に戻る。ほかの種類の図でも、足した直後に名前や文を付けるものは同じ。付け終えるか、やめるまでは、本文に入れない | [REQ-HIST-02](requirements-spec.md#hist) | 機能 | UT 3、ST 2 | ✅ 実装済 |

## VSC — VS Code

| 仕様 | 内容 | 上位の要求 | 種別 | 検証 | 状態 |
|---|---|---|---|---|---|
| <a id="spec-vsc-001"></a>**[SPEC-VSC-001](traceability-matrix.md#spec-vsc-001)** | .puml・.plantuml・.pu・.iuml・.wsd のファイルで使える | [REQ-VSC-01](requirements-spec.md#vsc) | 制約 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-vsc-002"></a>**[SPEC-VSC-002](traceability-matrix.md#spec-vsc-002)** | エディタ右上のボタンで、コードの横に図を開く。もう開いていれば、増やさずにそこへ移る | [REQ-VSC-01](requirements-spec.md#vsc) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-vsc-003"></a>**[SPEC-VSC-003](traceability-matrix.md#spec-vsc-003)** | 図だけを開いた所からも、コードを横に開ける | [REQ-VSC-01](requirements-spec.md#vsc) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-vsc-004"></a>**[SPEC-VSC-004](traceability-matrix.md#spec-vsc-004)** | 配布ファイル（.vsix）を入れるだけで使える | [REQ-VSC-01](requirements-spec.md#vsc) | 制約 | ST 1 | ✅ 実装済 |
| <a id="spec-vsc-005"></a>**[SPEC-VSC-005](traceability-matrix.md#spec-vsc-005)** | PlantUML のファイルを開くと、図も右に開く。カーソルはコードに残る。図の列は 1 つだけで、次のファイルの図も同じ列に開く | [REQ-VSC-02](requirements-spec.md#vsc) | 機能 | ST 2 | ✅ 実装済 |
| <a id="spec-vsc-006"></a>**[SPEC-VSC-006](traceability-matrix.md#spec-vsc-006)** | 図を閉じたら、そのコードに切り替え直すまで開き直さない。設定で、自動で開くのを止められる | [REQ-VSC-02](requirements-spec.md#vsc) | 機能 | UT 1、ST 2 | ✅ 実装済 |
| <a id="spec-vsc-007"></a>**[SPEC-VSC-007](traceability-matrix.md#spec-vsc-007)** | 図にできないファイルと、過去の版など書き換えられないファイルでは、自動で開かない。ボタンでは開ける | [REQ-VSC-02](requirements-spec.md#vsc) | 機能 | UT 1、ST 1 | ✅ 実装済 |
| <a id="spec-vsc-008"></a>**[SPEC-VSC-008](traceability-matrix.md#spec-vsc-008)** | 拡張機能・設定・コマンドの説明は英語で、VS Code の表示言語が日本語なら日本語になる。説明のページと変更履歴も英語で、冒頭のリンクから日本語版へ移れる | [REQ-VSC-03](requirements-spec.md#vsc) | 制約 | UT 1 | ✅ 実装済 |

## LANG — 表示する言語

| 仕様 | 内容 | 上位の要求 | 種別 | 検証 | 状態 |
|---|---|---|---|---|---|
| <a id="spec-lang-001"></a>**[SPEC-LANG-001](traceability-matrix.md#spec-lang-001)** | 表示言語が日本語なら日本語、それ以外なら英語で、ボタン・知らせ・断りの理由・図のタブの名前・足したものの仮の名前を出す。VS Code では VS Code の、ブラウザ版ではブラウザの言語に合わせる | [REQ-LANG-01](requirements-spec.md#lang) | 機能 | UT 1、ST 4 | ✅ 実装済 |
| <a id="spec-lang-002"></a>**[SPEC-LANG-002](traceability-matrix.md#spec-lang-002)** | 読み上げと、吹き出しの文字も、同じ言語で出す | [REQ-LANG-01](requirements-spec.md#lang) | 機能 | ST 2 | ✅ 実装済 |
| <a id="spec-lang-003"></a>**[SPEC-LANG-003](traceability-matrix.md#spec-lang-003)** | 画面に出す文字の片方の言語を書き忘れたら、検査を失敗させる | [REQ-LANG-01](requirements-spec.md#lang) | 制約 | UT 1 | ✅ 実装済 |

## ARCH — 構造と文書

| 仕様 | 内容 | 上位の要求 | 種別 | 検証 | 状態 |
|---|---|---|---|---|---|
| <a id="spec-arch-001"></a>**[SPEC-ARCH-001](traceability-matrix.md#spec-arch-001)** | core は VS Code と React を、webview は VS Code を、拡張機能の本体は React を使わない。ブラウザ版だけの部品は、拡張機能に入れない | [REQ-ARCH-01](requirements-spec.md#arch) | 制約 | SA 1 | ✅ 実装済 |
| <a id="spec-arch-002"></a>**[SPEC-ARCH-002](traceability-matrix.md#spec-arch-002)** | 仕様・実装・テストのつながりの抜けと食い違いを見つけ、CI を失敗させる | [REQ-ARCH-01](requirements-spec.md#arch) | 機能 | UT 3 | ✅ 実装済 |
| <a id="spec-arch-003"></a>**[SPEC-ARCH-003](traceability-matrix.md#spec-arch-003)** | 文書を 1 つのサイトにまとめる。文書どうしのリンクはサイトの中で、コードへのリンクは GitHub でつながる | [REQ-ARCH-01](requirements-spec.md#arch) | 機能 | UT 1 | ✅ 実装済 |
| <a id="spec-arch-004"></a>**[SPEC-ARCH-004](traceability-matrix.md#spec-arch-004)** | 仕様とファイルの対応を、要求グループごとの表にする。列は、そのグループに関係するファイルだけにする。サイトでは、表を動かしても、見出しの行と仕様の ID の列が残る | [REQ-ARCH-01](requirements-spec.md#arch) | 機能 | UT 1 | ✅ 実装済 |
| <a id="spec-arch-005"></a>**[SPEC-ARCH-005](traceability-matrix.md#spec-arch-005)** | サイトでは、実装のリンクから宣言の行へ、テストの ID からテスト仕様書の行へ飛べ、Vitest のテストの ID の横に結果が出る | [REQ-ARCH-01](requirements-spec.md#arch) | 機能 | UT 2 | ✅ 実装済 |
| <a id="spec-arch-006"></a>**[SPEC-ARCH-006](traceability-matrix.md#spec-arch-006)** | 今の版の変更点が変更履歴にない、または説明の画像がないときは、CI を失敗させる | [REQ-ARCH-02](requirements-spec.md#arch) | 機能 | SA 2 | ✅ 実装済 |
| <a id="spec-arch-007"></a>**[SPEC-ARCH-007](traceability-matrix.md#spec-arch-007)** | 版のタグを push すると、テストした配布ファイルを Marketplace に鍵なしで公開する。タグと版の番号が違うとき、変更履歴にその版がないとき、main にないコミットのとき、テストに失敗したときは公開しない | [REQ-ARCH-02](requirements-spec.md#arch) | 機能 | SA 2 | ✅ 実装済 |
