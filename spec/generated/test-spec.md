<!-- spec/usdm/*.yaml と、コードの印から `just trace` で生成する。直接編集しない。 -->

# テスト仕様書 — plantuml-canvas

テストの一覧。名前が、確かめる条件と期待する結果を表す。手順はリンク先のテストコードにある。分け方・環境・技法・合格の基準は[テスト設計書](../../docs/design/test-design.md)にある。

- 関連文書: [要求仕様書](requirements-spec.md)、[トレーサビリティマトリクス](traceability-matrix.md)

## テストレベル

| ID の頭 | レベル | 確かめること | 件数 |
|---|---|---|---|
| `UT-` | コンポーネントテスト | 画面も VS Code も使わない計算。Vitest で動かす | 155 |
| `ST-` | システムテスト | 本物の Chrome と VS Code での操作。Playwright で動かす | 35 |
| `SA-` | 静的な検査 | パッケージの依存の向き。動かす前のコードを調べる | 2 |

同じテストを値を変えて繰り返すものは、1 件と数える。乱数で多数の本文や操作を作って、いつも成り立つ性質を確かめるテストもある。

## コンポーネントテスト（UT）

| ID | 確かめること | 検証する仕様 | テストコード |
|---|---|---|---|
| UT-ANYEDIT | **でたらめな操作**<br>・続けて操作しても、ほかの所が変わる書き換えを作らない | [SPEC-SAFE-001](traceability-matrix.md#spec-safe-001)<br>[SPEC-SAFE-002](traceability-matrix.md#spec-safe-002) | [random-edits.test.ts](../../packages/core/src/serializer/random-edits.test.ts) |
| UT-ANYTEXT | **でたらめな本文**<br>・どんな文字列でも、解析が止まらない | [SPEC-VIEW-008](traceability-matrix.md#spec-view-008) | [random-text.test.ts](../../packages/core/src/parser/random-text.test.ts) |
| UT-AUTOOPEN | **図を自動で開くファイル**<br>・… では開く<br>・… では開かない | [SPEC-VSC-006](traceability-matrix.md#spec-vsc-006)<br>[SPEC-VSC-007](traceability-matrix.md#spec-vsc-007) | [auto-open.test.ts](../../packages/vscode-extension/src/auto-open.test.ts) |
| UT-CONSTANT | **仕様の定数**<br>・コードの値と同じ | [SPEC-ARCH-002](traceability-matrix.md#spec-arch-002) | [constants.test.ts](../../spec/tests/constants.test.ts) |
| UT-DOC | **生成する文書の中身**<br>・要求仕様書に、理由・仕様・計画の Issue を書く<br>・仕様書に、定数・種別・検証の方法を書く<br>・テスト仕様書に、中のテストの名前を並べる<br>・data<br>・マトリクスの、仕様とモジュールの交わる所に数を書く | [SPEC-ARCH-002](traceability-matrix.md#spec-arch-002) | [trace.test.ts](../../spec/tests/trace.test.ts) |
| UT-DOCSYNC | **文書の側のやり取り**<br>・準備ができたと言われたら、今の本文を送る<br>・書き換えて、最後に最新の本文を付けて返事をする<br>・書き換える前の本文が今と違えば、書き換えずに断る<br>・書き換えに失敗しても必ず返事をし、次の操作も行う<br>・続けて届いた操作は、前のものが終わってから順に行う<br>・図の画面とつなぐと、どう行き違っても同じ本文に落ち着き、ループしない<br>・文字の位置を、行と桁にする | [SPEC-SYNC-001](traceability-matrix.md#spec-sync-001)<br>[SPEC-SYNC-002](traceability-matrix.md#spec-sync-002)<br>[SPEC-SYNC-003](traceability-matrix.md#spec-sync-003)<br>[SPEC-SYNC-004](traceability-matrix.md#spec-sync-004) | [document-sync.test.ts](../../packages/vscode-extension/src/document-sync.test.ts) |
| UT-DRAFT | **書きかけの本文**<br>・… でも止まらない<br>・閉じていない { を知らせる<br>・長い行でも、すぐに終わる | [SPEC-VIEW-007](traceability-matrix.md#spec-view-007)<br>[SPEC-VIEW-008](traceability-matrix.md#spec-view-008) | [parse.test.ts](../../packages/core/src/parser/parse.test.ts) |
| UT-EDGEPATH | **線の道筋**<br>・箱の辺どうしを、まっすぐ結ぶ<br>・ずらした線は重ならず、箱の辺から出る<br>・自分に戻る線は、箱の外を回る<br>・重なった箱でも、数でない値を作らない | [SPEC-MOVE-004](traceability-matrix.md#spec-move-004) | [edge-path.test.ts](../../packages/webview/src/diagram/edge-path.test.ts) |
| UT-EDITMEMBER | **メンバーの書き換え**<br>・… に足す<br>・変える・消す<br>・A : +x にだけ現れるクラスは、メンバーを消しても残す<br>・クラスを閉じてしまう文字や、コメントになる文字は断る | [SPEC-EDIT-003](traceability-matrix.md#spec-edit-003)<br>[SPEC-SAFE-004](traceability-matrix.md#spec-safe-004) | [plan-edit.test.ts](../../packages/core/src/serializer/plan-edit.test.ts) |
| UT-EDITMESSAGE | **メッセージの書き換え**<br>・値を変えて繰り返す確認<br>・… の矢印を … にすると …<br>・… と断る<br>・改行の種類を保つ | [SPEC-SEQ-013](traceability-matrix.md#spec-seq-013)<br>[SPEC-SEQ-014](traceability-matrix.md#spec-seq-014)<br>[SPEC-SEQ-015](traceability-matrix.md#spec-seq-015)<br>[SPEC-SEQ-016](traceability-matrix.md#spec-seq-016) | [edit.test.ts](../../packages/core/src/sequence/edit.test.ts) |
| UT-EDITNODE | **クラスの書き換え**<br>・最後の文の次に足す<br>・package の中に、字下げをそろえて足す<br>・座標と一緒に足す<br>・同じ名前・空の名前・引用符は断る<br>・名前を、書いてあるすべての場所で変える<br>・別名があれば、表示名だけを変える<br>・図にしない行が指していれば、行番号を出して断る | [SPEC-EDIT-001](traceability-matrix.md#spec-edit-001)<br>[SPEC-EDIT-002](traceability-matrix.md#spec-edit-002)<br>[SPEC-SAFE-003](traceability-matrix.md#spec-safe-003)<br>[SPEC-SAFE-004](traceability-matrix.md#spec-safe-004) | [plan-edit.test.ts](../../packages/core/src/serializer/plan-edit.test.ts) |
| UT-EDITORDER | **並べ替え**<br>・値を変えて繰り返す確認<br>・… と断る<br>・動かしたメッセージの、新しい番号を返す | [SPEC-SEQ-009](traceability-matrix.md#spec-seq-009)<br>[SPEC-SEQ-018](traceability-matrix.md#spec-seq-018)<br>[SPEC-SEQ-019](traceability-matrix.md#spec-seq-019) | [edit.test.ts](../../packages/core/src/sequence/edit.test.ts) |
| UT-EDITPACKAGE | **package の書き換え**<br>・選んだクラスを囲む<br>・空の package を足した後でも、つないだクラスを入れられる<br>・クラスを先に使っていれば、入れずに断る<br>・名前を変え、枠を外す | [SPEC-EDIT-006](traceability-matrix.md#spec-edit-006) | [plan-edit.test.ts](../../packages/core/src/serializer/plan-edit.test.ts) |
| UT-EDITPART | **参加者の書き換え**<br>・値を変えて繰り返す確認<br>・… と断る | [SPEC-SEQ-008](traceability-matrix.md#spec-seq-008)<br>[SPEC-SEQ-015](traceability-matrix.md#spec-seq-015) | [edit.test.ts](../../packages/core/src/sequence/edit.test.ts) |
| UT-EDITRELATION | **関係線の書き換え**<br>・種類ごとの書き方でつなぐ<br>・… を … にする<br>・ラベルを足す・変える・消す<br>・宣言に書いた線は断る<br>・namespace の中のクラスには、つながない | [SPEC-EDIT-004](traceability-matrix.md#spec-edit-004)<br>[SPEC-EDIT-005](traceability-matrix.md#spec-edit-005)<br>[SPEC-EDIT-010](traceability-matrix.md#spec-edit-010) | [plan-edit.test.ts](../../packages/core/src/serializer/plan-edit.test.ts) |
| UT-EOL | **改行コード**<br>・CRLF でも、位置がずれない | [SPEC-SAFE-001](traceability-matrix.md#spec-safe-001) | [parse.test.ts](../../packages/core/src/parser/parse.test.ts) |
| UT-LAYOUT | **自動配置**<br>・重ならないように、左に書いたほうを上に置く<br>・left to right direction なら、横に並べる<br>・package の枠は、中身を囲む<br>・保存した座標に置く | [SPEC-MOVE-001](traceability-matrix.md#spec-move-001)<br>[SPEC-MOVE-002](traceability-matrix.md#spec-move-002)<br>[SPEC-VIEW-003](traceability-matrix.md#spec-view-003) | [layout.test.ts](../../packages/core/src/layout/layout.test.ts) |
| UT-LINK | **図の側のやり取り**<br>・届いた本文を伝え、同じ本文なら何もしない<br>・書き換えを、書き換える前の本文と一緒に送り、返事を待たずに写しを変える<br>・自分の書き換えの通知では、本文が変わったと伝えない<br>・続けて書き換えている間に届く古い本文は使わず、最後の返事に合わせる<br>・断られたら、今の本文に戻してから知らせる | [SPEC-SYNC-001](traceability-matrix.md#spec-sync-001)<br>[SPEC-SYNC-002](traceability-matrix.md#spec-sync-002)<br>[SPEC-SYNC-003](traceability-matrix.md#spec-sync-003) | [link.test.ts](../../packages/webview/src/store/link.test.ts) |
| UT-MANIFEST | **対応する拡張子**<br>・… を図で開ける | [SPEC-VSC-001](traceability-matrix.md#spec-vsc-001) | [manifest.test.ts](../../packages/vscode-extension/src/manifest.test.ts) |
| UT-MOCK | **文書の側の代わり**<br>・ready に本文を返し、書き換えたら本文と返事を送る<br>・書き換える前の本文が違えば断る<br>・元に戻し、やり直す | [SPEC-SYNC-002](traceability-matrix.md#spec-sync-002)<br>[SPEC-HIST-001](traceability-matrix.md#spec-hist-001) | [mock-host.test.ts](../../packages/webview/src/mock/mock-host.test.ts) |
| UT-MOVE | **位置の書き換え**<br>・ファイルの末尾に足し、次からは書き換える<br>・表示だけのノードも動かせる<br>・@enduml がなければ、文は座標より前に足す | [SPEC-MOVE-002](traceability-matrix.md#spec-move-002) | [plan-edit.test.ts](../../packages/core/src/serializer/plan-edit.test.ts) |
| UT-NODE | **クラスの読み取り**<br>・class と interface を、メンバーと一緒に読む<br>・値を変えて繰り返す確認<br>・線や Foo : +x にだけ現れるクラスも読む<br>・extends と implements を、線として読む<br>・enum と abstract は、表示だけにする | [SPEC-VIEW-001](traceability-matrix.md#spec-view-001)<br>[SPEC-VIEW-004](traceability-matrix.md#spec-view-004) | [parse.test.ts](../../packages/core/src/parser/parse.test.ts) |
| UT-NODESIZE | **箱の大きさ**<br>・いちばん長い文字に合わせて広がる<br>・メンバーと、種類の行の分だけ高くなる | [SPEC-VIEW-005](traceability-matrix.md#spec-view-005) | [node-size.test.ts](../../packages/webview/src/diagram/node-size.test.ts) |
| UT-PACKAGE | **package の読み取り**<br>・中のクラスと、名前を読む<br>・2 階層目と namespace は、表示だけにする<br>・together の中のクラスも読む | [SPEC-VIEW-003](traceability-matrix.md#spec-view-003)<br>[SPEC-VIEW-004](traceability-matrix.md#spec-view-004) | [parse.test.ts](../../packages/core/src/parser/parse.test.ts) |
| UT-PAGE | **サイトのページ**<br>・…へのリンクを、正しい所へ向ける<br>・見出しを目次にし、図を描き、今のページに印を付ける | [SPEC-ARCH-003](traceability-matrix.md#spec-arch-003) | [pages.test.ts](../../spec/tests/pages.test.ts) |
| UT-POINTED | **クラスを指すメモと hide**<br>・… の名前も変え、クラスと一緒に消す<br>・クラスの種類や要素を表す語は、クラスの名前とみなさない<br>・:: の入った名前は、メンバーと取り違えないように引用符で囲む<br>・of のないメモは、すぐ前のクラスやメモと一緒に消す<br>・of のないメモの付く先が変わるときは断る<br>・線のメモは、間にほかのメモがあっても見つける | [SPEC-EDIT-009](traceability-matrix.md#spec-edit-009)<br>[SPEC-EDIT-013](traceability-matrix.md#spec-edit-013)<br>[SPEC-SAFE-003](traceability-matrix.md#spec-safe-003) | [plan-edit.test.ts](../../packages/core/src/serializer/plan-edit.test.ts) |
| UT-POSITION | **座標の読み取り**<br>・@enduml の後の座標を読む | [SPEC-MOVE-002](traceability-matrix.md#spec-move-002) | [parse.test.ts](../../packages/core/src/parser/parse.test.ts) |
| UT-RAW | **図にしない行と、ほかの図**<br>・中身を、クラスや線と取り違えない<br>・ほかの種類の図は、クラス図として扱わない<br>・1 つのファイルに図がいくつもあれば、はじめの図だけを読む | [SPEC-VIEW-006](traceability-matrix.md#spec-view-006)<br>[SPEC-VIEW-009](traceability-matrix.md#spec-view-009) | [parse.test.ts](../../packages/core/src/parser/parse.test.ts) |
| UT-RELATION | **関係線の読み取り**<br>・値を変えて繰り返す確認<br>・多重度とラベルを、向きに合わせて読む<br>・o や x で終わる名前を、記号と取り違えない | [SPEC-VIEW-002](traceability-matrix.md#spec-view-002) | [parse.test.ts](../../packages/core/src/parser/parse.test.ts) |
| UT-REMOVE | **クラスと線を消す**<br>・ノードと一緒に、つながる線・A : +x・座標を消す<br>・線にだけ現れるノードは、宣言にして残す<br>・ほかの宣言や、図にしない行が指していれば断る | [SPEC-EDIT-007](traceability-matrix.md#spec-edit-007)<br>[SPEC-SAFE-003](traceability-matrix.md#spec-safe-003) | [plan-edit.test.ts](../../packages/core/src/serializer/plan-edit.test.ts) |
| UT-ROUNDTRIP | **操作と逆の操作**<br>・操作の後に逆の操作をすると、本文が元に戻る | [SPEC-SAFE-006](traceability-matrix.md#spec-safe-006) | [round-trip.test.ts](../../packages/core/src/serializer/round-trip.test.ts) |
| UT-SEQANYEDIT | **でたらめな操作**<br>・続けて操作しても、触っていない行を変えず、理由の分からない断り方をほとんどしない | [SPEC-SAFE-001](traceability-matrix.md#spec-safe-001)<br>[SPEC-SAFE-002](traceability-matrix.md#spec-safe-002)<br>[SPEC-SEQ-008](traceability-matrix.md#spec-seq-008)<br>[SPEC-SEQ-013](traceability-matrix.md#spec-seq-013) | [edit.test.ts](../../packages/core/src/sequence/edit.test.ts) |
| UT-SEQBOX | **囲み**<br>・中で宣言したか、はじめに現れた参加者を囲む<br>・もう一度宣言した参加者は、名前を変えずに、いちばん後ろの囲みへ移す | [SPEC-SEQ-012](traceability-matrix.md#spec-seq-012) | [read.test.ts](../../packages/core/src/sequence/read.test.ts) |
| UT-SEQFRAME | **枠**<br>・入れ子の枠と、条件・仕切り・色を読む<br>・始まりのない … は、読めない行にする | [SPEC-SEQ-010](traceability-matrix.md#spec-seq-010) | [read.test.ts](../../packages/core/src/sequence/read.test.ts) |
| UT-SEQKIND | **図の種類の見分け**<br>・シーケンス図とみなす: …<br>・シーケンス図とみなさない: …<br>・書きかけの行があっても、シーケンス図のまま読む<br>・ほかの図では、理由を出す | [SPEC-SEQ-001](traceability-matrix.md#spec-seq-001) | [read.test.ts](../../packages/core/src/sequence/read.test.ts) |
| UT-SEQLAYOUT | **シーケンス図の配置**<br>・長い文が入るように、参加者の間を広げる<br>・& の付くメッセージは、前と同じ高さに出す<br>・どんな図でも、重ならずに図の中に収まる<br>・枠は、中の参加者とメモだけを囲み、条件が長ければ広がる<br>・活性の帯は、メッセージの高さで始まって終わり、重なると右にずれる<br>・作った参加者は作る高さから、破棄した参加者はそこまで線を引く<br>・破棄の印は、間にあるメモの下に出す<br>・囲みは、中の参加者だけの後ろに置く | [SPEC-SEQ-006](traceability-matrix.md#spec-seq-006)<br>[SPEC-SEQ-007](traceability-matrix.md#spec-seq-007)<br>[SPEC-SEQ-010](traceability-matrix.md#spec-seq-010)<br>[SPEC-SEQ-011](traceability-matrix.md#spec-seq-011)<br>[SPEC-SEQ-012](traceability-matrix.md#spec-seq-012) | [layout.test.ts](../../packages/core/src/sequence/layout.test.ts) |
| UT-SEQLIFE | **活性・作成・破棄**<br>・矢印に付けた印を、向きに合わせて読む<br>・単独の行と return を読む<br>・autoactivate の間は、実線の矢印だけが活性にする | [SPEC-SEQ-007](traceability-matrix.md#spec-seq-007) | [read.test.ts](../../packages/core/src/sequence/read.test.ts) |
| UT-SEQMSG | **メッセージ**<br>・… を読む<br>・文の \\n で行を分け、飾りの印を除く<br>・return は、活性にした相手に返す<br>・autonumber の番号を、PlantUML と同じに付ける | [SPEC-SEQ-003](traceability-matrix.md#spec-seq-003) | [read.test.ts](../../packages/core/src/sequence/read.test.ts) |
| UT-SEQNOTE | **メモと ref**<br>・… を読む<br>・いくつもの行のメモと ref を読む | [SPEC-SEQ-011](traceability-matrix.md#spec-seq-011) | [read.test.ts](../../packages/core/src/sequence/read.test.ts) |
| UT-SEQOTHER | **区切りと、まだ出していない行**<br>・区切り・時間の経過・すき間を読む<br>・まだ図に出していない行と、読めない行を知らせる<br>・長い行でも、すぐに終わる | [SPEC-SEQ-004](traceability-matrix.md#spec-seq-004)<br>[SPEC-SEQ-005](traceability-matrix.md#spec-seq-005) | [read.test.ts](../../packages/core/src/sequence/read.test.ts) |
| UT-SEQPART | **参加者**<br>・宣言か、はじめに現れた順に並べ、order があればそれに従う<br>・種類と、別名の付いた表示名を読む | [SPEC-SEQ-002](traceability-matrix.md#spec-seq-002) | [read.test.ts](../../packages/core/src/sequence/read.test.ts) |
| UT-SEQUENCE | **シーケンス図との見分け**<br>・シーケンス図とみなす: …<br>・クラス図とみなす: …<br>・呼び出しの中身や、区切りのあるシーケンス図も見分け、その行を指す<br>・線のない書きかけや、メモの中の矢印では、断らない<br>・シーケンス図になってしまう操作は、理由を出して断る | [SPEC-VIEW-010](traceability-matrix.md#spec-view-010)<br>[SPEC-SAFE-005](traceability-matrix.md#spec-safe-005) | [sequence.test.ts](../../packages/core/src/parser/sequence.test.ts) |
| UT-STORE | **図の画面の状態**<br>・本文を読んで、配置まで求める<br>・クラスを足すと、本文に入り、名前の編集が始まる<br>・名前を変えても、選んだままにする<br>・選んだクラスを package で囲み、名前の編集を始める<br>・つなぐと、その線を選ぶ。種類は、選んでおいたものになる<br>・選んだものを消し、選択も外す<br>・package を選んで消すと、枠だけを外す<br>・断られた操作は、本文を変えずに理由を出す<br>・シーケンス図に替わると切り替え、書きかけでも図を残し、クラス図にも戻る<br>・書きかけの間は、直前の図を残して操作を止める<br>・本文で消えたものは、選択と編集からも外す<br>・操作と本文の変更が行き違ったら、本文を優先して知らせる<br>・動かした位置が本文に入り、元に戻せる | [SPEC-EDIT-001](traceability-matrix.md#spec-edit-001)<br>[SPEC-EDIT-002](traceability-matrix.md#spec-edit-002)<br>[SPEC-EDIT-004](traceability-matrix.md#spec-edit-004)<br>[SPEC-EDIT-006](traceability-matrix.md#spec-edit-006)<br>[SPEC-EDIT-007](traceability-matrix.md#spec-edit-007)<br>[SPEC-VIEW-007](traceability-matrix.md#spec-view-007)<br>[SPEC-SAFE-002](traceability-matrix.md#spec-safe-002)<br>[SPEC-SYNC-002](traceability-matrix.md#spec-sync-002)<br>[SPEC-MOVE-002](traceability-matrix.md#spec-move-002)<br>[SPEC-HIST-001](traceability-matrix.md#spec-hist-001) | [editor-store.test.ts](../../packages/webview/src/store/editor-store.test.ts) |
| UT-TRACE | **つながりの検査**<br>・そろっていれば、何も言わない<br>・…を見つける<br>・印を、説明の後ろの宣言と結び付ける | [SPEC-ARCH-002](traceability-matrix.md#spec-arch-002) | [trace.test.ts](../../spec/tests/trace.test.ts) |
| UT-UNTOUCHED | **触っていない行**<br>・… で、1 文字も変わらない<br>・メモの付いたクラスを変え、消しても、ほかの行は変わらない<br>・書きかけの本文と、ほかの種類の図は変えない<br>・2 つ目の図は変えない | [SPEC-SAFE-001](traceability-matrix.md#spec-safe-001) | [plan-edit.test.ts](../../packages/core/src/serializer/plan-edit.test.ts) |

## システムテスト（ST）

| ID | 確かめること | 検証する仕様 | テストコード |
|---|---|---|---|
| ST-EDIT-01 | クラスを足して名前を付け、メンバーを足し、変え、消す | [SPEC-EDIT-001](traceability-matrix.md#spec-edit-001)<br>[SPEC-EDIT-002](traceability-matrix.md#spec-edit-002)<br>[SPEC-EDIT-003](traceability-matrix.md#spec-edit-003) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-EDIT-02 | ドラッグでつなぎ、種類とラベルを変え、消す | [SPEC-EDIT-004](traceability-matrix.md#spec-edit-004)<br>[SPEC-EDIT-005](traceability-matrix.md#spec-edit-005)<br>[SPEC-EDIT-007](traceability-matrix.md#spec-edit-007) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-EDIT-03 | 選んだクラスを package で囲み、出し入れし、枠を外す | [SPEC-EDIT-006](traceability-matrix.md#spec-edit-006) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-EDIT-04 | 断られた名前は、理由を出して欄を残す | [SPEC-SAFE-004](traceability-matrix.md#spec-safe-004) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-EDIT-05 | キーボードだけで、選んで名前を変え、消す | [SPEC-EDIT-008](traceability-matrix.md#spec-edit-008) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-EDIT-06 | 6 種類の線を選んで引き、ほかの種類に変える | [SPEC-EDIT-010](traceability-matrix.md#spec-edit-010)<br>[SPEC-HIST-001](traceability-matrix.md#spec-hist-001) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-MOVE-01 | ドラッグした位置が本文に入り、Ctrl+Z で戻る | [SPEC-MOVE-002](traceability-matrix.md#spec-move-002)<br>[SPEC-HIST-001](traceability-matrix.md#spec-hist-001) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-MOVE-02 | package を動かすと、中のクラスも一緒に動く | [SPEC-MOVE-003](traceability-matrix.md#spec-move-003) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-SAVE-01 | Ctrl+S は、VS Code に直接は渡さず、書き換えと同じ順番の列に並べる | [SPEC-HIST-002](traceability-matrix.md#spec-hist-002) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-SEQ-01 | シーケンス図を表示し、本文に合わせて変え、クラス図にも戻る | [SPEC-SEQ-001](traceability-matrix.md#spec-seq-001)<br>[SPEC-SEQ-002](traceability-matrix.md#spec-seq-002)<br>[SPEC-SEQ-003](traceability-matrix.md#spec-seq-003)<br>[SPEC-SEQ-004](traceability-matrix.md#spec-seq-004)<br>[SPEC-SEQ-005](traceability-matrix.md#spec-seq-005)<br>[SPEC-VIEW-010](traceability-matrix.md#spec-view-010) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-SEQ-02 | 活性・枠・メモ・囲みを、文がはみ出さずに表示する | [SPEC-SEQ-007](traceability-matrix.md#spec-seq-007)<br>[SPEC-SEQ-010](traceability-matrix.md#spec-seq-010)<br>[SPEC-SEQ-011](traceability-matrix.md#spec-seq-011)<br>[SPEC-SEQ-012](traceability-matrix.md#spec-seq-012) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-SEQ-03 | 参加者を足し、名前と種類を変え、消し、元に戻せる | [SPEC-SEQ-008](traceability-matrix.md#spec-seq-008)<br>[SPEC-SEQ-015](traceability-matrix.md#spec-seq-015) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-SEQ-04 | 線から線へのドラッグでメッセージを足し、変え、消せる | [SPEC-SEQ-013](traceability-matrix.md#spec-seq-013)<br>[SPEC-SEQ-014](traceability-matrix.md#spec-seq-014)<br>[SPEC-SEQ-016](traceability-matrix.md#spec-seq-016) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-SEQ-05 | マウスを使わずに、メッセージを足せる | [SPEC-SEQ-008](traceability-matrix.md#spec-seq-008)<br>[SPEC-SEQ-014](traceability-matrix.md#spec-seq-014) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-SEQ-06 | ドラッグで並べ替え、枠を出入りするときは断り、元に戻せる | [SPEC-SEQ-009](traceability-matrix.md#spec-seq-009)<br>[SPEC-SEQ-018](traceability-matrix.md#spec-seq-018)<br>[SPEC-SEQ-019](traceability-matrix.md#spec-seq-019) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-VIEW-01 | クラス・メンバー・線・package を表示する | [SPEC-VIEW-001](traceability-matrix.md#spec-view-001)<br>[SPEC-VIEW-002](traceability-matrix.md#spec-view-002)<br>[SPEC-VIEW-003](traceability-matrix.md#spec-view-003) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-VIEW-02 | 文字が、箱からはみ出さない | [SPEC-VIEW-005](traceability-matrix.md#spec-view-005) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-VIEW-03 | 書きかけの間は図を残して操作を止め、直すと続けられる | [SPEC-VIEW-007](traceability-matrix.md#spec-view-007) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-VIEW-04 | ほかの種類の図は、図にせず、理由を出す | [SPEC-VIEW-009](traceability-matrix.md#spec-view-009) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-VIEW-05 | 表示だけのクラスは、理由を出す | [SPEC-VIEW-004](traceability-matrix.md#spec-view-004) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-VIEW-06 | コードを続けて打っても、図が追いつく | [SPEC-SYNC-001](traceability-matrix.md#spec-sync-001) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-VIEW-07 | 多重度・ラベル・操作の欄が、互いに重ならない | [SPEC-VIEW-005](traceability-matrix.md#spec-view-005) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-VIEW-08 | 狭い画面でも、操作の欄がはみ出さない | [SPEC-VIEW-005](traceability-matrix.md#spec-view-005) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-VIEW-09 | 線を選んだときの欄が、クラスの箱に隠れない | [SPEC-VIEW-005](traceability-matrix.md#spec-view-005) | [editor.spec.ts](../../packages/webview/tests/editor.spec.ts) |
| ST-VSCODE-01 | ボタンでコードの横に図を開き、もう一度押しても増えない | [SPEC-VSC-002](traceability-matrix.md#spec-vsc-002)<br>[SPEC-VSC-006](traceability-matrix.md#spec-vsc-006) | [extension.spec.ts](../../packages/vscode-extension/tests/extension.spec.ts) |
| ST-VSCODE-02 | コードを打つと図が変わり、書きかけの間は直前の図を残す | [SPEC-SYNC-001](traceability-matrix.md#spec-sync-001)<br>[SPEC-VIEW-007](traceability-matrix.md#spec-view-007) | [extension.spec.ts](../../packages/vscode-extension/tests/extension.spec.ts) |
| ST-VSCODE-03 | 図を変えると文書が変わり、図から元に戻し、やり直し、保存できる | [SPEC-SYNC-001](traceability-matrix.md#spec-sync-001)<br>[SPEC-HIST-001](traceability-matrix.md#spec-hist-001)<br>[SPEC-HIST-002](traceability-matrix.md#spec-hist-002) | [extension.spec.ts](../../packages/vscode-extension/tests/extension.spec.ts) |
| ST-VSCODE-04 | 名前を打っている途中の Ctrl+S は、その名前を入れて保存する | [SPEC-HIST-002](traceability-matrix.md#spec-hist-002) | [extension.spec.ts](../../packages/vscode-extension/tests/extension.spec.ts) |
| ST-VSCODE-05 | ドラッグした位置を文書に保存し、開き直しても同じ所に出る | [SPEC-MOVE-002](traceability-matrix.md#spec-move-002) | [extension.spec.ts](../../packages/vscode-extension/tests/extension.spec.ts) |
| ST-VSCODE-06 | 変えた所以外は、改行も含めてそのまま残る | [SPEC-SAFE-001](traceability-matrix.md#spec-safe-001)<br>[SPEC-HIST-002](traceability-matrix.md#spec-hist-002) | [extension.spec.ts](../../packages/vscode-extension/tests/extension.spec.ts) |
| ST-VSCODE-07 | 図だけを開いた所から、コードを横に開ける | [SPEC-VSC-001](traceability-matrix.md#spec-vsc-001)<br>[SPEC-VSC-003](traceability-matrix.md#spec-vsc-003) | [extension.spec.ts](../../packages/vscode-extension/tests/extension.spec.ts) |
| ST-VSCODE-08 | 入れると、図が開き、編集して保存できる | [SPEC-VSC-004](traceability-matrix.md#spec-vsc-004) | [extension.spec.ts](../../packages/vscode-extension/tests/extension.spec.ts) |
| ST-VSCODE-09 | 開くと図も右に開き、閉じたら開き直さず、次のファイルの図は同じ列に開く | [SPEC-VSC-005](traceability-matrix.md#spec-vsc-005)<br>[SPEC-VSC-006](traceability-matrix.md#spec-vsc-006)<br>[SPEC-VSC-007](traceability-matrix.md#spec-vsc-007) | [extension.spec.ts](../../packages/vscode-extension/tests/extension.spec.ts) |
| ST-VSCODE-10 | 図が自動で開き、コードに合わせて変わる | [SPEC-VSC-005](traceability-matrix.md#spec-vsc-005)<br>[SPEC-SEQ-001](traceability-matrix.md#spec-seq-001) | [extension.spec.ts](../../packages/vscode-extension/tests/extension.spec.ts) |
| ST-VSCODE-11 | シーケンス図を変えると文書が変わり、保存できる | [SPEC-SYNC-001](traceability-matrix.md#spec-sync-001)<br>[SPEC-SEQ-008](traceability-matrix.md#spec-seq-008)<br>[SPEC-SEQ-013](traceability-matrix.md#spec-seq-013) | [extension.spec.ts](../../packages/vscode-extension/tests/extension.spec.ts) |

## 静的な検査（SA）

| ID | 確かめること | 検証する仕様 | テストコード |
|---|---|---|---|
| SA-LAYER | **パッケージの依存の向き**<br>・いろいろな書き方の import を見つける<br>・… は、決めた部品だけを使う | [SPEC-ARCH-001](traceability-matrix.md#spec-arch-001) | [layers.test.ts](../../spec/tests/layers.test.ts) |
