# ダメ計Bot（pkdamagebot）

ポケモン対戦（SV・第9世代）のダメージ計算をして、結果をそのままDiscordに貼れる画像（PNG）にするBotです。

Discordで `/dame` と打つと、計算結果の画像をチャンネルに貼ります。ローカルのCLI（対話形式／1行指定）でも同じ計算ができます。

![sample](docs/sample.png)

## セットアップ

Node.js 20 以上が必要です。

```sh
npm install
```

## Discordで使う

### 1. Discordアプリを作る

[Discord Developer Portal](https://discord.com/developers/applications) で「New Application」を作ります（名前は「ダメ計Bot」など）。

| 画面 | やること |
| --- | --- |
| General Information | **Application ID** をコピー |
| Bot | 「Reset Token」で **トークン** を発行してコピー（Privileged Gateway Intents は全部オフのままでOK） |
| Installation | Installation Contexts で **Guild Install** と **User Install** にチェック。Install Link は「Discord Provided Link」。Guild Install の Scopes に `applications.commands` と `bot` |

### 2. 設定ファイルを作る

```sh
cp .env.example .env
```

`.env` に `DISCORD_TOKEN` と `DISCORD_APPLICATION_ID` を書きます。
開発中は `DISCORD_GUILD_ID`（試すサーバーのID。サーバー名を右クリック→「サーバーIDをコピー」、開発者モードが必要）も入れると、コマンドがすぐ反映されます。

### 3. コマンドを登録して起動する

```sh
npm run register   # /dame を登録（コマンドの定義を変えたときだけ）
npm run bot        # Bot を起動（起動している間だけ動きます）
```

Installation 画面の Install Link を開くと、サーバーに追加するか、自分のアカウントに追加（どのサーバーやDMでも使える）かを選べます。

### 4. 使う

```
/dame 攻撃側:サーフゴー@メガネ ひかえめ C252 技:ゴールドラッシュ 防御側:ハバタクカミ H4
```

- 攻撃側・防御側・技は、打ちかけると候補が出ます（ポケモン名 → `@`で持ち物 → 空白を入れると努力値・性格・特性・テラスの候補）
- ダブル・急所・天候・フィールド・壁・てだすけ・フレンドガードは追加オプションで指定します
- 「自分だけに表示」をオンにすると、結果が自分にだけ見えます
- 入力ミスがあったときは、エラーと書き方の例が本人にだけ表示されます

## ローカルで使う

### 対話形式

```sh
npm run calc
```

質問に順番に答えると計算して `out/` に画像を書き出します。

- ポケモン・技・持ち物・テラスタイプは、文字を打つと候補が絞り込まれます（「サーフ」→サーフゴー、「シャドボ」→シャドーボール、「メガネ」→こだわりメガネ）
- 特性・性格は選択肢から選びます（性格は技の分類に合わせて おすすめが先頭に出ます）
- 場の条件（ダブル・天候・フィールド・壁・急所など）はスペースでまとめて選びます
- 計算後は「防御側を変える」「技だけ変える」「攻守を入れ替える」などで続けて計算できます
- 毎回、同じ計算を1行で実行するコマンドも表示します

### 1行で指定

```sh
npm run calc -- "<攻撃側>" "<技>" "<防御側>" [オプション]
```

```sh
npm run calc -- "サーフゴー@メガネ ひかえめ C252" ゴールドラッシュ "ハバタクカミ H4"
# サーフゴーのゴールドラッシュ → ハバタクカミ: 266〜314 (203.1%〜239.7%) 確定1発
# 画像: out/サーフゴー-ゴールドラッシュ-ハバタクカミ.png

npm run calc -- "パオジアン@タスキ いじっぱり A252 テラスあく" "つららおとし 急所" "カイリュー H252B4 マルチスケイル" --doubles
npm run calc -- "ウーラオス-れんげき@ハチマキ いじっぱり A252" すいりゅうれんだ "ハバタクカミ H252B4 テラスフェアリー"
```

`npm run calc -- --help` で全オプションが出ます。

### 型の書き方

空白区切りで、ポケモン名以外は順不同です。ひらがな・カタカナ、全角・半角のどちらでも通ります。

| 書き方 | 例 |
| --- | --- |
| ポケモン@持ち物（先頭） | `サーフゴー@こだわりメガネ`、`サーフゴー@メガネ` |
| フォルム違い | `ウォッシュロトム`、`ロトム-ウォッシュ`、`オーガポン(いどのめん)`、`ウーラオス-れんげき` |
| 性格 | `ひかえめ` |
| 努力値 | `H252D4`、`C252S4`（書かなければ無振り） |
| 個体値 | `個体S0`、`IV:A0`（書かなければ31） |
| ランク補正 | `C+1`、`B-1` |
| テラスタル | `テラスはがね` |
| 特性 | `ちょすい` または `特性:かたやぶり`（書かなければそのポケモンの1つ目の特性） |
| その他 | `Lv50`、`HP50%`、`やけど`、`まひ` |

持ち物の略称：メガネ / ハチマキ / スカーフ / チョッキ / タスキ / 珠 / 残飯 / ブーエナ / 帯

### オプション

| オプション | 内容 |
| --- | --- |
| `-o, --out <file>` | 出力先（既定は `out/` 以下） |
| `--doubles` | ダブルバトル |
| `--weather 晴れ\|雨\|砂\|雪` | 天候 |
| `--terrain エレキ\|グラス\|ミスト\|サイコ` | フィールド |
| `--crit` | 急所（技名の後ろに「急所」でも可） |
| `--reflect` / `--light-screen` / `--aurora-veil` | 防御側の壁 |
| `--helping-hand` / `--friend-guard` | てだすけ / フレンドガード |
| `--json` | 計算結果をJSONでも表示 |

## 構成

```
src/
  names.ts   日本語名 ⇔ @smogon/calc の英語名の変換（略称・フォルム表記の吸収）
  parse.ts   「サーフゴー@メガネ ひかえめ C252」のような1行の型表記を読む
  calc.ts    @smogon/calc で計算し、表示用の形（CalcView）にする
  render.ts  CalcView から SVG を組み立て、resvg で PNG にする
  cli.ts     ローカル実行用（引数なしなら対話形式）
  discord/
    command.ts      /dame コマンドの定義
    autocomplete.ts 入力候補の生成
    handlers.ts     コマンド・候補のリクエストを処理
    bot.ts          Bot の起動（Gateway 接続）
    register.ts     コマンドの登録
  interactive.ts 対話形式の入力
data/names.json        名前の対応表（生成済み）
scripts/build-names.mjs 対応表の再生成
```

- ダメージ計算：[@smogon/calc](https://github.com/smogon/damage-calc)
- 画像：[@resvg/resvg-js](https://github.com/yisibl/resvg-js)、フォントは Noto Sans JP（`@expo-google-fonts/noto-sans-jp` 経由、OFL）
- 日本語名：[PokeAPI](https://github.com/PokeAPI/pokeapi) の CSV から生成

### 名前の対応表を作り直す

新しいポケモンや技が増えたときは、PokeAPI の `data/v2/csv` を取得して再生成します。

```sh
git clone --depth 1 https://github.com/PokeAPI/pokeapi.git /tmp/pokeapi
npm run build:names -- /tmp/pokeapi/data/v2/csv
```

## 既知の制限

- 1行指定で特性を書かないと、そのポケモンの1つ目の特性で計算します（例：カイリューは「せいしんりょく」）。マルチスケイルなどは明示してください（対話形式では選択肢から選べます）。
- パルデアケンタロスの3フォルムのように日本語名が同じものは、英語名（`Tauros-Paldea-Aqua` など）で指定してください。英語名はどの項目でも使えます。
- 連続技は合計ダメージを表示し、乱数の一覧は省略します。
- Bot は `npm run bot` を実行しているPCが起動している間だけ応答します。常時動かすにはサーバー（VPSなど）での常駐が必要です。
