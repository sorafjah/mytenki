# マイ天気予報

家と行き先、2か所の天気を、自分の出る時刻・着く時刻・帰る時刻にあわせて見るスマホ向けの天気アプリ。

https://sorafjah.github.io/mytenki/

- 天気のデータ：[Open-Meteo.com](https://open-meteo.com/)（CC BY 4.0、非商用の無料枠）
- 場所の検索：国土地理院の住所検索、Open-Meteo Geocoding
- 登録した場所・設定・記録は端末の中（localStorage）だけに保存
- 気圧の下がり方の段階（12時間で3〜18hPa）と服装の区切りは、このアプリのめやす
- 花粉の「気をつけ度」は、地域ごとの時期と天気（気温・風・雨）から出すめやす。実測や予報のデータではない
- 計算は `js/logic.js`、画面は `js/app.js`。確認は `node --test tests/*.mjs`
