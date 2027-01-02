# エージェント共通指示

Canvext for PlantUML は、PlantUML の本文と図を双方向に編集できる VS Code の拡張機能。開発は [README の「進め方」](README.md#進め方) に従う。

## スキルとエージェントの部品

スキルとエージェントは、小さな部品として 1 個ずつ積み上げる。仕組みは [AgentBricks](https://github.com/aztechaz357/AgentBricks) から取り入れた。

- 部品は 3 種類だけ。スキル (1 つの作業の手順と、その references/)、エージェント (役割。読むスキルを 1〜3 個持つ)、窓口 (担当のエージェントに割り振るスキル)。
- 部品を足すときは、スキル `new-skill`、`new-agent`、`new-desk` の手順に従う。1 回に足すのは 1 個。
- 部品の元は `.github/` にある。`.claude/skills/`、`.claude/agents/`、`docs/organization.md` は `python tools/sync.py` で生成するので直接は編集しない。
- 部品を足したり変えたりしたら `python tools/sync.py` を実行し、`docs/journal.md` に 1 行残す。
- エージェントとして呼ばれたら、自分の定義に書かれたスキルだけを読む。ほかのスキルは開かない。
- 部品と、部品が作る報告は日本語で書く。確かめていないことは「未確認」と書く。
