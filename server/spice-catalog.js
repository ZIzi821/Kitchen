// Spice catalog: [name_en, name_zh, kind ('shaker'=粉类 / 'bottle'=水类型含酱膏), aliases]
const SPICE_ROWS = [
  // 水类型：酱油醋与酱汁液体
  ['Soy Sauce', '生抽', 'bottle', ['酱油', '生抽酱油', '黄豆酱油']],
  ['Light Soy Sauce', '薄盐生抽', 'bottle', ['低盐生抽', '减盐酱油']],
  ['Premium Soy Sauce', '味极鲜', 'bottle', ['味极鲜酱油', '特级酱油']],
  ['Steamed Fish Soy Sauce', '蒸鱼豉油', 'bottle', ['蒸鱼酱油', '鱼豉油']],
  ['Dark Soy Sauce', '老抽', 'bottle', ['老抽酱油', '红烧酱油', '草菇老抽']],
  ['Soybean Sauce Liquid', '海鲜酱油', 'bottle', ['海鲜豉油', '一品鲜']],
  ['Vinegar', '醋', 'bottle', ['食醋', '酿造醋']],
  ['Chinkiang Vinegar', '陈醋', 'bottle', ['镇江陈醋', '老陈醋', '山西陈醋']],
  ['Chinkiang Fragrant Vinegar', '香醋', 'bottle', ['镇江香醋', '糯米香醋']],
  ['Rice Vinegar', '米醋', 'bottle', ['纯米醋', '白米醋', '玫瑰米醋']],
  ['White Vinegar', '白醋', 'bottle', ['蒸馏白醋', '清洁白醋']],
  ['Apple Cider Vinegar', '苹果醋', 'bottle', ['苹果醋饮', '果醋']],
  ['Black Vinegar', '黑醋', 'bottle', ['意大利黑醋', '葡萄黑醋', '摩德纳黑醋']],
  ['Oyster Sauce', '蚝油', 'bottle', ['蚝汁', '蚝油酱']],
  ['Cooking Wine', '料酒', 'bottle', ['烹饪料酒', '料酒调味', '调味料酒']],
  ['Shaoxing Wine', '黄酒', 'bottle', ['绍兴黄酒', '花雕酒', '加饭酒']],
  ['Mirin', '味淋', 'bottle', ['本味淋', '味醂', '日式料酒']],
  ['Cooking Sake', '料理清酒', 'bottle', ['料理酒', '清酒料酒']],
  ['Sesame Oil', '香油', 'bottle', ['芝麻油', '麻油', '小磨香油', '纯香油']],
  ['Chili Oil', '辣椒油', 'bottle', ['红油', '油辣子', '辣油', '香辣红油', '熟油辣椒']],
  ['Sichuan Pepper Oil', '花椒油', 'bottle', ['麻椒油', '红花椒油']],
  ['Rattan Pepper Oil', '藤椒油', 'bottle', ['藤椒麻油', '青花椒油', '藤椒油麻']],
  ['Mustard Oil', '芥末油', 'bottle', ['芥辣油']],
  ['Olive Oil Spice', '橄榄油', 'bottle', ['初榨橄榄油', '凉拌橄榄油']],
  ['Coconut Oil Spice', '椰子油', 'bottle', ['冷榨椰子油']],
  ['Fish Sauce', '鱼露', 'bottle', ['鱼酱油', '泰国鱼露', '越南鱼露', '虾油']],
  ['Teriyaki Sauce', '照烧汁', 'bottle', ['日式照烧汁', '照烧酱汁']],
  ['Sushi Vinegar', '寿司醋', 'bottle', ['寿司专用醋', '拌饭醋']],
  ['Worcestershire Sauce', '伍斯特酱', 'bottle', ['辣酱油', '喼汁', '伍斯特沙司', '英国酱油']],
  // 水类型：酱膏与半流体酱
  ['Doubanjiang', '豆瓣酱', 'bottle', ['郫县豆瓣酱', '红油豆瓣', '郫县豆瓣', '鹃城豆瓣']],
  ['Chili Bean Paste', '辣椒酱', 'bottle', ['辣酱', '香辣酱', '风味辣椒酱', '蒜蓉辣椒酱']],
  ['Garlic Chili Sauce', '蒜蓉辣酱', 'bottle', ['蒜蓉辣椒酱', '蒜蓉辣椒']],
  ['Chopped Chili Sauce', '剁椒酱', 'bottle', ['剁椒', '红剁椒', '青剁椒', '双色剁椒']],
  ['Sweet Chili Sauce', '甜辣酱', 'bottle', ['泰式甜辣酱', '泰国甜辣酱']],
  ['Soybean Paste', '黄豆酱', 'bottle', ['大酱', '东北大酱', '黄酱', '原晒黄豆酱']],
  ['Sweet Bean Sauce', '甜面酱', 'bottle', ['甜酱', '六必居甜面酱', '京酱']],
  ['Sesame Paste', '芝麻酱', 'bottle', ['纯芝麻酱', '麻酱', '热干面芝麻酱', '白芝麻酱']],
  ['Peanut Sauce', '花生酱', 'bottle', ['颗粒花生酱', '柔滑花生酱']],
  ['Fermented Tofu Paste', '腐乳酱', 'bottle', ['红腐乳汁', '南乳汁', '腐乳汁']],
  ['Chive Flower Sauce', '韭花酱', 'bottle', ['韭菜花酱', '韭花']],
  ['Shrimp Paste', '虾酱', 'bottle', ['咸虾酱', '蜢虾酱', '马拉盏']],
  ['Hoisin Sauce', '海鲜酱', 'bottle', ['海鲜调味酱', '李锦记海鲜酱']],
  ['Chu Hou Paste', '柱侯酱', 'bottle', ['柱候酱', '焖肉酱']],
  ['Char Siu Sauce', '叉烧酱', 'bottle', ['蜜汁叉烧酱']],
  ['Curry Paste', '咖喱酱', 'bottle', ['咖喱膏', '泰式咖喱酱', '黄咖喱酱', '红咖喱酱']],
  ['Satay Sauce', '沙茶酱', 'bottle', ['沙茶', '潮汕沙茶酱', '牛头牌沙茶酱']],
  ['Satay Oil Sauce', '沙茶油', 'bottle', ['沙茶辣油']],
  ['XO Sauce', 'XO酱', 'bottle', ['xo酱', '干贝酱', '干贝XO酱']],
  ['Beef Chili Sauce', '牛肉酱', 'bottle', ['拌饭牛肉酱', '香菇牛肉酱', '香辣牛肉酱']],
  ['Mushroom Sauce', '香菇酱', 'bottle', ['拌面香菇酱', '蘑菇酱']],
  ['Mixed Rice Sauce', '拌饭酱', 'bottle', ['石锅拌饭酱', '拌面酱']],
  ['Korean Gochujang', '韩式辣酱', 'bottle', ['韩国辣酱', '辣椒酱韩式', '石锅拌饭辣酱']],
  ['Korean Doenjang', '韩式大酱', 'bottle', ['韩国大酱', '黄豆酱韩式']],
  ['Miso Paste', '味噌', 'bottle', ['味增', '味噌酱', '白味噌', '赤味噌', '日本大酱']],
  ['Ketchup', '番茄酱', 'bottle', ['番茄沙司', '蕃茄酱', '番茄调味酱']],
  ['Tomato Paste Tube', '番茄膏酱', 'bottle', ['意面番茄酱', '浓缩番茄膏']],
  ['Mayonnaise', '蛋黄酱', 'bottle', ['美乃滋', '沙拉酱原味', 'Mayo']],
  ['Salad Dressing', '沙拉酱', 'bottle', ['香甜沙拉酱', '千岛沙拉酱', '烘焙沙拉汁']],
  ['Thousand Island', '千岛酱', 'bottle', ['千岛色拉酱']],
  ['Vinaigrette', '油醋汁', 'bottle', ['意式油醋汁', '沙拉油醋汁', '油醋沙拉汁']],
  ['Wasabi Paste', '青芥末', 'bottle', ['芥末膏', '山葵酱', '辣根酱', '青芥辣']],
  ['Yellow Mustard', '黄芥末', 'bottle', ['美式黄芥末', '芥末酱', '大藏芥末']],
  ['Pesto Sauce', '青酱', 'bottle', ['罗勒青酱', '意面青酱', 'pesto']],
  ['Black Pepper Sauce', '黑椒酱', 'bottle', ['黑胡椒酱', '牛排黑椒酱']],
  ['Steak Sauce', '牛排酱', 'bottle', ['黑椒牛排酱', '烤肉牛排酱']],
  ['BBQ Sauce', '烧烤酱', 'bottle', ['烤肉酱', 'BBQ烧烤酱', '美式烧烤酱']],
  ['Pizza Sauce', '披萨酱', 'bottle', ['比萨酱', '意式披萨酱']],
  ['Bolognese Sauce', '意面肉酱', 'bottle', ['意大利面酱', '番茄肉酱意面酱', '意粉酱']],
  ['Honey Mustard', '蜂蜜芥末酱', 'bottle', ['蜜糖芥末酱']],
  ['Plum Sauce', '酸梅酱', 'bottle', ['冰花酸梅酱', '梅子酱']],
  ['Sweet Plum Sauce', '酸甜酱', 'bottle', ['糖醋汁', '糖醋酱']],
  ['Orange Sauce', '橙汁酱', 'bottle', ['浓缩橙汁酱', '陈皮酱']],
  ['Honey Liquid', '蜂蜜', 'bottle', ['蜜糖', '纯蜂蜜', '液体蜂蜜']],
  // 粉类：盐糖粉类干粉
  ['Salt', '盐', 'shaker', ['食盐', '精盐', '海盐', '碘盐', '细盐']],
  ['Sea Salt', '海盐颗粒', 'shaker', ['粗海盐', '大粒海盐', '研磨海盐']],
  ['Pink Salt', '玫瑰盐', 'shaker', ['喜马拉雅粉盐', '岩盐', '粉盐']],
  ['Sugar', '白糖', 'shaker', ['白砂糖', '白绵糖', '糖', '绵白糖']],
  ['Rock Sugar', '冰糖', 'shaker', ['白冰糖', '单晶冰糖', '多晶冰糖', '黄冰糖', '老冰糖']],
  ['Brown Sugar', '红糖', 'shaker', ['赤砂糖', '老红糖', '黑糖', '古法红糖']],
  ['Icing Sugar', '糖粉', 'shaker', ['糖霜', '细砂糖粉']],
  ['Cornstarch', '玉米淀粉', 'shaker', ['淀粉', '生粉', '粟粉', '玉米生粉']],
  ['Potato Starch', '土豆淀粉', 'shaker', ['马铃薯淀粉', '太白粉']],
  ['Tapioca Starch', '木薯淀粉', 'shaker', ['木薯粉', '菱粉', '泰国生粉']],
  ['Sweet Potato Starch', '红薯淀粉', 'shaker', ['地瓜粉', '番薯粉']],
  ['MSG', '味精', 'shaker', ['味素', '谷氨酸钠']],
  ['Chicken Bouillon Powder', '鸡精', 'shaker', ['鸡粉', '鸡精粉', '太太乐鸡精']],
  ['Chicken Essence Powder', '鸡粉', 'shaker', ['浓缩鸡粉', '煲汤鸡粉']],
  ['Baking Soda', '小苏打', 'shaker', ['食用小苏打', '重曹']],
  ['Baking Powder', '泡打粉', 'shaker', ['泡打', '无铝泡打粉']],
  ['Baking Yeast', '干酵母粉', 'shaker', ['酵母粉', '发酵粉', '高活性酵母']],
  ['Alkaline Powder', '食用碱', 'shaker', ['碱面', '纯碱', '碱粉', '碳酸钠']],
  ['Meat Tenderizer', '嫩肉粉', 'shaker', ['松肉粉', '蛋白酶嫩肉粉']],
  ['Breadcrumbs', '面包糠', 'shaker', ['炸粉糠', '金黄面包糠', '白面包糠']],
  ['Fried Chicken Mix', '炸鸡粉', 'shaker', ['香酥炸鸡粉', '炸鸡裹粉', '脆皮炸鸡粉']],
  // 粉类：香辛料与复合香料粉
  ['Black Pepper', '黑胡椒粉', 'shaker', ['黑胡椒', '胡椒', '现磨黑胡椒']],
  ['Black Peppercorns', '黑胡椒粒', 'shaker', ['整粒黑胡椒', '颗粒黑胡椒']],
  ['White Pepper Powder', '白胡椒粉', 'shaker', ['白胡椒', '胡椒粉', '纯白胡椒粉']],
  ['White Peppercorns', '白胡椒粒', 'shaker', ['整粒白胡椒']],
  ['Pepper Salt', '椒盐', 'shaker', ['花椒盐', '椒盐粉', '椒盐调味']],
  ['Garlic Powder', '蒜粉', 'shaker', ['大蒜粉', '蒜蓉粉', '纯蒜粉']],
  ['Onion Powder', '洋葱粉', 'shaker', ['圆葱粉', '葱粉']],
  ['Ginger Powder', '姜粉', 'shaker', ['生姜粉', '干姜粉', '纯姜粉']],
  ['Chili Powder', '辣椒粉', 'shaker', ['辣椒面', '细辣椒粉', '中粗辣椒面', '香辣粉']],
  ['Crushed Chili Flakes', '辣椒碎', 'shaker', ['粗辣椒面', '辣椒片', '干辣椒碎', '红辣椒碎']],
  ['Paprika', '甜椒粉', 'shaker', ['红椒粉', '红甜椒粉', '西班牙甜椒粉']],
  ['Smoked Paprika', '烟熏红椒粉', 'shaker', ['烟熏甜椒粉', '烟熏辣椒粉']],
  ['Cayenne Pepper', '卡宴辣椒粉', 'shaker', ['特辣辣椒粉', '魔鬼辣粉']],
  ['Cumin Powder', '孜然粉', 'shaker', ['纯孜然粉', '细孜然粉']],
  ['Cumin', '孜然粒', 'shaker', ['孜然', '孜然种子', '整粒孜然']],
  ['Sichuan Pepper Powder', '花椒粉', 'shaker', ['纯花椒粉', '麻椒粉']],
  ['Sichuan Pepper', '花椒粒', 'shaker', ['花椒', '红花椒', '大红袍花椒', '汉源花椒']],
  ['Green Sichuan Pepper', '青花椒', 'shaker', ['青麻椒', '麻椒粒', '藤椒粒']],
  ['Five Spice', '五香粉', 'shaker', ['五香面', '五香调味料']],
  ['Thirteen Spice', '十三香', 'shaker', ['十三香粉', '王守义十三香']],
  ['Curry Powder', '咖喱粉', 'shaker', ['黄咖喱粉', '印度咖喱粉', '调味咖喱粉']],
  ['Curry Powder Mild', '玛莎拉粉', 'shaker', ['garam masala', '印度玛莎拉', '马萨拉']],
  ['Turmeric Powder', '姜黄粉', 'shaker', ['姜黄色粉', '咖喱姜黄粉']],
  ['Chili Cumin BBQ Mix', '烧烤料', 'shaker', ['烧烤撒料', '孜然烧烤料', '香辣烧烤料', '烤肉蘸料', '烤肉粉']],
  ['Salt Pepper Mix', '黑胡椒海盐', 'shaker', ['黑胡椒海盐粒', '混合胡椒盐', '牛排调味盐']],
  ['Steak Seasoning', '牛排调料', 'shaker', ['牛排粉', '煎牛排调料']],
  ['Salt-Baked Powder', '盐焗鸡粉', 'shaker', ['盐焗粉', '客家盐焗鸡粉']],
  ['Chicken Marinade Powder', '奥尔良腌料', 'shaker', ['新奥尔良烤翅腌料', '奥尔良粉', '烤翅腌料', '奥尔良腌料']],
  ['Kung Pao Spice', '宫保鸡丁调料', 'shaker', ['宫保调料', '宫保酱汁']],
  ['Mapo Tofu Sauce Mix', '麻婆豆腐调料', 'shaker', ['麻婆豆腐酱料', '麻婆豆腐料包']],
  ['Sour Fish Soup Base', '酸菜鱼调料', 'shaker', ['老坛酸菜鱼料', '酸菜鱼料包']],
  ['Suan Tang Fei Niu Base', '酸汤肥牛料', 'shaker', ['金汤肥牛调料', '酸汤肥牛酱']],
  ['Cinnamon Powder', '肉桂粉', 'shaker', ['玉桂粉', '桂皮粉']],
  ['Star Anise Powder', '八角粉', 'shaker', ['大茴香粉', '茴香大料粉']],
  ['Celery Salt', '芹菜盐', 'shaker', ['西芹盐']],
  ['Dried Tangerine Peel Powder', '陈皮粉', 'shaker', ['橘皮粉', '新会陈皮粉']],
  ['Sichuan Chili Powder', '麻辣粉', 'shaker', ['麻辣鲜', '麻辣调料粉']],
  // 粉类：整粒香辛料与干香草（也归粉类/干料罐）
  ['Star Anise', '八角', 'shaker', ['大茴香', '大料', '八角茴香']],
  ['Cinnamon Stick', '桂皮', 'shaker', ['肉桂棒', '干桂皮', '肉桂卷', '玉桂棒']],
  ['Cassia Bark', '肉桂条', 'shaker', ['烟桂', '官桂']],
  ['Bay Leaf', '香叶', 'shaker', ['月桂叶', '月桂', '干香叶']],
  ['Fennel Seeds', '小茴香', 'shaker', ['小茴', '孜然茴', '茴香籽']],
  ['Fennel Pollen Spice', '大茴籽', 'shaker', ['草茴香']],
  ['Cloves', '丁香', 'shaker', ['公丁香', '丁子香', '丁香粒']],
  ['Cardamom', '豆蔻', 'shaker', ['白豆蔻', '白蔻', '蔻仁']],
  ['Black Cardamom', '草果', 'shaker', ['草果仁', '大草果']],
  ['Tsaoko Cardamom', '肉豆蔻', 'shaker', ['肉蔻', '玉果', ' nutmeg']],
  ['Angelica Root', '白芷', 'shaker', ['白芷片', '川白芷']],
  ['Dried Tangerine Peel', '陈皮', 'shaker', ['干橘皮', '新会陈皮', '桔皮']],
  ['Dried Chili', '干辣椒', 'shaker', ['干辣椒段', '朝天干辣椒', '二荆条干辣椒', '子弹头辣椒', '干红辣椒']],
  ['Sesame Seeds White', '白芝麻', 'shaker', ['熟白芝麻', '白芝麻粒', '炒香白芝麻']],
  ['Sesame Seeds Black', '黑芝麻', 'shaker', ['熟黑芝麻', '黑芝麻粒']],
  ['Dried Shrimp Powder', '虾籽粉', 'shaker', ['虾籽', '干虾籽']],
  ['Oyster Sauce Powder', '鸡精牡蛎粉', 'shaker', ['牡蛎粉', '蚝粉']],
  ['Dried Rosemary', '迷迭香', 'shaker', ['干迷迭香', '迷迭香叶', 'rosemary']],
  ['Dried Thyme', '百里香', 'shaker', ['干百里香', '麝香叶草', 'thyme']],
  ['Dried Oregano', '披萨草', 'shaker', ['牛至叶', '牛至', 'oregano', '奥勒冈']],
  ['Dried Basil', '罗勒碎', 'shaker', ['干罗勒', '九层塔干', '罗勒叶干', 'basil']],
  ['Parsley Flakes', '欧芹碎', 'shaker', ['干欧芹', '香菜碎干', '洋芫荽']],
  ['Dried Cilantro', '干香菜碎', 'shaker', ['干芫荽', '脱水香菜']],
  ['Dried Scallion', '脱水葱花', 'shaker', ['干葱碎', '干香葱', '葱片']],
  ['Lemongrass Dried', '干香茅', 'shaker', ['柠檬草', '香茅草', '干柠檬草']],
  ['Dried Galangal', '南姜干', 'shaker', ['高良姜', '良姜', '南姜片']]
];

