# AMS-PORTFOLIO

作品閲覧用のシンプルなポートフォリオと管理用ダッシュボードです。

## GitHub Pages
GitHub の Settings → Pages → Build and deployment で、Source を Deploy from a branch、Branch を main、フォルダを / (root) に設定してください。
- 公開サイト: https://ams-v-livers.github.io/AMS-PORTFOLIO/
- 管理画面: https://ams-v-livers.github.io/AMS-PORTFOLIO/admin/

## ダッシュボード
1. GitHub の Fine-grained personal access token を作成。Repository access は AMS-PORTFOLIO のみに限定、Repository permissions → Contents: Read and write を指定します。期限を設定してください。
2. 管理画面でトークンを入力し接続。トークンはメモリに保持され、保存されません。
3. 作品・カテゴリー・サイト設定を編集して下書きを保存。公開対象の作品を選択し、GitHubへ公開を実行します。
4. GitHub Pages の反映を待ちます。

作品ごとに複数枚（アプリ側の枚数制限なし）の画像を登録できます。ファイル複数選択、ドラッグ＆ドロップ、クリップボードからの貼り付けに対応します。画像はWebPに縮小変換され、公開時に images/ に保存されます。先頭画像は一覧のカバーになります。詳細ページには縦横比を維持して全画像を表示し、各画像を拡大できます。ブラウザの保存容量やGitHubの利用制限は適用されます。公開データは data/portfolio.json です。
下書きはブラウザの IndexedDB に保存されるため、別端末で編集する場合はバックアップのエクスポート/インポートを使用してください。公開済みデータは別端末から読み込み可能です。
管理HTML自体は公開されますが、書き込みには GitHub 認証とリポジトリ権限が必要です。未公開の下書きはGitHubへ送信されません。公開した作品を削除・非公開にしても、公開リポジトリのGit履歴やキャッシュに以前の内容が残る可能性があります。機密情報や個人情報は公開しないでください。
