/* 楷体子集与状态行人名：静态资源 + 字体串回落 + 拆段规则
   这一层没有像素可比，故分三段验：
     1. 子集文件本身（在、多大、生成脚本覆盖了哪些字区）
     2. theme 的字体串（没加载 / 已加载 两种）
     3. 状态行拆段（访客不拆、有名字拆、AI 也拆、两种文案写法都认）
   续弈起手时刻另在 check-resume 里验。 */

const path = require('path');
const fs = require('fs');
const H = require('./harness.js');

const ROOT = path.join(__dirname, '..');
const { wx } = H.makeWx();
global.wx = wx;
wx.loadFont = () => '';

const T = require(path.join(ROOT, 'theme.js'));
const Store = require(path.join(ROOT, 'core/store.js'));
const Play = require(path.join(ROOT, 'screens/play.js'));

H.title('楷体子集文件');
const kaiPath = path.join(ROOT, 'assets/yj-kai.ttf');
const kai = fs.existsSync(kaiPath) ? fs.statSync(kaiPath) : null;
H.ok(!!kai, 'assets/yj-kai.ttf 存在');
H.ok(kai && kai.size > 500 * 1024, '体积过小说明字集被截断', kai ? (kai.size / 1024).toFixed(0) + 'KB' : '-');
H.ok(kai && kai.size < 2.2 * 1024 * 1024, '体积过大压包体（主包 4MB）', kai ? (kai.size / 1048576).toFixed(2) + 'MB' : '-');
/* ttf 头魔数：00 01 00 00 或 'true' */
const head = kai ? fs.readFileSync(kaiPath).slice(0, 4) : Buffer.alloc(0);
const isTtf = head[0] === 0x00 && head[1] === 0x01 && head[2] === 0x00 && head[3] === 0x00;
H.ok(isTtf, '真 TrueType 格式（wx.loadFont 不收 woff/otf）', head.toString('hex'));

const gen = fs.readFileSync(path.join(ROOT, 'tools/kai-gen.js'), 'utf8');
H.ok(gen.indexOf('const GB1') >= 0, '生成脚本内嵌 GB2312 一级字表');
H.ok(gen.indexOf('NAME_CHARS') >= 0, '生成脚本另有姓名用字补充');
const must = ['砚', '婷', '磊', '鑫', '弈', '境'];
let missing = must.filter(c => gen.indexOf(c) < 0);
H.ok(missing.length === 0, '字表覆盖常见姓名与界面用字', missing.length ? '缺 ' + missing.join('') : '齐');

H.title('字体串回落');
H.ok(T.hasKaiFont() === false, '未加载时 hasKaiFont 为假');
const noFont = T.kai(23, 400);
H.ok(noFont.indexOf('Songti') >= 0, '未加载时回落到 serif 链', noFont);
H.ok(noFont.indexOf('undefined') < 0, '未加载时字体串无 undefined', noFont);
const titleNoFont = T.title(23, 400);
H.ok(titleNoFont.indexOf('undefined') < 0, '标题字体串同样无 undefined');

wx.loadFont = p => (String(p).indexOf('kai') >= 0 ? 'yjKaiTest' : 'yjTitleTest');
T.loadKaiFont();
H.ok(T.hasKaiFont() === true, '加载成功后 hasKaiFont 为真');
const withFont = T.kai(23, 400);
H.ok(withFont.indexOf('yjKaiTest') >= 0, '加载后字体串带上 family', withFont);
H.ok(withFont.indexOf('Songti') > withFont.indexOf('yjKaiTest'), 'family 排在回落链前面');
H.ok(T.kai(14, 700).indexOf('700') === 0, '字重写在最前');

H.title('状态行拆段');
Store.add('林砚秋');
Store.setActive(Store.list()[0].id);
const app = { invalidate() {}, back() {}, toast() {}, home() {} };
const p = new Play(app, 'gomoku', { levelN: 3, side: 'black' });

H.eq(p.you, '林砚秋', '取到当前账号名');
const segs1 = p._statusSegs('轮到林砚秋落子');
H.ok(!!segs1 && segs1.some(s => s.name === 'me'), '「轮到<名>落子」拆出名字段');
H.eq(segs1.map(s => s.t || '{' + s.name + '}').join(''), '轮到{me}落子', '三段顺序正确');
const segs2 = p._statusSegs('轮到你落子');
H.ok(!!segs2 && segs2.some(s => s.name === 'me'), '「轮到你落子」也认（引擎口径）');
const segs3 = p._statusSegs('你无子可下 · 轮到 AI 落子');
H.ok(!!segs3 && segs3.some(s => s.name === 'me'), '一句里同时有「你」与 AI');
H.ok(segs3.some(s => s.name === 'ai'), '　AI 拆出 ai 段');

/* 访客：不拆，整行原样 */
Store.setActive('');
const p2 = new Play(app, 'gomoku', { levelN: 3, side: 'black' });
H.eq(p2.you, '你', '访客的名字是「你」');
H.ok(p2._statusSegs('轮到你落子') === null, '访客不拆段（App 访客也不包 uname）');
H.ok(p2._statusSegs('轮到 AI 落子') === null, '访客的 AI 也不包 ainame');

H.title('关于页体积');
const aboutSrc = fs.readFileSync(path.join(ROOT, 'core/about.js'), 'utf8');
H.ok(aboutSrc.indexOf('16.1 MB') < 0, '不再写 App 的 APK 体积');
const m = /const APP_SIZE = '([^']+)'/.exec(aboutSrc);
H.ok(!!m, '体积常量还在（发版时回填）', m ? m[1] : '-');

H.done();