const SPICE_CATALOG = SPICE_ROWS.map(r => ({ en: r[0], zh: r[1], kind: r[2], aliases: r[3] || [] }));

function normSp(s) {
  return String(s || '').trim().toLowerCase().replace(/[\s\-_·,，。.()（）]/g, '');
}

function matchSpice(query) {
  const q = normSp(query);
  if (!q) return null;
  let best = null, bestScore = 0;
  for (const it of SPICE_CATALOG) {
    const terms = [it.zh, it.en.toLowerCase(), ...(it.aliases || [])];
    let itemScore = 0;
    for (const tRaw of terms) {
      const t = normSp(tRaw);
      if (!t) continue;
      if (t === q) itemScore = Math.max(itemScore, (t === normSp(it.zh) || t === it.en.toLowerCase() ? 20000 : 15000) + t.length * 20);
      else if (t.length >= 2 && q.length >= 2 && (q.includes(t) || t.includes(q))) {
        itemScore = Math.max(itemScore, Math.min(t.length, q.length) * 30 - Math.abs(t.length - q.length) * 3 + (q.includes(t) ? 5 : 0));
      }
    }
    if (itemScore > bestScore) { bestScore = itemScore; best = it; }
  }
  if (!best) return null;
  return { name_en: best.en, name_zh: best.zh, kind: best.kind };
}

const SPICE_PROMPT = [
  'Recognize all seasoning bottles, jars, spice shakers and packets in my photo',
  'Output ONLY a strict JSON array with no markdown and no extra words',
  'Each item is a short object {"name": "seasoning name in Chinese or English"}',
  'Example: [{"name":"生抽"},{"name":"白胡椒粉"},{"name":"Soy Sauce"}]'
].join('\n');

module.exports = { SPICE_CATALOG, matchSpice, SPICE_PROMPT };
