// Assembles src/ into a single-file index.html (same output as build.py, no Python needed).
// Vercel runs this on every deploy. Locally: node build.js
const fs = require('fs');
const rd = f => fs.readFileSync('src/' + f, 'utf8');
const three = fs.readFileSync('node_modules/three/build/three.min.js', 'utf8').trim();
let head = rd('head.html');
if (!head.includes('</style>')) throw new Error('head.html: no </style> to attach agent.css to');
head = head.replace('</style>', () => rd('agent.css') + '\n</style>');
let app = rd('app.js').replace(/\s+$/, '');
if (!app.endsWith('})();')) throw new Error('app.js must end with })(); so bridge.js can be spliced into its closure');
app = app.slice(0, -5) + '\n' + rd('bridge.js') + '\n})();';
const imgs = fs.readFileSync('src/imgs.json', 'utf8').trim();
const out = head + '\n' + rd('agent.html') +
  '\n<script>window.NG_IMGS=' + imgs + ';</script>\n' +
  '<script>\n' + three + '\n</script>\n' +
  '<script>\n' + rd('sim.js') + '\n</script>\n' +
  '<script>\n' + rd('workshop.js') + '\n</script>\n' +
  '<script>\n' + rd('agent-core.js') + '\n</script>\n' +
  '<script>\n' + app + '\n</script>\n' +
  '<script>\n' + rd('agent-ui.js') + '\n</script>\n' +
  '<script>\n' + rd('rocketimg.js') + '\n</script>\n' +
  '<script>\n' + rd('wsview.js') + '\n</script>\n';
fs.writeFileSync('index.html', out);
console.log('index.html written, ' + Math.round(out.length / 1024) + ' KB');
