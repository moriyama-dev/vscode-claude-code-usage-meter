# Usage Meter for Claude Code

[English](README.md) | 日本語

Claude Code のプランの利用枠をどこまで使ったかを、VS Code のステータスバーに表示します。「均等なペースで使っていたら、今はここ」という目安の印も付くので、リセットまで足りるかどうかがひと目で分かります。

```
週間 ■■□□□□□│□□□ 23%   Fable ■□□□□□□│□□□ 11%
```

塗った四角が実際に使った量、縦線が期間のうち過ぎた割合です。この例では、1週間の 71% が過ぎた時点で週間枠の 23% を使っているので、余裕があります。四角が縦線を越えているときは、リセットの前に使い切るペースで、項目がステータスバーの警告色になります。

数字で読みたい場合は、[`displayFormat` の設定](#設定)でほかの3つの形を選べます。

この拡張機能は、Anthropic が作ったものではなく、Anthropic とは関係ありません。

不具合や要望があれば、[GitHub の Issues](https://github.com/moriyama-dev/vscode-claude-code-usage-meter/issues) でお知らせください。

## インストール

Windows、macOS、Linux（Ubuntu を含む）のどれでも同じように使えます。Claude のサブスクリプションでサインインした Claude Code 拡張機能が必要です。

### VS Code

1. 拡張機能ビューを開きます。Windows と Linux では <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>X</kbd>、macOS では <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>X</kbd> です。
2. **Usage Meter for Claude Code** を検索して、**インストール**（Install）を押します。

[Visual Studio Marketplace のページ](https://marketplace.visualstudio.com/items?itemName=moriyama-dev.vscode-claude-code-usage-meter)からも入れられます。ターミナルから入れる場合は次のとおりです。

```sh
code --install-extension moriyama-dev.vscode-claude-code-usage-meter
```

**更新は自動です。** 新しい版が出ると、VS Code が Marketplace から自動で入れます（`extensions.autoUpdate` をオフにしている場合を除く）。

### VSCodium

1. 拡張機能ビューを開きます。ショートカットは VS Code と同じです。
2. **Usage Meter for Claude Code** を検索して、**インストール**（Install）を押します。

VSCodium は [Open VSX](https://open-vsx.org/extension/moriyama-dev/vscode-claude-code-usage-meter) から拡張機能を取得します。ターミナルから入れる場合は次のとおりです。

```sh
codium --install-extension moriyama-dev.vscode-claude-code-usage-meter
```

こちらも**更新は自動です。** VSCodium が Open VSX から新しい版を自動で入れます。

### `.vsix` ファイルから

各リリースの `.vsix` ファイルを [GitHub Releases](https://github.com/moriyama-dev/vscode-claude-code-usage-meter/releases/latest) にも置いています。拡張機能ビューの上部にある **...** メニューから **VSIX からのインストール...**（Install from VSIX...）を選び、ダウンロードしたファイルを指定します。この方法で入れたものは自動では更新されないので、新しい版が出たら新しいファイルを入れ直してください。

### リモートのウィンドウ

Remote - SSH、WSL、dev container のウィンドウでは、Claude Code 拡張機能が動いているリモート側にインストールします。VS Code が **SSH: … にインストール**（Install in SSH: …）のボタンを出します。

## 表示される内容

プランにある利用枠ごとに、ステータスバーの項目が1つ出ます。

- **週間**（Week）: すべてのモデルを合わせた週間の利用枠。
- **5時間**（5h）: 5時間のセッション枠。この枠があるプランだけ。
- **Fable** などのモデル名: モデルごとの週間の利用枠。この枠があるプランだけ。

項目にマウスを乗せると、それぞれの枠について次の内容が出ます。

- 使った割合の棒と、その下に、均等なペースで使っていた場合の今の時点の割合の棒
- リセットの日時
- 予測: 今のペースだとリセット時に何%ほど使っているか、または、いつごろ使い切るか
- 値をいつ取得したか

項目をクリックすると、すぐに更新し、新しい値でツールチップが開き直ります。ツールチップの **今すぐ更新** でも更新できます。最初の項目の前に時計のアイコンが付いているときは、値が1時間以上前のものです。

リセットの前に使い切るペースの枠は、項目がステータスバーの警告色になります。使い切った枠は、エラーの色になります。

## 設定

| 設定                                          | 既定値  | 内容                                                                                   |
| --------------------------------------------- | ------- | -------------------------------------------------------------------------------------- |
| `claudeCodeUsageMeter.displayFormat`          | `bar`   | ステータスバーでの各枠の書き方。下の表を見てください。                                 |
| `claudeCodeUsageMeter.refreshOnClickOnly`     | `false` | メーターをクリックしたときだけ更新します。オフのときは、下の間隔で自動的に更新します。 |
| `claudeCodeUsageMeter.refreshIntervalMinutes` | `5`     | 自動更新の間隔（分、3 以上）。上の設定がオンのときは使われません。                     |

`displayFormat` の値:

| 値        | 表示                       | 内容                                                                               |
| --------- | -------------------------- | ---------------------------------------------------------------------------------- |
| `bar`     | `週間 ■■□□□□□│□□□ 23%`     | 塗った四角が使った割合、縦線が「均等なペースなら今ここ」の目安です。               |
| `labels`  | `週間 使用 23% · 目安 71%` | 同じ2つの数字を、ラベルつきで並べます。                                            |
| `verdict` | `✓ 週間 23%`               | リセットまで足りるペースならチェック、足りないペースなら警告のアイコンを付けます。 |
| `numbers` | `週間 23% (71%)`           | 使った割合と、括弧の中に均等なペースの目安。0.2.0 より前はこの形だけでした。       |

ツールチップは、どの形でも同じです。

## コマンド

どれもコマンドパレットの **Claude Code Usage** の下にあります。

| コマンド                              | 内容                                                                       |
| ------------------------------------- | -------------------------------------------------------------------------- |
| **利用量を更新**（Refresh Usage）     | 今すぐ値を取得します。                                                     |
| **問題を報告**（Report an Issue）     | 版や環境をあらかじめ入れた状態で、GitHub の新しい Issue の画面を開きます。 |
| **要望を伝える**（Request a Feature） | 要望を書くための、GitHub の新しい Issue の画面を開きます。                 |
| **GitHub で開く**（Open on GitHub）   | リポジトリのページを開きます。                                             |

フィードバック用の3つのリンクは、ツールチップの一番下にもあります。GitHub の画面で送信するまで、何も送られません。あらかじめ入る内容は、版の番号、OS、表示言語、日時だけです。

## 仕組み

- Claude Code 拡張機能に同梱されている Claude Code の CLI で `/usage` を実行します。`/usage` はローカルのコマンドで、モデルを呼び出さず、トークンも使いません。Claude Code が持っている値が数分以上前のものなら、CLI が新しい値を取得して、自分の設定ファイルに保存します。
- 値は、その設定ファイル `~/.claude.json`（または `$CLAUDE_CONFIG_DIR/.claude.json`）から読みます。Claude Code のパネルで `/usage` を開いたときなど、Claude Code 自身がこのファイルを更新した場合も反映します。
- この実行のあいだは、フックと MCP サーバーをオフにし、セッションのファイルも書きません。数分おきに更新しても、何も残りません。
- この拡張機能は、サインインの認証情報を読みません。自分では通信もしません。通信するのは、利用量を取得するときの Claude Code の CLI だけです。
- ワークスペースのファイルは一切読みません。

## うまくいかないとき

表示できる値がないとき、ステータスバーには **Claude —** と出ます。マウスを乗せると理由が出ます。ログは **出力 › Usage Meter for Claude Code** にあります。

- **「Claude Code 拡張機能がインストールされていません。」** この拡張機能が動いているのと同じ場所（リモートのウィンドウならリモート側）に Claude Code を入れてください。
- **「利用量の値がまだありません。」** プランの利用枠は、Claude のサブスクリプションにだけあります。API キーで使っている場合は、表示するものがありません。サブスクリプションの場合は、Claude Code を一度起動してサインインしてから、項目をクリックしてください。
- **「Claude Code から利用量を取得できませんでした。」** CLI が返したエラーがログに出ています。項目をクリックすると、もう一度試します。

## 必要なもの

- VS Code 1.140 以降。VSCodium の場合は [Open VSX](https://open-vsx.org/extension/moriyama-dev/vscode-claude-code-usage-meter) から入れてください。
- Claude のサブスクリプションでサインインした Claude Code 拡張機能。Claude Code 2.1.325 で動作を確認しています。

## ライセンス

[MIT](LICENSE)
