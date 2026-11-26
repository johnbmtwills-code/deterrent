const fs=require('fs');
const html=`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<title>Deterrent</title>
<meta name="apple-mobile-web-app-capable" content="yes">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Share+Tech+Mono&display=swap">
<style>
:root{--bg:#020507;color-scheme:dark}
html,body{height:100%;margin:0;background:var(--bg);overflow:hidden;overscroll-behavior:none}
body{touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
#c{position:fixed;left:0;top:0;display:block;touch-action:none}
</style>
</head>
<body>
<canvas id="c" aria-label="Deterrent game board"></canvas>
<script>const MAP=${fs.readFileSync('map.json','utf8')};</script>
<script>
${fs.readFileSync('game.js','utf8')}
</script>
</body>
</html>
`;
fs.writeFileSync('index.html',html);
console.log(fs.statSync('index.html').size);
