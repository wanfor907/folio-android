// 仅用于安卓打包副本。上游仍以英文创建控件，数据、书页和用户输入保持原样。
(() => {
  'use strict';

  const zh = {
    // 导航、书架、添加与排序
    'Bookshelf': '书架', 'Back to the shelf': '返回书架', 'All books': '全部图书', 'Search': '搜索',
    'Arrange the shelf': '整理书架', 'Bookcase': '书柜', 'Type': '排版', 'About this book': '图书详情',
    'Dictionaries': '词典', 'Light and room': '灯光与环境', 'Add books': '添加图书', 'Settings': '设置',
    'Add a folder': '添加文件夹', 'Catalogue': '在线书库', 'Desktop app': '桌面版', 'Files': '选择文件',
    'A folder, as a shelf': '将文件夹导入为书架', 'Group': '分组', 'Order': '排序', 'None': '无',
    'Author': '作者', 'Letter': '首字母', 'Status': '阅读状态', 'My shelves': '我的书架',
    'Reading now': '正在阅读', 'Not started': '未读', 'Finished': '已读完', 'No author': '作者不详',
    'Added': '添加时间', 'Recently read': '最近阅读', 'Title': '书名', 'Colour': '颜色',
    'Size': '大小', 'Progress': '阅读进度', 'Most marked': '批注数量', 'My order': '自定义顺序',
    'New shelf': '新建书架', 'New shelf …': '新建书架…', 'Name of a new shelf': '新书架名称',
    'Name of the new shelf': '新书架名称', 'Make the shelf': '创建书架', 'Its name': '书架名称',
    "The shelf's name": '书架名称', 'Shelf': '书架', 'Section': '分区', 'Folders': '文件夹',
    'On no shelf': '未归入书架', 'Not on a shelf': '未归入书架', 'Onto a shelf': '移至书架',
    'Remove the shelf; its books stay': '移除书架并保留图书', 'Remove the shelf': '移除书架',
    'Search your books': '搜索书库', 'Delete them': '删除所选图书', 'Keep them': '保留所选图书',
    'Removed books': '已移除的图书', 'Delete the ticked books': '删除所选图书',
    'Put the ticked books on a shelf': '将所选图书移至书架', 'Tick all': '全选', 'Tick several': '多选',
    'Bin': '回收站', 'Delete them for good': '永久删除这些图书', 'Keep it': '保留', 'Bring back': '恢复',

    // 阅读、跳页、搜索与笔记
    'Contents and notes': '目录与笔记', 'Search in this dictionary': '搜索此词典',
    'Search in this book': '搜索本书', 'What was found': '搜索结果', 'The one before': '上一条结果',
    'The next one': '下一条结果', 'End the search': '结束搜索', 'The ones before': '查看之前的结果',
    'Pages and tools': '页码与工具', 'Previous page': '上一页', 'Go to a page': '跳转到指定页',
    'Next page': '下一页', 'Bookmark': '书签', 'No tool': '手形工具', 'Tools': '工具',
    'Undo': '撤销', 'Redo': '重做', 'Reading glass': '放大镜', 'Page': '页码',
    'Printed on this page': '本页印刷页码', 'These words': '所选文字', 'Look it up': '查词',
    'Copy': '复制', 'Another colour': '换个颜色', 'Remove the highlight': '移除高亮',
    'Find in this book': '在本书中查找', 'Dictionary': '词典', 'A note on the page': '页面笔记',
    'Tool': '工具', 'Close': '关闭', 'Clear': '清空', 'Back': '返回', 'Contents': '目录',
    'Pages': '页面', 'Your notes': '我的笔记', 'No bookmarks or marks yet': '暂无书签或批注',
    'Copy the highlighted words': '复制高亮文字', "The bookmark's name": '书签名称',
    'This scan has pictures of its pages, but no words to search.': '这是扫描件，只有页面图片，无法搜索文字。',

    // 设置和使用说明
    'How to': '使用帮助', 'Paper': '纸张', 'Wears as you read': '随阅读逐渐磨损',
    'Books wear as you read them': '书本随阅读逐渐磨损', 'Strong shine-through': '增强纸张透印',
    'The other side’s print shows through more strongly': '让纸张背面的文字更明显地透出来',
    'New books': '新书装帧', 'Binding for new books': '新书装帧', 'Storage': '存储空间',
    'Backup': '备份', 'Save everything in one file': '将整个书库备份为一个文件',
    'Bring a backup back': '从备份恢复', 'Download the desktop app': '下载桌面版',
    'Add Folio to the Home Screen to keep your books safe.': '将 Folio 添加到主屏幕，保护书库数据。',
    'Swipe, tap a side, or take the page by a corner': '滑动、轻点页面两侧或拖动页角即可翻页',
    'Tap the middle to show or hide the buttons': '轻点页面中央，显示或隐藏工具栏',
    'Pinch, or tap the text twice': '双指捏合或双击正文即可缩放',
    'Hold a word to copy, mark or look it up; draw on for more': '长按文字可复制、标记或查词，继续拖动可扩大选区',
    'Touch a page in the air and it stops': '轻触正在翻动的书页，让它停下',
    'Tap a flag, then once more to go there': '轻点书签查看位置，再点一次即可跳转',
    'Hold a tool for its colours and more': '长按工具可调整颜色等选项',
    'Pen in hand, tap the paper and type': '选中笔后，轻点书页即可输入文字',
    'Hold a book to move it along the shelf': '长按图书可在书架上拖动',
    'Page, or book': '翻页或切换图书', 'Open': '打开', 'Highlighter, pen, pencil, eraser': '荧光笔、钢笔、铅笔、橡皮擦',
    'Undo; with ⇧, redo': '撤销，配合 ⇧ 键可重做', 'Back to where you were': '返回之前的阅读位置', 'Zoom': '缩放',

    // 纸张和图书详情
    'Book wove': '书纸', 'Bright': '亮白纸', 'Antique': '仿古', 'Laid': '帘纹纸',
    'Bible': '字典纸', 'Newsprint': '新闻纸', 'Coated': '铜版纸', 'Papyrus': '莎草纸',
    'Parchment': '羊皮纸', 'Bamboo paper': '竹纸', 'Letter paper': '信纸', 'Indigo paper': '瓷青纸',
    'Weight': '克重', 'Tooth': '粗糙度', 'Sheen': '光泽', 'Shade': '色调', 'Age': '老化', 'Wear': '磨损',
    'Open the book': '打开图书', 'Contents and marks': '目录与批注', 'The book itself': '图书信息与外观',
    'Bound in': '装帧材质', 'Bind all books like this': '对所有图书应用此装帧', 'Leave them': '保持原样',
    'Right to left': '从右向左阅读', 'The book is read from right to left': '从右向左阅读这本书',
    'Like the others': '使用书库默认纸张', 'Export the PDF with its marks': '导出带批注的 PDF',
    'Remove the book': '移除图书', 'Remove it, with its marks': '移除图书及其批注',
    'Cloth': '布面', 'Leather': '皮面', 'Its own colour': '原色', 'Morocco red': '摩洛哥红', 'Vermilion': '朱红',
    'Burgundy': '酒红', 'Aubergine': '茄紫', 'Navy': '藏蓝', 'Cobalt': '钴蓝', 'Slate blue': '灰蓝',
    'Bottle green': '墨绿', 'Moss': '苔绿', 'Sage': '鼠尾草绿', 'Ochre': '赭黄', 'Tan': '黄褐色',
    'Chestnut': '栗色', 'Linen': '亚麻色', 'Grey': '灰色', 'Black': '黑色', 'Its own cover': '原书封面',
    "The PDF's first page": 'PDF 首页', 'Stamped': '烫印封面', 'A picture of your own': '自选封面图片',
    'Lettering': '印字书脊', 'Label': '书脊标签', 'Compartments': '分格式书脊',

    // 排版
    'Space between lines': '行距', 'Margins': '页边距', 'Style': '样式', 'Typeface': '字体',
    'Curiosities': '历史版式', 'Easier to read': '易读模式', 'Details': '详细设置',
    'Even right edge': '两端对齐', 'Space between paragraphs': '增加段间距', 'Notes at the end': '注释放在文末',
    'Title on every page': '每页显示标题', 'Divide words': '允许单词断行', 'New books too': '同时应用于新书',
    'Set new books like this': '将此排版应用于新书', 'Your handwriting moves along with its lines': '手写批注会随文字移动',
    'Go ahead': '继续', 'Leave it as it is': '保持原样', 'The style as it came': '恢复默认版式',
    'Novel': '小说', 'Essay': '散文', 'Modern': '现代', 'Classic': '经典', 'Critical': '校注本',
    'Fine press': '精印本', 'Papyrus roll': '莎草纸卷', 'English scribe': '英格兰手抄本', 'Gutenberg': '古腾堡',
    'Alcalá': '阿尔卡拉', 'Oxford': '牛津', 'Fraktur': '德文哥特体', 'Kurrent letter': '德文手写体',
    'New Typography': '新字体排印', 'Typescript': '打字稿', 'Song print': '宋刻本', 'Gold on indigo': '瓷青金书',
    'Shanghai': '上海', 'small': '小', 'large': '大', 'tight': '紧', 'airy': '松', 'narrow': '窄', 'broad': '宽',

    // 灯光与环境
    'Lights': '灯光', 'Dark pages': '深色书页', 'Wall': '墙面', 'Table': '桌面', 'Plaster': '灰泥墙',
    'The colour of the book': '跟随封面颜色', 'Painted': '漆面', 'Oak': '橡木', 'Walnut': '胡桃木',
    'Candle': '蜡烛', 'Oil lamp': '油灯', "Banker's lamp": '银行家台灯', 'Fireside': '壁炉',
    'Sunny window': '晴日窗边', 'Rainy window': '雨天窗边', 'Daylight': '日光', 'Brightness': '亮度',
    'Wick': '灯芯高度', 'Dimmer': '台灯亮度', 'Fire': '火光', 'Sun': '阳光', 'Flicker': '闪烁',
    'Flames': '火焰', 'Breeze': '微风', 'Rain': '雨势', 'Warmth': '色温', 'Follow the clock': '跟随系统时间',
    'Time of day': '时刻', 'Minutes': '分钟', 'Five more minutes': '延长五分钟', 'Side': '光源位置',
    'On the left': '左侧', 'On the right': '右侧', 'dim': '暗', 'bright': '亮', 'calm': '静', 'lively': '动',

    // 工具
    'Pen': '钢笔', 'Pencil': '铅笔', 'Eraser': '橡皮擦', 'Highlighter': '荧光笔', 'Highlight': '高亮',
    'Blue-black': '蓝黑色', 'Red': '红色', 'Blue': '蓝色', 'Green': '绿色', 'Yellow': '黄色', 'Pink': '粉色',
    'Orange': '橙色', 'Violet': '紫色', 'Graphite': '石墨色', '2H, hard and pale': '2H，硬而浅',
    '4B, soft and dark': '4B，软而深', 'As it came': '恢复默认设置', 'Lead': '笔芯硬度',
    'Thickness': '粗细', 'Strength': '浓度', 'How much it follows your pressure': '压感灵敏度',
    'Steadiness': '防抖', 'Tip': '笔尖', 'Chisel tip': '斜头', 'Round tip': '圆头', 'Keep to the lines of text': '贴合文字行',

    // 在线书库与词典。作品、作者、词条、词典名称均保留原文。
    'Library': '书库', 'Language': '语言', 'Subject': '主题', 'Period': '年代',
    'Search free libraries': '搜索免费书库', 'Filters': '筛选', 'Nothing found': '未找到结果',
    'Fetching it': '正在下载', 'On the shelf': '已在书架上', 'Fetch it': '下载',
    'Another dictionary': '切换词典', 'All dictionaries': '全部词典', 'Look up a word': '查词',
    'Look words up in this one': '设为默认查词词典', 'No dictionary for this script': '没有适用于这种文字的词典',
    'Project Gutenberg': '古腾堡计划', 'Internet Archive': '互联网档案馆', 'Wikisource': '维基文库',
    'The Greek Library': '希腊文图书馆', 'Idealism Edition': '唯心主义文库',
    'Novels': '小说', 'Short stories': '短篇小说', 'Crime': '犯罪', 'Science fiction & fantasy': '科幻与奇幻',
    'Adventure': '冒险', 'Romance': '爱情', 'Historical novels': '历史小说', 'Humour': '幽默',
    'For children': '少儿读物', 'Poetry': '诗歌', 'Drama': '戏剧', 'Myths & folklore': '神话与民间传说',
    'Philosophy': '哲学', 'Religion': '宗教', 'History': '历史', 'Biography': '传记', 'Travel': '旅行',
    'Essays, letters & speeches': '随笔、书信与演讲', 'Politics & society': '政治与社会', 'Science': '科学',
    'Medicine & psychology': '医学与心理学', 'Nature': '自然', 'Art & architecture': '艺术与建筑',
    'Music': '音乐', 'Language & reference': '语言与工具书', 'Crafts & technology': '工艺与技术',
    'Magazines': '杂志', 'Antiquity': '古代', 'Middle Ages': '中世纪', '15th–16th century': '15 至 16 世纪',

    // 提示。底层异常保留原始详情，便于定位问题。
    'No connection': '网络连接失败', 'Copied': '已复制', 'Could not copy': '复制失败', 'Save': '保存',
    'The end': '已到书末', 'Front cover': '已到封面', 'Reading on from here': '已将这里设为新的阅读位置',
    'Could not open this PDF.': '无法打开此 PDF。', 'The PDF file for this book is missing.': '找不到本书的 PDF 文件。',
    'The PDF file is missing.': '找不到 PDF 文件。', 'Invalid PDF structure.': 'PDF 文件结构无效。',
    'No room left: your last marks could not be saved': '存储空间不足，最近的批注无法保存',
    'There is no room left for it.': '存储空间不足。', 'It could not be set like this': '无法应用此排版',
    'Exporting…': '正在导出…', 'Exported': '已导出', 'Export failed': '导出失败',
    'The backup failed': '备份失败', 'Import failed': '导入失败', 'That is not a Folio backup': '这不是 Folio 备份文件',
    'No books in that folder': '此文件夹中没有图书', 'Nothing new': '没有新增图书',
    'Another export is in progress': '另一个导出任务正在进行', 'Unavailable document': '无法访问该文件',
    'The candle burned down': '蜡烛已燃尽', 'Candle out': '蜡烛已熄灭',
  };

  const sortNames = {
    'full library': '全部图书', 'by author': '按作者分组', 'a–z': '按首字母分组',
    'by status': '按阅读状态分组', 'my shelves': '我的书架', added: '添加时间',
    recent: '最近阅读', title: '书名', author: '作者', colour: '颜色',
    size: '大小', progress: '阅读进度', marked: '批注数量', 'my order': '自定义顺序',
  };

  // 只匹配完整的界面句式。插值（如书名、页码、文件名）按原文保留。
  const patterns = [
    [/^(\d+) books?$/, '$1 本书'], [/^(\d+) percent read$/, '已读 $1%'],
    [/^(\d+) books? saved$/, '已备份 $1 本书'], [/^(\d+) more to come$/, '另有 $1 个文件等待导入'],
    [/^Exported with (\d+) marks?$/, '已导出，包含 $1 条批注'],
    [/^(\d+(?:\.\d+)? [KMG]B) of (\d+(?:\.\d+)? [KMG]B)$/, '已用 $1，共 $2'],
    [/^(\d+(?:\.\d+)? [KMG]B), (\d+) pages$/, '$1，$2 页'],
    [/^(\d+) minutes$/, '$1 分钟'], [/^c\. (\d+)$/, '约 $1 年'], [/^(\d+)th century$/, '$1 世纪'],
    [/^Back to page (.+), where you were reading$/s, '返回之前阅读的第 $1 页'],
    [/^Go on reading at page (.+)$/s, '从第 $1 页继续阅读'],
    [/^Go to page (.+)$/s, '跳转到第 $1 页'], [/^Page (.+)$/s, '第 $1 页'],
    [/^Bookmark, page (.+)$/s, '书签，第 $1 页'], [/^Your marks on page (.+)$/s, '第 $1 页的批注'],
    [/^Bring back (.+)$/s, '恢复《$1》'], [/^Removed: (.+)$/s, '已移除 $1'],
    [/^One folder now: (\d+)$/, '已合并文件夹，涉及 $1 本书'], [/^Bound anew: (\d+)$/, '已重新装帧 $1 本书'],
    [/^Not to be had: (.+)$/s, '无法获取《$1》'], [/^(.+): cannot be read$/s, '无法读取《$1》'],
    [/^(.+) as it came$/, (_, paper) => '恢复' + label(paper) + '的默认设置'],
    [/^(Pen|Pencil|Highlighter|Highlight), (.+)$/, (_, tool, color) => label(tool) + '，' + label(color[0].toUpperCase() + color.slice(1))],
    [/^Put back: (Eraser|(?:Pen|Pencil|Highlighter), .+)$/, (_, tool) => '收起' + translate(tool)],
    [/^(The candle burned down|Candle out): (\d+) min, (\d+) pages?$/, (_, state, mins, pages) => label(state) + '，已阅读 ' + mins + ' 分钟，共 ' + pages + ' 页'],
    [/^Light and room: (.+)$/, (_, names) => '灯光与环境，' + names.split(': ').map(name => label(name).replace(/^candle, (\d+) minutes left$/, '蜡烛剩余 $1 分钟')).join('，')],
    [/^Arrange the shelf: (.+) · (.+?)( ↓)?$/, (_, group, order, reverse) =>
      '整理书架，' + (sortNames[group] || group) + '，按' + (sortNames[order] || order) + '排序' + (reverse ? '，倒序' : '')],
    [/^(.+?)(, reversed)?: tap to turn round$/, (_, name, reverse) => label(name) + (reverse ? '，已倒序' : '') + '，轻点可反转顺序'],
    [/^(Export failed|The backup failed|Import failed): (.+)$/s, (_, state, error) => label(state) + '，' + label(error)],
  ];
  const label = value => Object.hasOwn(zh, value) ? zh[value] : value;

  // 导入摘要由多段统计拼接而成。文件名和书名中的普通逗号不作为分隔符。
  function importSummary(value) {
    return value.split(/, (?=\d+ (?:added|already here)|missing: |twice there: |can’t read |Nothing new)/).map(part =>
      part.replace(/^(\d+) added to (.+?)(?: in (\d+) folders?)?$/s,
        (_, count, shelf, folders) => '已将 ' + count + ' 本书添加至' + shelf + (folders ? '，共 ' + folders + ' 个文件夹' : ''))
        .replace(/^Nothing new for (.+)$/s, '$1 中没有新增图书')
        .replace(/^Nothing new$/, '没有新增图书')
        .replace(/^(\d+) added$/, '已添加 $1 本书')
        .replace(/^(\d+) already here$/, '已有 $1 本书')
        .replace(/^[Cc]an’t read /, '无法读取 ')
        .replace(/^[Tt]wice there: /, '重复的图书有 ')
        .replace(/^missing: /, '缺少 ')
        .replace(/ and (\d+) more$/, '，另有 $1 项')
    ).join('，');
  }

  let chinese = document.documentElement.lang === 'zh-CN';
  function translate(value) {
    if (!chinese || !value) return value;
    if (Object.hasOwn(zh, value)) return zh[value];
    if (/^(?:\d+ (?:added|already here)|Nothing new|[Cc]an’t read |[Tt]wice there: )/.test(value)) return importSummary(value);
    for (const [pattern, replacement] of patterns) {
      if (pattern.test(value)) return value.replace(pattern, replacement);
    }
    return value;
  }

  // 白名单只包含界面文案的直接父元素。目录、书名、作者、笔记、用户书架、
  // 搜索结果及词典内容都不属于这些位置。仅修改文本节点和无障碍属性。
  const roots = '#stage, #bar, #finder, #empty, #tray, #tray-mini, .pop, #note-in, #panel, #flag-tip, #toast';
  const captions = [
    '#empty > button', '#empty-desktop', '#add-menu button', '#arrange-pop h3',
    '#ap-group [data-group] > span', '#ap-order [data-order] > span', '.goto-own > span',
    '#panel-name', '#panel-body h3', '#panel-body .line > span', '#st-keep', '.how > span', '.keys > span',
    '.papers small', '.sl > span:first-child', '.styles small', '.more > span', '#ty-more summary > span', '#ty-sure > span',
    '[data-act="material-all"]', '[data-act="paper-lib"]', '[data-pane="book"] p.quiet',
    '#f-onto option[value="__new"]', '#f-onto option[value="__none"]', '#f-shelf option[value=""]', '#f-shelf option[value="__new"]',
    '#f-finds > p.quiet', '.found > p.none', '[data-lib]', '[data-lib] > .w',
    '.strips [data-k]:not([data-k="who"]) > [data-v]', '#toast > span', '#toast > button',
  ].join(',');
  const attributes = ['aria-label', 'title', 'placeholder'];
  const controls = '[aria-label],[title],#ap-new-shelf,#f-new,#f-author,#f-new-shelf,#f-section,[data-default-flag]';
  const targets = controls + ',' + captions;
  const originals = new WeakMap();
  let languages;

  // 排序弹窗用按钮的当前文字拼标题；切回英文时也要能找回原来的排序名。
  function englishOrder(el, value) {
    const word = el.querySelector('span')?.firstChild;
    const pair = originals.get(word)?.text;
    if (!pair || !value.startsWith(pair.shown)) return value;
    return pair.source + value.slice(pair.shown.length);
  }

  function localized(el, source) {
    if (el.id === 'find-what') return source.replace(/: (\d+) of (\d+\+?)$/, '，第 $1 项，共 $2 项');
    if (el.hasAttribute('data-up')) return source.replace(/: up$/, '，上移');
    if (el.hasAttribute('data-down')) return source.replace(/: down$/, '，下移');
    if (el.hasAttribute('data-go')) return source.replace(/^Go to /, '前往 ');
    if (el.hasAttribute('data-gone')) return source.replace(/^Remove /, '移除 ');
    if (el.matches('.branch input')) return source.replace(/: its name$/, '，文件夹名称');
    if (el.matches('#ty-steps [data-k="size"]')) return '字号';
    if (el.matches('.strips [data-k="lang"] > [data-v]')) {
      try {
        languages ||= new Intl.DisplayNames(['zh-CN'], { type: 'language', fallback: 'none' });
        return languages.of(el.dataset.v) || source;
      } catch {
        return source;
      }
    }
    return translate(source);
  }

  // 记录每个节点的英文来源，避免依靠有歧义的中文反查。上游刷新同一个
  // 按钮的标题时以新标题为准；节点撤下后可随面板一起回收。
  function render(el, node, field) {
    const text = field === 'text';
    const current = text ? node.data : el.getAttribute(field);
    if (!current) return;
    let record = originals.get(node);
    const old = record?.[field];
    if (old && current === old.shown) {
      if (chinese) return;
      if (text) node.data = old.source;
      else el.setAttribute(field, old.source);
      delete record[field];
      return;
    }
    if (old) delete record[field];
    if (!chinese) return;
    const source = !text && el.hasAttribute('data-order') ? englishOrder(el, current) : current;
    const shown = localized(el, source);
    if (shown === source) return;
    if (!record) originals.set(node, record = {});
    record[field] = { source, shown };
    if (current === shown) return;
    if (text) node.data = shown;
    else el.setAttribute(field, shown);
  }

  function update(el) {
    if (el.id === 'bar-name' || el.closest('#android-preferences')) return;
    if (el.id === 'panel' || el.id === 'panel-name') {
      // 同一个标题栏也会显示用户的书名、书架名或词典名。
      if (document.getElementById('f-shelf-name') || document.getElementById('f-q') ||
          (el.id === 'panel-name' && document.getElementById('f-title'))) {
        originals.delete(el);
        return;
      }
    }
    for (const attr of attributes) {
      if (attr === 'placeholder' && !el.matches('#ap-new-shelf,#f-new,#f-author,#f-new-shelf,#f-section,[data-default-flag]')) continue;
      if (el.hasAttribute(attr)) render(el, el, attr);
    }
    if (!el.matches(captions)) return;
    if (el.matches('#toast > span')) {
      // 导入和备份期间，进度条上方原样显示文件名或书名。
      const toast = el.parentElement;
      const progress = toast.style.getPropertyValue('--p');
      if (toast.classList.contains('offer') || (progress && progress !== '0')) return;
    }
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !node.data.trim()) continue;
      if (el.matches('[data-pane="book"] p.quiet') && node.previousSibling?.nodeName !== 'BR') continue;
      render(el, node, 'text');
    }
  }

  function scan(root) {
    if (root.matches(targets)) update(root);
    for (const el of root.querySelectorAll(targets)) update(el);
  }

  // 只监听界面新增的节点与三种文案属性。样式、帧刷新、滚动、页码变化
  // 不触发整页扫描，英文模式下完全停止监听。
  const observer = new MutationObserver(changes => {
    const pending = new Set();
    for (const { type, target, addedNodes } of changes) {
      if (!target.isConnected) continue;
      if (type === 'attributes') {
        pending.add(target);
        continue;
      }
      for (const node of addedNodes) {
        if (node.nodeType === Node.TEXT_NODE) {
          if (target.matches(captions)) pending.add(target);
        } else if (node.nodeType === Node.ELEMENT_NODE && node.isConnected && !node.matches('canvas,svg')) {
          scan(node);
        }
      }
    }
    for (const el of pending) update(el);
  });

  function setLanguage(language) {
    chinese = language === 'zh-CN';
    observer.disconnect();
    for (const root of document.querySelectorAll(roots)) {
      scan(root);
      if (chinese) observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: attributes });
    }
  }

  window.folioLocale = { setLanguage, translate };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setLanguage(chinese ? 'zh-CN' : 'en'), { once: true });
  } else setLanguage(document.documentElement.lang);
})();
